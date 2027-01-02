// SPDX-License-Identifier: Apache-2.0
// Pôvod a úpravy súboru sú v LICENCIE-TRETICH-STRAN.md.
//! Šifrovaný obal záznamu: `OV1` ‖ nonce (12 B) ‖ šifra ‖ značka (16 B), zapísaný ako base64url bez `=`.
//!
//! Obsah je JSON doplnený medzerami na násobok 4 KiB, zašifrovaný AES-256-GCM. Overované údaje sú
//! `OV1` ‖ `domacnost` ‖ meno záznamu ‖ poradie (8 B, najvyšší bajt prvý). Kľúče sa odvodia cez
//! HKDF-SHA-256 so soľou `vymena v1`. Samotnú šifru a náhodné bajty dodá systém ([`Trezor`]).

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::kod::Tajomstvo;
use vecernica_podpis::Odtlacok as _;
use vecernica_podpis::sha2::Sha256;
use crate::trezor::Trezor;

const ZNAK: &[u8; 3] = b"OV1";
const SOL: &[u8] = b"vymena v1";
const HLAVA: usize = ZNAK.len() + 12;
const ZNACKA: usize = 16;
/// Na tento násobok sa obsah dopĺňa, aby veľkosť neprezradila, čo v ňom je.
const BLOK: usize = 4096;
/// Najväčší obsah pred doplnením; jeho obal sa ešte zmestí do [`NAJVIAC_ZNAKOV`].
pub const NAJVIAC_OBSAH: usize = 92 * 1024;
/// Najdlhší obal ako text, strop služby.
pub const NAJVIAC_ZNAKOV: usize = 128 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Chyba {
    /// obsah alebo obal je nad stropom
    Velky,
    /// obal nemá dohodnutý tvar
    Tvar,
    /// zmenený obal, iné meno, iné poradie alebo iná domácnosť
    Znacka,
    /// po rozšifrovaní to nie je objekt JSON s poľom `format`
    Obsah,
    /// pod tým istým menom je zrazu iný formát, program alebo zariadenie
    InyOdosielatel,
    /// to isté poradie, ale iný obal
    InyObal,
    /// systém nešifruje alebo nedal náhodné bajty
    System,
}

/// Meno záznamu: 16 náhodných bajtov, v adrese 22 znakov base64url.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Meno([u8; 16]);

impl Meno {
    pub fn nove(nahodne: [u8; 16]) -> Self {
        Self(nahodne)
    }

    pub fn z_textu(t: &str) -> Option<Self> {
        Some(Self(z_url(t)?.try_into().ok()?))
    }

    pub fn text(&self) -> String {
        do_url(&self.0)
    }
}

impl TryFrom<String> for Meno {
    type Error = &'static str;
    fn try_from(t: String) -> Result<Self, Self::Error> {
        Self::z_textu(&t).ok_or("neplatné meno záznamu")
    }
}

impl From<Meno> for String {
    fn from(m: Meno) -> Self {
        m.text()
    }
}

/// Poradie zápisu záznamu: 1 až 2^53 − 1, aby ho presne niesol aj JavaScript.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "u64", into = "u64")]
pub struct Poradie(u64);

impl Poradie {
    pub const NAJVIAC: u64 = (1 << 53) - 1;

    pub fn nove(n: u64) -> Option<Self> {
        (1..=Self::NAJVIAC).contains(&n).then_some(Self(n))
    }

    pub fn cislo(self) -> u64 {
        self.0
    }
}

impl TryFrom<u64> for Poradie {
    type Error = &'static str;
    fn try_from(n: u64) -> Result<Self, Self::Error> {
        Self::nove(n).ok_or("neplatné poradie")
    }
}

impl From<Poradie> for u64 {
    fn from(p: Poradie) -> Self {
        p.0
    }
}

/// Kľúče domácnosti. Šifra a označenie domácnosti ostávajú v programe, služba dostane iba prístup.
pub struct Kluce {
    sifra: [u8; 32],
    domacnost: [u8; 16],
    pristup: [u8; 32],
}

impl std::fmt::Debug for Kluce {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Kluce(***)")
    }
}

/// Posledný prijatý stav záznamu, podľa neho sa posúdi ďalší.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Posledny {
    pub poradie: Poradie,
    /// SHA-256 textu obalu
    pub odtlacok: String,
    pub format: String,
    pub program: Option<String>,
    pub zariadenie: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Prijem {
    /// nový obsah (JSON bez výplne) a stav na zapamätanie
    Novy(String, Posledny),
    /// ten istý obal ako naposledy
    Rovnaky,
    /// server vrátil starší záznam, než už máme; ostáva náš novší
    Starsi,
}

impl Kluce {
    pub fn z_tajomstva(t: &Tajomstvo) -> Self {
        let prk = hmac(SOL, &[t.bajty()]);
        // Žiadny kľúč nie je dlhší než jeden odtlačok, z HKDF-Expand preto stačí prvý blok.
        let odvod = |info: &[u8]| hmac(&prk, &[info, &[1]]);
        let mut domacnost = [0; 16];
        domacnost.copy_from_slice(&odvod(b"domacnost")[..16]);
        Self { sifra: odvod(b"sifra"), domacnost, pristup: odvod(b"pristup") }
    }

    /// Prístup k službe do hlavičky `Authorization: Bearer …` (43 znakov).
    pub fn pristup(&self) -> String {
        do_url(&self.pristup)
    }

    /// Overované údaje, vždy 43 bajtov.
    fn overovane(&self, meno: &Meno, poradie: Poradie) -> Vec<u8> {
        [&ZNAK[..], &self.domacnost, &meno.0, &poradie.0.to_be_bytes()].concat()
    }

    /// Zašifruje záznam s novou náhodnou nonce. Hotový obal sa pri opakovanom odoslaní nešifruje znova.
    pub fn zasifruj(&self, system: &dyn Trezor, meno: &Meno, poradie: Poradie, obsah: &str) -> Result<String, Chyba> {
        let mut nonce = [0; 12];
        if !system.nahoda(&mut nonce) {
            return Err(Chyba::System);
        }
        self.zasifruj_s(system, meno, poradie, nonce, obsah)
    }

    pub(super) fn zasifruj_s(&self, system: &dyn Trezor, meno: &Meno, poradie: Poradie, nonce: [u8; 12], obsah: &str) -> Result<String, Chyba> {
        if obsah.len() > NAJVIAC_OBSAH {
            return Err(Chyba::Velky);
        }
        let mut cisty = obsah.as_bytes().to_vec();
        cisty.resize(obsah.len().max(1).next_multiple_of(BLOK), b' ');
        let sifra = system.zasifruj(&self.sifra, &nonce, &self.overovane(meno, poradie), &cisty).ok_or(Chyba::System)?;
        Ok(do_url(&[&ZNAK[..], &nonce, &sifra].concat()))
    }

    /// Overí a rozšifruje obal; vráti JSON bez výplne.
    pub fn otvor(&self, system: &dyn Trezor, meno: &Meno, poradie: Poradie, obal: &str) -> Result<String, Chyba> {
        if obal.len() > NAJVIAC_ZNAKOV {
            return Err(Chyba::Velky);
        }
        let o = z_url(obal).ok_or(Chyba::Tvar)?;
        let sifra = o.len().checked_sub(HLAVA + ZNACKA).ok_or(Chyba::Tvar)?;
        if !o.starts_with(ZNAK) || sifra == 0 || !sifra.is_multiple_of(BLOK) {
            return Err(Chyba::Tvar);
        }
        let nonce: [u8; 12] = o[ZNAK.len()..HLAVA].try_into().map_err(|_| Chyba::Tvar)?;
        let mut obsah = system.desifruj(&self.sifra, &nonce, &self.overovane(meno, poradie), &o[HLAVA..]).ok_or(Chyba::Znacka)?;
        obsah.truncate(obsah.iter().rposition(|b| *b != b' ').map_or(0, |i| i + 1));
        String::from_utf8(obsah).map_err(|_| Chyba::Obsah)
    }

    /// Prijme záznam zo servera: starší a už videný preskočí, pri novom overí aj to, že ho píše ten istý program.
    pub fn prijmi(&self, system: &dyn Trezor, posledny: Option<&Posledny>, meno: &Meno, poradie: Poradie, obal: &str) -> Result<Prijem, Chyba> {
        let odtlacok = odtlacok(obal);
        if let Some(p) = posledny {
            if poradie < p.poradie {
                return Ok(Prijem::Starsi);
            }
            if poradie == p.poradie {
                return if odtlacok == p.odtlacok { Ok(Prijem::Rovnaky) } else { Err(Chyba::InyObal) };
            }
        }
        let obsah = self.otvor(system, meno, poradie, obal)?;
        let j: Map<String, Value> = serde_json::from_str(&obsah).map_err(|_| Chyba::Obsah)?;
        let pole = |k: &str| j.get(k).and_then(Value::as_str).filter(|t| !t.is_empty()).map(str::to_owned);
        let format = pole("format").ok_or(Chyba::Obsah)?;
        let novy = Posledny { poradie, odtlacok, format, program: pole("program"), zariadenie: pole("zariadenie") };
        // Pole, ktoré predtým chýbalo, smie pribudnúť; známe sa nesmie zmeniť ani stratiť.
        let iny = |stare: &Option<String>, nove: &Option<String>| stare.is_some() && stare != nove;
        if posledny.is_some_and(|p| p.format != novy.format || iny(&p.program, &novy.program) || iny(&p.zariadenie, &novy.zariadenie)) {
            return Err(Chyba::InyOdosielatel);
        }
        Ok(Prijem::Novy(obsah, novy))
    }
}

/// SHA-256 textu šestnástkovo.
pub(super) fn odtlacok(t: &str) -> String {
    crate::na_hex(&Sha256::z(t.as_bytes()))
}

/// HMAC-SHA-256 (RFC 2104) pre kľúče do 64 bajtov.
fn hmac(kluc: &[u8], casti: &[&[u8]]) -> [u8; 32] {
    let kolo = |maska: u8, casti: &[&[u8]]| {
        let mut blok = [maska; 64];
        blok.iter_mut().zip(kluc).for_each(|(b, k)| *b ^= k);
        let mut h = Sha256::novy();
        h.pridaj(&blok);
        casti.iter().for_each(|c| h.pridaj(c));
        let mut von = [0; 32];
        von.copy_from_slice(&h.hotovo());
        von
    };
    kolo(0x5c, &[&kolo(0x36, casti)])
}

const ABECEDA: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

fn do_url(b: &[u8]) -> String {
    let mut t = String::with_capacity(b.len().div_ceil(3) * 4);
    for k in b.chunks(3) {
        let n = k.iter().fold(0, |n, b| n << 8 | u32::from(*b)) << (8 * (3 - k.len()));
        t.extend((0..=k.len()).map(|i| ABECEDA[(n >> (18 - 6 * i) & 63) as usize] as char));
    }
    t
}

/// Prísne base64url: bez `=`, medzier a iných znakov; nevyužité bity na konci musia byť nulové, aby mal
/// každý obal aj každé meno práve jeden zápis.
fn z_url(t: &str) -> Option<Vec<u8>> {
    let hodnota = |b: u8| match b {
        b'A'..=b'Z' => Some(b - b'A'),
        b'a'..=b'z' => Some(b - b'a' + 26),
        b'0'..=b'9' => Some(b - b'0' + 52),
        b'-' => Some(62),
        b'_' => Some(63),
        _ => None,
    };
    let mut v = Vec::with_capacity(t.len() / 4 * 3 + 2);
    for s in t.as_bytes().chunks(4) {
        let n = s.iter().try_fold(0_u32, |n, b| Some(n << 6 | u32::from(hodnota(*b)?)))?;
        match s.len() {
            4 => v.extend_from_slice(&n.to_be_bytes()[1..]),
            3 if n & 3 == 0 => v.extend_from_slice(&((n >> 2) as u16).to_be_bytes()),
            2 if n & 15 == 0 => v.push((n >> 4) as u8),
            _ => return None,
        }
    }
    Some(v)
}

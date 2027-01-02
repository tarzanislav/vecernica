// SPDX-License-Identifier: Apache-2.0
//! Opis vydania: čo vyšlo a či sa to smie prijať.

use std::fmt;
use std::io::{self, Read};

use serde::{Deserialize, Serialize};

use crate::podpis::{self, Kluce};
use vecernica_podpis::Odtlacok as _;
use vecernica_podpis::sha2::Sha256;

/// Server a miesto, kde sú vydania. Adresa je v programe napevno.
pub const SERVER: &str = "github.com";
pub const MIESTO: &str = "/tarzanislav/vecernica/releases";
/// Názov podpísaného opisu pri vydaní.
pub const OPIS: &str = "vecernica-vydanie.txt";

const DRUH: &str = "vecernica-vydanie";
const FORMAT: u32 = 1;

/// Podpísaný opis jedného vydania.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Vydanie {
    #[serde(rename = "format")]
    _format: u32,
    #[serde(rename = "druh")]
    _druh: String,
    /// Deň vydania, iba pre človeka.
    pub vydane: String,
    pub verzia: Verzia,
    pub subory: Vec<Subor>,
}

/// Jeden súbor vydania.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Subor {
    pub nazov: String,
    /// Pre aké zariadenie je, napríklad `windows-x64`.
    pub zariadenie: String,
    pub velkost: u64,
    pub sha256: String,
}

/// Prečo sa opis neprijal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Odmietnutie {
    /// Program nemá zabudované kľúče.
    BezKlucov,
    /// Chýba platný podpis známym kľúčom.
    Podpis,
    /// Podpísané je niečo iné než vydanie Večernice, alebo je opis poškodený.
    Poskodeny(String),
    /// Novší formát, tejto verzii nezrozumiteľný.
    NovsiFormat,
    /// Verzia nie je vyššia než tá, ktorá beží.
    NieJeNovsia,
    /// Opis je starší než ten, ktorý program už videl.
    StarsiOpis,
}

impl fmt::Display for Odmietnutie {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::BezKlucov => "táto zostava nemá nastavené kľúče na overenie aktualizácií",
            Self::Podpis => "aktualizácia nemá platný podpis, preto sa nepoužila",
            Self::Poskodeny(preco) => return write!(f, "opis vydania je poškodený: {preco}"),
            Self::NovsiFormat => "novú verziu treba stiahnuť ručne",
            Self::NieJeNovsia => "máš najnovšiu verziu",
            Self::StarsiOpis => "server ponúkol staršie vydanie, než už bolo, preto sa nepoužilo",
        })
    }
}

/// Overí balík a prijme ho, iba keď je v ňom vyššia verzia než `bezi` a nie nižšia než `najvyssia`,
/// akú program doteraz v podpísanom opise videl.
pub fn novsie(kluce: &Kluce, balik: &[u8], bezi: Verzia, najvyssia: Option<Verzia>) -> Result<Vydanie, Odmietnutie> {
    if !kluce.nastavene() {
        return Err(Odmietnutie::BezKlucov);
    }
    let obsah = podpis::otvor(kluce, balik).ok_or(Odmietnutie::Podpis)?;

    /// Tieto dve polia má každý formát, aj budúci. Čítajú sa prvé.
    #[derive(Deserialize)]
    struct Hlavicka {
        format: u32,
        druh: String,
    }
    let zle = |preco: String| Odmietnutie::Poskodeny(preco);
    let hlavicka: Hlavicka = serde_json::from_slice(obsah).map_err(|e| zle(e.to_string()))?;
    if hlavicka.druh != DRUH {
        return Err(zle("je to podpísaný opis iného druhu".to_owned()));
    }
    if hlavicka.format != FORMAT {
        return Err(Odmietnutie::NovsiFormat);
    }
    let vydanie: Vydanie = serde_json::from_slice(obsah).map_err(|e| zle(e.to_string()))?;
    if vydanie.subory.is_empty() || !vydanie.subory.iter().all(Subor::je_pripustny) {
        return Err(zle("názov, veľkosť alebo odtlačok súboru nie je prípustný".to_owned()));
    }
    if vydanie.verzia <= bezi {
        return Err(Odmietnutie::NieJeNovsia);
    }
    if Some(vydanie.verzia) < najvyssia {
        return Err(Odmietnutie::StarsiOpis);
    }
    Ok(vydanie)
}

impl Subor {
    /// Názov nemôže ukázať do iného priečinka: písmená, číslice, pomlčky a bodky, nie však na začiatku.
    fn je_pripustny(&self) -> bool {
        (1..=80).contains(&self.nazov.len())
            && !self.nazov.starts_with('.')
            && self.nazov.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.')
            && (1..=1 << 30).contains(&self.velkost)
            && self.sha256.len() == 64
            && self.sha256.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    }

    /// Je to presne ten súbor, ktorý bol podpísaný?
    pub fn sedi(&self, obsah: impl Read) -> io::Result<bool> {
        let (mut odtlacok, mut dlzka) = (Sha256::novy(), 0_u64);
        let mut obsah = obsah.take(self.velkost.saturating_add(1));
        let mut kus = vec![0; 64 * 1024];
        loop {
            let n = obsah.read(&mut kus)?;
            if n == 0 {
                break;
            }
            dlzka += n as u64;
            odtlacok.pridaj(&kus[..n]);
        }
        Ok(dlzka == self.velkost && crate::na_hex(&odtlacok.hotovo()) == self.sha256)
    }
}

/// Verzia programu, tri čísla.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Verzia(pub [u32; 3]);

impl TryFrom<String> for Verzia {
    type Error = &'static str;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        let cislo = |cast: &str| {
            let obycajne = cast == "0" || !cast.starts_with('0');
            (obycajne && cast.bytes().all(|b| b.is_ascii_digit())).then(|| cast.parse().ok()).flatten()
        };
        let casti: Option<Vec<u32>> = text.split('.').map(cislo).collect();
        casti.and_then(|c| c.try_into().ok()).map(Self).ok_or("verzia musí mať tvar 1.2.3")
    }
}

impl From<Verzia> for String {
    fn from(v: Verzia) -> Self {
        v.to_string()
    }
}

impl fmt::Display for Verzia {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let [a, b, c] = self.0;
        write!(f, "{a}.{b}.{c}")
    }
}

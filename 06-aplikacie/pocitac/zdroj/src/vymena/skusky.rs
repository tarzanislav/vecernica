// SPDX-License-Identifier: Apache-2.0
// Pôvod a úpravy súboru sú v LICENCIE-TRETICH-STRAN.md.
//! Skúšky prenosu: dohodnuté vzory šifrovania, klient so skúšobnou službou v pamäti a celý prenos
//! medzi počítačmi. Skúšobná služba sa správa podľa opisu rozhrania; na povel sa to isté pustí proti
//! skutočnej službe spustenej miestne.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};

use super::*;
use crate::most::skusky::{Priecinok, priecinok, rucne_hodiny};
use crate::siet::{Chyba as ChybaSiete, Odpoved as Zo};
use klient::Klient;
use obal::{Chyba, Meno, NAJVIAC_OBSAH, NAJVIAC_ZNAKOV, Poradie, Posledny, Prijem};

/* ---------- šifry a náhoda iba na skúšky ---------- */

/// Pomalá, ale nezávislá AES-256-GCM (FIPS 197, NIST SP 800-38D) a opakovateľná „náhoda“. Nikdy nie na
/// skutočné údaje.
pub struct Skusobny {
    nahoda: Mutex<u64>,
    pub spolocna: Mutex<BTreeMap<String, String>>,
    /// koľkokrát sa program pozrel do Správcu poverení alebo doň zapísal
    pub pohladov: AtomicU64,
}

impl Skusobny {
    pub fn novy(n: u64) -> Self {
        Self { nahoda: Mutex::new(0x9e37_79b9 + n), spolocna: Mutex::default(), pohladov: AtomicU64::new(0) }
    }
}

fn dvakrat(x: u8) -> u8 {
    (x << 1) ^ if x & 0x80 == 0 { 0 } else { 0x1b }
}

fn sbox() -> &'static [u8; 256] {
    static S: std::sync::OnceLock<[u8; 256]> = std::sync::OnceLock::new();
    S.get_or_init(|| {
        let nasob = |mut a: u8, mut b: u8| {
            let mut r = 0;
            while b != 0 {
                r ^= if b & 1 == 0 { 0 } else { a };
                (a, b) = (dvakrat(a), b >> 1);
            }
            r
        };
        std::array::from_fn(|x| {
            let inv = (0..=255).find(|y| nasob(x as u8, *y) == 1).unwrap_or(0);
            (0..5).fold(0x63, |s, i| s ^ inv.rotate_left(i))
        })
    })
}

fn kola(kluc: &[u8; 32]) -> Vec<[u8; 16]> {
    let s = sbox();
    let mut w: Vec<[u8; 4]> = kluc.as_chunks::<4>().0.to_vec();
    let mut rcon = 1;
    for i in 8..60 {
        let mut t = w[i - 1];
        if i % 8 == 0 {
            t = [s[t[1] as usize] ^ rcon, s[t[2] as usize], s[t[3] as usize], s[t[0] as usize]];
            rcon = dvakrat(rcon);
        } else if i % 8 == 4 {
            t = t.map(|x| s[x as usize]);
        }
        w.push(std::array::from_fn(|j| w[i - 8][j] ^ t[j]));
    }
    w.as_chunks::<4>().0.iter().map(|c| c.concat().try_into().unwrap()).collect()
}

fn blok(kola: &[[u8; 16]], vstup: [u8; 16]) -> [u8; 16] {
    let xor = |a: [u8; 16], b: &[u8; 16]| std::array::from_fn(|i| a[i] ^ b[i]);
    let mut b: [u8; 16] = xor(vstup, &kola[0]);
    for (n, k) in kola.iter().enumerate().skip(1) {
        let s: [u8; 16] = std::array::from_fn(|i| sbox()[b[(i + 4 * (i % 4)) % 16] as usize]);
        b = if n == kola.len() - 1 {
            s
        } else {
            std::array::from_fn(|i| {
                let a = |j: usize| s[i / 4 * 4 + (i + j) % 4];
                dvakrat(a(0) ^ a(1)) ^ a(1) ^ a(2) ^ a(3)
            })
        };
        b = xor(b, k);
    }
    b
}

/// Prúd CTR a značka z už zašifrovaného textu.
fn gcm(kluc: &[u8; 32], nonce: &[u8; 12], aad: &[u8], data: &[u8], sifruj: bool) -> (Vec<u8>, [u8; 16]) {
    let k = kola(kluc);
    let pocitadlo = |n: u32| blok(&k, [&nonce[..], &n.to_be_bytes()].concat().try_into().unwrap());
    let von: Vec<u8> = data.chunks(16).zip(2..).flat_map(|(kus, n)| kus.iter().zip(pocitadlo(n)).map(|(a, b)| a ^ b).collect::<Vec<_>>()).collect();
    let h = u128::from_be_bytes(blok(&k, [0; 16]));
    let nasob = |x: u128| {
        let (mut z, mut v) = (0, h);
        for i in (0..128).rev() {
            z ^= if x >> i & 1 == 0 { 0 } else { v };
            v = v >> 1 ^ if v & 1 == 0 { 0 } else { 0xe1 << 120 };
        }
        z
    };
    let sifra = if sifruj { &von } else { data };
    let mut y = 0;
    for kus in aad.chunks(16).chain(sifra.chunks(16)) {
        let mut b = [0; 16];
        b[..kus.len()].copy_from_slice(kus);
        y = nasob(y ^ u128::from_be_bytes(b));
    }
    y = nasob(y ^ (((aad.len() as u128 * 8) << 64) | (sifra.len() as u128 * 8)));
    let znacka = y ^ u128::from_be_bytes(pocitadlo(1));
    (von, znacka.to_be_bytes())
}

/// Jednoduchá postupnosť na skúšky (xorshift).
fn dalsie(x: &mut u64) -> u64 {
    *x ^= *x << 13;
    *x ^= *x >> 7;
    *x ^= *x << 17;
    *x
}

impl Trezor for Skusobny {
    fn zamkni(&self, t: &[u8]) -> Result<Vec<u8>, String> {
        Ok(t.iter().rev().map(|b| b ^ 0x55).collect())
    }
    fn odomkni(&self, z: &[u8]) -> Result<Vec<u8>, String> {
        self.zamkni(z)
    }
    fn nahoda(&self, miesto: &mut [u8]) -> bool {
        let mut x = zamkni(&self.nahoda);
        miesto.iter_mut().for_each(|b| *b = (dalsie(&mut x) >> 24) as u8);
        true
    }
    fn zasifruj(&self, kluc: &[u8; 32], nonce: &[u8; 12], aad: &[u8], cisty: &[u8]) -> Option<Vec<u8>> {
        let (mut von, znacka) = gcm(kluc, nonce, aad, cisty, true);
        von.extend(znacka);
        Some(von)
    }
    fn desifruj(&self, kluc: &[u8; 32], nonce: &[u8; 12], aad: &[u8], sifra: &[u8]) -> Option<Vec<u8>> {
        let (telo, znacka) = sifra.split_at_checked(sifra.len().checked_sub(16)?)?;
        let (von, ma_byt) = gcm(kluc, nonce, aad, telo, false);
        (znacka == ma_byt).then_some(von)
    }
    fn spolocna(&self, nazov: &str) -> Option<String> {
        self.pohladov.fetch_add(1, Ordering::Relaxed);
        zamkni(&self.spolocna).get(nazov).cloned()
    }
    fn nechaj_spolocnu(&self, nazov: &str, p: Option<&str>) -> bool {
        self.pohladov.fetch_add(1, Ordering::Relaxed);
        let mut vsetky = zamkni(&self.spolocna);
        match p {
            Some(p) => _ = vsetky.insert(nazov.to_owned(), p.to_owned()),
            None => _ = vsetky.remove(nazov),
        }
        true
    }
}

/* ---------- dohodnuté vzory ---------- */

fn vzory() -> Value {
    serde_json::from_str(include_str!("../../testy/vymena-sifrovanie.json")).unwrap()
}
fn pole<'a>(v: &'a Value, k: &str) -> &'a Vec<Value> {
    v[k].as_array().unwrap()
}
fn txt<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or_else(|| panic!("chýba {k}"))
}
fn z_hex<const N: usize>(t: &str) -> [u8; N] {
    std::array::from_fn(|i| u8::from_str_radix(&t[2 * i..2 * i + 2], 16).unwrap())
}
fn tajomstvo(v: &Value) -> Tajomstvo {
    Tajomstvo::nove(z_hex(txt(v, "tajomstvo")))
}
fn zaznam(v: &Value) -> (Kluce, Meno, Poradie) {
    (Kluce::z_tajomstva(&tajomstvo(v)), Meno::z_textu(txt(v, "meno")).unwrap(), Poradie::nove(v["poradie"].as_u64().unwrap()).unwrap())
}

#[test]
fn vzory_kodov_a_klucov() {
    let v = vzory();
    assert_eq!(pole(&v, "odvodenie").len(), 3);
    for x in pole(&v, "odvodenie") {
        let t = tajomstvo(x);
        let k = Kluce::z_tajomstva(&t);
        assert_eq!((t.kod().as_str(), k.pristup().as_str()), (txt(x, "kod"), txt(x, "pristup_url")));
        assert_eq!(format!("{t:?} {k:?}"), "Tajomstvo(***) Kluce(***)", "tajomstvo sa nevypíše");
    }
    for x in pole(&v, "kod_prijat") {
        assert_eq!(Tajomstvo::z_kodu(txt(x, "vstup")), Some(tajomstvo(x)), "{}", txt(x, "popis"));
    }
    for x in pole(&v, "kod_odmietnut") {
        assert_eq!(Tajomstvo::z_kodu(txt(x, "vstup")), None, "{}", txt(x, "popis"));
    }
}

#[test]
fn vzory_obalov() {
    let (v, s) = (vzory(), Skusobny::novy(0));
    for x in pole(&v, "obaly_prijate") {
        let ((k, meno, poradie), id, o) = (zaznam(x), txt(x, "id"), &x["obsah"]);
        let obsah = o.as_str().map_or_else(|| [txt(o, "zaciatok"), &txt(o, "opakuj").repeat(o["pocet"].as_u64().unwrap() as usize), txt(o, "koniec")].concat(), str::to_owned);
        let ob = k.zasifruj_s(&s, &meno, poradie, z_hex(txt(x, "nonce")), &obsah).unwrap();
        assert_eq!(ob.len() as u64, x["obal_znakov"].as_u64().unwrap(), "{id}");
        assert!(x["obal"].as_str().is_none_or(|t| t == ob), "{id}");
        assert_eq!(k.otvor(&s, &meno, poradie, &ob), Ok(obsah), "{id}");
        assert!(matches!(k.prijmi(&s, None, &meno, poradie, &ob), Ok(Prijem::Novy(..))), "{id}");
    }
    assert!(pole(&v, "obaly_odmietnute").len() >= 26);
    for x in pole(&v, "obaly_odmietnute") {
        let (k, meno, poradie) = zaznam(x);
        let caka = match txt(x, "dovod") {
            "tvar" => Chyba::Tvar,
            "znacka" => Chyba::Znacka,
            _ => Chyba::Obsah,
        };
        assert_eq!(k.prijmi(&s, None, &meno, poradie, txt(x, "obal")), Err(caka), "{}", txt(x, "id"));
    }
}

#[test]
fn vzory_postupnosti_a_tvaru() {
    let (v, s) = (vzory(), Skusobny::novy(0));
    let p = &v["postupnost"];
    let (k, meno) = (Kluce::z_tajomstva(&tajomstvo(p)), Meno::z_textu(txt(p, "meno")).unwrap());
    let mut posledny: Option<Posledny> = None;
    for x in pole(p, "kroky") {
        let r = k.prijmi(&s, posledny.as_ref(), &meno, Poradie::nove(x["poradie"].as_u64().unwrap()).unwrap(), txt(x, "obal"));
        let vysledok = match &r {
            Ok(Prijem::Novy(..)) => "novy",
            Ok(Prijem::Rovnaky) => "rovnaky",
            Ok(Prijem::Starsi) => "starsi",
            Err(Chyba::InyObal | Chyba::InyOdosielatel) => "odmietnut",
            Err(e) => panic!("{}: {e:?}", txt(x, "popis")),
        };
        assert_eq!(vysledok, txt(x, "vysledok"), "{}", txt(x, "popis"));
        if let Ok(Prijem::Novy(_, p)) = r {
            posledny = Some(p);
        }
    }
    for m in pole(&v["sluzba"], "meno_prijat") {
        assert_eq!(Meno::z_textu(m.as_str().unwrap()).unwrap().text(), m.as_str().unwrap());
    }
    for m in pole(&v["sluzba"], "meno_odmietnut") {
        assert_eq!(Meno::z_textu(m.as_str().unwrap()), None, "{m}");
    }
    let (m, p) = (Meno::nove([2; 16]), Poradie::nove(1).unwrap());
    let strop = "x".repeat(NAJVIAC_OBSAH);
    assert!(k.zasifruj(&s, &m, p, &strop).unwrap().len() <= NAJVIAC_ZNAKOV);
    assert_eq!(k.zasifruj(&s, &m, p, &(strop + "x")), Err(Chyba::Velky));
    assert_eq!(k.otvor(&s, &m, p, &"A".repeat(NAJVIAC_ZNAKOV + 1)), Err(Chyba::Velky));
    assert!(Poradie::nove(0).is_none() && Poradie::nove(Poradie::NAJVIAC + 1).is_none());
}

/* ---------- skúšobná služba ---------- */

/// Najviac záznamov na strane; skutočná služba 50, tu málo, aby sa skúšalo stránkovanie.
const STRANA: usize = 3;
const KOD: &str = "spravny";

#[derive(Debug, Clone, Default)]
struct Domacnost {
    cislo: u64,
    zaznamy: BTreeMap<String, (u64, String, u64)>,
    zmazane: BTreeMap<String, u64>,
    /// po toto číslo zmeny si server zmazané mená už nepamätá
    zabudnute: u64,
}

#[derive(Debug, Default)]
struct Server {
    pristup: String,
    d: Option<Domacnost>,
    zrusena: bool,
    zapisov: usize,
    /// metóda a cesta každého volania
    volania: Vec<String>,
    /// ďalšia odpoveď namiesto spracovania
    dalej: Option<Odpoved>,
    /// tú istú odpoveď dostane každý zápis, kým je tu
    na_zapis: Option<Odpoved>,
    na_zapis_raz: Option<Odpoved>,
    /// spracuje, ale odpoveď sa stratí
    strat_odpoved: bool,
    bez_siete: bool,
}

fn odpoved(stav: u16, telo: impl Into<String>) -> Odpoved {
    Odpoved { stav, pockaj_s: None, telo: telo.into() }
}

impl Server {
    fn novy() -> Self {
        Self { pristup: kluce().pristup(), d: Some(Domacnost::default()), ..Self::default() }
    }

    fn spracuj(&mut self, v: &Volanie<'_>) -> Odpoved {
        let hlavicka = |k: &str| v.hlavicka.as_ref().filter(|h| h.0 == k).map(|h| h.1.as_str());
        if (v.metoda, v.cesta.as_str()) == ("POST", "/domacnost") {
            return match (hlavicka("Zakladaci-Secret"), &self.d) {
                (Some(KOD), None) => {
                    (self.pristup, self.d) = (v.pristup.clone(), Some(Domacnost::default()));
                    odpoved(201, "{\"cislo\":0}")
                }
                (Some(KOD), Some(_)) if v.pristup == self.pristup => odpoved(409, "{\"chyba\":\"uz_existuje\"}"),
                (Some(KOD), Some(_)) => odpoved(507, "{\"chyba\":\"plno\"}"),
                _ => odpoved(404, "{\"chyba\":\"nenajdene\"}"),
            };
        }
        let Some(d) = self.d.as_mut().filter(|_| v.pristup == self.pristup) else { return odpoved(404, "") };
        if self.zrusena {
            return odpoved(410, "");
        }
        match (v.metoda, v.cesta.strip_prefix("/zaznam/")) {
            ("PUT", Some(m)) => {
                let poradie: u64 = hlavicka("Poradie").unwrap().parse().unwrap();
                let obal = v.telo.unwrap();
                assert!(obal.len() <= 131_072 && m.len() == 22 && poradie > 0);
                match d.zaznamy.get(m) {
                    Some((p, o, c)) if *p == poradie && o == obal => odpoved(200, format!("{{\"cislo\":{c}}}")),
                    Some((p, ..)) if *p >= poradie => odpoved(409, format!("{{\"chyba\":\"stare_poradie\",\"poradie\":{p}}}")),
                    _ => {
                        self.zapisov += 1;
                        d.cislo += 1;
                        d.zmazane.remove(m);
                        d.zaznamy.insert(m.to_owned(), (poradie, obal.to_owned(), d.cislo));
                        odpoved(200, format!("{{\"cislo\":{}}}", d.cislo))
                    }
                }
            }
            ("DELETE", Some(m)) => {
                if d.zaznamy.remove(m).is_some() {
                    d.cislo += 1;
                    d.zmazane.insert(m.to_owned(), d.cislo);
                }
                odpoved(200, "{\"vysledok\":\"zmazany\"}")
            }
            ("DELETE", None) => {
                self.zrusena = true;
                odpoved(200, "{\"vysledok\":\"zrusena\"}")
            }
            ("GET", None) => {
                let od = v.cesta.strip_prefix("/zmeny?od=").unwrap();
                let (od, vsetko) = od.strip_suffix("&vsetko=1").map_or((od, false), |o| (o, true));
                let od: u64 = od.parse().unwrap();
                assert!(vsetko || od > 0, "čítanie od začiatku má vsetko=1");
                if od > d.cislo || !vsetko && od < d.zabudnute {
                    return odpoved(200, r#"{"zaznamy":[],"zmazane":[],"cislo":0,"dalsie":true,"nacitaj_vsetko":true}"#);
                }
                let zive = d.zaznamy.iter().map(|(m, (p, o, c))| (*c, json!({ "meno": m, "poradie": p, "cislo": c, "obal": o })));
                let mut zmeny: Vec<_> = zive.chain(d.zmazane.iter().map(|(m, c)| (*c, json!({ "meno": m, "cislo": c })))).filter(|z| z.0 > od).collect();
                zmeny.sort_by_key(|z| z.0);
                let dalsie = zmeny.len() > STRANA;
                zmeny.truncate(STRANA);
                let cislo = if dalsie { zmeny.last().unwrap().0 } else { d.cislo };
                let (zaznamy, zmazane): (Vec<_>, Vec<_>) = zmeny.into_iter().map(|z| z.1).partition(|z| z.get("obal").is_some());
                odpoved(200, json!({ "zaznamy": zaznamy, "zmazane": zmazane, "cislo": cislo, "dalsie": dalsie, "nacitaj_vsetko": false }).to_string())
            }
            _ => panic!("neznáme volanie {v:?}"),
        }
    }
}

impl Sluzba for Server {
    fn volaj(&mut self, v: &Volanie<'_>) -> Option<Odpoved> {
        self.volania.push(format!("{} {}", v.metoda, v.cesta));
        if self.bez_siete {
            return None;
        }
        if let Some(o) = self.dalej.take().or_else(|| if v.metoda == "PUT" { self.na_zapis_raz.take().or_else(|| self.na_zapis.clone()) } else { None }) {
            return Some(o);
        }
        let o = self.spracuj(v);
        (!std::mem::take(&mut self.strat_odpoved)).then_some(o)
    }
}

/* ---------- klient ---------- */

fn kluce() -> Kluce {
    Kluce::z_tajomstva(&Tajomstvo::nove([5; 16]))
}

struct Pc {
    teraz: i64,
    ulozeny: String,
}
impl Okolie for Pc {
    fn teraz(&self) -> i64 {
        self.teraz
    }
    fn uloz(&mut self, s: &Stav) {
        self.ulozeny = s.zapis();
        assert!(!self.ulozeny.contains("\"cele\":null") || Stav::citaj(&self.ulozeny).as_ref() == Some(s), "stav sa prečíta presne taký");
    }
}

/// Program znova spustený s uloženým stavom. Náhoda pokračuje, aby sa mená ani nonce neopakovali.
fn novy(kto: &str, stav: Stav) -> Klient {
    static SYSTEM: std::sync::LazyLock<Arc<Skusobny>> = std::sync::LazyLock::new(|| Arc::new(Skusobny::novy(1)));
    Klient::novy(kluce(), SYSTEM.clone(), kto, stav)
}
fn znova(i: u64, ulozeny: &str) -> Klient {
    novy(&format!("p{i}"), Stav::citaj(ulozeny).unwrap_or_default())
}
/// Náš novší obsah; program si ho hneď prevezme.
fn vezmi_novsie(k: &mut Klient) -> Vec<String> {
    let v: Vec<_> = k.novsie().map(|(m, t)| (m.to_owned(), t.to_owned())).collect();
    v.into_iter().map(|(m, t)| { k.spojene(&m); t }).collect()
}
fn program(i: u64) -> (Klient, Pc) {
    (znova(i, ""), Pc { teraz: 1_798_500_000, ulozeny: String::new() })
}
fn obsah(kto: u64, nazov: &str, n: u64) -> String {
    format!(r#"{{"format":"skuska","verzia":1,"zariadenie":"p{kto}","z":"{nazov}","n":{n}}}"#)
}
fn cudzie(k: &Klient) -> Vec<String> {
    let mut v: Vec<String> = k.cudzie().map(str::to_owned).collect();
    v.sort();
    v
}

#[test]
fn dva_programy_si_vymenia_zaznamy() {
    let mut s = Server::default();
    let ((mut a, mut oa), (mut b, mut ob)) = (program(1), program(2));
    assert_eq!(a.zaloz(&mut s, "zly"), Zalozenie::ZlyKod);
    assert_eq!(a.zaloz(&mut s, "medzera v kode"), Zalozenie::ZlyKod);
    assert_eq!(a.zaloz(&mut s, " spravny\n"), Zalozenie::Hotovo);
    assert_eq!(a.zaloz(&mut s, KOD), Zalozenie::Hotovo, "stratená odpoveď pri zakladaní");
    for i in 0..8 {
        a.nastav(&format!("davka-{i}"), &obsah(1, "x", i), 300).unwrap();
    }
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    assert_eq!(b.kolo(&mut s, &mut ob, false), Kolo::Hotovo);
    assert!(a.odoslane() && b.cudzie().count() == 8 && a.cudzie().count() == 0, "všetky strany, svoje nie sú cudzie");

    // rovnaký obsah nič nezapíše, zmena až po odstupe, pri zatváraní hneď
    let z = s.zapisov;
    a.kolo(&mut s, &mut oa, false);
    a.nastav("davka-0", &obsah(1, "x", 100), 300).unwrap();
    oa.teraz += 299;
    a.kolo(&mut s, &mut oa, false);
    assert_eq!((s.zapisov, a.odoslane()), (z, false));
    oa.teraz += 1;
    a.kolo(&mut s, &mut oa, false);
    a.nastav("davka-0", &obsah(1, "x", 101), 300).unwrap();
    a.kolo(&mut s, &mut oa, true);
    assert_eq!((s.zapisov, a.odoslane()), (z + 2, true));
    b.kolo(&mut s, &mut ob, false);
    assert!(cudzie(&b).contains(&obsah(1, "x", 101)) && b.cudzie().count() == 8);

    // zmazaný záznam: b ho prevezme raz, meno sa znova nepoužije
    a.zmaz("davka-0");
    a.kolo(&mut s, &mut oa, false);
    b.kolo(&mut s, &mut ob, false);
    let z: Vec<_> = b.zmiznute().map(|(m, o)| (m.to_owned(), o.to_owned())).collect();
    assert_eq!((z.len(), z[0].1.as_str(), b.cudzie().count()), (1, obsah(1, "x", 101).as_str(), 7));
    b.prevzate(&z[0].0);
    assert_eq!(b.zmiznute().count(), 0);
    a.nastav("davka-0", &obsah(1, "x", 5), 300).unwrap();
    a.kolo(&mut s, &mut oa, false);
    assert!(!s.d.as_ref().unwrap().zaznamy.contains_key(&z[0].0));
}

#[test]
fn vypadky_a_chyby_sluzby() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 1), 0).unwrap();
    // odstup sa predlžuje najviac na 30 minút
    s.bez_siete = true;
    for min in [1, 2, 4, 8, 16, 30, 30] {
        assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(oa.teraz + min * 60));
        let volani = s.volania.len();
        assert!(matches!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(_)) && s.volania.len() == volani, "počas čakania sa nevolá");
        oa.teraz += min * 60;
    }
    s.bez_siete = false;
    // 429 čaká presne podľa služby, bez údaja ako pri poruche
    s.dalej = Some(Odpoved { stav: 429, pockaj_s: Some(7200), telo: String::new() });
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(oa.teraz + 7200));
    oa.teraz += 7200;
    s.dalej = Some(odpoved(429, "error code: 1027"));
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(oa.teraz + 1800));
    oa.teraz += 1800;
    // pokazená odpoveď je porucha, nič sa z nej nepoužije
    for zle in ["", "[]", r#"{"cislo":-1}"#, r#"{"cislo":5,"zaznamy":[{"meno":"x"}]}"#, r#"{"cislo":0,"dalsie":true}"#] {
        s.dalej = Some(odpoved(200, zle));
        assert!(matches!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(_)), "{zle}");
        oa.teraz += 1800;
    }
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);

    // stratená odpoveď na zápis: po novom spustení odíde ten istý obal, na serveri je jeden zápis
    a.nastav("x", &obsah(1, "x", 2), 0).unwrap();
    struct StratPut<'a>(&'a mut Server);
    impl Sluzba for StratPut<'_> {
        fn volaj(&mut self, v: &Volanie<'_>) -> Option<Odpoved> {
            self.0.strat_odpoved = v.metoda == "PUT";
            self.0.volaj(v)
        }
    }
    let z = s.zapisov;
    assert!(matches!(a.kolo(&mut StratPut(&mut s), &mut oa, false), Kolo::Cakaj(_)));
    let mut a = znova(1, &oa.ulozeny);
    oa.teraz += 60;
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    assert_eq!((s.zapisov, a.odoslane()), (z + 1, true));

    // krátky súbeh sa zopakuje hneď tým istým volaním, najviac trikrát
    a.nastav("x", &obsah(1, "x", 3), 0).unwrap();
    s.na_zapis = Some(Odpoved { stav: 503, pockaj_s: Some(1), telo: String::new() });
    let volani = s.volania.len();
    assert!(matches!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(_)));
    assert_eq!(s.volania.len() - volani, 1 + 4);
    oa.teraz += 60;

    // odmietnutý obsah sa neopakuje, kým sa nezmení
    s.na_zapis = Some(odpoved(413, ""));
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    s.na_zapis = None;
    let volani = s.volania.len();
    a.kolo(&mut s, &mut oa, false);
    assert_eq!((s.volania.len(), a.odoslane()), (volani + 1, false), "iba čítanie");

    // plná domácnosť: iba sa číta, kým sa na serveri niečo nezmaže
    a.nastav("x", &obsah(1, "x", 4), 0).unwrap();
    s.na_zapis = Some(odpoved(507, ""));
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Plna);
    s.na_zapis = None;
    oa.teraz += 3600;
    assert_eq!(a.kolo(&mut s, &mut oa, true), Kolo::Plna, "ani pri zatváraní");
    let (mut c, mut oc) = program(3);
    c.nastav("y", &obsah(3, "y", 1), 0).unwrap();
    c.kolo(&mut s, &mut oc, false);
    c.zmaz("y");
    c.kolo(&mut s, &mut oc, false);
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    assert!(a.odoslane());

    // neznáma a zrušená domácnosť prenos zastaví, údaje ostanú
    s.dalej = Some(odpoved(404, ""));
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Zastavene(Zastavene::Neznama));
    let volani = s.volania.len();
    oa.teraz += 86_000;
    a.kolo(&mut s, &mut oa, false);
    assert_eq!((s.volania.len(), a.stoji(oa.teraz)), (volani, true));
    // 404 mohla byť aj prechodná chyba: raz za deň sa overí samo, človek môže hneď
    oa.teraz += 400;
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    s.dalej = Some(odpoved(404, ""));
    a.kolo(&mut s, &mut oa, false);
    a.skus_znova();
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    let (mut b, mut ob) = program(2);
    b.kolo(&mut s, &mut ob, false);
    assert_eq!((a.zrus_domacnost(&mut s), a.zastavene()), (Zrusenie::Hotovo, Some(Zastavene::Zrusena)));
    assert_eq!(b.kolo(&mut s, &mut ob, false), Kolo::Zastavene(Zastavene::Zrusena));
    assert_eq!(cudzie(&b), [obsah(1, "x", 4)]);
}

#[test]
fn znak_testu_ide_prvy_a_ostatne_nan_cakaju() {
    let (mut s, (mut a, mut oa)) = (Server::novy(), program(1));
    for nazov in ["moje-stanice", "odporucania-tyzden", klient::ZNAK_TESTU, "tituly-"] {
        a.nastav(nazov, &obsah(1, nazov, 1), 0).unwrap();
    }
    let zapisov = |s: &Server| s.volania.iter().filter(|v| v.starts_with("PUT")).count();
    for (stav, kolo) in [(413, Kolo::Hotovo), (409, Kolo::Hotovo)] {
        s.na_zapis_raz = Some(odpoved(stav, "{}"));
        let pred = zapisov(&s);
        assert_eq!(a.kolo(&mut s, &mut oa, false), kolo);
        assert_eq!((zapisov(&s) - pred, s.d.as_ref().unwrap().zaznamy.len()), (1, 0), "{stav}: bez potvrdeného znaku nič iné");
        oa.teraz += 2 * 86_400;
    }
    a.kolo(&mut s, &mut oa, false);
    let zaznamy = &s.d.as_ref().unwrap().zaznamy;
    let prvy = zaznamy.iter().min_by_key(|(_, z)| z.2).unwrap().0.clone();
    assert_eq!(zaznamy.len(), 4);
    let (mut b, mut ob) = program(2);
    b.kolo(&mut s, &mut ob, false);
    s.d.as_mut().unwrap().zaznamy.retain(|m, _| *m == prvy);
    let (mut c, mut oc) = program(3);
    c.kolo(&mut s, &mut oc, false);
    assert!(cudzie(&b).len() == 4 && cudzie(&c) == [obsah(1, klient::ZNAK_TESTU, 1)]);
}

#[test]
fn pocitac_obnoveny_zo_zalohy_neprepise_novsie() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 1), 0).unwrap();
    a.kolo(&mut s, &mut oa, false);
    let zaloha = oa.ulozeny.clone();
    for n in 2..6 {
        a.nastav("x", &obsah(1, "x", n), 0).unwrap();
        a.kolo(&mut s, &mut oa, false);
    }
    let mut a = znova(1, &zaloha);
    a.nastav("x", &obsah(1, "x", 9), 0).unwrap();
    let z = s.zapisov;
    a.kolo(&mut s, &mut oa, false);
    a.kolo(&mut s, &mut oa, false);
    assert_eq!((s.zapisov, a.novsie().collect::<Vec<_>>()), (z, vec![("x", obsah(1, "x", 5).as_str())]), "najprv spojiť");
    a.spojene("x");
    a.kolo(&mut s, &mut oa, false);
    assert_eq!((s.zapisov, a.odoslane()), (z + 1, true));
}

/// Podvrhnuté a vrátené staré záznamy neprejdú ani od samotného servera.
#[test]
fn neveri_serveru() {
    let mut s = Server::novy();
    let ((mut a, mut oa), (mut b, mut ob)) = (program(1), program(2));
    a.nastav("x", &obsah(1, "x", 1), 0).unwrap();
    a.nastav("y", &obsah(1, "y", 2), 0).unwrap();
    a.kolo(&mut s, &mut oa, false);
    let stare = s.d.clone().unwrap();
    a.nastav("x", &obsah(1, "x", 7), 0).unwrap();
    a.kolo(&mut s, &mut oa, false);
    b.kolo(&mut s, &mut ob, false);
    // server vymení obaly medzi menami a zvýši im poradie
    let d = s.d.as_mut().unwrap();
    let vymenene: Vec<_> = d.zaznamy.keys().cloned().zip(d.zaznamy.values().rev().map(|z| z.1.clone())).collect();
    for (m, o) in vymenene {
        d.cislo += 1;
        d.zaznamy.insert(m, (1 << 40, o, d.cislo));
    }
    b.kolo(&mut s, &mut ob, false);
    assert_eq!(cudzie(&b), [obsah(1, "x", 7), obsah(1, "y", 2)]);
    // a potom vráti starý stav pod novými číslami zmien
    let d = s.d.as_mut().unwrap();
    for (m, z) in stare.zaznamy {
        d.cislo += 1;
        d.zaznamy.insert(m, (z.0, z.1, d.cislo));
    }
    b.kolo(&mut s, &mut ob, false);
    assert_eq!(cudzie(&b), [obsah(1, "x", 7), obsah(1, "y", 2)]);
}

/// Program po každom kole prevezme svoje osirelé záznamy, spojí novšie a povie, čo v záznamoch má byť. `len_tu` je
/// číslo, ktoré platí iba pre tento počítač. Vráti, či si dal nové označenie.
fn dorovnaj(kto: &mut String, k: &mut Klient, o: &mut Pc, ma: &mut BTreeMap<String, u64>, len_tu: Option<u64>) -> bool {
    let mut nove = vezmi_novsie(k);
    for (m, t) in k.zmiznute().map(|(m, t)| (m.to_owned(), t.to_owned())).collect::<Vec<_>>() {
        k.prevzate(&m);
        if t.contains(&format!("\"{kto}\"")) {
            nove.push(t);
        }
    }
    for t in nove {
        let v: Value = serde_json::from_str(&t).unwrap();
        let m = ma.entry(txt(&v, "z").to_owned()).or_default();
        *m = v["n"].as_u64().unwrap().max(*m);
    }
    ma.extend(len_tu.map(|n| ("tu".to_owned(), n)));
    let kopia = k.skopirovany();
    if kopia {
        static OZNACENI: AtomicU64 = AtomicU64::new(0);
        *kto = format!("n{}", OZNACENI.fetch_add(1, Ordering::Relaxed));
        *k = novy(kto, k.stav().clone());
        o.uloz(k.stav());
        assert!(!k.skopirovany());
        vezmi_novsie(k);
    }
    let navyse: Vec<String> = k.nase().filter(|n| !ma.contains_key(*n)).map(str::to_owned).collect();
    navyse.iter().for_each(|n| k.zmaz(n));
    for (nazov, c) in ma {
        k.nastav(nazov, &obsah_z(kto, nazov, *c), 60).unwrap();
    }
    kopia
}
fn obsah_z(kto: &str, nazov: &str, n: u64) -> String {
    format!(r#"{{"format":"skuska","verzia":1,"zariadenie":"{kto}","z":"{nazov}","n":{n}}}"#)
}
fn behov() -> u64 {
    std::env::var("VYMENA_BEHOV").ok().and_then(|b| b.parse().ok()).unwrap_or(15)
}
/// Každý vidí presne to, čo majú ostatní. Záznamy pod opusteným označením zmaže server až po 90 dňoch.
fn zhoda(beh: u64, kto: &[String], p: &[(Klient, Pc)], ma: &[BTreeMap<String, u64>], opustene: bool) {
    for (i, (k, _)) in p.iter().enumerate() {
        let mut caka: Vec<_> = (0..3).filter(|j| *j != i).flat_map(|j| ma[j].iter().map(move |(z, c)| obsah_z(&kto[j], z, *c))).collect();
        caka.sort();
        let mut vidi = cudzie(k);
        vidi.retain(|t| !opustene || kto.iter().any(|x| t.contains(&format!("\"{x}\""))));
        assert!(k.odoslane(), "beh {beh}, program {i}");
        assert_eq!(vidi, caka, "beh {beh}, program {i}");
    }
}

/// Tri programy, náhodné zmeny, výpadky, pády, upratovanie, plný server, obnova servera aj počítača zo zálohy
/// a hodiny, ktoré skáču. Bez obnovy počítača si nikto nikdy nezmení označenie.
#[test]
fn nahodne_vypadky_sa_vzdy_zosuladia() {
    let mut zmien = 0;
    for beh in 0..behov() {
        let (obnovy, skoky) = (beh % 3 == 0, beh % 3 == 2);
        let mut x = 0x1234_5678_9abc_def1 ^ (beh.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        let mut s = Server::novy();
        let mut zaloha = s.d.clone();
        let mut kto: Vec<String> = (0..3).map(|i| format!("p{i}")).collect();
        let mut p: Vec<_> = (0..3).map(program).collect();
        let mut ma: Vec<BTreeMap<String, u64>> = vec![BTreeMap::new(); 3];
        let mut zalohy: Vec<_> = (0..3).map(|i| (kto[i].clone(), String::new())).collect();
        let (mut obnov, mut obnov_servera, mut opustene) = ([0; 3], 0, false);
        for n in 1..=300 {
            let i = (dalsie(&mut x) % 3) as usize;
            let nazov = format!("z{}", dalsie(&mut x) % 5);
            let (k, o) = &mut p[i];
            o.teraz += (dalsie(&mut x) % 400) as i64;
            match dalsie(&mut x) % 240 {
                0..=59 => drop(ma[i].insert(nazov, n)),
                60..=69 => drop(ma[i].remove(&nazov)),
                70..=77 => *k = novy(&kto[i], Stav::citaj(&o.ulozeny).unwrap_or_default()),
                78 => zalohy[i] = (kto[i].clone(), o.ulozeny.clone()),
                79 if obnovy => {
                    kto[i].clone_from(&zalohy[i].0);
                    *k = novy(&kto[i], Stav::citaj(&zalohy[i].1).unwrap_or_default());
                    obnov[i] += 1;
                }
                80..=81 => zaloha = s.d.clone(),
                82 => (s.d, obnov_servera) = (zaloha.clone(), obnov_servera + 1),
                83..=84 => {
                    let d = s.d.as_mut().unwrap();
                    (d.zabudnute, d.zmazane) = (d.cislo, BTreeMap::new());
                }
                200..=205 if skoky => o.teraz += 86_400 * (1 + (dalsie(&mut x) % 45) as i64),
                206..=209 if skoky => o.teraz -= 3_600 * (1 + (dalsie(&mut x) % 100) as i64),
                // server upratal: záznam zmizne ako po 90 dňoch
                210..=219 => {
                    let d = s.d.as_mut().unwrap();
                    let kde = (dalsie(&mut x) % 50) as usize;
                    if let Some(m) = d.zaznamy.keys().nth(kde).cloned() {
                        d.zaznamy.remove(&m);
                        d.cislo += 1;
                        d.zmazane.insert(m, d.cislo);
                    }
                }
                v => {
                    s.na_zapis_raz = match v {
                        220..=224 => Some(odpoved(507, "")),
                        225..=229 => Some(Odpoved { stav: 429, pockaj_s: Some(900), telo: String::new() }),
                        _ => None,
                    };
                    (s.strat_odpoved, s.bez_siete, s.dalej) = (v % 10 == 1, v % 10 == 2, (v % 10 == 3).then(|| odpoved(503, "")));
                    k.kolo(&mut s, o, v % 10 == 4);
                    (s.strat_odpoved, s.bez_siete, s.dalej, s.na_zapis_raz) = (false, false, None, None);
                }
            }
            if dorovnaj(&mut kto[i], k, o, &mut ma[i], None) {
                assert!(obnov[i] > 0 && obnov[i] + obnov_servera > 1, "beh {beh}, program {i}: nie je kópia");
                (zmien, opustene) = (zmien + 1, true);
            }
        }
        for _ in 0..14 {
            for (i, (k, o)) in p.iter_mut().enumerate() {
                o.teraz += 43_200;
                k.kolo(&mut s, o, true);
                opustene |= dorovnaj(&mut kto[i], k, o, &mut ma[i], None);
            }
        }
        zhoda(beh, &kto, &p, &ma, opustene);
        if !opustene {
            assert_eq!(s.d.unwrap().zaznamy.len(), ma.iter().map(BTreeMap::len).sum::<usize>(), "beh {beh}: na serveri nič navyše");
        }
    }
    println!("nové označenie po viacerých obnovách: {zmien}");
}

/// Skopírovaný disk: druhý a tretí počítač majú od štvrtiny ten istý stav aj označenie a oba sa používajú ďalej.
/// Práve jeden dostane nové označenie a potom si už nič neprepisujú.
#[test]
fn skopirovany_disk_sa_rozdeli() {
    for beh in 0..behov() {
        let mut x = 0x0fed_cba9_8765_4321 ^ (beh.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        let mut s = Server::novy();
        let mut kto: Vec<String> = ["p0", "p1", "p1"].map(str::to_owned).into();
        let mut p: Vec<_> = [0, 1, 1].into_iter().map(program).collect();
        let mut ma: Vec<BTreeMap<String, u64>> = vec![BTreeMap::new(); 3];
        let mut zmien = [0; 3];
        for krok in 0..400 {
            if krok == 100 {
                p[2].1.teraz = p[1].1.teraz;
                // Niekedy sa disk skopíroval ešte pred zapnutím prenosu: spoločné je iba označenie.
                if !beh.is_multiple_of(3) {
                    p[2].0 = znova(1, &p[1].1.ulozeny);
                    ma[2] = ma[1].clone();
                }
            }
            let i = (dalsie(&mut x) % if krok < 100 { 2 } else { 3 }) as usize;
            let nazov = format!("z{}", dalsie(&mut x) % 5);
            let (k, o) = &mut p[i];
            o.teraz += (dalsie(&mut x) % 2_000) as i64;
            match dalsie(&mut x) % 100 {
                0..=19 => drop(ma[i].insert(nazov, 10 + krok)),
                20..=24 => drop(ma[i].remove(&nazov)),
                25..=29 => {
                    o.uloz(k.stav());
                    *k = novy(&kto[i], Stav::citaj(&o.ulozeny).unwrap());
                }
                v => {
                    (s.strat_odpoved, s.bez_siete, s.dalej) = (v % 20 == 1, v % 20 == 2, (v % 20 == 3).then(|| odpoved(503, "")));
                    k.kolo(&mut s, o, false);
                    (s.strat_odpoved, s.bez_siete, s.dalej) = (false, false, None);
                }
            }
            zmien[i] += usize::from(dorovnaj(&mut kto[i], k, o, &mut ma[i], Some(i as u64)));
        }
        for _ in 0..12 {
            for (i, (k, o)) in p.iter_mut().enumerate() {
                o.teraz += 43_200;
                k.kolo(&mut s, o, true);
                zmien[i] += usize::from(dorovnaj(&mut kto[i], k, o, &mut ma[i], Some(i as u64)));
            }
        }
        assert!(zmien[0] == 0 && zmien[1] < 2 && zmien[2] < 2 && zmien[1] + zmien[2] > 0, "beh {beh}: zmeny {zmien:?}");
        assert_ne!(kto[1], kto[2]);
        zhoda(beh, &kto, &p, &ma, true);
    }
}

/* ---------- nálezy nezávislej kontroly z 28. 12. 2026 ---------- */

/// Server raz pošle pod naším menom nečitateľný obal s najvyšším poradím. Neoverenému číslu sa neverí.
#[test]
fn neoverene_poradie_nezablokuje_zaznam() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 1), 0).unwrap();
    a.kolo(&mut s, &mut oa, false);
    let (meno, cislo) = s.d.as_ref().map(|d| (d.zaznamy.keys().next().unwrap().clone(), d.cislo)).unwrap();
    s.dalej = Some(odpoved(200, json!({ "cislo": cislo, "zaznamy": [{ "meno": meno, "poradie": Poradie::NAJVIAC, "cislo": cislo, "obal": "T1Yx" }] }).to_string()));
    oa.teraz += 600;
    a.kolo(&mut s, &mut oa, false);
    for den in 0..200 {
        oa.teraz += 86_400;
        a.nastav("x", &obsah(1, "x", 100 + den), 0).unwrap();
        a.kolo(&mut s, &mut oa, true);
        if den == 100 {
            a = znova(1, &oa.ulozeny);
        }
    }
    assert!(a.odoslane() && s.d.as_ref().unwrap().zaznamy.len() == 1, "záznam pod starým menom je zmazaný");
    let (mut b, mut ob) = program(2);
    ob.teraz = oa.teraz;
    b.kolo(&mut s, &mut ob, false);
    assert_eq!(cudzie(&b), [obsah(1, "x", 299)]);
}

/// 404 pri mazaní všetkého znamená iba, že server tento prístup nepozná.
#[test]
fn zmazanie_vsetkeho_pri_404_nie_je_uspech() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 1), 0).unwrap();
    a.kolo(&mut s, &mut oa, false);
    s.dalej = Some(odpoved(404, ""));
    assert_eq!((a.zrus_domacnost(&mut s), a.zastavene()), (Zrusenie::Neznama, Some(Zastavene::Neznama)));
    assert!(!s.zrusena && s.d.as_ref().unwrap().zaznamy.len() == 1);
    assert_eq!((a.zrus_domacnost(&mut s), a.zastavene()), (Zrusenie::Hotovo, Some(Zastavene::Zrusena)));
}

/// Program príde o označenie aj údaje, uložený stav prenosu ostane: obsah sa mu vráti a zo servera zmizne, až keď
/// si ho prevzal.
#[test]
fn stratene_oznacenie_nezahodi_vlastny_obsah() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 7), 0).unwrap();
    a.kolo(&mut s, &mut oa, false);
    let mut a = novy("nove", Stav::citaj(&oa.ulozeny).unwrap());
    a.kolo(&mut s, &mut oa, true);
    assert_eq!(s.d.as_ref().unwrap().zaznamy.len(), 1, "kým si ho program neprevezme, nič sa nemaže");
    let mut a = novy("nove", Stav::citaj(&oa.ulozeny).unwrap());
    assert_eq!(vezmi_novsie(&mut a), [obsah(1, "x", 7)], "ani nové spustenie ho nestratí");
    assert!(vezmi_novsie(&mut a).is_empty());
    a.nastav("x", &obsah_z("nove", "x", 7), 0).unwrap();
    a.kolo(&mut s, &mut oa, true);
    let (mut b, mut ob) = program(2);
    b.kolo(&mut s, &mut ob, false);
    assert_eq!(cudzie(&b), [obsah_z("nove", "x", 7)]);
}

/// Vymyslené mená zo servera sa nepamätajú, ani keď ich pošle dva milióny.
#[test]
fn vymyslene_mena_sa_nepamataju() {
    struct Zly(u64);
    impl Sluzba for Zly {
        fn volaj(&mut self, _: &Volanie<'_>) -> Option<Odpoved> {
            self.0 += 1;
            let meno = |i: u64| Meno::nove((u128::from(self.0) << 64 | u128::from(i)).to_be_bytes()).text();
            let z: Vec<_> = (0..200).map(|i| json!({ "meno": meno(i), "poradie": 1, "cislo": self.0, "obal": "" })).collect();
            Some(odpoved(200, json!({ "cislo": self.0, "dalsie": true, "zaznamy": z }).to_string()))
        }
    }
    let (mut s, (mut a, mut oa)) = (Zly(0), program(1));
    assert!(matches!(a.kolo(&mut s, &mut oa, false), Kolo::Cakaj(_)));
    assert_eq!(s.0, 1000, "jedno kolo má najviac tisíc strán");
    assert!(a.stav().zapis().len() < 1000);
}

/// Odmietnutý záznam sa skúša znova raz za deň a program o ňom vie.
#[test]
fn odmietnuty_zaznam_sa_skusa_raz_za_den() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 2), 0).unwrap();
    s.na_zapis = Some(odpoved(413, ""));
    assert_eq!(a.kolo(&mut s, &mut oa, false), Kolo::Hotovo);
    assert!(!a.odoslane() && a.odmietnute() && !a.treba_zapisat(oa.teraz, true), "pri zatváraní sa naň nečaká");
    s.na_zapis = None;
    oa.teraz += 3600;
    a.kolo(&mut s, &mut oa, true);
    assert_eq!(s.zapisov, 0);
    oa.teraz += 86_400;
    a.kolo(&mut s, &mut oa, true);
    assert_eq!((s.zapisov, a.odoslane(), a.odmietnute()), (1, true, false));
}

/// Potvrdenie s hodinami o 80 dní vpredu neodloží obnovovanie nezmeneného záznamu.
#[test]
fn hodiny_vpredu_neodlozia_obnovenie_zaznamu() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    a.nastav("x", &obsah(1, "x", 1), 0).unwrap();
    oa.teraz += 80 * 86_400;
    a.kolo(&mut s, &mut oa, false);
    oa.teraz -= 80 * 86_400;
    let zapisov = s.zapisov;
    for _ in 0..95 {
        oa.teraz += 86_400;
        a.kolo(&mut s, &mut oa, false);
    }
    assert!((4..=6).contains(&(s.zapisov - zapisov)), "{}", s.zapisov - zapisov);
}

/// Výpadok prúdu: na server už odišlo novšie, než si program pamätá. Najprv sa mu to vráti, až potom sa píše.
#[test]
fn odoslane_sa_po_novom_spusteni_vrati() {
    let mut s = Server::novy();
    let (mut a, mut oa) = program(1);
    for (nazov, n) in [("tituly-0", 5), ("tituly-1", 6), ("stanice", 7), ("navrhy", 8)] {
        a.nastav(nazov, &obsah(1, nazov, n), 0).unwrap();
    }
    a.kolo(&mut s, &mut oa, false);
    let mut a = znova(1, &oa.ulozeny);
    let (stary, stanice) = (obsah(1, "tituly-0", 4), obsah(1, "stanice", 7));
    let teraz = BTreeMap::from([("tituly-0", stary.as_str()), ("stanice", stanice.as_str())]);
    a.vrat_vlastne(&["tituly-".to_owned(), "stanice".to_owned()], &teraz);
    a.nastav("tituly-0", &stary, 0).unwrap();
    a.zmaz("tituly-1");
    let z = s.zapisov;
    a.kolo(&mut s, &mut oa, true);
    assert_eq!((s.zapisov, s.d.as_ref().unwrap().zaznamy.len()), (z, 4), "kým sa nespojí, nič sa neprepíše ani nezmaže");
    let mut v = vezmi_novsie(&mut a);
    v.sort();
    assert_eq!(v, [obsah(1, "tituly-0", 5), obsah(1, "tituly-1", 6)], "iba to, čo sa líši; návrhy nie");
    a.nastav("tituly-0", &obsah(1, "tituly-0", 6), 0).unwrap();
    a.kolo(&mut s, &mut oa, true);
    assert_eq!((s.zapisov, s.d.as_ref().unwrap().zaznamy.len(), a.odoslane()), (z + 1, 3, true));
}

/// Prístup ani zakladací kód sa nevypíšu.
#[test]
fn volanie_sa_vypise_bez_tajomstva() {
    let v = Volanie { metoda: "POST", cesta: "/domacnost".to_owned(), pristup: "tajne1".to_owned(), hlavicka: Some(("Zakladaci-Secret", "tajne2".to_owned())), telo: None };
    assert_eq!(format!("{v:?}"), "Volanie(POST /domacnost)");
}

/* ---------- celý prenos ---------- */

/// Skúšobná služba za sieťou programu.
pub struct SietSluzby(Mutex<Server>);
impl Siet for SietSluzby {
    fn opytaj(&self, _: &Otazka<'_>) -> Result<Zo, ChybaSiete> {
        Err(ChybaSiete::Privelka)
    }
    fn posli(&self, _: &Otazka<'_>, _: &[u8]) -> Result<Zo, ChybaSiete> {
        Err(ChybaSiete::Privelka)
    }
    fn volaj(&self, metoda: &str, o: &Otazka<'_>, telo: &[u8]) -> Result<Zo, ChybaSiete> {
        assert!(o.server == "vymena.example.invalid" && !o.presmerovanie);
        let h = |k: &str| o.hlavicky.iter().find(|h| h.0 == k).map(|h| h.1.to_owned());
        let hlavicka = ["Poradie", "Zakladaci-Secret"].into_iter().find_map(|k| Some((k, h(k)?)));
        let metoda = ["GET", "PUT", "POST", "DELETE"].into_iter().find(|m| *m == metoda).unwrap();
        let v = Volanie { metoda, cesta: o.cesta.to_owned(), pristup: h("Authorization").unwrap()["Bearer ".len()..].to_owned(), hlavicka, telo: (!telo.is_empty()).then(|| str::from_utf8(telo).unwrap()) };
        let o = Sluzba::volaj(&mut *zamkni(&self.0), &v).ok_or(ChybaSiete::Zastavene)?;
        Ok(Zo { stav: o.stav, telo: o.telo.into_bytes(), etag: None, cakaj: o.pockaj_s.map(|s| Duration::from_secs(s as u64)) })
    }
    fn stiahni(&self, _: &str, _: &str, _: u64, _: &mut dyn std::io::Write, _: &dyn Fn() -> bool) -> Result<(), ChybaSiete> {
        Err(ChybaSiete::Privelka)
    }
    fn stiahni_vlastne(&self, _: &Adresa, _: Option<&str>, _: u64, _: &mut dyn std::io::Write) -> Result<Zo, ChybaSiete> {
        Err(ChybaSiete::Privelka)
    }
}

const ADRESA: &str = "https://vymena.example.invalid";

struct Pocitace {
    siet: Arc<dyn Siet>,
    hodiny: Hodiny,
}
impl Pocitace {
    fn novy(&self, n: u64) -> (Priecinok, Arc<Skusobny>, Vymena) {
        let (d, t) = (priecinok(), Arc::new(Skusobny::novy(n)));
        let v = self.znova(&d, &t);
        (d, t, v)
    }
    fn znova(&self, d: &Priecinok, t: &Arc<Skusobny>) -> Vymena {
        Vymena::nova(&d.0, self.siet.clone(), t.clone(), self.hodiny.clone())
    }
}

fn b(v: Value) -> Vec<u8> {
    v.to_string().into_bytes()
}
fn text(z: &str, n: u64) -> String {
    format!(r#"{{"format":"skuska","verzia":1,"zariadenie":"{z}","n":{n}}}"#)
}
fn kolo(v: &Vymena, z: &str, n: Option<u64>, kedy: &str) -> Value {
    let zaznamy: Vec<_> = n.map(|n| json!({ "nazov": "tituly-", "obsah": text(z, n), "odstup": 300 })).into_iter().collect();
    v.kolo(&b(json!({ "zariadenie": z, "zaznamy": zaznamy, "kedy": kedy }))).unwrap()
}

/// Od zapnutia po zrušenie; rovnako sa správa skúšobná aj skutočná služba.
fn cely_prenos(p: &Pocitace, posun: &dyn Fn(u64), adresa: &str, kod: &str) {
    const A: &str = "aaaaaaa1";
    const B: &str = "bbbbbbb2";
    let ((da, ta, va), (_db, _tb, vb)) = (p.novy(1), p.novy(2));
    assert_eq!(va.stav(), json!({ "stav": "vypnuta" }));
    assert_eq!(kolo(&va, A, Some(1), "hned")["stav"], "vypnuta", "bez zapnutia sa nikam nevolá");
    assert_eq!(ta.pohladov.load(Ordering::Relaxed), 0, "do Správcu poverení sa program sám nepozerá");
    assert!(!va.iny_program() && ta.pohladov.load(Ordering::Relaxed) == 1);
    let zaloz = |v: &Vymena, z: &str, a: &str, k: &str| v.zaloz(&b(json!({ "zariadenie": z, "adresa": a, "kod": k })));
    for (a, k) in [("http://vymena.example.invalid", kod), ("https://a.example.invalid/x", kod), ("", kod), (adresa, "zly"), (adresa, "")] {
        assert!(zaloz(&va, A, a, k).is_err(), "{a} {k}");
    }
    assert!(!da.0.join("vymena.tajne").exists() && va.pozvanka().is_none());
    assert_eq!(zaloz(&va, A, adresa, kod).unwrap()["stav"], "pripaja");
    assert!(zaloz(&va, A, adresa, kod).is_err(), "už je zapnutý");
    let v = kolo(&va, A, Some(1), "");
    assert_eq!((&v["stav"], &v["prebehlo"], &v["odoslane"]), (&"hotova".into(), &true.into(), &true.into()));
    // kód nie je v ničom, čo dostane stránka alebo priečinok programu
    let pozvanka = va.pozvanka().unwrap();
    let samotny = pozvanka.split(' ').nth(1).unwrap().to_owned();
    assert!(!v.to_string().contains(&samotny) && !va.stav().to_string().contains(&samotny));
    for s in fs::read_dir(&da.0).unwrap().flatten() {
        assert!(!String::from_utf8_lossy(&fs::read(s.path()).unwrap()).contains(&samotny), "{:?}", s.path());
    }

    // druhý počítač
    let pripoj = |v: &Vymena, z: &str, k: &str| v.pripoj(&b(json!({ "zariadenie": z, "kod": k })));
    assert!(pripoj(&vb, B, "").is_err() && pripoj(&vb, B, &pozvanka.replace("https", "http")).is_err());
    let cudzi = Pripojenie { server: Pripojenie::server(adresa).unwrap(), tajomstvo: Tajomstvo::nove([9; 16]) }.text();
    assert_eq!(pripoj(&vb, B, &cudzi).unwrap_err(), "Služba tento kód nepozná. Skontroluj pozvánku.");
    assert_eq!(pripoj(&vb, B, &pozvanka).unwrap()["stav"], "hotova");
    let v = kolo(&vb, B, Some(10), "");
    assert_eq!(v["udaje"]["cudzie"], json!([text(A, 1)]));

    // bez zmeny sa údaje znova neposielajú a služba sa nepýta skôr než o päť minút
    let znacka = v["znacka"].as_str().unwrap();
    let v = vb.kolo(&b(json!({ "zariadenie": B, "zaznamy": [{ "nazov": "tituly-", "obsah": text(B, 10), "odstup": 300 }], "znacka": znacka }))).unwrap();
    assert!(v["udaje"].is_null() && v["prebehlo"] == false);
    posun(KOLO);
    assert_eq!(kolo(&va, A, Some(1), "pokoj")["prebehlo"], false);
    assert_eq!(kolo(&va, A, Some(1), "")["udaje"]["cudzie"], json!([text(B, 10)]));

    // nové spustenie pokračuje, zmena pred zatvorením odíde hneď
    let va = p.znova(&da, &ta);
    assert_eq!(va.stav()["stav"], "pripaja");
    kolo(&va, A, Some(1), "");
    kolo(&va, A, Some(2), "");
    assert!(va.caka());
    va.zatvor();
    assert!(!va.caka());
    assert_eq!(kolo(&vb, B, Some(10), "hned")["udaje"]["cudzie"], json!([text(A, 2)]));

    // iný program v tom istom konte ponúkne to isté pripojenie
    let vc = Vymena::nova(&priecinok().0, p.siet.clone(), ta.clone(), p.hodiny.clone());
    assert_eq!(vc.stav(), json!({ "stav": "vypnuta" }));
    assert!(vc.iny_program());
    assert_eq!(pripoj(&vc, "ccccccc3", "").unwrap()["stav"], "hotova");
    // testovací režim v tom istom počítači o ňom nevie a má vlastný priečinok
    let vt = Vymena::testu(&da.0, p.siet.clone(), ta.clone(), p.hodiny.clone());
    assert!(!vt.iny_program() && vt.stav() == json!({ "stav": "vypnuta" }) && !da.0.join("test").exists());
    // stránka prišla o svoje údaje aj označenie: jej obsah sa jej vráti a na serveri ostane, kým ho neprevezme
    const D: &str = "ddddddd4";
    assert_eq!(kolo(&va, D, None, "hned")["stav"], "hotova");
    let va = p.znova(&da, &ta);
    let v = kolo(&va, D, None, "");
    assert_eq!(v["udaje"]["cudzie"], json!([text(B, 10)]));
    let novsie = v["udaje"]["novsie"].as_array().unwrap();
    assert_eq!((novsie.len(), &novsie[0][1]), (1, &text(A, 2).into()));
    let telo = json!({ "zariadenie": D, "zaznamy": [{ "nazov": "tituly-", "obsah": text(D, 2), "odstup": 300 }], "spojene": [novsie[0][0]], "kedy": "hned" });
    assert_eq!(va.kolo(&b(telo)).unwrap()["odoslane"], true);
    // po výpadku prúdu má stránka staršie, než už odišlo: najprv sa jej to vráti, aj keď si predtým iba čítala
    let va = p.znova(&da, &ta);
    let pohladov = ta.pohladov.load(Ordering::Relaxed);
    let v = va.kolo(&b(json!({ "zariadenie": D }))).unwrap();
    assert_eq!((&v["prebehlo"], &v["odoslane"], &v["udaje"]["novsie"]), (&true.into(), &true.into(), &json!([])), "čítanie nič nemení ani nemaže");
    assert_eq!(ta.pohladov.load(Ordering::Relaxed), pohladov, "ani pri zapnutom prenose");
    let telo = json!({ "zariadenie": D, "zaznamy": [{ "nazov": "tituly-", "obsah": text(D, 1), "odstup": 300 }], "vratit": ["tituly-"] });
    let v = va.kolo(&b(telo)).unwrap();
    assert_eq!((&v["udaje"]["novsie"], &v["odoslane"]), (&json!([["tituly-", text(D, 2)]]), &false.into()));

    // odpojenie nechá server tak, zrušenie zastaví všetkých
    assert_eq!(va.odpoj().unwrap(), json!({ "stav": "vypnuta" }));
    assert!(!va.iny_program());
    assert!(va.pozvanka().is_none() && !da.0.join("vymena.json").exists());
    assert_eq!(kolo(&vb, B, Some(10), "hned")["udaje"]["cudzie"], json!([text(D, 2)]));
    assert_eq!(vc.zmaz_vsetko().unwrap()["stav"], "vypnuta");
    let v = kolo(&vb, B, Some(10), "hned");
    assert_eq!((&v["stav"], &v["udaje"]["cudzie"]), (&"zrusena".into(), &json!([text(D, 2)])), "údaje v počítači ostali");
    assert_eq!(pripoj(&p.novy(5).2, "eeeeeee5", &pozvanka).unwrap_err(), "Táto domácnosť je už zrušená, na prvom počítači založ novú.");
}

#[test]
fn prenos_medzi_pocitacmi() {
    let (hodiny, posun) = rucne_hodiny();
    let s = Arc::new(SietSluzby(Mutex::default()));
    cely_prenos(&Pocitace { siet: s.clone(), hodiny }, &posun, ADRESA, KOD);
}

/// Odpoveď na založenie sa stratí: ďalší pokus skúsi to isté tajomstvo, druhá domácnosť nevznikne.
#[test]
fn stratene_zalozenie() {
    let (hodiny, _) = rucne_hodiny();
    let s = Arc::new(SietSluzby(Mutex::default()));
    let p = Pocitace { siet: s.clone(), hodiny };
    let (d, t, v) = p.novy(1);
    let telo = b(json!({ "zariadenie": "aaaaaaa1", "adresa": ADRESA, "kod": KOD }));
    zamkni(&s.0).strat_odpoved = true;
    assert_eq!(v.zaloz(&telo).unwrap_err(), "Služba teraz neodpovedá. Skús to neskôr.");
    // ani zatvorenie programu a preklep v kóde medzitým to nepokazia
    let v = p.znova(&d, &t);
    assert!(v.zaloz(&b(json!({ "zariadenie": "aaaaaaa1", "adresa": ADRESA, "kod": "preklep" }))).is_err());
    assert_eq!(v.zaloz(&telo).unwrap()["stav"], "pripaja");
    assert!(!d.0.join("vymena.zaklada").exists());
    // server pri mazaní odpovie, že prenos nepozná: nič nezmazal, preto ostáva zapnutý
    zamkni(&s.0).dalej = Some(odpoved(404, ""));
    assert!(v.zmaz_vsetko().unwrap_err().contains("nič nezmazal"));
    assert!(v.pozvanka().is_some() && !zamkni(&s.0).zrusena);
}

/// Skopírovaný disk v celom programe: jeden z dvoch počítačov dostane povel na nové označenie a tretí potom vidí oba.
#[test]
fn skopirovany_disk_v_programe() {
    let (hodiny, posun) = rucne_hodiny();
    let p = Pocitace { siet: Arc::new(SietSluzby(Mutex::default())), hodiny };
    let ((da, ta, va), (dk, tk, _)) = (p.novy(1), p.novy(2));
    va.zaloz(&b(json!({ "zariadenie": "aaaaaaa1", "adresa": ADRESA, "kod": KOD }))).unwrap();
    kolo(&va, "aaaaaaa1", Some(1), "");
    for s in fs::read_dir(&da.0).unwrap().flatten() {
        fs::copy(s.path(), dk.0.join(s.file_name())).unwrap();
    }
    let (va, vk) = (p.znova(&da, &ta), p.znova(&dk, &tk));
    let mut kto = ["aaaaaaa1".to_owned(), "aaaaaaa1".to_owned()];
    let mut n = 1;
    for _ in 0..12 {
        for (i, v) in [&va, &vk].into_iter().enumerate() {
            posun(KOLO);
            n += 1;
            let o = kolo(v, &kto[i], Some(n), "hned");
            let spojene: Vec<_> = o["udaje"]["novsie"].as_array().unwrap().iter().map(|x| x[0].clone()).collect();
            if o["kopia"] == true {
                kto[i] = format!("kopia00{i}");
            }
            let telo = json!({ "zariadenie": kto[i], "zaznamy": [{ "nazov": "tituly-", "obsah": text(&kto[i], n), "odstup": 0 }], "spojene": spojene, "kedy": "hned" });
            assert_eq!(v.kolo(&b(telo)).unwrap()["kopia"], false);
        }
    }
    assert_ne!(kto[0], kto[1], "kópia sa našla");
    assert!(kto.contains(&"aaaaaaa1".to_owned()), "označenie si zmenil iba jeden");
    let (_dc, _tc, vc) = p.novy(3);
    vc.pripoj(&b(json!({ "zariadenie": "ccccccc3", "kod": va.pozvanka().unwrap() }))).unwrap();
    let mut vidi: Vec<_> = kolo(&vc, "ccccccc3", None, "")["udaje"]["cudzie"].as_array().unwrap().iter().map(|t| t.as_str().unwrap().to_owned()).collect();
    vidi.sort();
    let mut caka = vec![text(&kto[0], n - 1), text(&kto[1], n)];
    caka.sort();
    assert_eq!(vidi, caka);
}

/// To isté proti skutočnej službe spustenej miestne. Spúšťa sa na povel:
/// `VYMENA_SLUZBA=127.0.0.1:8787 VYMENA_KOD=… cargo test -- --ignored miestna_sluzba`.
#[test]
#[ignore = "treba spustiť službu"]
fn miestna_sluzba() {
    let kod = std::env::var("VYMENA_KOD").unwrap();
    let posunute = Arc::new(AtomicU64::new(0));
    let (h, skutocne) = (posunute.clone(), crate::hodiny_pocitaca());
    let p = Pocitace { siet: Arc::new(Miestna(std::env::var("VYMENA_SLUZBA").unwrap())), hodiny: Arc::new(move || skutocne() + h.load(Ordering::Relaxed)) };
    cely_prenos(&p, &|o| {
        posunute.fetch_add(o, Ordering::Relaxed);
    }, ADRESA, &kod);
}

/// Služba na tomto počítači bez https, iba v skúškach.
pub struct Miestna(pub String);
impl Siet for Miestna {
    fn opytaj(&self, o: &Otazka<'_>) -> Result<Zo, ChybaSiete> {
        self.volaj("GET", o, &[])
    }
    fn posli(&self, o: &Otazka<'_>, telo: &[u8]) -> Result<Zo, ChybaSiete> {
        self.volaj("POST", o, telo)
    }
    fn volaj(&self, metoda: &str, o: &Otazka<'_>, telo: &[u8]) -> Result<Zo, ChybaSiete> {
        use std::io::{Read, Write};
        let zle = |e: std::io::Error| ChybaSiete::Nedostupny(e.to_string());
        let mut s = std::net::TcpStream::connect(&self.0).map_err(zle)?;
        let hlavicky: String = o.hlavicky.iter().map(|(k, h)| format!("{k}: {h}\r\n")).collect();
        write!(s, "{metoda} {} HTTP/1.1\r\nHost: {}\r\nConnection: close\r\nContent-Length: {}\r\n{hlavicky}\r\n", o.cesta, self.0, telo.len()).map_err(zle)?;
        s.write_all(telo).map_err(zle)?;
        let mut v = Vec::new();
        s.read_to_end(&mut v).map_err(zle)?;
        let i = v.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let hlava = String::from_utf8_lossy(&v[..i]).to_lowercase();
        let hlavicka = |k: &str| hlava.lines().find_map(|r| r.strip_prefix(k)?.strip_prefix(':').map(str::trim));
        let mut telo = v[i + 4..].to_vec();
        if hlavicka("transfer-encoding") == Some("chunked") {
            let (mut von, mut z) = (Vec::new(), &telo[..]);
            while let Some(n) = z.windows(2).position(|w| w == b"\r\n") {
                let dlzka = usize::from_str_radix(str::from_utf8(&z[..n]).unwrap(), 16).unwrap();
                von.extend_from_slice(&z[n + 2..n + 2 + dlzka]);
                z = &z[(n + 4 + dlzka).min(z.len())..];
            }
            telo = von;
        }
        Ok(Zo { stav: hlava[9..12].parse().unwrap(), telo, etag: None, cakaj: hlavicka("retry-after").and_then(|t| t.parse().ok()).map(Duration::from_secs) })
    }
    fn stiahni(&self, _: &str, _: &str, _: u64, _: &mut dyn std::io::Write, _: &dyn Fn() -> bool) -> Result<(), ChybaSiete> {
        Err(ChybaSiete::Privelka)
    }
    fn stiahni_vlastne(&self, _: &Adresa, _: Option<&str>, _: u64, _: &mut dyn std::io::Write) -> Result<Zo, ChybaSiete> {
        Err(ChybaSiete::Privelka)
    }
}

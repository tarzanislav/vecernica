// SPDX-License-Identifier: Apache-2.0
//! Šetrnosť k cudzím serverom: každá odpoveď sa zapamätá, tá istá otázka ide von najviac raz za čas
//! platnosti a denný strop je poistka aj proti chybe v programe. Počítadlo prežije reštart.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use vecernica_podpis::Odtlacok as _;
use vecernica_podpis::sha2::Sha256;
use crate::{DEN_MS, Hodiny, na_hex, zapis};

const HODINA: u64 = 3_600_000;
pub const DEN: u64 = DEN_MS;
/// Ani na výslovné želanie sa tá istá vec nepýta skôr.
const NAJSKOR_ZNOVA: u64 = HODINA;
/// Prestávka, keď server neodpovedá alebo hlási chybu.
pub const PO_CHYBE: u64 = 10 * 60_000;
/// Prestávka po odmietnutí pre množstvo, ak server sám čas nepovie.
pub const PO_ODMIETNUTI: u64 = HODINA;
/// Jeden server dostane najviac jednu požiadavku za sekundu. Rôzne servery na seba nečakajú.
const ROZOSTUP: Duration = Duration::from_secs(1);

/// Na ako dlho chce server pokoj, najviac na deň.
pub fn pokoj(cakaj: Option<Duration>) -> Option<u64> {
    cakaj.map(|c| u64::try_from(c.as_millis()).unwrap_or(DEN).min(DEN))
}

/// Odpoveď v tvare, v akom ju dostane stránka.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Vysledok {
    pub stav: u16,
    pub telo: Value,
    #[serde(rename = "cakajMs", skip_serializing_if = "Option::is_none")]
    pub cakaj_ms: Option<u64>,
    /// Náš vlastný denný strop, nie odmietnutie služby.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub strop: bool,
    /// Kedy bola odpoveď zapamätaná.
    #[serde(rename = "zPamati", skip_serializing_if = "Option::is_none")]
    pub z_pamati: Option<u64>,
}

impl Vysledok {
    pub fn novy(stav: u16, telo: Value) -> Self {
        Self { stav, telo, cakaj_ms: None, strop: false, z_pamati: None }
    }

    fn pockaj(cakaj_ms: u64, strop: bool) -> Self {
        Self { cakaj_ms: Some(cakaj_ms), strop, ..Self::novy(429, Value::Null) }
    }
}

/// Čo prišlo od servera.
#[derive(Debug, Clone)]
pub enum Prislo {
    Nove(Vysledok, Option<String>),
    /// Od minula sa nič nezmenilo (304).
    Nezmenene,
}

#[derive(Debug, Clone)]
pub struct Co<'a> {
    pub sluzba: &'a str,
    /// Server, na ktorom otázky čakajú jedna na druhú. Viac služieb môže mať ten istý.
    pub server: &'a str,
    pub cesta: &'a str,
    pub token: &'a str,
    pub platnost: u64,
    pub strop: u32,
    /// Divák si vypýtal čerstvé.
    pub obnov: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Pocitadlo {
    den: u64,
    #[serde(default)]
    pocty: BTreeMap<String, u32>,
    #[serde(default)]
    pauzy: BTreeMap<String, u64>,
}

#[derive(Debug, Serialize, Deserialize)]
struct Zapamatane {
    cas: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
    odpoved: Vysledok,
}

/// Kedy sa server pýtal naposledy. Kto rad drží, ten sa práve pýta.
type Rad = Arc<Mutex<Option<Instant>>>;

pub struct Setrnost {
    priecinok: PathBuf,
    hodiny: Hodiny,
    /// Zámok sa drží iba pri počítaní, nikdy nie počas čakania na server.
    pocitadlo: Mutex<Option<Pocitadlo>>,
    /// Servera sa naraz pýta iba jedna otázka; rovnaká druhá potom nájde odpoveď v pamäti.
    rady: Mutex<BTreeMap<String, Rad>>,
    rozostup: Duration,
}

impl Setrnost {
    pub fn nova(priecinok: PathBuf, hodiny: Hodiny) -> Self {
        Self { priecinok, hodiny, pocitadlo: Mutex::new(None), rady: Mutex::new(BTreeMap::new()), rozostup: ROZOSTUP }
    }

    #[cfg(test)]
    pub fn bez_rozostupu(mut self) -> Self {
        self.rozostup = Duration::ZERO;
        self
    }

    fn subor(&self, co: &Co<'_>) -> PathBuf {
        let kluc = Sha256::z(format!("{}\n{}", co.token, co.cesta).as_bytes());
        self.priecinok.join(format!("{}-{}.json", co.sluzba, &na_hex(&kluc)[..32]))
    }

    fn rad(&self, server: &str) -> Rad {
        self.rady.lock().unwrap_or_else(PoisonError::into_inner).entry(server.to_owned()).or_default().clone()
    }

    fn pocitadlo(&self) -> MutexGuard<'_, Option<Pocitadlo>> {
        self.pocitadlo.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Počítadlo dneška. Nový deň začína od nuly, prestávka vyžiadaná serverom platí ďalej.
    fn dnes<'s>(&self, stav: &'s mut Option<Pocitadlo>) -> &'s mut Pocitadlo {
        let den = (self.hodiny)() / DEN;
        let p = stav.get_or_insert_with(|| {
            fs::read(self.priecinok.join("pocitadlo.json"))
                .ok()
                .and_then(|b| serde_json::from_slice(&b).ok())
                .unwrap_or_default()
        });
        if p.den != den {
            p.den = den;
            p.pocty.clear();
            self.uprac();
        }
        p
    }

    fn uloz_pocitadlo(&self, p: &Pocitadlo) {
        if let Ok(b) = serde_json::to_vec(p) {
            // Bez zápisu platí počítadlo do vypnutia programu.
            let _ = zapis(&self.priecinok.join("pocitadlo.json"), &b);
        }
    }

    /// Raz za deň zahodí staré odpovede. Celé stránky staníc sú veľké a ich program je už v archíve.
    fn uprac(&self) {
        let Ok(subory) = fs::read_dir(&self.priecinok) else { return };
        for s in subory.flatten() {
            let dni = if s.file_name().to_string_lossy().starts_with("histra-") { 60 } else { 4 };
            let stary = s.metadata().and_then(|m| m.modified()).is_ok_and(|t| {
                SystemTime::now().duration_since(t).is_ok_and(|v| v > Duration::from_millis(dni * DEN))
            });
            if stary && s.file_name() != "pocitadlo.json" {
                let _ = fs::remove_file(s.path());
            }
        }
    }

    /// Koľko požiadaviek dnes odišlo.
    pub fn pocet(&self, sluzba: &str) -> u32 {
        self.dnes(&mut self.pocitadlo()).pocty.get(sluzba).copied().unwrap_or(0)
    }

    /// Smie ísť požiadavka von? Ak áno, započíta ju a počká na jej poradie.
    fn pusti(&self, naposledy: Option<Instant>, sluzba: &str, strop: u32, teraz: u64) -> Result<(), Vysledok> {
        let mut stav = self.pocitadlo();
        let p = self.dnes(&mut stav);
        let pauza = p.pauzy.get(sluzba).copied().unwrap_or(0).saturating_sub(teraz);
        if pauza > 0 {
            return Err(Vysledok::pockaj(pauza, false));
        }
        let pocet = p.pocty.entry(sluzba.to_owned()).or_default();
        if *pocet >= strop {
            return Err(Vysledok::pockaj(DEN - teraz % DEN, true));
        }
        *pocet += 1;
        self.uloz_pocitadlo(p);
        drop(stav);
        if let Some(cas) = naposledy {
            thread::sleep(self.rozostup.saturating_sub(cas.elapsed()));
        }
        Ok(())
    }

    /// Po odmietnutí alebo chybe servera sa mu dá pokoj. Vráti, či ho potrebuje.
    fn oddychni(&self, sluzba: &str, v: &Vysledok, teraz: u64) -> bool {
        if v.stav != 429 && v.stav < 500 {
            return false;
        }
        let pauza = v.cakaj_ms.unwrap_or(if v.stav == 429 { PO_ODMIETNUTI } else { PO_CHYBE });
        let mut stav = self.pocitadlo();
        let p = self.dnes(&mut stav);
        p.pauzy.insert(sluzba.to_owned(), teraz + pauza.min(DEN));
        self.uloz_pocitadlo(p);
        true
    }

    /// Zmena na serveri, ktorú si divák vyžiadal, a čítanie, ktoré k nej treba. Nepamätá sa
    /// a sama sa nezopakuje, do denného stropu a prestávok sa však počíta ako každá iná.
    pub fn bez_pamati(&self, sluzba: &str, strop: u32, posli: impl FnOnce() -> Vysledok) -> Vysledok {
        let rad = self.rad(sluzba);
        let mut naposledy = rad.lock().unwrap_or_else(PoisonError::into_inner);
        let teraz = (self.hodiny)();
        if let Err(pockaj) = self.pusti(*naposledy, sluzba, strop, teraz) {
            return pockaj;
        }
        let v = posli();
        *naposledy = Some(Instant::now());
        self.oddychni(sluzba, &v, teraz);
        v
    }

    /// Odpoveď z pamäti, alebo od servera cez `opytaj`, ktoré dostane posledný `etag`.
    pub fn odpoved(&self, co: &Co<'_>, opytaj: impl FnOnce(Option<&str>) -> Prislo) -> Vysledok {
        let rad = self.rad(co.server);
        let mut naposledy = rad.lock().unwrap_or_else(PoisonError::into_inner);
        let teraz = (self.hodiny)();
        let subor = self.subor(co);
        let mame: Option<Zapamatane> = fs::read(&subor).ok().and_then(|b| serde_json::from_slice(&b).ok());
        let stara = |m: &Zapamatane| Vysledok { z_pamati: Some(m.cas), ..m.odpoved.clone() };
        if let Some(m) = &mame {
            let platnost = if !matches!(m.odpoved.stav, 200 | 404) { co.platnost.min(PO_ODMIETNUTI) } else if co.obnov { co.platnost.min(NAJSKOR_ZNOVA) } else { co.platnost };
            if teraz >= m.cas && teraz - m.cas < platnost {
                return stara(m);
            }
        }
        // Radšej staršia odpoveď než ďalšia požiadavka, keď server chce pokoj alebo je strop plný.
        if let Err(pockaj) = self.pusti(*naposledy, co.sluzba, co.strop, teraz) {
            return mame.as_ref().map_or(pockaj, stara);
        }
        let prislo = opytaj(mame.as_ref().and_then(|m| m.etag.as_deref()));
        *naposledy = Some(Instant::now());
        let uloz = |z: &Zapamatane| {
            if let Ok(b) = serde_json::to_vec(z) {
                let _ = zapis(&subor, &b);
            }
        };
        match (prislo, mame) {
            (Prislo::Nezmenene, Some(m)) => {
                let m = Zapamatane { cas: teraz, ..m };
                uloz(&m);
                m.odpoved
            }
            (Prislo::Nezmenene, None) => Vysledok::novy(502, Value::Null),
            (Prislo::Nove(v, etag), mame) => {
                // Odmietnutie sa pamätá hodinu. Histra odmieta pre token diváka a ten sa môže opraviť hneď.
                let odmietla = (300..500).contains(&v.stav) && v.stav != 429 && co.sluzba != "histra";
                if v.stav == 200 || v.stav == 404 || (odmietla && mame.as_ref().is_none_or(|m| m.odpoved.stav != 200)) {
                    uloz(&Zapamatane { cas: teraz, etag, odpoved: v.clone() });
                } else if self.oddychni(co.sluzba, &v, teraz) && let Some(m) = &mame {
                    return stara(m);
                }
                v
            }
        }
    }
}

#[cfg(test)]
mod skusky {
    use super::*;
    use crate::most::skusky::{priecinok, rucne_hodiny};
    use serde_json::json;

    const CO: Co<'_> = Co { sluzba: "histra", server: "histra", cesta: "/a", token: "t", platnost: DEN, strop: 40, obnov: false };

    fn ok(x: u32) -> Prislo {
        Prislo::Nove(Vysledok::novy(200, json!(x)), Some("\"v\"".to_owned()))
    }
    fn nema(_: Option<&str>) -> Prislo {
        panic!("nemá sa pýtať")
    }

    #[test]
    fn rovnaka_otazka_ide_von_raz_aj_po_restarte() {
        let d = priecinok();
        let (h, posun) = rucne_hodiny();
        let s = Setrnost::nova(d.0.clone(), h.clone()).bez_rozostupu();
        assert_eq!(s.odpoved(&CO, |_| ok(1)).telo, json!(1));
        assert!(s.odpoved(&CO, nema).z_pamati.is_some());
        let s = Setrnost::nova(d.0.clone(), h).bez_rozostupu();
        assert_eq!(s.odpoved(&CO, nema).telo, json!(1));
        assert_eq!(s.pocet("histra"), 1);
        posun(25 * HODINA);
        assert_eq!(s.odpoved(&CO, |_| ok(2)).telo, json!(2));
        // iný token nedostane cudziu odpoveď a v názve súboru nie je
        assert_eq!(s.odpoved(&Co { token: "tajne", ..CO }, |_| ok(3)).telo, json!(3));
        assert!(fs::read_dir(&d.0).unwrap().flatten().all(|f| !f.file_name().to_string_lossy().contains("tajne")));
    }

    #[test]
    fn na_zelanie_najviac_raz_za_hodinu() {
        let d = priecinok();
        let (h, posun) = rucne_hodiny();
        let s = Setrnost::nova(d.0.clone(), h).bez_rozostupu();
        let co = Co { obnov: true, ..CO };
        s.odpoved(&co, |_| ok(1));
        s.odpoved(&co, nema);
        posun(HODINA + 1);
        assert_eq!(s.odpoved(&co, |_| ok(2)).telo, json!(2));
    }

    #[test]
    fn denny_strop_a_novy_den() {
        let d = priecinok();
        let (h, posun) = rucne_hodiny();
        let s = Setrnost::nova(d.0.clone(), h).bez_rozostupu();
        for i in 0..40 {
            s.odpoved(&Co { cesta: &format!("/{i}"), ..CO }, |_| ok(i));
        }
        let nad = s.odpoved(&Co { cesta: "/x", ..CO }, nema);
        assert!(nad.strop && nad.stav == 429 && nad.cakaj_ms.is_some_and(|c| c <= DEN));
        assert_eq!(s.odpoved(&Co { cesta: "/1", ..CO }, nema).telo, json!(1));
        posun(DEN);
        assert_eq!(s.odpoved(&Co { cesta: "/x", ..CO }, |_| ok(7)).telo, json!(7));
    }

    #[test]
    fn zmena_sa_nepamata_ale_rata() {
        let d = priecinok();
        let (h, posun) = rucne_hodiny();
        let s = Setrnost::nova(d.0.clone(), h).bez_rozostupu();
        let v = |stav| move || Vysledok::novy(stav, Value::Null);
        assert_eq!((s.bez_pamati("histra", 3, v(200)).stav, s.bez_pamati("histra", 3, v(200)).stav, s.pocet("histra")), (200, 200, 2));
        assert_eq!(s.bez_pamati("histra", 3, v(503)).stav, 503);
        assert_eq!(s.bez_pamati("histra", 9, || panic!("server chce pokoj")).cakaj_ms, Some(PO_CHYBE));
        posun(PO_CHYBE + 1);
        assert!(s.bez_pamati("histra", 3, || panic!("strop je plný")).strop);
    }

    #[test]
    fn nezmenene_a_vypadok() {
        let d = priecinok();
        let (h, posun) = rucne_hodiny();
        let s = Setrnost::nova(d.0.clone(), h).bez_rozostupu();
        s.odpoved(&CO, |_| ok(1));
        posun(25 * HODINA);
        assert_eq!(s.odpoved(&CO, |e| { assert_eq!(e, Some("\"v\"")); Prislo::Nezmenene }).telo, json!(1));
        s.odpoved(&CO, nema);
        posun(25 * HODINA);
        let zle = |_: Option<&str>| Prislo::Nove(Vysledok::novy(503, Value::Null), None);
        assert_eq!(s.odpoved(&CO, zle).telo, json!(1), "pri výpadku stačí staršia odpoveď");
        let ina = Co { cesta: "/b", ..CO };
        assert_eq!(s.odpoved(&ina, nema).cakaj_ms, Some(PO_CHYBE), "počas prestávky nejde von nič");
        posun(PO_CHYBE + 1);
        assert_eq!(s.odpoved(&ina, |_| ok(5)).telo, json!(5));
    }

    #[test]
    fn pomaly_server_nezdrzi_ostatne_a_jeden_dostane_otazky_po_sebe() {
        let d = priecinok();
        let mut s = Setrnost::nova(d.0.clone(), rucne_hodiny().0);
        s.rozostup = Duration::from_millis(300);
        let co = |sluzba, server| Co { sluzba, server, ..CO };
        let zaciatok = Instant::now();
        thread::scope(|v| {
            v.spawn(|| s.odpoved(&co("a", "a"), |_| { thread::sleep(Duration::from_millis(2500)); ok(1) }));
            thread::sleep(Duration::from_millis(100));
            assert_eq!(s.odpoved(&co("b1", "b"), |_| ok(2)).telo, json!(2));
            assert!(zaciatok.elapsed() < Duration::from_millis(2000), "b čakalo na a");
            let prve = Instant::now();
            s.odpoved(&co("b2", "b"), |_| ok(3));
            assert!(prve.elapsed() >= Duration::from_millis(200), "ten istý server nedostal pokoj");
        });
        assert_eq!((s.pocet("a"), s.pocet("b1"), s.pocet("b2")), (1, 1, 1));
    }

    #[test]
    fn odmietnuta_otazka_sa_hodinu_neopakuje() {
        let d = priecinok();
        let (h, posun) = rucne_hodiny();
        let s = Setrnost::nova(d.0.clone(), h).bez_rozostupu();
        let nie = |_: Option<&str>| Prislo::Nove(Vysledok::novy(403, Value::Null), None);
        let stanica = Co { sluzba: "ta3", server: "ta3.example", ..CO };
        for stav in [301, 401, 403, 409, 410] {
            let nie = |_: Option<&str>| Prislo::Nove(Vysledok::novy(stav, Value::Null), None);
            let den = format!("/{stav}");
            let otazka = Co { cesta: &den, ..stanica.clone() };
            assert_eq!(s.odpoved(&otazka, nie).stav, stav);
            posun(PO_CHYBE + 1);
            assert_eq!(s.odpoved(&otazka, nema).stav, stav);
            // iný deň tej istej stanice sa opýtať smie
            assert_eq!(s.odpoved(&Co { cesta: "/iny", platnost: 1, ..stanica.clone() }, |_| ok(1)).stav, 200);
            posun(PO_ODMIETNUTI);
            assert_eq!(s.odpoved(&otazka, |_| ok(1)).stav, 200);
        }
        // zlý token Histry sa dá opraviť hneď
        assert_eq!(s.odpoved(&CO, nie).stav, 403);
        assert_eq!(s.odpoved(&CO, |_| ok(2)).stav, 200);
    }
}

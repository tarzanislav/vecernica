// SPDX-License-Identifier: Apache-2.0
//! Zápis do Histry, jediný, ktorý program vie: titul, na ktorý divák ťukol, pridá do jeho
//! súkromného zoznamu [`NAZOV`]. Keď zoznam nie je, vytvorí ho. Iné zoznamy nemení a nikde nič
//! neodoberá. Štandardné „Chcem vidieť“ necháva na pokoji, používajú ho iné programy.

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::na_hex;
use crate::setrnost::{Setrnost, Vysledok};
use crate::siet::{Otazka, Siet};
use vecernica_podpis::Odtlacok as _;
use vecernica_podpis::sha2::Sha256;

pub const SERVER: &str = "histra.net";
/// Strop na deň pre čítanie aj zápis spolu. Bežný deň si vystačí s niekoľkými; keď divák naraz
/// potvrdí filmy z celého týždňa, stojí každý jednu požiadavku, najviac jednu za sekundu.
pub const STROP: u32 = 150;
pub const NAZOV: &str = "Z TV programu – chcem vidieť";
const ZOZNAMY: &str = "/api/v1/lists";
const NAJVIAC: usize = 4 * 1024 * 1024;
/// Koľko strán zoznamov sa pri hľadaní nášho nanajvýš prejde.
const STRAN: usize = 25;

/// Titul zo stránky: `{"druh":"movie","tmdb":603}`, namiesto čísla TMDB alebo spolu s ním môže
/// byť `histra`, vlastné číslo titulu v Histre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Titul {
    druh: &'static str,
    histra: Option<u64>,
    tmdb: Option<u64>,
}

impl Titul {
    pub fn precitaj(telo: &[u8]) -> Option<Self> {
        let v: Value = (telo.len() <= 200).then(|| serde_json::from_slice(telo).ok()).flatten()?;
        let druh = ["movie", "show"].into_iter().find(|d| v["druh"] == *d)?;
        let cislo = |k: &str| v[k].as_u64().filter(|n| (1..=9_999_999_999).contains(n));
        let t = Self { druh, histra: cislo("histra"), tmdb: cislo("tmdb") };
        (t.histra.is_some() || t.tmdb.is_some()).then_some(t)
    }

    /// Čísla titulu tak, ako ich Histra opisuje: vlastné ako číslo, cudzie ako text.
    fn cisla(&self) -> Map<String, Value> {
        let histra = self.histra.map(|n| ("histra".to_owned(), json!(n)));
        histra.into_iter().chain(self.tmdb.map(|n| ("tmdb".to_owned(), json!(n.to_string())))).collect()
    }

    /// Film a seriál môžu mať v TMDB rovnaké číslo. Opis pri zoznamoch druh neuvádza, preto ho
    /// posielame popri čísle v tvaroch, ktoré Histra používa inde.
    fn s_druhom(&self) -> Value {
        let mut telo = self.cisla();
        telo.insert(self.druh.to_owned(), Value::Object(self.cisla()));
        telo.insert("media_type".to_owned(), json!(self.druh));
        if let Some(n) = self.histra {
            telo.insert("media_id".to_owned(), json!(n));
        }
        Value::Object(telo)
    }

    /// Je položka zoznamu tento titul?
    fn je(&self, polozka: &Value) -> bool {
        let druh = match polozka["media_type"].as_str() {
            Some("tv" | "series") => "show",
            Some(d) => d,
            None => return false,
        };
        let cislo = |v: &Value| v.as_u64().or_else(|| v.as_str()?.parse().ok());
        druh == self.druh
            && (self.histra.is_some() && cislo(&polozka["media_id"]) == self.histra
                || self.tmdb.is_some() && cislo(&polozka["external_ids"]["tmdb"]) == self.tmdb)
    }
}

/// Čo si o zozname pamätáme, aby sa naň nebolo treba pýtať pri každom titule.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Pamat {
    /// odtlačok tokenu: iný účet má iný zoznam
    ucet: String,
    id: u64,
    /// druhy, pri ktorých sme si už overili, že Histra pridala správny titul
    #[serde(default)]
    overene: Vec<String>,
}

pub struct DoHistry {
    subor: PathBuf,
    siet: Arc<dyn Siet>,
    /// Zoznam sa hľadá a vytvára po jednom.
    praca: Mutex<()>,
}

fn chyba(text: &str) -> Vysledok {
    Vysledok::novy(502, json!({ "chyba": text }))
}

/// Kto vidí zoznam, do ktorého program pridáva.
#[derive(Clone, Copy)]
enum Vidi {
    IbaDivak,
    Ini,
    /// Histra to v odpovedi neuviedla.
    Neznamo,
}

fn id_zoznamu(v: &Value) -> Option<u64> {
    [&v["id"], &v["list"]["id"]].into_iter().find_map(Value::as_u64).filter(|n| *n > 0)
}

/// Pripojenie jedného diváka na čas jednej požiadavky stránky.
struct Ucet<'a> {
    siet: &'a dyn Siet,
    setrnost: &'a Setrnost,
    opravnenie: String,
}

impl Ucet<'_> {
    /// Jedna požiadavka: s telom zapisuje, bez neho číta. Neúspech je `Err`.
    fn posli(&self, cesta: &str, telo: Option<&Value>) -> Result<Value, Vysledok> {
        let v = self.setrnost.bez_pamati("histra", STROP, || {
            let hlavicky = [("Accept", "application/json"), ("Authorization", &*self.opravnenie), ("Content-Type", "application/json")];
            let hlavicky = if telo.is_some() { &hlavicky[..] } else { &hlavicky[..2] };
            let otazka = Otazka { server: SERVER, cesta, hlavicky, najviac: NAJVIAC, presmerovanie: false };
            let prislo = match telo {
                Some(t) => self.siet.posli(&otazka, t.to_string().as_bytes()),
                None => self.siet.opytaj(&otazka),
            };
            match prislo {
                Ok(o) => {
                    let telo = if (200..300).contains(&o.stav) { serde_json::from_slice(&o.telo).unwrap_or(Value::Null) } else { Value::Null };
                    Vysledok { cakaj_ms: crate::setrnost::pokoj(o.cakaj), ..Vysledok::novy(o.stav, telo) }
                }
                Err(preco) => chyba(&format!("Histra: {preco}.")),
            }
        });
        if (200..300).contains(&v.stav) { Ok(v.telo) } else { Err(v) }
    }

    /// Nájde náš zoznam medzi vlastnými zoznamami diváka. Hľadá sa raz za účet, preto až po
    /// prázdnu stranu: z prehliadnutého zoznamu by vznikol druhý s rovnakým menom.
    fn najdi(&self) -> Result<Option<u64>, Vysledok> {
        let (mut od, mut prvy) = (0, None);
        for _ in 0..STRAN {
            let v = self.posli(&format!("{ZOZNAMY}?limit=500&offset={od}"), None)?;
            let Some(strana) = v["lists"].as_array().or_else(|| v.as_array()) else {
                return Err(chyba("Histra: prehľad zoznamov sa nedá prečítať, nič sa nepridalo."));
            };
            let nas = strana.iter().find(|z| z["name"].as_str().is_some_and(|n| n.trim() == NAZOV) && z["is_mine"] != json!(false));
            if let Some(id) = nas.and_then(id_zoznamu) {
                return Ok(Some(id));
            }
            od += strana.len();
            let zaciatok = strana.first().and_then(id_zoznamu);
            // Koniec: prázdna strana, úplný počet, alebo server posun nepozná a poslal to isté.
            if zaciatok.is_none() || zaciatok == prvy || v["total"].as_u64().is_some_and(|n| od as u64 >= n) {
                return Ok(None);
            }
            prvy = prvy.or(zaciatok);
        }
        Err(chyba("V Histre je priveľa zoznamov, náš sa medzi nimi nenašiel. Nič sa nepridalo."))
    }

    fn najdi_alebo_vytvor(&self) -> Result<u64, Vysledok> {
        if let Some(id) = self.najdi()? {
            return Ok(id);
        }
        let v = self.posli(ZOZNAMY, Some(&json!({ "name": NAZOV, "description": "", "visibility": "private" })))?;
        match id_zoznamu(&v) {
            Some(id) => Ok(id),
            None => self.najdi()?.ok_or_else(|| chyba("Histra: zoznam sa nepodarilo vytvoriť.")),
        }
    }

    fn pridaj(&self, id: u64, t: &Titul) -> Result<(), Vysledok> {
        let cesta = format!("{ZOZNAMY}/{id}/items");
        match self.posli(&cesta, Some(&t.s_druhom())) {
            // Údaje navyše Histra odmietla: ešte raz presne podľa jej opisu.
            Err(v) if matches!(v.stav, 400 | 422) => self.posli(&cesta, Some(&Value::Object(t.cisla()))).map(drop),
            // 409: v zozname už je, divák má, čo chcel.
            Err(v) if v.stav == 409 => Ok(()),
            v => v.map(drop),
        }
    }

    /// Je zoznam s týmto číslom ešte v účte?
    fn je_zoznam(&self, id: u64) -> Result<bool, Vysledok> {
        match self.posli(&format!("{ZOZNAMY}/{id}?limit=1"), None) {
            Ok(_) => Ok(true),
            Err(v) if matches!(v.stav, 404 | 410) => Ok(false),
            Err(v) => Err(v),
        }
    }

    /// Je titul naozaj v zozname? Nič, keď sa to z odpovede zistiť nedá. Druhá hodnota hovorí,
    /// kto zoznam vidí.
    fn je_v_zozname(&self, id: u64, t: &Titul) -> Result<(Option<bool>, Vidi), Vysledok> {
        let v = self.posli(&format!("{ZOZNAMY}/{id}?extended=full&limit=500"), None)?;
        let vidi = match v["list"]["visibility"].as_str().or_else(|| v["visibility"].as_str()) {
            Some("private") => Vidi::IbaDivak,
            Some(_) => Vidi::Ini,
            None => Vidi::Neznamo,
        };
        let Some(polozky) = v["items"].as_array() else { return Ok((None, vidi)) };
        let spolu = v["list"]["item_count"].as_u64().or_else(|| v["item_count"].as_u64()).unwrap_or(0);
        // Položky v tvare, ktorý nepoznáme, nič nedokazujú.
        let citatelne = !polozky.is_empty() && polozky.iter().all(|p| p["media_type"].is_string() && (!p["media_id"].is_null() || p["external_ids"].is_object()));
        let je = if polozky.iter().any(|p| t.je(p)) { Some(true) } else { (spolu <= polozky.len() as u64 && (citatelne || polozky.is_empty())).then_some(false) };
        Ok((je, vidi))
    }
}

impl DoHistry {
    pub fn novy(subor: PathBuf, siet: Arc<dyn Siet>) -> Self {
        Self { subor, siet, praca: Mutex::new(()) }
    }

    fn uloz(&self, p: &Pamat) {
        if let Ok(b) = serde_json::to_vec(p) {
            // Bez zápisu sa zoznam nabudúce iba znova nájde podľa mena.
            let _ = crate::zapis(&self.subor, &b);
        }
    }

    /// Pridá titul do zoznamu. Výsledok 404 znamená, že Histra titul nepozná.
    pub fn pridaj(&self, setrnost: &Setrnost, token: &str, t: &Titul) -> Vysledok {
        let ucet = Ucet { siet: &*self.siet, setrnost, opravnenie: format!("Bearer {token}") };
        match self.skus(&ucet, &na_hex(&Sha256::z(token.as_bytes()))[..32], t) {
            Ok(Vidi::IbaDivak) => Vysledok::novy(200, json!({ "pridane": true })),
            Ok(Vidi::Ini) => Vysledok::novy(200, json!({ "pridane": true, "verejny": true })),
            Ok(Vidi::Neznamo) => Vysledok::novy(200, json!({ "pridane": true, "neisty": true })),
            Err(v) => v,
        }
    }

    /// Vráti, čo program zistil o tom, kto zoznam vidí. Overuje sa raz pri filme a raz pri seriáli.
    fn skus(&self, ucet: &Ucet<'_>, znak: &str, t: &Titul) -> Result<Vidi, Vysledok> {
        let _praca = self.praca.lock().unwrap_or_else(PoisonError::into_inner);
        let ulozene = fs::read(&self.subor).ok().and_then(|b| serde_json::from_slice::<Pamat>(&b).ok());
        let mut p = ulozene.filter(|p| p.ucet == znak && p.id > 0).unwrap_or_default();
        if p.id == 0 {
            p = Pamat { ucet: znak.to_owned(), id: ucet.najdi_alebo_vytvor()?, overene: Vec::new() };
            self.uloz(&p);
        }
        match ucet.pridaj(p.id, t) {
            // Nepozná Histra titul, alebo divák medzitým zmazal zoznam? Odpoveď dá iba samotný zoznam:
            // hľadanie podľa mena by pri neznámom titule mohlo vytvoriť ďalší.
            Err(v) if v.stav == 404 => {
                if ucet.je_zoznam(p.id)? {
                    return Err(v);
                }
                p.id = ucet.najdi_alebo_vytvor()?;
                p.overene.clear();
                self.uloz(&p);
                ucet.pridaj(p.id, t)?;
            }
            v => v?,
        }
        if !p.overene.iter().any(|d| d == t.druh) {
            let (je, vidi) = ucet.je_v_zozname(p.id, t)?;
            match je {
                // Čo sa z odpovede zistiť nedá, to nezistí ani ďalšia otázka.
                Some(true) | None => {
                    p.overene.push(t.druh.to_owned());
                    self.uloz(&p);
                }
                Some(false) => return Err(chyba("Histra pridala iný titul, než mala, alebo ho nepridala. Pozri sa do zoznamu a napíš o tom autorovi programu.")),
            }
            return Ok(vidi);
        }
        Ok(Vidi::IbaDivak)
    }
}

#[cfg(test)]
mod skusky {
    use super::*;
    use crate::most::skusky::{Priecinok, priecinok, rucne_hodiny};
    use crate::siet::{Adresa, Chyba, Odpoved};
    use std::io::Write;

    #[derive(Default)]
    struct Ucty {
        zoznamy: Vec<(u64, String, String, Vec<Value>)>,
        dalsi: u64,
        log: Vec<String>,
        /// server neprijme údaje navyše
        prisny: bool,
        /// server si nevšíma druh a každé číslo berie ako film
        iba_filmy: bool,
        /// najviac zoznamov na jednu stranu a bez celkového počtu, 0 = všetky aj s počtom
        po: usize,
        stran: usize,
        /// v odpovedi chýba, kto zoznam vidí
        mlci: bool,
    }
    /// Vymyslená Histra: pozná tituly s číslom do 1000.
    #[derive(Default)]
    struct Vymyslena(Mutex<Ucty>);

    impl Vymyslena {
        fn odpovedz(&self, cesta: &str, telo: Option<Value>) -> Odpoved {
            let mut u = self.0.lock().unwrap();
            u.log.push(telo.as_ref().map_or_else(|| format!("GET {cesta}"), |t| format!("POST {cesta} {t}")));
            let o = |stav, telo: Value| Odpoved { stav, telo: if telo.is_null() { Vec::new() } else { telo.to_string().into_bytes() }, ..Odpoved::default() };
            let cista = cesta.split('?').next().unwrap();
            u.stran += usize::from(cesta.contains("offset="));
            let zvysok = cista.strip_prefix("/api/v1/lists").unwrap();
            if zvysok.is_empty() {
                let Some(t) = telo else {
                    let v: Vec<_> = u.zoznamy.iter().map(|z| json!({ "id": z.0, "name": z.1, "is_mine": true, "item_count": z.3.len() })).collect();
                    if u.po > 0 {
                        let od: usize = cesta.rsplit('=').next().unwrap().parse().unwrap();
                        return o(200, json!({ "lists": v.into_iter().skip(od).take(u.po).collect::<Vec<_>>() }));
                    }
                    return o(200, json!({ "lists": v, "total": v.len() }));
                };
                u.dalsi += 1;
                let id = 100 + u.dalsi;
                u.zoznamy.push((id, t["name"].as_str().unwrap().to_owned(), t["visibility"].as_str().unwrap().to_owned(), Vec::new()));
                return o(201, json!({ "id": id }));
            }
            let id: u64 = zvysok.trim_start_matches('/').split('/').next().unwrap().parse().unwrap();
            let (prisny, iba_filmy, mlci) = (u.prisny, u.iba_filmy, u.mlci);
            let Some(z) = u.zoznamy.iter_mut().find(|z| z.0 == id) else { return o(404, Value::Null) };
            let Some(t) = telo else {
                let list = if mlci { json!({ "id": id, "item_count": z.3.len() }) } else { json!({ "id": id, "item_count": z.3.len(), "visibility": z.2 }) };
                return o(200, json!({ "list": list, "items": z.3 }));
            };
            if prisny && t.as_object().unwrap().len() > 1 {
                return o(422, Value::Null);
            }
            let tmdb: u64 = t["tmdb"].as_str().unwrap().parse().unwrap();
            if tmdb > 1000 {
                return o(404, Value::Null);
            }
            let druh = if iba_filmy { "movie" } else { t["media_type"].as_str().unwrap_or("movie") };
            let polozka = json!({ "media_type": druh, "media_id": tmdb + 5000, "external_ids": { "tmdb": tmdb.to_string() } });
            if z.3.contains(&polozka) {
                return o(409, Value::Null);
            }
            z.3.push(polozka);
            o(201, Value::Null)
        }
        fn log(&self) -> Vec<String> {
            std::mem::take(&mut self.0.lock().unwrap().log)
        }
    }
    impl Siet for Vymyslena {
        fn opytaj(&self, o: &Otazka<'_>) -> Result<Odpoved, Chyba> {
            assert!(o.server == SERVER && o.hlavicky.contains(&("Authorization", "Bearer token-divaka")) && !o.presmerovanie);
            Ok(self.odpovedz(o.cesta, None))
        }
        fn posli(&self, o: &Otazka<'_>, telo: &[u8]) -> Result<Odpoved, Chyba> {
            assert!(o.server == SERVER && o.hlavicky.contains(&("Content-Type", "application/json")) && !o.presmerovanie);
            Ok(self.odpovedz(o.cesta, Some(serde_json::from_slice(telo).unwrap())))
        }
        fn stiahni(&self, _: &str, _: &str, _: u64, _: &mut dyn Write, _: &dyn Fn() -> bool) -> Result<(), Chyba> {
            unreachable!()
        }
        fn stiahni_vlastne(&self, _: &Adresa, _: Option<&str>, _: u64, _: &mut dyn Write) -> Result<Odpoved, Chyba> {
            unreachable!()
        }
    }

    fn titul(druh: &str, tmdb: u64) -> Titul {
        Titul::precitaj(json!({ "druh": druh, "tmdb": tmdb }).to_string().as_bytes()).unwrap()
    }
    fn priprav(d: &Priecinok, h: &Arc<Vymyslena>) -> (DoHistry, Setrnost) {
        (DoHistry::novy(d.0.join("histra-zoznam.json"), h.clone()), Setrnost::nova(d.0.join("pamat"), rucne_hodiny().0).bez_rozostupu())
    }

    #[test]
    fn zoznam_sa_vytvori_raz_a_ako_sukromny() {
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        h.0.lock().unwrap().zoznamy.push((7, "Chcem vidieť".to_owned(), "private".to_owned(), Vec::new()));
        let (z, s) = priprav(&d, &h);
        let pridaj = |t: &Titul| z.pridaj(&s, "token-divaka", t).stav;
        assert_eq!(pridaj(&titul("movie", 603)), 200);
        assert_eq!(h.log(), [
            "GET /api/v1/lists?limit=500&offset=0".to_owned(),
            format!(r#"POST /api/v1/lists {{"description":"","name":"{NAZOV}","visibility":"private"}}"#),
            r#"POST /api/v1/lists/101/items {"media_type":"movie","movie":{"tmdb":"603"},"tmdb":"603"}"#.to_owned(),
            "GET /api/v1/lists/101?extended=full&limit=500".to_owned(),
        ]);
        // ďalší film už stojí jedinú požiadavku, prvý seriál sa ešte overí
        assert_eq!((pridaj(&titul("movie", 604)), h.log().len()), (200, 1));
        assert_eq!((pridaj(&titul("show", 603)), h.log().len()), (200, 2));
        assert_eq!((pridaj(&titul("show", 603)), h.log().len()), (200, 1), "čo tam už je, nie je chyba");
        assert_eq!((pridaj(&titul("movie", 5000)), h.log().len()), (404, 2), "neznámy titul: zoznam ešte je");
        // po novom spustení sa zoznam nehľadá znova
        let (z, s) = priprav(&d, &h);
        assert_eq!((z.pridaj(&s, "token-divaka", &titul("show", 9)).stav, h.log().len()), (200, 1));
        let u = h.0.lock().unwrap();
        assert_eq!(u.zoznamy.iter().map(|z| (z.1.as_str(), z.2.as_str(), z.3.len())).collect::<Vec<_>>(), [("Chcem vidieť", "private", 0), (NAZOV, "private", 4)]);
        assert!(!fs::read_to_string(d.0.join("histra-zoznam.json")).unwrap().contains("token-divaka"));
    }

    #[test]
    fn hotovy_zoznam_sa_pouzije_a_zmazany_vytvori_znova() {
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        h.0.lock().unwrap().zoznamy.push((42, NAZOV.to_owned(), "private".to_owned(), Vec::new()));
        let (z, s) = priprav(&d, &h);
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 1)).stav, 200);
        assert_eq!(h.log().len(), 3);
        assert_eq!(h.0.lock().unwrap().zoznamy.len(), 1);
        // zoznam, ktorý vidia aj iní, si program nevšimne potichu
        h.0.lock().unwrap().zoznamy[0].2 = "public".to_owned();
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("show", 1)).telo, json!({ "pridane": true, "verejny": true }));
        // divák zoznam v Histre zmazal, hoci aj počas behu programu
        h.0.lock().unwrap().zoznamy.clear();
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 2)).stav, 200);
        let u = h.0.lock().unwrap();
        assert_eq!((u.zoznamy.len(), u.zoznamy[0].3.len()), (1, 1));
    }

    #[test]
    fn zoznam_na_dalsej_strane_sa_najde_a_druhy_nevznikne() {
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        {
            let mut u = h.0.lock().unwrap();
            u.po = 25;
            u.zoznamy = (1..=60).map(|i| (i, if i == 58 { NAZOV.to_owned() } else { format!("Zoznam {i}") }, "private".to_owned(), Vec::new())).collect();
        }
        let (z, s) = priprav(&d, &h);
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 1)).stav, 200);
        let u = h.0.lock().unwrap();
        assert_eq!((u.zoznamy.len(), u.zoznamy[57].3.len(), u.stran), (60, 1, 3));
    }

    #[test]
    fn neznamy_titul_nikdy_nevytvori_dalsi_zoznam() {
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        let (z, s) = priprav(&d, &h);
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 1)).stav, 200);
        // Histra by meno zoznamu vrátila upravené, takže podľa mena sa už nenájde
        h.0.lock().unwrap().zoznamy[0].1 = "Z TV programu - chcem vidiet".to_owned();
        for _ in 0..3 {
            let (z, s) = (DoHistry::novy(d.0.join("histra-zoznam.json"), h.clone()), &s);
            assert_eq!(z.pridaj(s, "token-divaka", &titul("movie", 5000)).stav, 404);
        }
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 2)).stav, 200);
        let u = h.0.lock().unwrap();
        assert_eq!((u.zoznamy.len(), u.zoznamy[0].3.len()), (1, 2));
    }

    #[test]
    fn bez_udaju_o_sukromi_to_divak_vie() {
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        h.0.lock().unwrap().mlci = true;
        let (z, s) = priprav(&d, &h);
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 1)).telo, json!({ "pridane": true, "neisty": true }));
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 2)).telo, json!({ "pridane": true }), "stačí to povedať raz");
    }

    #[test]
    fn presny_tvar_z_opisu_a_zamena_druhu() {
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        h.0.lock().unwrap().prisny = true;
        let (z, s) = priprav(&d, &h);
        assert_eq!(z.pridaj(&s, "token-divaka", &titul("movie", 550)).stav, 200);
        assert!(h.log().contains(&r#"POST /api/v1/lists/101/items {"tmdb":"550"}"#.to_owned()));
        // keby Histra seriál zamenila za film s rovnakým číslom, divák sa to dozvie
        let (d, h) = (priecinok(), Arc::new(Vymyslena::default()));
        h.0.lock().unwrap().iba_filmy = true;
        let (z, s) = priprav(&d, &h);
        let v = z.pridaj(&s, "token-divaka", &titul("show", 550));
        assert!(v.stav == 502 && v.telo["chyba"].as_str().unwrap().contains("iný titul"));
    }

    #[test]
    fn iba_skutocny_titul() {
        for zle in ["", "[]", r#"{"druh":"movie"}"#, r#"{"druh":"lists","tmdb":1}"#, r#"{"druh":"movie","tmdb":0}"#, r#"{"druh":"movie","tmdb":"603"}"#, r#"{"druh":"movie","tmdb":-1}"#] {
            assert_eq!(Titul::precitaj(zle.as_bytes()), None, "{zle}");
        }
        let t = Titul::precitaj(br#"{"druh":"show","histra":42,"rating":10}"#).unwrap();
        assert_eq!(t.s_druhom(), json!({ "histra": 42, "show": { "histra": 42 }, "media_type": "show", "media_id": 42 }));
    }
}

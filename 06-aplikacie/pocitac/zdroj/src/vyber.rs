// SPDX-License-Identifier: Apache-2.0
//! Relácie, ktoré divák označil na stiahnutie, sa uložia ako súbor do priečinka, odkiaľ si ich
//! vezme iný program. V tom istom priečinku si programy odovzdajú aj moje stanice, stav titulov
//! a odporúčania. Formáty opisuje `03-data/ROZHRANIE.md`.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash as _, Hasher as _};
use std::io::{self, Read as _};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use serde_json::{Value, json};

use crate::Hodiny;

/// Podpriečinok, z ktorého si relácie berie iný program.
const NA_STIAHNUTIE: &str = "Na stiahnutie";
/// Sem ten program píše, čo s nimi urobil. My súbor iba čítame, formát je `stav-relacii`.
const SUBOR_STAVU: &str = "stav-relacii.json";
const NAJVIAC: usize = 1024 * 1024;
/// Stav piatich tisíc titulov je v jednom súbore.
const NAJVIAC_TITULY: usize = 4 * 1024 * 1024;
/// Koniec mien súborov, ktoré píšeme my. Cudzie iba čítame.
const NAS: &str = "-vecernica.json";

/// Čo si programy odovzdávajú tak, že každý píše vlastný súbor.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Druh {
    Stanice,
    Tituly,
    Odporucania,
}

impl Druh {
    pub fn precitaj(meno: &str) -> Option<Self> {
        [Self::Stanice, Self::Tituly, Self::Odporucania].into_iter().find(|d| d.format() == meno)
    }
    fn format(self) -> &'static str {
        match self {
            Self::Stanice => "moje-stanice",
            Self::Tituly => "stav-titulov",
            Self::Odporucania => "odporucania",
        }
    }
    fn najviac(self) -> usize {
        if self == Self::Tituly { NAJVIAC_TITULY } else { NAJVIAC }
    }
    /// Meno nášho súboru, alebo nič, keď to nie je celý súbor tohto formátu.
    fn nas_subor(self, v: &Value) -> Option<String> {
        let zoznam = |pole: &str| v[pole].as_array().is_some_and(|s| s.iter().all(Value::is_object));
        let format = self.format();
        match self {
            _ if v["verzia"] != 1 => None,
            Self::Stanice => (v["zmenene"].is_u64() && zoznam("stanice")).then(|| format!("{format}{NAS}")),
            Self::Tituly => (v["zariadenie"].is_string() && zoznam("tituly")).then(|| format!("{format}{NAS}")),
            Self::Odporucania => {
                let zostava = v["zostava"].as_str().filter(|z| ["plagaty", "jedalnicek", "tyzden"].contains(z))?;
                (v["vytvorene"].is_u64() && zoznam("relacie")).then(|| format!("{format}-{zostava}{NAS}"))
            }
        }
    }
}
/// Viac programov naraz nečakáme, zvyšok sa preskočí.
const NAJVIAC_PROGRAMOV: usize = 8;

/// Prečíta malý súbor. Väčší než dovolený nevráti celý, preto sa neprečíta ako JSON.
fn citaj(cesta: &Path, najviac: usize) -> io::Result<Vec<u8>> {
    let mut telo = Vec::new();
    fs::File::open(cesta)?.take(najviac as u64 + 1).read_to_end(&mut telo)?;
    Ok(telo)
}

/// JSON daného formátu, alebo nič.
fn format(telo: &[u8], nazov: &str, najviac: usize) -> Option<Value> {
    let v: Value = (telo.len() <= najviac).then(|| serde_json::from_slice(telo).ok()).flatten()?;
    (v["format"] == nazov).then_some(v)
}

/// Čo o priečinkoch vie iba systém.
pub trait Priecinky: Send + Sync {
    /// Priečinok s videami prihláseného konta.
    fn videa(&self) -> Option<PathBuf>;
    /// Opýta sa diváka na priečinok. Nič, keď si to rozmyslel.
    fn vyber(&self, zaciatok: &Path) -> Option<PathBuf>;
}

#[derive(Serialize)]
pub struct Stav {
    /// kam sa uloží ďalší výber; prázdne, keď systém priečinok s videami nepozná
    pub priecinok: String,
    /// divák ho už potvrdil alebo zmenil
    pub nastaveny: bool,
}

pub struct Vyber {
    volba: PathBuf,
    priecinky: Arc<dyn Priecinky>,
    hodiny: Hodiny,
}

impl Vyber {
    pub fn novy(volba: PathBuf, priecinky: Arc<dyn Priecinky>, hodiny: Hodiny) -> Self {
        Self { volba, priecinky, hodiny }
    }

    fn nastaveny(&self) -> Option<PathBuf> {
        let p = PathBuf::from(fs::read_to_string(&self.volba).ok()?.trim());
        p.is_absolute().then_some(p)
    }

    /// Keď si iný program vo Videách pripravil priečinok „Na stiahnutie“ a je jediný, ponúkne sa ten.
    fn predvoleny(&self) -> Option<PathBuf> {
        let videa = self.priecinky.videa()?;
        let mut pripravene = fs::read_dir(&videa).into_iter().flatten().flatten().map(|p| p.path().join(NA_STIAHNUTIE)).filter(|p| p.is_dir());
        match (pripravene.next(), pripravene.next()) {
            (Some(jediny), None) => Some(jediny),
            _ => Some(videa.join("Večernica").join(NA_STIAHNUTIE)),
        }
    }

    pub fn stav(&self) -> Stav {
        let nastaveny = self.nastaveny();
        let priecinok = nastaveny.clone().or_else(|| self.predvoleny()).map_or_else(String::new, |p| p.to_string_lossy().into_owned());
        Stav { priecinok, nastaveny: nastaveny.is_some() }
    }

    fn zapamataj(&self, p: &Path) -> Result<Stav, String> {
        let text = p.to_str().filter(|_| p.is_absolute()).ok_or("Tento priečinok sa nedá použiť.")?;
        crate::zapis_trvalo(&self.volba, text.as_bytes()).map_err(|_| "Priečinok sa nepodarilo zapamätať.")?;
        Ok(self.stav())
    }

    /// Divák súhlasí s ponúknutým priečinkom.
    pub fn potvrd(&self) -> Result<Stav, String> {
        let p = self.nastaveny().or_else(|| self.predvoleny()).ok_or("Priečinok s videami sa nenašiel, vyber si iný.")?;
        self.zapamataj(&p)
    }

    /// Otvorí okno na výber priečinka. Keď si to divák rozmyslí, nič sa nezmení.
    pub fn zmen(&self) -> Result<Stav, String> {
        let teraz = self.nastaveny().or_else(|| self.predvoleny()).unwrap_or_default();
        // Priečinok, ktorý ešte nie je, sa ukázať nedá, otvorí sa najbližší nad ním.
        let zaciatok = teraz.ancestors().find(|p| p.is_dir()).map(Path::to_path_buf).unwrap_or_default();
        match self.priecinky.vyber(&zaciatok) {
            Some(p) => self.zapamataj(&p),
            None => Ok(self.stav()),
        }
    }

    /// Čo s výberom urobil program, ktorý si ho prevzal. Nič, kým súbor nie je alebo to nie je on.
    pub fn stav_relacii(&self) -> Option<Vec<u8>> {
        let telo = citaj(&self.nastaveny()?.join(SUBOR_STAVU), NAJVIAC).ok()?;
        format(&telo, "stav-relacii", NAJVIAC).map(|_| telo)
    }

    /// Súbory jedného druhu od iných programov. Nič, kým sa od poslednej značky nezmenili,
    /// takže sa na ne dá pýtať často. Čas priečinka nestačí, na niektorých diskoch sa nemení.
    pub fn cudzie(&self, druh: Druh, znacka: &str) -> Option<Value> {
        let zaciatok = format!("{}-", druh.format());
        let mut subory: Vec<_> = fs::read_dir(self.nastaveny()?).into_iter().flatten().flatten()
            .filter_map(|p| Some((p.file_name().into_string().ok()?, p)))
            .filter(|(m, _)| m.starts_with(&zaciatok) && m.ends_with(".json") && !m.ends_with(NAS))
            .filter_map(|(m, p)| { let o = p.metadata().ok()?; o.is_file().then(|| (m, o.len(), o.modified().ok(), p.path())) })
            .collect();
        subory.sort();
        subory.truncate(NAJVIAC_PROGRAMOV);
        let mut odtlacok = DefaultHasher::new();
        subory.hash(&mut odtlacok);
        let nova = format!("{:016x}", odtlacok.finish());
        if nova == znacka {
            return None;
        }
        let obsah: Vec<_> = subory.iter().map(|(_, _, _, cesta)| citaj(cesta, druh.najviac())).collect();
        // Súbor, ktorý práve drží iný program, sa skúsi nabudúce znova.
        let vsetky = obsah.iter().all(Result::is_ok);
        let v: Vec<Value> = obsah.iter().flatten().filter_map(|t| format(t, druh.format(), druh.najviac())).collect();
        Some(json!({ "znacka": if vsetky { nova.as_str() } else { "" }, "subory": v }))
    }

    /// Zapíše náš súbor daného druhu. Rovnaký obsah sa znova nepíše, aby iný program nehľadal zmenu.
    pub fn uloz_nas(&self, druh: Druh, telo: &[u8]) -> Result<(), String> {
        let meno = format(telo, druh.format(), druh.najviac()).and_then(|v| druh.nas_subor(&v)).ok_or("Súbor nemá dohodnutý tvar.")?;
        let cesta = self.nastaveny().ok_or("Najprv vyber priečinok.")?.join(meno);
        if citaj(&cesta, druh.najviac()).is_ok_and(|t| t == telo) {
            return Ok(());
        }
        crate::zapis_trvalo(&cesta, telo).map_err(|e| format!("Súbor sa nepodarilo uložiť: {e}."))
    }

    /// Uloží výber ako nový súbor a vráti jeho meno. Staršie súbory nemení ani nemaže.
    pub fn uloz(&self, telo: &[u8]) -> Result<String, String> {
        let zle = "Toto nie je výber relácií.";
        let v: Value = (telo.len() <= NAJVIAC).then(|| serde_json::from_slice(telo).ok()).flatten().ok_or(zle)?;
        let plny = v["relacie"].as_array().is_some_and(|r| !r.is_empty() && r.iter().all(Value::is_object));
        if v["format"] != "vyber-relacii" || v["verzia"] != 1 || !plny {
            return Err(zle.to_owned());
        }
        let priecinok = self.nastaveny().ok_or("Najprv vyber priečinok.")?;
        let zaklad = format!("vyber-relacii-{}", znamka((self.hodiny)()));
        let meno = (1..100)
            .map(|i| if i == 1 { format!("{zaklad}.json") } else { format!("{zaklad}-{i}.json") })
            .find(|m| !priecinok.join(m).exists())
            .ok_or("Súbor sa nepodarilo uložiť.")?;
        crate::zapis_trvalo(&priecinok.join(&meno), telo).map_err(|e| format!("Súbor sa nepodarilo uložiť: {e}."))?;
        Ok(meno)
    }
}

/// Čas UTC v tvare 20261227T110501Z, aby sa súbory dali zoradiť podľa mena.
fn znamka(ms: u64) -> String {
    let (dni, s) = (ms / crate::DEN_MS, ms % crate::DEN_MS / 1000);
    // Prevod počtu dní na dátum: rok sa počíta od marca, priestupný deň je potom posledný.
    let z = dni + 719_468;
    let (era, doe) = (z / 146_097, z % 146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (den, mesiac) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let rok = yoe + era * 400 + u64::from(mesiac <= 2);
    format!("{rok:04}{mesiac:02}{den:02}T{:02}{:02}{:02}Z", s / 3600, s / 60 % 60, s % 60)
}

#[cfg(test)]
pub(crate) mod skusky {
    use super::*;
    use crate::most::skusky::{priecinok, rucne_hodiny};
    use std::sync::Mutex;

    /// Vymyslený systém: videá sú v dočasnom priečinku, divák vyberie vopred určený.
    pub struct Vymyslene {
        pub videa: Option<PathBuf>,
        pub vyberie: Mutex<Option<PathBuf>>,
    }
    impl Priecinky for Vymyslene {
        fn videa(&self) -> Option<PathBuf> {
            self.videa.clone()
        }
        fn vyber(&self, _: &Path) -> Option<PathBuf> {
            self.vyberie.lock().unwrap().take()
        }
    }

    const DOBRY: &[u8] = br#"{"format":"vyber-relacii","verzia":1,"relacie":[{"stanica":"a","od":1,"do":2,"nazov":"x"}]}"#;

    #[test]
    fn znamka_casu() {
        assert_eq!(znamka(0), "19700101T000000Z");
        assert_eq!(znamka(951_782_400_000), "20000229T000000Z");
        assert_eq!(znamka(1_798_369_501_000), "20261227T110501Z");
        assert_eq!(znamka(1_830_297_599_000), "20271231T235959Z");
    }

    #[test]
    fn priecinok_a_ukladanie() {
        let d = priecinok();
        let videa = d.0.join("Videá");
        fs::create_dir_all(&videa).unwrap();
        let system = Arc::new(Vymyslene { videa: Some(videa.clone()), vyberie: Mutex::default() });
        let v = Vyber::novy(d.0.join("nastavenie.txt"), system.clone(), rucne_hodiny().0);

        // bez pripraveného priečinka vlastný, s jediným pripraveným ten, s dvoma zasa vlastný
        let vlastny = videa.join("Večernica").join(NA_STIAHNUTIE);
        assert!(v.stav().priecinok == vlastny.to_string_lossy() && !v.stav().nastaveny);
        let cudzi = videa.join("Iný program").join(NA_STIAHNUTIE);
        fs::create_dir_all(&cudzi).unwrap();
        assert_eq!(v.stav().priecinok, cudzi.to_string_lossy());
        fs::create_dir_all(videa.join("Ďalší").join(NA_STIAHNUTIE)).unwrap();
        assert_eq!(v.stav().priecinok, vlastny.to_string_lossy());

        assert!(v.uloz(DOBRY).is_err(), "bez potvrdenia sa nič nezapisuje");
        assert!(!vlastny.exists());
        assert!(v.potvrd().unwrap().nastaveny);
        let prvy = v.uloz(DOBRY).unwrap();
        assert!(prvy.starts_with("vyber-relacii-20261226T") && prvy.ends_with("Z.json"), "{prvy}");
        let druhy = v.uloz(DOBRY).unwrap();
        assert!(druhy.ends_with("Z-2.json"), "{druhy}");
        assert_eq!(fs::read(vlastny.join(&prvy)).unwrap(), DOBRY);
        assert_eq!(fs::read_dir(&vlastny).unwrap().count(), 2, "po uložení neostane rozpísaný súbor");

        assert_eq!(v.zmen().unwrap().priecinok, vlastny.to_string_lossy(), "zrušené okno nič nezmení");
        *system.vyberie.lock().unwrap() = Some(cudzi.clone());
        assert_eq!(v.zmen().unwrap().priecinok, cudzi.to_string_lossy());
        v.uloz(DOBRY).unwrap();
        assert_eq!(fs::read_dir(&cudzi).unwrap().count(), 1);
    }

    #[test]
    fn stav_od_ineho_programu_sa_iba_cita() {
        let d = priecinok();
        let v = Vyber::novy(d.0.join("nastavenie.txt"), Arc::new(Vymyslene { videa: Some(d.0.clone()), vyberie: Mutex::default() }), rucne_hodiny().0);
        let cesta = PathBuf::from(v.stav().priecinok);
        fs::create_dir_all(&cesta).unwrap();
        let subor = cesta.join(SUBOR_STAVU);
        let dobry = br#"{"format":"stav-relacii","verzia":1,"relacie":[]}"#;
        fs::write(&subor, dobry).unwrap();
        assert!(v.stav_relacii().is_none(), "priečinok divák ešte nepotvrdil");
        v.potvrd().unwrap();
        assert_eq!(v.stav_relacii().as_deref(), Some(&dobry[..]));
        v.uloz(DOBRY).unwrap();
        assert_eq!(fs::read(&subor).unwrap(), dobry, "uloženie výberu stav nemení");
        for zly in [&b""[..], b"nic", b"[]", br#"{"format":"iny"}"#, &vec![b' '; NAJVIAC + 1]] {
            fs::write(&subor, zly).unwrap();
            assert!(v.stav_relacii().is_none());
        }
        fs::remove_file(&subor).unwrap();
        assert!(v.stav_relacii().is_none());
    }

    #[test]
    fn moje_stanice_vo_vlastnych_suboroch() {
        let d = priecinok();
        let v = Vyber::novy(d.0.join("nastavenie.txt"), Arc::new(Vymyslene { videa: Some(d.0.clone()), vyberie: Mutex::default() }), rucne_hodiny().0);
        let nase = br#"{"format":"moje-stanice","verzia":1,"zmenene":5,"stanice":[{"stanica":"a","nazovStanice":"Javor"}]}"#;
        assert!(v.uloz_nas(Druh::Stanice, nase).is_err() && v.cudzie(Druh::Stanice, "").is_none(), "priečinok divák ešte nepotvrdil");
        v.potvrd().unwrap();
        let cesta = PathBuf::from(v.stav().priecinok);
        v.uloz_nas(Druh::Stanice, nase).unwrap();
        assert_eq!(fs::read(cesta.join("moje-stanice-vecernica.json")).unwrap(), nase);
        assert_eq!(fs::read_dir(&cesta).unwrap().count(), 1, "po uložení neostane rozpísaný súbor");
        for zly in [&b""[..], b"{}", br#"{"format":"moje-stanice","verzia":2,"zmenene":5,"stanice":[]}"#, br#"{"format":"moje-stanice","verzia":1,"zmenene":-5,"stanice":[]}"#, br#"{"format":"moje-stanice","verzia":1,"zmenene":5,"stanice":["a"]}"#, &vec![b' '; NAJVIAC + 1]] {
            assert!(v.uloz_nas(Druh::Stanice, zly).is_err());
        }

        // náš súbor sa medzi cudzími neukáže
        let bez = v.cudzie(Druh::Stanice, "").unwrap();
        assert_eq!(bez["subory"], json!([]));
        let cudzi = br#"{"format":"moje-stanice","verzia":1,"zmenene":9,"stanice":[]}"#;
        let subor = cesta.join("moje-stanice-druhy.json");
        fs::write(&subor, cudzi).unwrap();
        fs::write(cesta.join("moje-stanice-treti.json.nove"), cudzi).unwrap();
        fs::write(cesta.join("moje-stanice-zly.json"), b"{").unwrap();
        fs::write(cesta.join("stav-relacii.json"), br#"{"format":"stav-relacii"}"#).unwrap();
        let s = v.cudzie(Druh::Stanice, bez["znacka"].as_str().unwrap()).unwrap();
        assert_eq!((s["subory"].as_array().unwrap().len(), &s["subory"][0]["zmenene"]), (1, &json!(9)));
        let znacka = s["znacka"].as_str().unwrap();
        assert!(v.cudzie(Druh::Stanice, znacka).is_none(), "bez zmeny sa nič nečíta");
        v.uloz_nas(Druh::Stanice, nase).unwrap();
        assert!(v.cudzie(Druh::Stanice, znacka).is_none(), "vlastný zápis nie je cudzia zmena");
        assert_eq!(fs::read(&subor).unwrap(), cudzi);
        fs::remove_file(&subor).unwrap();
        assert_eq!(v.cudzie(Druh::Stanice, znacka).unwrap()["subory"], json!([]));
    }

    #[test]
    fn stav_titulov_a_odporucania() {
        let d = priecinok();
        let v = Vyber::novy(d.0.join("nastavenie.txt"), Arc::new(Vymyslene { videa: Some(d.0.clone()), vyberie: Mutex::default() }), rucne_hodiny().0);
        v.potvrd().unwrap();
        let cesta = PathBuf::from(v.stav().priecinok);
        fs::create_dir_all(&cesta).unwrap();
        let tituly = br#"{"format":"stav-titulov","verzia":1,"zariadenie":"k7m2q9xd","tituly":[]}"#;
        let plagaty = br#"{"format":"odporucania","verzia":1,"vytvorene":5,"zostava":"plagaty","relacie":[]}"#;
        v.uloz_nas(Druh::Tituly, tituly).unwrap();
        v.uloz_nas(Druh::Odporucania, plagaty).unwrap();
        assert_eq!(fs::read(cesta.join("stav-titulov-vecernica.json")).unwrap(), tituly);
        assert_eq!(fs::read(cesta.join("odporucania-plagaty-vecernica.json")).unwrap(), plagaty);
        for (druh, zly) in [
            (Druh::Tituly, &br#"{"format":"stav-titulov","verzia":1,"tituly":[]}"#[..]),
            (Druh::Tituly, plagaty),
            (Druh::Odporucania, br#"{"format":"odporucania","verzia":1,"vytvorene":5,"zostava":"../plagaty","relacie":[]}"#),
            (Druh::Odporucania, br#"{"format":"odporucania","verzia":1,"zostava":"plagaty","relacie":[]}"#),
        ] {
            assert!(v.uloz_nas(druh, zly).is_err());
        }
        assert_eq!(v.cudzie(Druh::Tituly, "").unwrap()["subory"], json!([]), "náš súbor sa medzi cudzími neukáže");
        // jeden súbor môže mať viac ako megabajt
        let velky = format!(r#"{{"format":"stav-titulov","verzia":1,"zariadenie":"aaaaaaaa","tituly":[{}]}}"#, vec![r#"{"tmdb":"movie/1"}"#; 90_000].join(","));
        assert!(velky.len() > NAJVIAC);
        fs::write(cesta.join("stav-titulov-druhy.json"), &velky).unwrap();
        fs::write(cesta.join("odporucania-tyzden-druhy.json"), plagaty).unwrap();
        assert_eq!(v.cudzie(Druh::Tituly, "").unwrap()["subory"][0]["tituly"].as_array().unwrap().len(), 90_000);
        assert_eq!(v.cudzie(Druh::Odporucania, "").unwrap()["subory"].as_array().unwrap().len(), 1);
        assert_eq!(v.cudzie(Druh::Stanice, "").unwrap()["subory"], json!([]));
    }

    #[test]
    fn iny_obsah_sa_neulozi() {
        let d = priecinok();
        let v = Vyber::novy(d.0.join("nastavenie.txt"), Arc::new(Vymyslene { videa: Some(d.0.clone()), vyberie: Mutex::default() }), rucne_hodiny().0);
        v.potvrd().unwrap();
        for zly in [&b""[..], b"{}", b"MZ", br#"{"format":"vyber-relacii","verzia":1,"relacie":[]}"#, br#"{"format":"vyber-relacii","verzia":2,"relacie":[{}]}"#, br#"{"format":"iny","verzia":1,"relacie":[{}]}"#, br#"{"format":"vyber-relacii","verzia":1,"relacie":["x"]}"#] {
            assert!(v.uloz(zly).is_err(), "{}", String::from_utf8_lossy(zly));
        }
        assert!(v.uloz(&vec![b' '; NAJVIAC + 1]).is_err());
    }
}

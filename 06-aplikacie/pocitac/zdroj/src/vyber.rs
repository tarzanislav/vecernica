// SPDX-License-Identifier: Apache-2.0
//! Relácie, ktoré divák označil na stiahnutie, sa uložia ako súbor do priečinka, odkiaľ si ich
//! vezme iný program. Formát `vyber-relacii` opisuje `03-data/ROZHRANIE.md`.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use serde_json::Value;

use crate::Hodiny;

/// Podpriečinok, z ktorého si relácie berie iný program.
const NA_STIAHNUTIE: &str = "Na stiahnutie";
const NAJVIAC: usize = 1024 * 1024;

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
        crate::zapis(&self.volba, text.as_bytes()).map_err(|_| "Priečinok sa nepodarilo zapamätať.")?;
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
        crate::zapis(&priecinok.join(&meno), telo).map_err(|e| format!("Súbor sa nepodarilo uložiť: {e}."))?;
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

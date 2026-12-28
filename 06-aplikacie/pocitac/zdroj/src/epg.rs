// SPDX-License-Identifier: Apache-2.0
//! Vlastný program diváka od jeho poskytovateľa. Raz za deň sa stiahne z adresy, ktorú si divák
//! nastavil. Adresa je zašifrovaná, stránke sa nikdy nevráti a nie je ani v chybách.

use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::Hodiny;
use crate::setrnost::DEN;
use crate::siet::{Adresa, Chyba, Siet};
use crate::trezor::{self, Trezor};

pub const NAJVIAC: u64 = 256 * 1024 * 1024;
const HODINA: u64 = DEN / 24;
/// Nový program sa berie najskôr po toľkom čase, po neúspechu sa skúsi za tri hodiny.
const PLATNOST: u64 = 20 * HODINA;
const PO_NEUSPECHU: u64 = 3 * HODINA;
/// Zoznam staníc M3U býva s videotékou, väčší už nie je zoznam.
const NAJVIAC_ZOZNAM: u64 = 64 * 1024 * 1024;
/// Ani na povel sa poskytovateľa nepýtame častejšie.
const NA_POVEL: u64 = HODINA / 6;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Stav {
    /// posledný pokus
    pokus: u64,
    /// kedy poskytovateľ naposledy potvrdil, že máme čerstvý program
    overene: u64,
    /// kedy sa stiahol súbor, ktorý máme
    stiahnute: u64,
    etag: Option<String>,
    /// dovtedy si server praje pokoj
    pokoj: u64,
    chyba: Option<String>,
}

pub struct MojEpg {
    priecinok: PathBuf,
    siet: Arc<dyn Siet>,
    trezor: Arc<dyn Trezor>,
    hodiny: Hodiny,
    /// Naraz beží iba jedno sťahovanie.
    beh: Mutex<()>,
}

impl MojEpg {
    pub fn novy(priecinok: PathBuf, siet: Arc<dyn Siet>, trezor: Arc<dyn Trezor>, hodiny: Hodiny) -> Self {
        Self { priecinok, siet, trezor, hodiny, beh: Mutex::new(()) }
    }

    fn adresa(&self) -> Option<Adresa> {
        Adresa::precitaj(&trezor::nacitaj_text(&*self.trezor, &self.priecinok.join("adresa"))?)
    }

    pub fn subor(&self) -> PathBuf {
        self.priecinok.join("program")
    }

    fn precitaj(&self) -> Stav {
        let stav: Stav = fs::read(self.priecinok.join("stav.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        if self.subor().is_file() { stav } else { Stav { overene: 0, stiahnute: 0, etag: None, ..stav } }
    }

    fn uloz(&self, stav: &Stav) -> Result<(), String> {
        serde_json::to_vec(stav)
            .map_err(std::io::Error::other)
            .and_then(|b| crate::zapis(&self.priecinok.join("stav.json"), &b))
            .map_err(|_| "Na disk sa nedá zapisovať.".to_owned())
    }

    /// Čo smie vedieť stránka: či je adresa nastavená, nie aká je.
    pub fn stav(&self) -> Value {
        let (adresa, s) = (self.adresa(), self.precitaj());
        let cas = |c: u64| (c > 0).then_some(c);
        json!({
            "adresa": adresa.is_some(),
            "nesifrovane": adresa.is_some_and(|a| !a.sifrovane),
            "stiahnute": cas(s.stiahnute),
            "overene": cas(s.overene),
            "chyba": s.chyba,
            "stanice": self.priecinok.join("stanice").is_file(),
        })
    }

    /// Uloží novú adresu a zabudne, čo prišlo zo starej. Prázdna sťahovanie vypne.
    pub fn nastav(&self, text: &str) -> Result<(), String> {
        let Ok(_beh) = self.beh.try_lock() else { return Err("Program sa práve sťahuje, chvíľu počkaj.".to_owned()) };
        let adresa = text.trim();
        if !adresa.is_empty() && Adresa::precitaj(adresa).is_none() {
            return Err("Toto nevyzerá ako adresa programu. Začína sa http:// alebo https://.".to_owned());
        }
        for meno in ["adresa", "stav.json", "program", "program.nove", "stanice"] {
            match fs::remove_file(self.priecinok.join(meno)) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err("Starú adresu sa nepodarilo zmazať.".to_owned()),
                _ => {}
            }
        }
        if adresa.is_empty() {
            return Ok(());
        }
        trezor::uloz_text(&*self.trezor, &self.priecinok.join("adresa"), &adresa_programu(adresa))
    }

    /// Stanice zo zoznamu M3U bez adries vysielania. Stránka si ich vezme raz.
    pub fn stanice(&self) -> Option<Vec<u8>> {
        let subor = self.priecinok.join("stanice");
        let v = fs::read(&subor).ok()?;
        let _ = fs::remove_file(subor);
        Some(v)
    }

    /// Stiahne čerstvý program, ak je na to čas. `hned` je povel diváka.
    pub fn obnov(&self, hned: bool) -> Result<(), String> {
        let Ok(_beh) = self.beh.try_lock() else { return Err("Program sa práve sťahuje.".to_owned()) };
        let Some(adresa) = self.adresa() else { return Err("Adresa programu nie je nastavená.".to_owned()) };
        let (teraz, mut stav) = ((self.hodiny)(), self.precitaj());
        // Hodiny posunuté dozadu nesmú sťahovanie zastaviť navždy.
        let uplynulo = |od: u64| if od > teraz { u64::MAX } else { teraz - od };
        if stav.pokoj > teraz && stav.pokoj - teraz <= DEN {
            return if hned { Err("Poskytovateľ si želá pokoj, skús to neskôr.".to_owned()) } else { Ok(()) };
        }
        if hned && uplynulo(stav.pokus) < NA_POVEL {
            return Err("Program sa sťahoval pred chvíľou, skús to o pár minút.".to_owned());
        }
        if !hned && (uplynulo(stav.overene) < PLATNOST || uplynulo(stav.pokus) < PO_NEUSPECHU) {
            return Ok(());
        }
        // Pokus sa zapíše vopred, aby sa po páde programu nezačal hneď ďalší.
        stav.pokus = teraz;
        self.uloz(&stav)?;
        let vysledok = match self.stiahni(&adresa, &mut stav) {
            Ok(None) => Ok(()),
            // Divák zadal zoznam staníc. Odteraz platí adresa programu, ktorá je v ňom.
            Ok(Some(adresa)) => trezor::uloz_text(&*self.trezor, &self.priecinok.join("adresa"), &adresa).and_then(|()| {
                let adresa = Adresa::precitaj(&adresa).ok_or("Adresa programu v zozname staníc je chybná.")?;
                match self.stiahni(&adresa, &mut stav)? {
                    None => Ok(()),
                    Some(_) => Err("Adresa programu v zozname staníc vedie na ďalší zoznam.".to_owned()),
                }
            }),
            Err(preco) => Err(preco),
        };
        stav.chyba = vysledok.as_ref().err().cloned();
        if vysledok.is_ok() {
            stav.overene = (self.hodiny)();
        }
        self.uloz(&stav)?;
        vysledok
    }

    /// Keď príde zoznam staníc namiesto programu, vráti adresu programu z neho.
    fn stiahni(&self, adresa: &Adresa, stav: &mut Stav) -> Result<Option<String>, String> {
        let nove = self.priecinok.join("program.nove");
        let zapis = |_| "Na disk sa nedá zapisovať.".to_owned();
        let mut von = BufWriter::new(File::create(&nove).map_err(zapis)?);
        let o = self.siet.stiahni_vlastne(adresa, stav.etag.as_deref(), NAJVIAC, &mut von);
        let zapisane = von.flush().map_err(zapis);
        drop(von);
        let v = (|| {
            let o = o.map_err(|e| match e {
                Chyba::Privelka => "Súbor od poskytovateľa je priveľký.".to_owned(),
                Chyba::Nedostupny(preco) => format!("Program sa nestiahol: {preco}."),
                Chyba::Zastavene => "Sťahovanie sa zastavilo.".to_owned(),
            })?;
            stav.pokoj = o.cakaj.map_or(0, |c| stav.pokus + u64::try_from(c.as_millis()).unwrap_or(DEN).min(DEN));
            match o.stav {
                200 => {}
                304 if stav.etag.is_some() => return Ok(None),
                401 | 403 => return Err("Poskytovateľ prístup odmietol. Skontroluj, či adresa ešte platí.".to_owned()),
                404 | 410 => return Err("Na tejto adrese program nie je.".to_owned()),
                kod => return Err(format!("Server poskytovateľa odpovedal chybou {kod}.")),
            }
            zapisane?;
            if over_zaciatok(&nove)? == Druh::Zoznam {
                return self.prevezmi_zoznam(&nove).map(Some);
            }
            fs::rename(&nove, self.subor()).map_err(|_| "Na disk sa nedá zapisovať.".to_owned())?;
            stav.stiahnute = (self.hodiny)().max(stav.stiahnute.saturating_add(1));
            stav.etag = o.etag.filter(|e| e.len() < 200 && e.bytes().all(|b| (0x20..=0x7e).contains(&b)));
            Ok(None)
        })();
        let _ = fs::remove_file(&nove);
        v
    }

    /// Zo zoznamu staníc ostanú iba riadky s názvami. Adresy vysielania s heslom sa neuložia.
    fn prevezmi_zoznam(&self, subor: &Path) -> Result<String, String> {
        let velky = fs::metadata(subor).map_or(true, |m| m.len() > NAJVIAC_ZOZNAM);
        let text = if velky { None } else { fs::read(subor).ok() }.ok_or("Zoznam staníc je priveľký alebo sa nedá prečítať.")?;
        let text = String::from_utf8_lossy(&text);
        let adresa = text.lines().next().and_then(adresa_zo_zoznamu).ok_or(
            "V zozname staníc nie je adresa programu (EPG). Skús ju nájsť u poskytovateľa a zadaj ju samostatne.",
        )?;
        let mut stanice = String::from("#EXTM3U\n");
        let mut info = None;
        for r in text.lines().map(str::trim) {
            if r.starts_with("#EXTINF") {
                info = Some(r);
            } else if !r.is_empty() && !r.starts_with('#')
                && let Some(i) = info.take().filter(|_| !z_videoteky(r)) {
                    stanice.push_str(&iba_nazov(i));
                }
        }
        crate::zapis(&self.priecinok.join("stanice"), stanice.as_bytes()).map_err(|_| "Na disk sa nedá zapisovať.".to_owned())?;
        Ok(adresa)
    }
}

fn udaj<'r>(riadok: &'r str, meno: &str) -> Option<&'r str> {
    let (_, zvysok) = riadok.split_once(&format!("{meno}=\""))?;
    zvysok.split('"').next()
}

fn adresa_zo_zoznamu(prvy: &str) -> Option<String> {
    ["x-tvg-url", "url-tvg", "tvg-url"]
        .iter()
        .filter_map(|m| udaj(prvy, m))
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .find(|a| Adresa::precitaj(a).is_some())
        .map(ToOwned::to_owned)
}

/// Filmy a seriály na vyžiadanie nie sú stanice.
fn z_videoteky(adresa: &str) -> bool {
    let a = adresa.to_ascii_lowercase();
    ["/movie/", "/series/", "/vod/"].iter().any(|c| a.contains(c)) || [".mp4", ".mkv", ".avi"].iter().any(|k| a.ends_with(k))
}

/// Názov, id, číslo a skupina. Ostatné údaje sa zahodia, aj v nich bývajú adresy s heslom.
fn iba_nazov(info: &str) -> String {
    let za_udajmi = info.rfind('"').map_or(0, |i| i + 1);
    let nazov = info[za_udajmi..].split_once(',').map_or("", |(_, n)| n.trim());
    let hodnota = |m| udaj(info, m).filter(|h| !h.contains("://")).unwrap_or_default();
    if nazov.is_empty() || nazov.contains("://") {
        return String::new();
    }
    format!("#EXTINF:-1 tvg-id=\"{}\" tvg-chno=\"{}\" group-title=\"{}\",{nazov}\nx\n", hodnota("tvg-id"), hodnota("tvg-chno"), hodnota("group-title"))
}

#[derive(Debug, PartialEq, Eq)]
enum Druh {
    Program,
    Zoznam,
}

/// Divák často pozná iba adresu zoznamu staníc. Pri bežnom tvare je program na tom istom serveri vedľa.
fn adresa_programu(adresa: &str) -> String {
    let Some((zaciatok, dotaz)) = adresa.split_once("/get.php?") else { return adresa.to_owned() };
    let udaj = |k: &str| dotaz.split('&').find(|c| c.split_once('=').is_some_and(|(m, h)| m == k && !h.is_empty()));
    match (udaj("username"), udaj("password")) {
        (Some(meno), Some(heslo)) => format!("{zaciatok}/xmltv.php?{meno}&{heslo}"),
        _ => adresa.to_owned(),
    }
}

/// Je to XML, jeho stlačená podoba alebo zoznam staníc? Prihlasovacia stránka program nenahradí.
fn over_zaciatok(subor: &Path) -> Result<Druh, String> {
    let mut b = [0_u8; 512];
    let n = File::open(subor).and_then(|mut f| f.read(&mut b)).unwrap_or(0);
    let zaciatok = &b[..n];
    if zaciatok.starts_with(&[0x1f, 0x8b]) || zaciatok.starts_with(&[0xff, 0xfe]) || zaciatok.starts_with(&[0xfe, 0xff]) {
        return Ok(Druh::Program);
    }
    let text = String::from_utf8_lossy(zaciatok).trim_start_matches('\u{feff}').trim_start().to_ascii_lowercase();
    if text.starts_with("#extm3u") {
        return Ok(Druh::Zoznam);
    }
    if (text.starts_with("<?xml") || text.starts_with("<tv") || text.starts_with("<!doctype tv") || text.starts_with("<!--")) && !text.contains("<html") {
        return Ok(Druh::Program);
    }
    Err("Poskytovateľ poslal niečo iné než program.".to_owned())
}

#[cfg(test)]
mod skusky {
    use super::*;
    use crate::most::skusky::{Obrat, Priecinok, Server, priecinok, rucne_hodiny};
    use crate::siet::Odpoved;
    use std::time::Duration;

    const ADRESA: &str = "http://server.invalid:8080/xmltv.php?username=ja&password=tajne";
    const XML: &[u8] = b"\xef\xbb\xbf<?xml version=\"1.0\"?><tv></tv>";

    fn moje(d: &Priecinok, s: &Arc<Server>, h: Hodiny) -> MojEpg {
        MojEpg::novy(d.0.join("moj-epg"), s.clone(), Arc::new(Obrat), h)
    }

    #[test]
    fn raz_za_den_a_adresa_ostane_tajna() {
        let (d, (h, posun)) = (priecinok(), rucne_hodiny());
        let s = Server::novy(|o| {
            let pozna = o.hlavicky.iter().any(|(k, v)| *k == "If-None-Match" && *v == "\"a\"");
            Ok(if pozna { Odpoved { stav: 304, ..Odpoved::default() } } else { Odpoved { stav: 200, telo: XML.to_vec(), etag: Some("\"a\"".into()), cakaj: None } })
        });
        let m = moje(&d, &s, h);
        assert_eq!(m.stav()["adresa"], json!(false));
        assert!(m.obnov(false).is_err());
        m.nastav(ADRESA).unwrap();
        for _ in 0..3 {
            m.obnov(false).unwrap();
        }
        assert_eq!(s.pocet(), 1);
        assert_eq!(s.otazky.lock().unwrap()[0].0, "server.invalid/xmltv.php?username=ja&password=tajne");
        assert_eq!(fs::read(m.subor()).unwrap(), XML);
        let stav = m.stav();
        assert!(stav["stiahnute"].is_u64() && stav["nesifrovane"] == json!(true) && stav["chyba"].is_null());
        assert!(!stav.to_string().contains("tajne") && !stav.to_string().contains("server"));
        assert!(m.obnov(true).unwrap_err().contains("pred chvíľou"));
        // na druhý deň sa server iba opýta, či je niečo nové
        posun(21 * HODINA);
        m.obnov(false).unwrap();
        assert_eq!((s.pocet(), m.stav()["stiahnute"] == stav["stiahnute"], m.stav()["overene"] == stav["overene"]), (2, true, false));
        for s in fs::read_dir(d.0.join("moj-epg")).unwrap().flatten() {
            let b = fs::read(s.path()).unwrap();
            assert!(!b.windows(5).any(|w| w == b"tajne"), "{:?}", s.path());
        }
        m.nastav("").unwrap();
        assert!(!m.subor().exists() && m.stav()["adresa"] == json!(false));
        assert_eq!(fs::read_dir(d.0.join("moj-epg")).unwrap().count(), 0);
    }

    #[test]
    fn neuspech_stary_program_nezmaze_a_server_nezahlti() {
        let (d, (h, posun)) = (priecinok(), rucne_hodiny());
        let s = Server::novy(|_| Err(Chyba::Nedostupny("neprišlo nič".into())));
        let m = moje(&d, &s, h.clone());
        m.nastav(ADRESA).unwrap();
        fs::write(m.subor(), XML).unwrap();
        for _ in 0..24 {
            let _ = m.obnov(false);
            posun(HODINA);
        }
        assert_eq!(s.pocet(), 8);
        assert_eq!(fs::read(m.subor()).unwrap(), XML);
        assert_eq!(m.stav()["chyba"], json!("Program sa nestiahol: neprišlo nič."));
        for (stav, telo, veta) in [(403, "", "odmietol"), (404, "", "nie je"), (500, "", "chybou 500"), (200, "#EXTM3U\n", "nie je adresa programu"), (200, "<!DOCTYPE html><html>", "niečo iné"), (200, "", "niečo iné")] {
            let s = Server::novy(move |_| Ok(Odpoved { stav, telo: telo.into(), ..Odpoved::default() }));
            posun(DEN);
            let chyba = moje(&d, &s, h.clone()).obnov(false).unwrap_err();
            assert!(chyba.contains(veta) && !chyba.contains("tajne"), "{chyba}");
            assert_eq!(fs::read(m.subor()).unwrap(), XML);
        }
    }

    #[test]
    fn zoznam_stanic_da_adresu_aj_nazvy() {
        let (d, (h, _)) = (priecinok(), rucne_hodiny());
        let s = Server::novy(|o| {
            let zoznam = "#EXTM3U url-tvg=\"ftp://x/,http://server.invalid/epg.xml?p=tajne\"\r\n#EXTINF:-1 tvg-id=\"7\" catchup-source=\"http://a/tajne\" group-title=\"SK\",Lesná\r\n#EXTGRP:x\r\nhttp://server.invalid/ja/tajne/7\r\n#EXTINF:-1,Film\r\nhttp://server.invalid/movie/ja/tajne/1.mkv\r\n";
            let telo = if o.cesta.starts_with("/zoznam") { zoznam.as_bytes() } else { XML };
            Ok(Odpoved { stav: 200, telo: telo.to_vec(), ..Odpoved::default() })
        });
        let m = moje(&d, &s, h);
        m.nastav("http://server.invalid/zoznam.m3u").unwrap();
        m.obnov(true).unwrap();
        assert_eq!(s.otazky.lock().unwrap().iter().map(|o| o.0.as_str()).collect::<Vec<_>>(), ["server.invalid/zoznam.m3u", "server.invalid/epg.xml?p=tajne"]);
        assert_eq!(fs::read(m.subor()).unwrap(), XML);
        assert_eq!(m.stav()["stanice"], json!(true));
        assert_eq!(String::from_utf8(m.stanice().unwrap()).unwrap(), "#EXTM3U\n#EXTINF:-1 tvg-id=\"7\" tvg-chno=\"\" group-title=\"SK\",Lesná\nx\n");
        assert!(m.stanice().is_none() && m.stav()["stanice"] == json!(false));
    }

    #[test]
    fn pokoj_a_adresa_zoznamu() {
        let (d, (h, posun)) = (priecinok(), rucne_hodiny());
        let s = Server::novy(|_| Ok(Odpoved { stav: 429, cakaj: Some(Duration::from_secs(6 * 3600)), ..Odpoved::default() }));
        let m = moje(&d, &s, h);
        assert!(m.nastav("moj-server/x").is_err());
        m.nastav("http://server.invalid/get.php?username=ja&password=tajne&type=m3u_plus").unwrap();
        assert!(m.obnov(false).is_err());
        assert_eq!(s.otazky.lock().unwrap()[0].0, "server.invalid/xmltv.php?username=ja&password=tajne");
        posun(5 * HODINA);
        assert!(m.obnov(false).is_ok() && m.obnov(true).is_err());
        assert_eq!(s.pocet(), 1);
        posun(2 * HODINA);
        assert!(m.obnov(false).is_err());
        assert_eq!(s.pocet(), 2);
    }
}

// SPDX-License-Identifier: Apache-2.0
//! Prenos medzi počítačmi jedného človeka cez službu „výmena“. Služba ukladá iba šifrované záznamy,
//! nepozná ich obsah ani to, komu patria.
//!
//! - predvolene vypnutý; adresu služby zadá človek, v kóde nie je,
//! - adresa a kód domácnosti sú v úschove systému, nikdy nie v spoločnom priečinku ani vo výpisoch;
//!   zakladací kód sa neukladá vôbec,
//! - čo sa posiela a čo s prijatým, rozhoduje stránka programu; tu je šifrovanie, sieť a poradie krokov,
//! - na pozadí nič nebeží: služba sa pýta, iba kým je program otvorený, a najviac raz za [`KOLO`].

mod klient;
mod kod;
mod obal;
#[cfg(test)]
pub(crate) mod skusky;

use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};

use crate::Hodiny;
use crate::siet::{Adresa, Otazka, Siet};
use crate::trezor::{self, Trezor};
use klient::{Klient, Kolo, Odpoved, Okolie, Sluzba, Stav, Volanie, Zalozenie, Zastavene, Zrusenie};
use kod::Tajomstvo;
use obal::Kluce;

/// Najväčšia odpoveď služby: jedna strana zmien má do 750 000 znakov.
const NAJVIAC_ODPOVED: usize = 4 << 20;
const KOLO: u64 = 5 * 60_000;
/// Keď sa človek dlho nevrátil do okna.
const KOLO_POKOJ: u64 = 30 * 60_000;
/// Keď je čo zapísať alebo sa človek práve vrátil do okna.
const KOLO_SKOR: u64 = 60_000;
/// Koľko vlastných záznamov smie stránka naraz žiadať.
const NAJVIAC_NASICH: usize = 120;

/// Pod akým názvom si programy v jednom počítači odovzdajú pozvánku. Testovacia domácnosť má vlastný.
const POZVANKA: &str = "vymena/v1/domacnost";
const POZVANKA_TESTU: &str = "vymena/v1/domacnost-skuska";

/// Kam a s akým tajomstvom sa program pripája.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Pripojenie {
    server: String,
    tajomstvo: Tajomstvo,
}

impl Pripojenie {
    /// Adresa služby je iba `https://` a meno servera.
    fn server(t: &str) -> Option<String> {
        let a = Adresa::precitaj(t)?;
        let cista = a.sifrovane && a.port == 443 && a.cesta == "/" && a.server.contains('.') && !a.server.ends_with(['.', '-']);
        cista.then_some(a.server)
    }

    /// Pozvánka je adresa a kód v jednom texte, v ľubovoľnom poradí.
    fn citaj(t: &str) -> Result<Self, String> {
        let (adresy, kod): (Vec<&str>, Vec<&str>) = t.split_whitespace().partition(|s| s.contains("://"));
        let server = match adresy[..] {
            [a] => Self::server(a),
            _ => None,
        };
        let server = server.ok_or("V pozvánke chýba adresa, ktorá sa začína https://.")?;
        let tajomstvo = Tajomstvo::z_kodu(&kod.concat()).ok_or("Kód v pozvánke nesedí, pravdepodobne je v ňom preklep.")?;
        Ok(Self { server, tajomstvo })
    }

    fn text(&self) -> String {
        format!("https://{} {}", self.server, self.tajomstvo.kod())
    }
}

/// Zapnutý prenos.
struct Beh {
    kam: Pripojenie,
    klient: Klient,
    zariadenie: String,
    /// stránka už dostala späť, čo pred spustením odišlo
    vratene: bool,
    /// kedy sa naposledy začalo kolo, v milisekundách
    posledne: Option<u64>,
    kolo: Option<Kolo>,
    uspech: Option<i64>,
}

pub struct Vymena {
    pozvanka: &'static str,
    tajne: PathBuf,
    subor: PathBuf,
    siet: Arc<dyn Siet>,
    system: Arc<dyn Trezor>,
    hodiny: Hodiny,
    /// Tajomstvo domácnosti, ktorá sa zakladá. Keď odpoveď nepríde, na serveri už môže byť, preto sa skúsi to isté.
    zaklada: PathBuf,
    beh: Mutex<Option<Beh>>,
}

/// Čo pošle stránka pri každom kole.
#[derive(Deserialize)]
struct Ziadost {
    zariadenie: String,
    /// chýba, kým si stránka iba prečíta, čo je inde; naše záznamy vtedy ostanú, ako sú
    zaznamy: Option<Vec<NasZaznam>>,
    /// mená zmiznutých cudzích záznamov, ktoré už stránka prevzala
    #[serde(default)]
    prevzate: Vec<String>,
    /// naše záznamy, ktoré stránka spojila s novším obsahom zo servera
    #[serde(default)]
    spojene: Vec<String>,
    /// začiatky názvov záznamov, ktoré stránka po novom spustení najprv spojí s tým, čo už odišlo
    #[serde(default)]
    vratit: Vec<String>,
    /// podľa čoho sa pozná, či sa cudzie záznamy zmenili
    #[serde(default)]
    znacka: String,
    /// `okno` = človek sa práve vrátil, `pokoj` = dlho v okne nič nerobil, `hned` = povel človeka
    #[serde(default)]
    kedy: String,
}
#[derive(Deserialize)]
struct NasZaznam {
    nazov: String,
    obsah: String,
    /// najmenší odstup dvoch zápisov v sekundách
    odstup: u32,
}
#[derive(Deserialize)]
struct Nove {
    zariadenie: String,
    #[serde(default)]
    adresa: String,
    #[serde(default)]
    kod: String,
}

/// Skutočná služba cez sieť systému.
struct Web<'a> {
    siet: &'a dyn Siet,
    server: &'a str,
}

impl Sluzba for Web<'_> {
    fn volaj(&mut self, v: &Volanie<'_>) -> Option<Odpoved> {
        let pristup = format!("Bearer {}", v.pristup);
        let mut hlavicky = vec![("Authorization", pristup.as_str())];
        hlavicky.extend(v.hlavicka.as_ref().map(|(k, h)| (*k, h.as_str())));
        hlavicky.extend(v.telo.map(|_| ("Content-Type", "text/plain")));
        let otazka = Otazka { server: self.server, cesta: &v.cesta, hlavicky: &hlavicky, najviac: NAJVIAC_ODPOVED, presmerovanie: false };
        let o = self.siet.volaj(v.metoda, &otazka, v.telo.unwrap_or_default().as_bytes()).ok()?;
        let pockaj_s = o.cakaj.map(|c| i64::try_from(c.as_secs()).unwrap_or(i64::MAX));
        Some(Odpoved { stav: o.stav, pockaj_s, telo: String::from_utf8(o.telo).ok()? })
    }
}

struct Pocitac<'a> {
    teraz: i64,
    subor: &'a PathBuf,
}

impl Okolie for Pocitac<'_> {
    fn teraz(&self) -> i64 {
        self.teraz
    }
    fn uloz(&mut self, s: &Stav) {
        // Bez uloženia sa po páde iba zopakuje práca, poradie rastie podľa času.
        let _ = crate::zapis_trvalo(self.subor, s.zapis().as_bytes());
    }
    fn pockaj(&mut self, s: i64) {
        std::thread::sleep(Duration::from_secs(u64::try_from(s.clamp(0, 5)).unwrap_or(0)));
    }
}

fn zamkni<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn precitaj<'a, T: Deserialize<'a>>(telo: &'a [u8]) -> Result<T, String> {
    serde_json::from_slice(telo).map_err(|_| "Požiadavka sa nedá prečítať.".to_owned())
}

fn plati(zariadenie: &str) -> bool {
    zariadenie.len() == 8 && zariadenie.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

impl Vymena {
    pub fn nova(data: &std::path::Path, siet: Arc<dyn Siet>, system: Arc<dyn Trezor>, hodiny: Hodiny) -> Self {
        Self { pozvanka: POZVANKA, tajne: data.join("vymena.tajne"), subor: data.join("vymena.json"), zaklada: data.join("vymena.zaklada"), siet, system, hodiny, beh: Mutex::default() }
    }

    /// Prenos testovacieho režimu: iný priečinok aj iná pozvánka, so skutočným nemá spoločné nič.
    pub fn testu(data: &std::path::Path, siet: Arc<dyn Siet>, system: Arc<dyn Trezor>, hodiny: Hodiny) -> Self {
        Self { pozvanka: POZVANKA_TESTU, ..Self::nova(&data.join("test"), siet, system, hodiny) }
    }

    fn teraz(&self) -> i64 {
        i64::try_from((self.hodiny)() / 1000).unwrap_or(i64::MAX)
    }

    fn uschovane(&self) -> Option<Pripojenie> {
        Pripojenie::citaj(&trezor::nacitaj_text(&*self.system, &self.tajne)?).ok()
    }

    fn spolocna(&self) -> Option<Pripojenie> {
        Pripojenie::citaj(&self.system.spolocna(self.pozvanka)?).ok()
    }

    /// Čo ukázať v Nastaveniach. Kód v tom nikdy nie je.
    pub fn stav(&self) -> Value {
        // Kým beží kolo, zámok drží ono; stránka dostane jeho výsledok, tu stačí povedať, že sa pracuje.
        match self.beh.try_lock() {
            Ok(beh) => self.opis(beh.as_ref()),
            Err(_) => json!({ "stav": "pripaja" }),
        }
    }

    fn opis(&self, beh: Option<&Beh>) -> Value {
        let Some(b) = beh else {
            return match self.uschovane() {
                Some(p) => json!({ "stav": "pripaja", "adresa": format!("https://{}", p.server) }),
                None => json!({ "stav": "vypnuta" }),
            };
        };
        let stav = match b.kolo {
            None => "pripaja",
            Some(Kolo::Hotovo) if b.klient.odmietnute() => "odmietnuta",
            Some(Kolo::Hotovo) => "hotova",
            Some(Kolo::Cakaj(_)) => "caka",
            Some(Kolo::Plna) => "plna",
            Some(Kolo::Zastavene(Zastavene::Neznama)) => "neznama",
            Some(Kolo::Zastavene(Zastavene::Zrusena)) => "zrusena",
        };
        json!({ "stav": stav, "kedy": b.uspech, "adresa": format!("https://{}", b.kam.server), "odoslane": b.klient.odoslane() })
    }

    fn klient(&self, kam: &Pripojenie, zariadenie: &str, stav: Stav) -> Klient {
        Klient::novy(Kluce::z_tajomstva(&kam.tajomstvo), self.system.clone(), zariadenie, stav)
    }

    fn vypnuta(&self, beh: &Option<Beh>, zariadenie: &str) -> Result<(), String> {
        if beh.is_some() || self.uschovane().is_some() {
            return Err("Prenos medzi počítačmi je už zapnutý.".to_owned());
        }
        if plati(zariadenie) { Ok(()) } else { Err("Požiadavka sa nedá prečítať.".to_owned()) }
    }

    /// Služba tajomstvo pozná: odteraz sa pamätá a nechá sa aj pre iný program v tomto konte.
    fn zapni(&self, beh: &mut Option<Beh>, kam: Pripojenie, klient: Klient, zariadenie: &str, kolo: Option<Kolo>) -> Result<Value, String> {
        trezor::uloz_text(&*self.system, &self.tajne, &kam.text())?;
        self.system.nechaj_spolocnu(self.pozvanka, Some(&kam.text()));
        let _ = fs::remove_file(&self.zaklada);
        let uspech = kolo.map(|_| self.teraz());
        Pocitac { teraz: self.teraz(), subor: &self.subor }.uloz(klient.stav());
        *beh = Some(Beh { kam, klient, zariadenie: zariadenie.to_owned(), vratene: false, posledne: None, kolo, uspech });
        Ok(self.opis(beh.as_ref()))
    }

    /// Prvý počítač: nové náhodné tajomstvo a založenie domácnosti.
    pub fn zaloz(&self, telo: &[u8]) -> Result<Value, String> {
        let n: Nove = precitaj(telo)?;
        let mut beh = zamkni(&self.beh);
        self.vypnuta(&beh, &n.zariadenie)?;
        let server = Pripojenie::server(&n.adresa).ok_or("Adresa služby sa začína https:// a za menom servera už nič nemá.")?;
        let minule = trezor::nacitaj_text(&*self.system, &self.zaklada).and_then(|t| Pripojenie::citaj(&t).ok()).filter(|p| p.server == server);
        let kam = match minule {
            Some(p) => p,
            None => {
                let mut b = [0; 16];
                if !self.system.nahoda(&mut b) {
                    return Err("Windows nedali náhodné číslo, skús to znova.".to_owned());
                }
                let kam = Pripojenie { server, tajomstvo: Tajomstvo::nove(b) };
                trezor::uloz_text(&*self.system, &self.zaklada, &kam.text())?;
                kam
            }
        };
        let mut klient = self.klient(&kam, &n.zariadenie, Stav::default());
        match klient.zaloz(&mut Web { siet: &*self.siet, server: &kam.server }, &n.kod) {
            Zalozenie::Hotovo => self.zapni(&mut beh, kam, klient, &n.zariadenie, None),
            Zalozenie::ZlyKod => Err("Zakladací kód alebo adresa nesedí.".to_owned()),
            Zalozenie::Plno => Err("Služba už má najviac domácností, novú nezaloží.".to_owned()),
            Zalozenie::Neskor => Err("Služba teraz neodpovedá. Skús to neskôr.".to_owned()),
        }
    }

    /// Ďalší počítač: pozvánka z prvého. Prázdna znamená tú, ktorú tu nechal iný program.
    pub fn pripoj(&self, telo: &[u8]) -> Result<Value, String> {
        let n: Nove = precitaj(telo)?;
        let mut beh = zamkni(&self.beh);
        self.vypnuta(&beh, &n.zariadenie)?;
        let kam = if n.kod.trim().is_empty() { self.spolocna().ok_or("Vlož pozvánku z druhého počítača.")? } else { Pripojenie::citaj(&n.kod)? };
        let mut klient = self.klient(&kam, &n.zariadenie, Stav::default());
        let mut okolie = Pocitac { teraz: self.teraz(), subor: &self.subor };
        match klient.kolo(&mut Web { siet: &*self.siet, server: &kam.server }, &mut okolie, false) {
            k @ (Kolo::Hotovo | Kolo::Plna) => self.zapni(&mut beh, kam, klient, &n.zariadenie, Some(k)),
            Kolo::Zastavene(z) => {
                self.zabudni_stav();
                Err(match z {
                    Zastavene::Neznama => "Služba tento kód nepozná. Skontroluj pozvánku.",
                    Zastavene::Zrusena => "Táto domácnosť je už zrušená, na prvom počítači založ novú.",
                }
                .to_owned())
            }
            Kolo::Cakaj(_) => {
                self.zabudni_stav();
                Err("Služba teraz neodpovedá. Skús to neskôr.".to_owned())
            }
        }
    }

    fn zabudni_stav(&self) {
        let _ = fs::remove_file(&self.subor);
    }

    /// Je v tomto počítači už pripojený iný program? Pozvánku si programy odovzdajú cez Správcu poverení, preto sa doň
    /// pozerá iba na povel človeka, nikdy nie pri spustení.
    pub fn iny_program(&self) -> bool {
        self.spolocna().is_some()
    }

    /// Pozvánka pre ďalší počítač. Je tajná, stránka si ju pýta iba na povel človeka.
    pub fn pozvanka(&self) -> Option<String> {
        self.uschovane().map(|p| p.text())
    }

    /// Zabudne kód na tomto počítači. Údaje tu aj na serveri ostanú.
    pub fn odpoj(&self) -> Result<Value, String> {
        self.zabudni(&mut zamkni(&self.beh))
    }

    fn zabudni(&self, beh: &mut Option<Beh>) -> Result<Value, String> {
        let nase = beh.as_ref().map(|b| b.kam.clone()).or_else(|| self.uschovane());
        // Pozvánka slúži iba na odovzdanie. Program, ktorý sa už pripojil, má vlastnú kópiu.
        if nase.is_some() && self.spolocna() == nase {
            self.system.nechaj_spolocnu(self.pozvanka, None);
        }
        match fs::remove_file(&self.tajne) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err("Kód sa nepodarilo zmazať, prenos ostal zapnutý.".to_owned()),
            _ => {}
        }
        self.zabudni_stav();
        *beh = None;
        Ok(self.opis(None))
    }

    /// Zmaže všetko zo servera a domácnosť natrvalo zruší, na všetkých počítačoch.
    pub fn zmaz_vsetko(&self) -> Result<Value, String> {
        let mut beh = zamkni(&self.beh);
        let kam = beh.as_ref().map(|b| b.kam.clone()).or_else(|| self.uschovane()).ok_or("Prenos medzi počítačmi nie je zapnutý.")?;
        match self.klient(&kam, "", Stav::default()).zrus_domacnost(&mut Web { siet: &*self.siet, server: &kam.server }) {
            Zrusenie::Hotovo => self.zabudni(&mut beh),
            Zrusenie::Neznama => Err("Server tento prenos nepozná, preto na ňom nič nezmazal. Údaje v počítači ostali.".to_owned()),
            Zrusenie::Neskor => Err("Služba teraz neodpovedá, na serveri sa nič nezmazalo. Skús to neskôr.".to_owned()),
        }
    }

    /// Jedno kolo: naše záznamy dnu, cudzie von. Služba sa opýta, iba keď je na to čas.
    pub fn kolo(&self, telo: &[u8]) -> Result<Value, String> {
        let z: Ziadost = precitaj(telo)?;
        if !plati(&z.zariadenie) || z.zaznamy.iter().flatten().count() > NAJVIAC_NASICH || z.zaznamy.iter().flatten().any(|n| n.nazov.is_empty() || n.nazov.len() > 100) {
            return Err("Požiadavka sa nedá prečítať.".to_owned());
        }
        let mut zamok = zamkni(&self.beh);
        if zamok.as_ref().is_none_or(|b| b.zariadenie != z.zariadenie) {
            // Nové označenie (skopírovaný disk alebo stratené údaje stránky) sa vysporiada v klientovi.
            let stav = zamok.take().map(|b| b.klient.stav().clone());
            *zamok = self.nacitaj(&z.zariadenie, stav);
        }
        let Some(beh) = zamok.as_mut() else { return Ok(self.opis(None)) };
        z.prevzate.iter().for_each(|m| beh.klient.prevzate(m));
        z.spojene.iter().for_each(|m| beh.klient.spojene(m));
        let mut velke = Vec::new();
        if let Some(zaznamy) = &z.zaznamy {
            if !std::mem::replace(&mut beh.vratene, true) {
                beh.klient.vrat_vlastne(&z.vratit, &zaznamy.iter().map(|n| (&*n.nazov, &*n.obsah)).collect());
            }
            for n in zaznamy {
                if beh.klient.nastav(&n.nazov, &n.obsah, n.odstup.into()).is_err() {
                    velke.push(n.nazov.clone());
                }
            }
            let navyse: Vec<String> = beh.klient.nase().filter(|m| zaznamy.iter().all(|n| n.nazov != *m)).map(str::to_owned).collect();
            navyse.iter().for_each(|m| beh.klient.zmaz(m));
        }

        let hned = z.kedy == "hned";
        if hned {
            beh.klient.skus_znova();
        }
        let teraz = (self.hodiny)();
        let po = match &*z.kedy {
            "hned" => 0,
            "okno" => KOLO_SKOR,
            _ if beh.klient.treba_zapisat(self.teraz(), false) => KOLO_SKOR,
            "pokoj" => KOLO_POKOJ,
            _ => KOLO,
        };
        let cas = beh.posledne.is_none_or(|p| teraz.checked_sub(p).is_none_or(|t| t >= po));
        let prebehlo = cas && !beh.klient.stoji(self.teraz());
        if prebehlo {
            self.spusti(beh, hned);
        }
        let (cudzie, zmiznute, novsie) = (
            beh.klient.cudzie().collect::<Vec<_>>(),
            beh.klient.zmiznute().collect::<Vec<_>>(),
            beh.klient.novsie().collect::<Vec<_>>(),
        );
        let udaje = json!({ "cudzie": cudzie, "zmiznute": zmiznute, "novsie": novsie });
        let znacka = obal::odtlacok(&udaje.to_string());
        let mut v = self.opis(Some(beh));
        if let Some(o) = v.as_object_mut() {
            o.insert("prebehlo".to_owned(), prebehlo.into());
            o.insert("velke".to_owned(), velke.into());
            // Ten istý stav používa aj iný počítač: stránka si dá nové označenie.
            o.insert("kopia".to_owned(), beh.klient.skopirovany().into());
            if znacka != z.znacka {
                o.insert("udaje".to_owned(), udaje);
            }
            o.insert("znacka".to_owned(), znacka.into());
        }
        Ok(v)
    }

    fn nacitaj(&self, zariadenie: &str, stav: Option<Stav>) -> Option<Beh> {
        let kam = self.uschovane()?;
        let stav = stav.or_else(|| Stav::citaj(&fs::read_to_string(&self.subor).ok()?));
        let klient = self.klient(&kam, zariadenie, stav.unwrap_or_default());
        let kolo = klient.zastavene().map(Kolo::Zastavene);
        Some(Beh { kam, klient, zariadenie: zariadenie.to_owned(), vratene: false, posledne: None, kolo, uspech: None })
    }

    fn spusti(&self, beh: &mut Beh, hned: bool) {
        beh.posledne = Some((self.hodiny)());
        let mut okolie = Pocitac { teraz: self.teraz(), subor: &self.subor };
        let kolo = beh.klient.kolo(&mut Web { siet: &*self.siet, server: &beh.kam.server }, &mut okolie, hned);
        beh.kolo = Some(kolo);
        match kolo {
            Kolo::Hotovo | Kolo::Plna => beh.uspech = Some(self.teraz()),
            // Zrušená domácnosť sa už nikomu neponúkne.
            Kolo::Zastavene(Zastavene::Zrusena) if self.spolocna().as_ref() == Some(&beh.kam) => {
                self.system.nechaj_spolocnu(self.pozvanka, None);
            }
            _ => {}
        }
    }

    /// Program sa zatvára: zmeny, ktoré ešte čakajú na odstup, odídu hneď.
    pub fn zatvor(&self) {
        let mut zamok = zamkni(&self.beh);
        if let Some(beh) = zamok.as_mut().filter(|b| self.ma_poslat(b)) {
            self.spusti(beh, true);
        }
    }

    /// Je pri zatváraní na čo čakať?
    pub fn caka(&self) -> bool {
        self.beh.try_lock().map_or(true, |b| b.as_ref().is_some_and(|b| self.ma_poslat(b)))
    }

    fn ma_poslat(&self, b: &Beh) -> bool {
        let teraz = self.teraz();
        !b.klient.stoji(teraz) && b.klient.treba_zapisat(teraz, true)
    }
}

// SPDX-License-Identifier: Apache-2.0
//! Samočinné aktualizácie. Raz za deň sa program opýta na najnovšie vydanie, novú verziu stiahne na
//! pozadí, overí a pripraví. Použije sa pri ďalšom spustení.
//!
//! Rozhoduje podpis vlastníka, nie server: kto by ovládol sieť alebo adresu vydaní, nedostane do
//! počítača nič. Staršia verzia sa nikdy neprijme. Deň s kontrolou znamená jednu malú požiadavku.

use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::podpis::{self, Kluce};
use crate::siet::{Chyba, Otazka, Siet};
use crate::vydanie::{MIESTO, OPIS, Odmietnutie, SERVER, Subor, Verzia, Vydanie, novsie};
use crate::{DEN_MS, Hodiny, zapis, zapis_trvalo};

/// Koľkokrát sa skúsi nainštalovať tá istá verzia. Potom program nabehne tak, ako je.
const POKUSOV: u32 = 2;

/// Čo si program o aktualizáciách pamätá.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Pamat {
    zapnute: bool,
    /// Kedy sa naposledy pýtal, aj neúspešne. Dni od roku 1970.
    #[serde(default)]
    pokus: Option<u64>,
    /// Kedy naposledy dostal platnú odpoveď.
    #[serde(default)]
    overene: Option<u64>,
    /// Najvyššia verzia v platnom opise. So staršou ho už nikto neoklame.
    #[serde(default)]
    najvyssia: Option<Verzia>,
    /// Ktorú verziu sa pokúsil nainštalovať a koľkokrát.
    #[serde(default)]
    instalacia: Option<(Verzia, u32)>,
}

impl Default for Pamat {
    fn default() -> Self {
        Self { zapnute: true, pokus: None, overene: None, najvyssia: None, instalacia: None }
    }
}

/// Stav pre Nastavenia.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Stav {
    /// Prečo sa aktualizácie zisťovať nedajú, nech je nastavené čokoľvek.
    pub prekazka: Option<String>,
    pub zapnute: bool,
    /// Posledná úspešná kontrola, milisekundy od roku 1970.
    pub overene: Option<u64>,
    /// Stiahnutá a overená verzia, ktorá sa použije pri ďalšom spustení.
    pub pripravena: Option<Verzia>,
    /// Verzia, ktorá vyšla, ale treba ju stiahnuť ručne.
    pub rucne: Option<Verzia>,
}

/// Spustí inštalátor a ukončí program.
pub type Instaluj = Box<dyn Fn(&Path) -> Result<(), String> + Send + Sync>;

pub struct Aktualizacie {
    priecinok: PathBuf,
    siet: Arc<dyn Siet>,
    hodiny: Hodiny,
    kluce: Kluce,
    bezi: Verzia,
    /// Pre aké zariadenie je táto zostava, napríklad `windows-x64`. Bez neho sa nič nesťahuje.
    zariadenie: Option<&'static str>,
    instaluj: Instaluj,
    /// Naraz kontroluje iba jeden.
    praca: Mutex<()>,
}

impl Aktualizacie {
    pub fn nove(
        priecinok: PathBuf,
        siet: Arc<dyn Siet>,
        hodiny: Hodiny,
        kluce: Kluce,
        bezi: Verzia,
        zariadenie: Option<&'static str>,
        instaluj: Instaluj,
    ) -> Self {
        Self { priecinok, siet, hodiny, kluce, bezi, zariadenie, instaluj, praca: Mutex::new(()) }
    }

    pub fn bezi(&self) -> Verzia {
        self.bezi
    }

    fn subor_pamate(&self) -> PathBuf {
        self.priecinok.join("pamat.json")
    }

    /// Najvyššia videná verzia má aj vlastný súbor, aby ju nezmazala poškodená pamäť.
    fn subor_najvyssej(&self) -> PathBuf {
        self.priecinok.join("najvyssia.txt")
    }

    fn najvyssia(&self) -> Option<Verzia> {
        fs::read_to_string(self.subor_najvyssej()).ok().and_then(|t| Verzia::try_from(t).ok())
    }

    /// Poškodená pamäť sa správa ako vypnutá: radšej sa nepripojiť, než prehliadnuť, že to divák zakázal.
    fn pamat(&self) -> Pamat {
        let p = match fs::read(self.subor_pamate()) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Pamat::default(),
            Err(_) => Pamat { zapnute: false, ..Pamat::default() },
            Ok(b) => serde_json::from_slice(&b).unwrap_or(Pamat { zapnute: false, ..Pamat::default() }),
        };
        Pamat { najvyssia: p.najvyssia.max(self.najvyssia()), ..p }
    }

    fn zmen(&self, zmena: impl FnOnce(&mut Pamat)) -> Result<(), String> {
        let mut p = self.pamat();
        zmena(&mut p);
        let nejde = |_| "Nastavenie aktualizácií sa nedá uložiť.".to_owned();
        if let Some(v) = p.najvyssia.filter(|v| Some(*v) > self.najvyssia()) {
            zapis_trvalo(&self.subor_najvyssej(), v.to_string().as_bytes()).map_err(nejde)?;
        }
        let b = serde_json::to_vec(&p).map_err(|e| e.to_string())?;
        zapis(&self.subor_pamate(), &b).map_err(nejde)
    }

    pub fn zapni(&self, zapnute: bool) -> Result<(), String> {
        self.zmen(|p| p.zapnute = zapnute)
    }

    pub fn stav(&self) -> Stav {
        let p = self.pamat();
        let prekazka = if !self.kluce.nastavene() {
            Some(Odmietnutie::BezKlucov.to_string())
        } else if self.zariadenie.is_none() {
            Some("táto zostava sa sama neaktualizuje".to_owned())
        } else {
            None
        };
        let pripravena = self.pripravene_vydanie().map(|(v, _)| v.verzia);
        let vyssia = p.najvyssia.filter(|v| *v > self.bezi);
        Stav {
            prekazka,
            zapnute: p.zapnute,
            overene: p.overene.and_then(|d| d.checked_mul(DEN_MS)),
            rucne: if pripravena.is_none() { vyssia.filter(|v| self.vycerpane(&p, *v)) } else { None },
            pripravena,
        }
    }

    fn vycerpane(&self, p: &Pamat, v: Verzia) -> bool {
        p.instalacia.is_some_and(|(skusana, pokusov)| skusana == v && pokusov >= POKUSOV)
    }

    /// Opýta sa na najnovšie vydanie a novšiu verziu pripraví. Sám najviac raz za deň a iba so
    /// zapnutými aktualizáciami; `hned` je tlačidlo v Nastaveniach.
    pub fn skontroluj(&self, hned: bool, dalej: &dyn Fn() -> bool) -> Result<(), String> {
        let _praca = self.praca.lock().unwrap_or_else(PoisonError::into_inner);
        let Some(zariadenie) = self.zariadenie.filter(|_| self.kluce.nastavene()) else { return Ok(()) };
        let dnes = (self.hodiny)() / DEN_MS;
        let p = self.pamat();
        if !hned && (!p.zapnute || p.pokus == Some(dnes)) {
            return Ok(());
        }
        // Pokus sa zapíše skôr, než sa program pripojí. Keby sa zapísať nedal, pýtal by sa stále.
        self.zmen(|p| p.pokus = Some(dnes))?;
        let cesta = format!("{MIESTO}/latest/download/{OPIS}");
        let otazka =
            Otazka { server: SERVER, cesta: &cesta, hlavicky: &[], najviac: podpis::NAJVIAC, presmerovanie: true };
        let o = self.siet.opytaj(&otazka).map_err(|e| format!("Novú verziu sa nepodarilo zistiť: {e}."))?;
        if o.stav == 404 && p.najvyssia.is_none() {
            // Ešte nič nevyšlo.
            return self.zmen(|p| p.overene = Some(dnes));
        }
        if o.stav != 200 {
            return Err(format!("Novú verziu sa nepodarilo zistiť, server odpovedal {}.", o.stav));
        }
        let vydanie = match novsie(&self.kluce, &o.telo, self.bezi, p.najvyssia) {
            Ok(v) => v,
            Err(Odmietnutie::NieJeNovsia) => {
                self.uprac(None);
                return self.zmen(|p| p.overene = Some(dnes));
            }
            Err(preco) => return Err(veta(&preco.to_string())),
        };
        self.zmen(|p| {
            p.overene = Some(dnes);
            p.najvyssia = p.najvyssia.max(Some(vydanie.verzia));
        })?;
        if self.vycerpane(&self.pamat(), vydanie.verzia) && !hned {
            return Ok(());
        }
        let Some(subor) = vydanie.subory.iter().find(|s| s.zariadenie == zariadenie) else {
            return Err("Vyšla nová verzia, ale nie pre toto zariadenie.".to_owned());
        };
        if hned {
            self.zmen(|p| p.instalacia = None)?;
        }
        self.stiahni(&vydanie, subor, dalej)?;
        zapis(&self.priecinok.join(OPIS), &o.telo).map_err(|_| "Novú verziu sa nepodarilo uložiť.".to_owned())
    }

    fn stiahni(&self, vydanie: &Vydanie, subor: &Subor, dalej: &dyn Fn() -> bool) -> Result<(), String> {
        let ciel = self.priecinok.join(&subor.nazov);
        if sedi(&ciel, subor) {
            return Ok(());
        }
        self.uprac(None);
        let cast = self.priecinok.join(format!("{}.cast", subor.nazov));
        let nejde = |e: std::io::Error| format!("Novú verziu sa nepodarilo uložiť: {e}.");
        let mut von = File::create(&cast).map_err(nejde)?;
        let cesta = format!("{MIESTO}/download/v{}/{}", vydanie.verzia, subor.nazov);
        let stiahnute = self.siet.stiahni(SERVER, &cesta, subor.velkost, &mut von, dalej);
        let ulozene = von.sync_all();
        drop(von);
        let vysledok = match stiahnute {
            Err(Chyba::Zastavene) => Err("Sťahovanie novej verzie sa zastavilo.".to_owned()),
            Err(e) => Err(format!("Novú verziu sa nepodarilo stiahnuť: {e}.")),
            Ok(()) => ulozene.map_err(nejde).and_then(|()| {
                if sedi(&cast, subor) { fs::rename(&cast, &ciel).map_err(nejde) } else { Err("Stiahnutá verzia nesedí s podpisom, preto sa zmazala.".to_owned()) }
            }),
        };
        if vysledok.is_err() {
            let _ = fs::remove_file(&cast);
        }
        vysledok
    }

    /// Stiahnuté vydanie, ktorého podpis aj súbor práve teraz sedia.
    fn pripravene_vydanie(&self) -> Option<(Vydanie, PathBuf)> {
        let balik = fs::read(self.priecinok.join(OPIS)).ok()?;
        let vydanie = novsie(&self.kluce, &balik, self.bezi, self.pamat().najvyssia).ok()?;
        let subor = vydanie.subory.iter().find(|s| Some(&*s.zariadenie) == self.zariadenie)?;
        let cesta = self.priecinok.join(&subor.nazov);
        sedi(&cesta, subor).then_some((vydanie, cesta))
    }

    /// Spustí pripravený inštalátor. `false` znamená, že nič pripravené nie je.
    pub fn nainstaluj(&self) -> Result<bool, String> {
        self.na_instalaciu().map_or(Ok(false), |cesta| (self.instaluj)(&cesta).map(|()| true))
    }

    /// Inštalátor, ktorý sa má spustiť teraz. Pokus sa započíta vopred, takže ani chybný inštalátor
    /// program nezastaví navždy: po dvoch pokusoch ostane pri tom, čo funguje.
    fn na_instalaciu(&self) -> Option<PathBuf> {
        let _praca = self.praca.lock().unwrap_or_else(PoisonError::into_inner);
        let Some((vydanie, cesta)) = self.pripravene_vydanie() else {
            // Po úspešnej aktualizácii už inštalátor netreba.
            self.uprac(None);
            return None;
        };
        let pokusov = self.pamat().instalacia.filter(|(v, _)| *v == vydanie.verzia).map_or(0, |(_, n)| n);
        if pokusov >= POKUSOV {
            self.uprac(None);
            return None;
        }
        self.zmen(|p| p.instalacia = Some((vydanie.verzia, pokusov + 1))).ok()?;
        Some(cesta)
    }

    /// Zmaže stiahnuté súbory. Pamäť ostane.
    fn uprac(&self, okrem: Option<&Path>) {
        let _ = fs::create_dir_all(&self.priecinok);
        let Ok(subory) = fs::read_dir(&self.priecinok) else { return };
        for s in subory.flatten() {
            if ![self.subor_pamate(), self.subor_najvyssej()].contains(&s.path()) && Some(&*s.path()) != okrem {
                let _ = fs::remove_file(s.path());
            }
        }
    }
}

fn sedi(cesta: &Path, subor: &Subor) -> bool {
    File::open(cesta).and_then(|f| subor.sedi(f)).unwrap_or(false)
}

/// Celá veta s veľkým písmenom a bodkou.
fn veta(text: &str) -> String {
    let mut z = text.chars();
    z.next().map(|p| p.to_uppercase().chain(z).collect::<String>() + ".").unwrap_or_default()
}

#[cfg(test)]
pub(crate) mod skusky {
    use super::*;
    use crate::most::skusky::{Priecinok, Server, priecinok, rucne_hodiny};
    use crate::siet::Odpoved;
    use std::sync::LazyLock;

    pub use crate::podpis::skusky::{BEZ_KLUCOV, KLUCE};
    use crate::podpis::skusky::podpisany;

    /// Opis vymysleného vydania podpísaný skúšobným kľúčom.
    fn opis(kto: u8, format: u32, druh: &str, verzia: &str) -> &'static [u8] {
        let obsah = format!("vymyslený inštalátor {verzia}");
        let sha256 = crate::na_hex(&<vecernica_podpis::sha2::Sha256 as vecernica_podpis::Odtlacok>::z(obsah.as_bytes()));
        let opis = serde_json::json!({ "format": format, "druh": druh, "vydane": "2027-01-01", "verzia": verzia, "subory": [
            { "nazov": format!("Vecernica-{verzia}-windows-x64.exe"), "zariadenie": "windows-x64", "velkost": obsah.len(), "sha256": sha256 }] });
        podpisany(kto, &format!("{opis}\n")).leak()
    }
    static V020: LazyLock<&[u8]> = LazyLock::new(|| opis(1, 1, "vecernica-vydanie", "0.2.0"));
    static V030: LazyLock<&[u8]> = LazyLock::new(|| opis(1, 1, "vecernica-vydanie", "0.3.0"));
    static CUDZI: LazyLock<&[u8]> = LazyLock::new(|| opis(2, 1, "vecernica-vydanie", "0.3.0"));
    static FORMAT2: LazyLock<&[u8]> = LazyLock::new(|| opis(1, 2, "vecernica-vydanie", "0.5.0"));
    static INY_DRUH: LazyLock<&[u8]> = LazyLock::new(|| opis(1, 1, "iny-druh", "0.3.0"));

    pub fn aktualizacie(d: &Path, siet: Arc<dyn Siet>, hodiny: Hodiny, kluce: &str) -> Aktualizacie {
        Aktualizacie::nove(d.join("aktualizacia"), siet, hodiny, Kluce::z_textu(kluce).unwrap(), Verzia([0, 1, 0]), Some("windows-x64"), Box::new(|_| Ok(())))
    }

    /// Server, ktorý ponúka toto vydanie a tento obsah inštalátora.
    fn server(opis: &'static [u8], obsah: &'static str) -> Arc<Server> {
        Server::novy(move |o| {
            let telo = if o.cesta.ends_with(OPIS) { opis.to_vec() } else { obsah.as_bytes().to_vec() };
            Ok(Odpoved { stav: 200, telo, ..Odpoved::default() })
        })
    }
    fn v(a: u32, b: u32, c: u32) -> Option<Verzia> {
        Some(Verzia([a, b, c]))
    }
    fn hotovo(d: &Priecinok, s: &Arc<Server>, h: &Hodiny) -> Aktualizacie {
        aktualizacie(&d.0, s.clone(), h.clone(), &KLUCE)
    }

    #[test]
    fn cela_cesta_novej_verzie() {
        let (d, (h, posun)) = (priecinok(), rucne_hodiny());
        let s = server(&V020, "vymyslený inštalátor 0.2.0");
        let a = hotovo(&d, &s, &h);
        a.skontroluj(false, &|| true).unwrap();
        assert_eq!(a.stav().pripravena, v(0, 2, 0));
        let otazky: Vec<_> = s.otazky.lock().unwrap().iter().map(|o| o.0.clone()).collect();
        assert_eq!(otazky, [
            "github.com/tarzanislav/vecernica/releases/latest/download/vecernica-vydanie.txt",
            "github.com/tarzanislav/vecernica/releases/download/v0.2.0/Vecernica-0.2.0-windows-x64.exe",
        ]);
        for _ in 0..5 {
            a.skontroluj(false, &|| true).unwrap();
        }
        assert_eq!(s.pocet(), 2, "sám sa pýta najviac raz za deň");
        posun(DEN_MS);
        a.skontroluj(false, &|| true).unwrap();
        assert_eq!(s.pocet(), 3, "stiahnuté sa znova nesťahuje");

        assert_eq!(a.nainstaluj(), Ok(true));
        let cesta = a.na_instalaciu().unwrap();
        assert_eq!(fs::read_to_string(&cesta).unwrap(), "vymyslený inštalátor 0.2.0");
        // po inštalácii beží nová verzia a po starej ostane iba pamäť
        let nova = Aktualizacie { bezi: Verzia([0, 2, 0]), ..hotovo(&d, &s, &h) };
        assert_eq!(nova.na_instalaciu(), None);
        assert!(!cesta.exists());
        assert_eq!(nova.stav().pripravena, None);
    }

    #[test]
    fn chybny_instalator_program_nezastavi() {
        let (d, (h, posun)) = (priecinok(), rucne_hodiny());
        let s = server(&V020, "vymyslený inštalátor 0.2.0");
        let a = hotovo(&d, &s, &h);
        a.skontroluj(false, &|| true).unwrap();
        assert!(a.na_instalaciu().is_some() && a.na_instalaciu().is_some());
        assert_eq!(a.na_instalaciu(), None, "tretí pokus už nie je");
        assert_eq!(a.stav().rucne, v(0, 2, 0));
        posun(DEN_MS);
        a.skontroluj(false, &|| true).unwrap();
        assert_eq!(a.stav().pripravena, None, "sama sa znova nesťahuje");
        a.skontroluj(true, &|| true).unwrap();
        assert_eq!(a.stav().pripravena, v(0, 2, 0), "na výslovné želanie áno");
    }

    #[test]
    fn vlastny_kluc_plati_a_cudzi_nie() {
        for (opis, prijme) in [(*V030, true), (*CUDZI, false), (*FORMAT2, false), (*INY_DRUH, false), (b"<html>", false), (b"", false)] {
            let (d, (h, _)) = (priecinok(), rucne_hodiny());
            let s = server(opis, "vymyslený inštalátor 0.3.0");
            let a = hotovo(&d, &s, &h);
            assert_eq!(a.skontroluj(false, &|| true).is_ok(), prijme);
            assert_eq!(a.stav().pripravena.is_some(), prijme);
            assert_eq!(s.pocet(), if prijme { 2 } else { 1 }, "neoverené sa ani nesťahuje");
        }
    }

    #[test]
    fn kazdy_zmeneny_bajt_opisu_sa_odmietne() {
        let kluce = Kluce::z_textu(&KLUCE).unwrap();
        let bezi = Verzia([0, 1, 0]);
        assert!(novsie(&kluce, &V020, bezi, None).is_ok());
        for i in (0..V020.len()).step_by(61) {
            let mut zly = V020.to_vec();
            zly[i] ^= 1;
            assert!(novsie(&kluce, &zly, bezi, None).is_err(), "bajt {i}");
        }
        for n in [0, 10, V020.len() / 2, V020.len() - 1] {
            assert!(novsie(&kluce, &V020[..n], bezi, None).is_err());
        }
        assert_eq!(novsie(&kluce, &V020, Verzia([0, 2, 0]), None), Err(Odmietnutie::NieJeNovsia));
        assert_eq!(novsie(&kluce, &V020, bezi, v(0, 3, 0)), Err(Odmietnutie::StarsiOpis));
        assert_eq!(novsie(&kluce, &FORMAT2, bezi, None), Err(Odmietnutie::NovsiFormat));
        assert_eq!(novsie(&Kluce::z_textu(BEZ_KLUCOV).unwrap(), &V020, bezi, None), Err(Odmietnutie::BezKlucov));
    }

    #[test]
    fn podvrhnuty_alebo_preruseny_subor_neostane() {
        let (d, (h, _)) = (priecinok(), rucne_hodiny());
        let a = hotovo(&d, &server(&V020, "niečo celkom iné"), &h);
        assert!(a.skontroluj(false, &|| true).unwrap_err().contains("nesedí"));
        let b = hotovo(&d, &server(&V020, "vymyslený inštalátor 0.2.0"), &h);
        assert!(b.skontroluj(true, &|| false).unwrap_err().contains("zastavilo"));
        let subory: Vec<_> = fs::read_dir(d.0.join("aktualizacia")).unwrap().flatten().map(|f| f.file_name()).collect();
        assert_eq!(subory.len(), 2, "iba pamäť a najvyššia verzia: {subory:?}");
        // vymenený až po stiahnutí
        b.skontroluj(true, &|| true).unwrap();
        fs::write(d.0.join("aktualizacia/Vecernica-0.2.0-windows-x64.exe"), "vírus").unwrap();
        assert_eq!(b.na_instalaciu(), None);
    }

    #[test]
    fn vypnute_a_bez_klucov_sa_nepyta() {
        let (d, (h, _)) = (priecinok(), rucne_hodiny());
        let s = server(&V020, "x");
        let a = hotovo(&d, &s, &h);
        a.zapni(false).unwrap();
        a.skontroluj(false, &|| true).unwrap();
        assert!(!a.stav().zapnute);
        fs::write(d.0.join("aktualizacia/pamat.json"), "{pokazené").unwrap();
        a.skontroluj(false, &|| true).unwrap();
        let bez = aktualizacie(&d.0.join("b"), s.clone(), h, BEZ_KLUCOV);
        bez.skontroluj(true, &|| true).unwrap();
        assert!(bez.stav().prekazka.is_some());
        assert_eq!(s.pocet(), 0);
    }

    #[test]
    fn poskodena_pamat_nezabudne_najvyssiu_verziu() {
        let (d, (h, _)) = (priecinok(), rucne_hodiny());
        hotovo(&d, &server(&V030, "vymyslený inštalátor 0.3.0"), &h).skontroluj(true, &|| true).unwrap();
        for pokazena in [true, false] {
            let pamat = d.0.join("aktualizacia/pamat.json");
            if pokazena { fs::write(pamat, "{pokazené").unwrap() } else { fs::remove_file(pamat).unwrap() }
            let e = hotovo(&d, &server(&V020, "vymyslený inštalátor 0.2.0"), &h).skontroluj(true, &|| true).unwrap_err();
            assert!(e.contains("staršie"), "{e}");
        }
        // vydanie, ktoré už bolo, nemôže zmiznúť bez slova
        let s = Server::novy(|_| Ok(Odpoved { stav: 404, ..Odpoved::default() }));
        assert!(hotovo(&d, &s, &h).skontroluj(true, &|| true).is_err());
    }

    #[test]
    fn kym_nic_nevyslo_je_to_v_poriadku() {
        let (d, (h, _)) = (priecinok(), rucne_hodiny());
        let s = Server::novy(|_| Ok(Odpoved { stav: 404, ..Odpoved::default() }));
        let a = hotovo(&d, &s, &h);
        a.skontroluj(false, &|| true).unwrap();
        assert!(a.stav().overene.is_some() && a.stav().pripravena.is_none());
    }
}

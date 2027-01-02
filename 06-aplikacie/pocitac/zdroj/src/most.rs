// SPDX-License-Identifier: Apache-2.0
//! Mostík medzi stránkou programu a okolím. Podáva hotovú stránku, za ňu sa pýta Histry, vydáva
//! vlastné súbory EPG a hovorí o aktualizáciách. Token sa do stránky nikdy nedostane.
//!
//! Je to čistá funkcia z požiadavky na odpoveď. Komu odpovie, okno programu alebo raz domáca sieť,
//! rozhoduje ten, kto ju zavolá.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde_json::{Value, json};

use crate::Hodiny;
use crate::aktualizacia::Aktualizacie;
use crate::epg::MojEpg;
use crate::histra::{DoHistry, SERVER as HISTRA, STROP as STROP_HISTRA, Titul};
use crate::{malby, pocasie};
use crate::setrnost::{Co, DEN, Prislo, Setrnost, Vysledok, pokoj};
use crate::siet::{Chyba, Otazka, Siet};
use crate::trezor::{self, Trezor};
use crate::vyber::{Druh, Priecinky, Vyber};
use crate::vymena::Vymena;

const NAJVIAC_ODPOVED: usize = 4 * 1024 * 1024;
const NAJVIAC_EPG: u64 = 256 * 1024 * 1024;

/// Verejná stránka s programom stanice. Čítajú sa iba cesty, ktoré stanica robotom nezakazuje.
struct Stranka {
    id: &'static str,
    server: &'static str,
    cesta: fn(&Den) -> String,
    /// Všetky dni sú na jednej adrese, obnoviť ju treba každý deň.
    naraz: bool,
    /// Čo musí byť v odpovedi, aby platila pre žiadaný deň.
    over: Option<fn(&Den) -> String>,
    /// Adresa dňa sa nedá vypočítať, stojí iba v odkaze na hlavnej stránke programu.
    odkazy: bool,
}
const fn denna(id: &'static str, server: &'static str, cesta: fn(&Den) -> String) -> Stranka {
    Stranka { id, server, cesta, naraz: false, over: None, odkazy: false }
}
/// Tento systém občas pošle iný deň, než o aký sme žiadali. Taká odpoveď sa nesmie zapamätať.
const fn overena(id: &'static str, server: &'static str, cesta: fn(&Den) -> String) -> Stranka {
    Stranka { over: Some(|d| format!("\"PROGRAM_DATETIME\":\"{}", d.zapis)), ..denna(id, server, cesta) }
}
const fn orf(id: &'static str, cesta: fn(&Den) -> String) -> Stranka {
    Stranka { odkazy: true, ..denna(id, "tv.orf.at", cesta) }
}
const STRANKY: [Stranka; 19] = [
    denna("stvr", "www.stvr.sk", |d| format!("/televizia/program?date={}", d.zapis)),
    denna("joj", "www.joj.sk", |d| format!("/api/v1/program/details?channels=1,2,3,5,6,10,11,12,15,16,114,180&date={}", d.zapis)),
    Stranka { naraz: true, ..denna("ta3", "www.ta3.com", |_| "/program".to_owned()) },
    denna("lux", "www.tvlux.sk", |d| format!("/program/{}-{}-{}", &d.zapis[8..], &d.zapis[5..7], &d.zapis[..4])),
    denna("ct", "www.ceskatelevize.cz", |d| format!("/tv-program/{}.{}.{}/", &d.zapis[8..], &d.zapis[5..7], &d.zapis[..4])),
    Stranka { naraz: true, ..denna("barrandov", "barrandov.tv", |_| "/program/".to_owned()) },
    denna("rebel", "tvrebel.cz", |d| format!("/program/?den={}", d.zapis)),
    denna("relax", "televizerelax.cz", |d| format!("/program/?den={}", d.zapis)),
    denna("noe", "www.tvnoe.cz", |d| format!("/program?d={}", d.zapis)),
    denna("filmeurope", "www.filmeurope.sk", |d| format!("/en/tv/?day={}", d.zapis)),
    overena("filmplus", "filmplustv.cz", |d| format!("/pages/getEpgByDate?date={}&id=24", d.zapis)),
    overena("minimax", "minimaxcz.tv", |d| format!("/pages/getEpgByDate?date={}&id=23", d.zapis)),
    overena("jimjam", "pe.jimjam.tv", |d| format!("/pages/getEpgByDate?date={}&id=127", d.zapis)),
    denna("golf", "www.golfchannel.cz", |d| format!("/stranky/tv-program_40_stranka.html?day={}", d.zapis)),
    orf("orf1", |_| "/program/orf1/".to_owned()),
    orf("orf2", |_| "/program/orf2/".to_owned()),
    orf("orf3", |_| "/program/orf3/".to_owned()),
    orf("orfs", |_| "/program/orfs/".to_owned()),
    orf("kids", |_| "/program/kids/".to_owned()),
];
/// Strop na deň pre jednu stanicu. Prvý deň sa dopĺňa mesiac dozadu, potom stačia tri otázky denne.
const STROP_STRANKA: u32 = 45;

/// Prehliadač sám zakáže stránke spojiť sa s čímkoľvek okrem mostíka.
pub const CSP: &str = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src 'self' data: blob:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

/// Požiadavka stránky.
#[derive(Debug, Clone)]
pub struct Poziadavka<'a> {
    pub metoda: &'a str,
    /// Cesta aj s parametrami, začína sa lomkou.
    pub cesta: &'a str,
    /// Stránka Večernice posiela vlastnú hlavičku, cudzia by na ňu potrebovala povolenie.
    pub od_vecernice: bool,
    /// Stránka je v testovacom režime.
    pub test: bool,
    pub telo: &'a [u8],
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Odpoved {
    pub stav: u16,
    pub typ: &'static str,
    pub csp: &'static str,
    pub telo: Vec<u8>,
}

/// Adresa služby na prenos medzi počítačmi, keď ju pozná ten, kto program zostavuje. Človek ju potom nemusí písať.
const SLUZBA: Option<&str> = option_env!("VECERNICA_SLUZBA");
const JSON: &str = "application/json; charset=utf-8";
/// Údaje nie sú stránka: ani keby sa otvorili priamo, nič sa z nich nespustí.
const CSP_UDAJE: &str = "default-src 'none'; frame-ancestors 'none'; sandbox";

fn odpoved(stav: u16, telo: &impl serde::Serialize) -> Odpoved {
    Odpoved { stav, typ: JSON, csp: CSP_UDAJE, telo: serde_json::to_vec(telo).unwrap_or_default() }
}

/// Nájde na stránke odkaz na žiadaný deň a zistí, či je to deň, ktorý práve ukazuje.
fn odkaz_dna(stranka: &str, cesta: &str, den: &Den) -> Option<(String, bool)> {
    let zaciatok = format!("{cesta}index~_day-{}-{}-{}_-", &den.zapis[8..], &den.zapis[5..7], &den.zapis[..4]);
    let i = stranka.find(&zaciatok)?;
    let odtlacok: String = stranka[i + zaciatok.len()..].chars().take_while(char::is_ascii_hexdigit).take(64).collect();
    if odtlacok.is_empty() || !stranka[i + zaciatok.len() + odtlacok.len()..].starts_with(".html\"") {
        return None;
    }
    let polozka = stranka[..i].rfind("<li").map_or("", |z| &stranka[z..i]);
    Some((format!("{zaciatok}{odtlacok}.html"), polozka.contains("ds-selected")))
}

fn odmietni(stav: u16, chyba: &str) -> Odpoved {
    odpoved(stav, &Vysledok::novy(stav, json!({ "chyba": chyba })))
}

pub struct Most {
    /// Priečinok programu v profile konta.
    data: PathBuf,
    stranka: &'static [u8],
    siet: Arc<dyn Siet>,
    trezor: Arc<dyn Trezor>,
    hodiny: Hodiny,
    setrnost: Setrnost,
    moj_epg: MojEpg,
    vyber: Vyber,
    do_histry: DoHistry,
    vymena: Vymena,
    /// prenos testovacieho režimu
    vymena_testu: Vymena,
    pub aktualizacie: Aktualizacie,
}

impl Most {
    pub fn novy(
        data: PathBuf,
        stranka: &'static [u8],
        siet: Arc<dyn Siet>,
        trezor: Arc<dyn Trezor>,
        priecinky: Arc<dyn Priecinky>,
        hodiny: Hodiny,
        aktualizacie: Aktualizacie,
    ) -> Self {
        let setrnost = Setrnost::nova(data.join("pamat"), hodiny.clone());
        let moj_epg = MojEpg::novy(data.join("moj-epg"), siet.clone(), trezor.clone(), hodiny.clone());
        let vyber = Vyber::novy(data.join("vyber-priecinok.txt"), priecinky, hodiny.clone());
        let do_histry = DoHistry::novy(data.join("histra-zoznam.json"), siet.clone());
        let vymena = Vymena::nova(&data, siet.clone(), trezor.clone(), hodiny.clone());
        let vymena_testu = Vymena::testu(&data, siet.clone(), trezor.clone(), hodiny.clone());
        Self { data, stranka, siet, trezor, hodiny, setrnost, moj_epg, vyber, do_histry, vymena, vymena_testu, aktualizacie }
    }

    fn subor_tokenu(&self) -> PathBuf {
        self.data.join("histra.token")
    }

    pub fn obsluz(&self, p: &Poziadavka<'_>) -> Odpoved {
        let (cesta, dotaz) = p.cesta.split_once('?').unwrap_or((p.cesta, ""));
        if matches!(cesta, "/" | "/index.html") && p.metoda == "GET" {
            return Odpoved { stav: 200, typ: "text/html; charset=utf-8", csp: CSP, telo: self.stranka.to_vec() };
        }
        // Maľby vizáží si žiada priamo prehliadač ako obrázky, vlastnú hlavičku k nim pridať nevie.
        if let ("GET", Some(co)) = (p.metoda, cesta.strip_prefix("/vizaz/")) {
            return malby::obraz(co).map_or_else(
                || odmietni(404, "Taký obraz tu nie je."),
                |telo| Odpoved { stav: 200, typ: "image/webp", csp: CSP_UDAJE, telo: telo.to_vec() },
            );
        }
        let Some(co) = cesta.strip_prefix("/most/") else { return odmietni(404, "Tu nič nie je.") };
        if !p.od_vecernice {
            return odmietni(403, "Mostík odpovedá iba stránke Večernice.");
        }
        if let Some(co) = co.strip_prefix("vymena") {
            return Self::prenos(if p.test { &self.vymena_testu } else { &self.vymena }, p.metoda, co, p.telo);
        }
        if (p.metoda, co) == ("PUT", "aktualizacie") {
            return self.aktualizuj(p.telo);
        }
        if p.test {
            return self.v_teste(p.metoda, co);
        }
        match (p.metoda, co) {
            ("GET", "stav") => {
                let histra = trezor::nacitaj(&*self.trezor, &self.subor_tokenu()).is_some();
                odpoved(200, &json!({
                    "histra": histra, "histraZapis": histra, "pocasie": true, "tmdb": false, "stranky": STRANKY.iter().map(|s| s.id).collect::<Vec<_>>(), "epg": self.vypis_epg().iter().map(|(m, _)| m).collect::<Vec<_>>(),
                    "mojEpg": self.moj_epg.stav(),
                    "vyber": self.vyber.stav(),
                    "vymena": self.vymena.stav(), "sluzba": SLUZBA,
                    "malby": malby::zoznam(),
                    "program": self.program(),
                    "dnes": { "histra": self.setrnost.pocet("histra"), "strop": STROP_HISTRA },
                }))
            }
            ("GET", "histra") => self.histra(dotaz),
            // Obec sa hľadá v zozname v programe, nič sa nikam neposiela.
            ("GET", "obce") => match hodnoty(dotaz, "hladaj")[..] {
                [text] => rozkoduj(text).map_or_else(|| odmietni(400, "Zlý zápis."), |t| odpoved(200, &pocasie::hladaj(&t))),
                _ => odmietni(400, "Chýba, čo hľadať."),
            },
            ("GET", "pocasie") => self.pocasie(dotaz),
            ("PUT", "histra/chcem-vidiet") => self.do_histry(p.telo),
            ("GET", "stranka") => self.stranka(dotaz),
            ("PUT", "token") => {
                let token = String::from_utf8_lossy(p.telo);
                match trezor::uloz(&*self.trezor, &self.subor_tokenu(), token.trim()) {
                    Ok(()) => odpoved(200, &json!({ "histra": !token.trim().is_empty() })),
                    Err(preco) => odmietni(422, &preco),
                }
            }
            // Adresa programu od poskytovateľa odíde do úschovy a späť sa už nevráti.
            ("PUT", "moj-epg/adresa") => match self.moj_epg.nastav(&String::from_utf8_lossy(p.telo)) {
                Ok(()) => odpoved(200, &self.moj_epg.stav()),
                Err(preco) => odmietni(422, &preco),
            },
            ("PUT", "moj-epg") => match p.telo {
                b"denne" | b"hned" => match self.moj_epg.obnov(p.telo == b"hned") {
                    Ok(()) => odpoved(200, &self.moj_epg.stav()),
                    Err(preco) => odmietni(502, &preco),
                },
                _ => odmietni(400, "Neznáma voľba."),
            },
            ("GET", "moj-epg/stanice") => match self.moj_epg.stanice() {
                Some(telo) => Odpoved { stav: 200, typ: "text/plain; charset=utf-8", csp: CSP_UDAJE, telo },
                None => odmietni(404, "Zoznam staníc tu nie je."),
            },
            ("GET", "moj-epg") => match precitaj(&self.moj_epg.subor()) {
                Some(telo) => Odpoved { stav: 200, typ: "application/octet-stream", csp: CSP_UDAJE, telo },
                None => odmietni(404, "Program od poskytovateľa ešte nie je stiahnutý."),
            },
            // Označené relácie pre iný program. Priečinok určuje divák, stránka ho nastaviť nevie.
            ("PUT", "vyber") => match self.vyber.uloz(p.telo) {
                Ok(subor) => odpoved(200, &json!({ "subor": subor })),
                Err(preco) => odmietni(422, &preco),
            },
            ("GET", "vyber/stav") => Odpoved { stav: 200, typ: "application/json; charset=utf-8", csp: CSP_UDAJE, telo: self.vyber.stav_relacii().unwrap_or_else(|| b"null".to_vec()) },
            ("PUT", "vyber/priecinok") => match match p.telo {
                b"potvrd" => self.vyber.potvrd(),
                b"zmen" => self.vyber.zmen(),
                _ => return odmietni(400, "Neznáma voľba."),
            } {
                Ok(stav) => odpoved(200, &stav),
                Err(preco) => odmietni(422, &preco),
            },
            // Moje stanice, stav titulov a odporúčania: každý program má vlastný súbor. Bez zmeny
            // od značky je odpoveď prázdna.
            (metoda, _) if co.starts_with("vyber/subory/") => match (metoda, Druh::precitaj(&co["vyber/subory/".len()..])) {
                ("GET", Some(druh)) => odpoved(200, &self.vyber.cudzie(druh, hodnoty(dotaz, "znacka").first().copied().unwrap_or_default())),
                ("PUT", Some(druh)) => match self.vyber.uloz_nas(druh, p.telo) {
                    Ok(()) => odpoved(200, &json!({})),
                    Err(preco) => odmietni(422, &preco),
                },
                _ => odmietni(404, "Tu nič nie je."),
            },
            ("GET", _) if co.starts_with("epg/") => self.epg(&co["epg/".len()..]),
            _ => odmietni(404, "Tu nič nie je."),
        }
    }

    /// Testovací režim. Tu je všetko, čo v ňom program smie; ku skutočným údajom sa nedostane, ani keby si ich stránka
    /// omylom vypýtala.
    fn v_teste(&self, metoda: &str, co: &str) -> Odpoved {
        match (metoda, co) {
            ("GET", "stav") => odpoved(200, &json!({
                "histra": false, "histraZapis": false, "pocasie": false, "tmdb": false, "stranky": [], "epg": [],
                "vymena": self.vymena_testu.stav(), "sluzba": SLUZBA,
                "malby": malby::zoznam(),
                "program": self.program(),
            })),
            _ => odmietni(403, "V testovacom režime je to vypnuté."),
        }
    }

    fn program(&self) -> Value {
        json!({ "verzia": self.aktualizacie.bezi().to_string(), "aktualizacie": self.aktualizacie.stav() })
    }

    /// Prenos medzi počítačmi. Pozvánka je tajná, stránka si ju pýta iba na povel človeka.
    fn prenos(v: &Vymena, metoda: &str, co: &str, telo: &[u8]) -> Odpoved {
        let vysledok = match (metoda, co) {
            ("GET", "") => Ok(v.stav()),
            ("GET", "/iny") => Ok(json!({ "iny": v.iny_program() })),
            ("GET", "/pozvanka") => match v.pozvanka() {
                Some(p) => Ok(json!({ "pozvanka": p })),
                None => return odmietni(404, "Prenos medzi počítačmi nie je zapnutý."),
            },
            ("PUT", "/kolo") => v.kolo(telo),
            ("PUT", "/zaloz") => v.zaloz(telo),
            ("PUT", "/pripoj") => v.pripoj(telo),
            ("PUT", "/odpoj") => v.odpoj(),
            ("PUT", "/zmaz") => v.zmaz_vsetko(),
            _ => return odmietni(404, "Tu nič nie je."),
        };
        vysledok.map_or_else(|preco| odmietni(422, &preco), |stav| odpoved(200, &stav))
    }

    /// Je pri zatváraní na čo čakať?
    pub fn caka(&self) -> bool {
        self.vymena.caka() || self.vymena_testu.caka()
    }

    /// Pošle posledné zmeny.
    pub fn zatvor(&self) {
        self.vymena.zatvor();
        self.vymena_testu.zatvor();
    }

    fn aktualizuj(&self, telo: &[u8]) -> Odpoved {
        let (kod, vysledok) = match telo {
            b"zapni" | b"vypni" => (500, self.aktualizacie.zapni(telo == b"zapni")),
            b"skontroluj" => (502, self.aktualizacie.skontroluj(true, &|| true)),
            b"nainstaluj" => (500, self.aktualizacie.nainstaluj().map(|_| ())),
            _ => return odmietni(400, "Neznáma voľba."),
        };
        vysledok.map_or_else(|preco| odmietni(kod, &preco), |()| odpoved(200, &self.aktualizacie.stav()))
    }

    /// Stránka s programom jednej stanice na jeden deň. Minulosť sa nemení, stiahne sa iba raz.
    fn stranka(&self, dotaz: &str) -> Odpoved {
        let zdroj = STRANKY.iter().find(|s| hodnoty(dotaz, "zdroj") == [s.id]);
        let dnes = (self.hodiny)() / DEN;
        let den = match hodnoty(dotaz, "den")[..] {
            [d] => Den::precitaj(d).filter(|d| d.cislo <= dnes + 15),
            _ => None,
        };
        let (Some(zdroj), Some(den)) = (zdroj, den) else { return odmietni(400, "Taký program nepoznám.") };
        let platnost = match den.cislo {
            _ if zdroj.naraz => 20 * DEN / 24,
            d if d < dnes => 400 * DEN,
            d if d <= dnes + 1 => 20 * DEN / 24,
            _ => 3 * DEN,
        };
        let cesta = (zdroj.cesta)(&den);
        if !zdroj.odkazy {
            return odpoved(200, &self.precitaj_stranku(zdroj, &den, &cesta, platnost));
        }
        let hlavna = self.precitaj_stranku(zdroj, &den, &cesta, 20 * DEN / 24);
        let odkaz = hlavna.telo.as_str().map(|t| odkaz_dna(t, &cesta, &den));
        odpoved(200, &match odkaz {
            // Stránka sa nepodarila, alebo je to práve žiadaný deň.
            None | Some(Some((_, true))) => hlavna,
            Some(None) => Vysledok::novy(404, Value::Null),
            Some(Some((cesta, false))) => self.precitaj_stranku(zdroj, &den, &cesta, platnost),
        })
    }

    fn precitaj_stranku(&self, zdroj: &Stranka, den: &Den, cesta: &str, platnost: u64) -> Vysledok {
        let co = Co { sluzba: zdroj.id, server: zdroj.server, cesta, token: "", platnost, strop: STROP_STRANKA, obnov: false };
        self.setrnost.odpoved(&co, |etag| {
            let mut hlavicky = vec![("Accept", "text/html, application/json"), ("Accept-Language", "sk,cs;q=0.9")];
            hlavicky.extend(etag.map(|e| ("If-None-Match", e)));
            let otazka =
                Otazka { server: zdroj.server, cesta, hlavicky: &hlavicky, najviac: NAJVIAC_ODPOVED, presmerovanie: true };
            match self.siet.opytaj(&otazka) {
                Ok(o) if o.stav == 304 && etag.is_some() => Prislo::Nezmenene,
                Ok(o) => {
                    let telo = if o.stav == 200 { String::from_utf8_lossy(&o.telo).into_owned() } else { String::new() };
                    if o.stav == 200 && zdroj.over.is_some_and(|f| !telo.contains(&f(den))) {
                        return Prislo::Nove(Vysledok::novy(409, json!({ "chyba": "Server poslal iný deň." })), None);
                    }
                    let telo = if o.stav == 200 { telo.into() } else { Value::Null };
                    Prislo::Nove(Vysledok { cakaj_ms: pokoj(o.cakaj), ..Vysledok::novy(o.stav, telo) }, bezny_etag(o.etag))
                }
                Err(preco) => Prislo::Nove(Vysledok::novy(502, json!({ "chyba": preco.to_string() })), None),
            }
        })
    }

    /// Predpoveď pre obec diváka, najviac raz za tri hodiny. Pri výpadku stačí staršia.
    fn pocasie(&self, dotaz: &str) -> Odpoved {
        let cesta = match hodnoty(dotaz, "miesto")[..] {
            [miesto] => rozkoduj(miesto).and_then(|m| pocasie::cesta(&m)),
            _ => None,
        };
        let Some(cesta) = cesta else { return odmietni(400, "Neznáme miesto.") };
        let co = Co { sluzba: "pocasie", server: "pocasie", cesta: &cesta, token: "", platnost: pocasie::PLATNOST, strop: pocasie::STROP, obnov: false };
        odpoved(200, &self.setrnost.odpoved(&co, |etag| {
            let mut hlavicky = vec![("Accept", "application/json")];
            hlavicky.extend(etag.map(|e| ("If-None-Match", e)));
            let otazka = Otazka { server: pocasie::SERVER, cesta: &cesta, hlavicky: &hlavicky, najviac: 256 * 1024, presmerovanie: false };
            match self.siet.opytaj(&otazka) {
                Ok(o) if o.stav == 304 && etag.is_some() => Prislo::Nezmenene,
                Ok(o) => {
                    let telo = if o.stav == 200 { serde_json::from_slice(&o.telo).unwrap_or(Value::Null) } else { Value::Null };
                    let stav = if o.stav == 200 && telo.is_null() { 502 } else { o.stav };
                    Prislo::Nove(Vysledok { cakaj_ms: pokoj(o.cakaj), ..Vysledok::novy(stav, telo) }, bezny_etag(o.etag))
                }
                Err(preco) => Prislo::Nove(Vysledok::novy(502, json!({ "chyba": preco.to_string() })), None),
            }
        }))
    }

    fn histra(&self, dotaz: &str) -> Odpoved {
        let cesta = match hodnoty(dotaz, "cesta")[..] {
            [jedna] => rozkoduj(jedna).filter(|c| je_povolena(c)),
            _ => None,
        };
        let Some(cesta) = cesta else { return odmietni(400, "Táto cesta služby Histra nie je povolená.") };
        let Some(token) = trezor::nacitaj(&*self.trezor, &self.subor_tokenu()) else {
            return odmietni(401, "Token Histry nie je nastavený.");
        };
        // Hľadaný titul sa nemení, zoznamy stačí obnoviť raz za deň.
        let platnost = if cesta.contains("/search") { 30 * DEN } else { DEN };
        let obnov = hodnoty(dotaz, "obnov") == ["1"];
        let co = Co { sluzba: "histra", server: "histra", cesta: &cesta, token: &token, platnost, strop: STROP_HISTRA, obnov };
        odpoved(200, &self.setrnost.odpoved(&co, |etag| self.opytaj_histru(&cesta, &token, etag)))
    }

    fn do_histry(&self, telo: &[u8]) -> Odpoved {
        let Some(titul) = Titul::precitaj(telo) else { return odmietni(400, "Toto nie je titul pre Histru.") };
        match trezor::nacitaj(&*self.trezor, &self.subor_tokenu()) {
            Some(token) => odpoved(200, &self.do_histry.pridaj(&self.setrnost, &token, &titul)),
            None => odmietni(401, "Token Histry nie je nastavený."),
        }
    }

    fn opytaj_histru(&self, cesta: &str, token: &str, etag: Option<&str>) -> Prislo {
        let zle = |stav, chyba: String| Prislo::Nove(Vysledok::novy(stav, json!({ "chyba": chyba })), None);
        let opravnenie = format!("Bearer {token}");
        let mut hlavicky = vec![("Accept", "application/json"), ("Authorization", &*opravnenie)];
        hlavicky.extend(etag.map(|e| ("If-None-Match", e)));
        let otazka =
            Otazka { server: HISTRA, cesta, hlavicky: &hlavicky, najviac: NAJVIAC_ODPOVED, presmerovanie: false };
        let o = match self.siet.opytaj(&otazka) {
            Ok(o) => o,
            Err(Chyba::Privelka) => return zle(502, "Histra: odpoveď je priveľká, nepoužila sa.".to_owned()),
            Err(preco) => return zle(502, format!("Histra: {preco}.")),
        };
        match o.stav {
            304 if etag.is_some() => return Prislo::Nezmenene,
            300..400 => return zle(502, "Histra: služba presmerovala inam, odpoveď sa nepoužila.".to_owned()),
            _ => {}
        }
        let telo = match serde_json::from_slice::<Value>(&o.telo) {
            Ok(telo) => bez_tokenu(telo, token),
            Err(_) if o.telo.trim_ascii().is_empty() || o.stav != 200 => Value::Null,
            Err(_) => return zle(502, "Histra: odpoveď sa nedá prečítať.".to_owned()),
        };
        Prislo::Nove(Vysledok { cakaj_ms: pokoj(o.cakaj), ..Vysledok::novy(o.stav, telo) }, bezny_etag(o.etag))
    }

    /// Súbory s programom v priečinku `epg`. Odkazy vedúce von z priečinka sa vynechajú.
    fn vypis_epg(&self) -> Vec<(String, PathBuf)> {
        let Ok(priecinok) = fs::canonicalize(self.data.join("epg")) else { return Vec::new() };
        let Ok(subory) = fs::read_dir(&priecinok) else { return Vec::new() };
        let mut v: Vec<_> = subory
            .flatten()
            .filter_map(|s| {
                let meno = s.file_name().into_string().ok()?;
                let male = meno.to_ascii_lowercase();
                let cesta = fs::canonicalize(s.path()).ok()?;
                let nase = !meno.starts_with('.')
                    && (male.ends_with(".xml") || male.ends_with(".xml.gz"))
                    && cesta.parent() == Some(&priecinok)
                    && cesta.is_file();
                nase.then_some((meno, cesta))
            })
            .collect();
        v.sort();
        v
    }

    fn epg(&self, meno: &str) -> Odpoved {
        let hladane = rozkoduj(meno);
        let Some((_, cesta)) = self.vypis_epg().into_iter().find(|(m, _)| Some(m) == hladane.as_ref()) else {
            return odmietni(404, "Taký súbor s programom tu nie je.");
        };
        match precitaj(&cesta) {
            Some(telo) => Odpoved { stav: 200, typ: "application/octet-stream", csp: CSP_UDAJE, telo },
            None => odmietni(422, "Súbor s programom sa nedá prečítať alebo je priveľký."),
        }
    }
}

/// Hodnoty jedného parametra adresy.
fn hodnoty<'d>(dotaz: &'d str, meno: &str) -> Vec<&'d str> {
    dotaz.split('&').filter_map(|c| c.split_once('=')).filter(|(k, _)| *k == meno).map(|(_, v)| v).collect()
}

fn bezny_etag(etag: Option<String>) -> Option<String> {
    etag.filter(|e| e.len() < 200 && e.bytes().all(|b| (0x20..=0x7e).contains(&b)))
}

/// Deň v kalendári, zapísaný RRRR-MM-DD.
struct Den {
    zapis: String,
    /// počet dní od 1. 1. 1970
    cislo: u64,
}

impl Den {
    fn precitaj(t: &str) -> Option<Self> {
        let b = t.as_bytes();
        let tvar = b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() });
        if !tvar {
            return None;
        }
        let (rok, mesiac, den): (u64, u64, u64) = (t[..4].parse().ok()?, t[5..7].parse().ok()?, t[8..].parse().ok()?);
        let priestupny = rok % 4 == 0 && (rok % 100 != 0 || rok % 400 == 0);
        let dni = [31, 28 + u64::from(priestupny), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        if rok < 1970 || !(1..=12).contains(&mesiac) || den < 1 || den > dni[mesiac as usize - 1] {
            return None;
        }
        // Priestupné dni pred začiatkom tohto roka: od roku 1970 ich odrátame rovnakým vzorcom.
        let priestupnych = |r: u64| r / 4 - r / 100 + r / 400;
        let cislo = (rok - 1970) * 365 + priestupnych(rok - 1) - priestupnych(1969) + dni[..mesiac as usize - 1].iter().sum::<u64>() + den - 1;
        Some(Self { zapis: t.to_owned(), cislo })
    }
}

/// Keby služba token vrátila v odpovedi, do stránky sa nedostane.
fn bez_tokenu(telo: Value, token: &str) -> Value {
    let text = telo.to_string();
    if text.contains(token) { serde_json::from_str(&text.replace(token, "***")).unwrap_or(Value::Null) } else { telo }
}

fn precitaj(cesta: &Path) -> Option<Vec<u8>> {
    (fs::metadata(cesta).ok()?.len() <= NAJVIAC_EPG).then(|| fs::read(cesta).ok()).flatten()
}

/// Smie sa táto cesta čítať z Histry? Iba hľadanie a zoznamy.
fn je_povolena(cesta: &str) -> bool {
    let cista = cesta.split('?').next().unwrap_or_default();
    let zoznam = cista.strip_prefix("/api/v1/lists/");
    cesta.len() <= 2000
        && cesta.bytes().all(|b| (0x21..=0x7e).contains(&b) && b != b'\\' && b != b'#')
        && (matches!(cista, "/api/v1/catalog/movies/search" | "/api/v1/catalog/shows/search" | "/api/v1/lists")
            || zoznam.is_some_and(|id| !id.is_empty() && id.len() <= 12 && id.bytes().all(|b| b.is_ascii_digit())))
}

/// Text z adresy (`%20`). Neplatný zápis alebo kódovanie sa odmietne.
fn rozkoduj(text: &str) -> Option<String> {
    let mut bajty = Vec::with_capacity(text.len());
    let mut zvysok = text.bytes();
    while let Some(b) = zvysok.next() {
        bajty.push(if b == b'%' {
            let cislica = |b: Option<u8>| b.and_then(|b| (b as char).to_digit(16));
            u8::try_from(cislica(zvysok.next())? * 16 + cislica(zvysok.next())?).ok()?
        } else {
            b
        });
    }
    String::from_utf8(bajty).ok()
}

#[cfg(test)]
pub(crate) mod skusky {
    use super::*;
    use crate::aktualizacia::skusky::{KLUCE, aktualizacie};
    use crate::siet::{Adresa, Odpoved as Zo};
    use crate::vyber::skusky::Vymyslene;
    use std::io::Write;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicU64, Ordering};

    /// Dočasný priečinok, po skúške sa zmaže.
    pub struct Priecinok(pub PathBuf);
    impl Drop for Priecinok {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    pub fn priecinok() -> Priecinok {
        static CISLO: AtomicU64 = AtomicU64::new(0);
        let p = std::env::temp_dir().join(format!("vecernica-{}-{}", std::process::id(), CISLO.fetch_add(1, Ordering::Relaxed)));
        fs::create_dir_all(&p).unwrap();
        Priecinok(p)
    }

    /// Hodiny, ktoré sa posúvajú iba na povel.
    pub fn rucne_hodiny() -> (Hodiny, impl Fn(u64)) {
        let cas = Arc::new(AtomicU64::new(1_798_275_600_000));
        let druhe = cas.clone();
        (Arc::new(move || cas.load(Ordering::Relaxed)), move |o| {
            druhe.fetch_add(o, Ordering::Relaxed);
        })
    }

    /// Adresa a hlavičky, s ktorými sa program pýtal.
    type Opytane = (String, Vec<(String, String)>);
    type Odpovedaj = Box<dyn Fn(&Otazka<'_>) -> Result<Zo, Chyba> + Send + Sync>;
    /// Vymyslený server: zapíše si, na čo sa ho pýtali.
    pub struct Server {
        pub odpovedaj: Odpovedaj,
        pub otazky: Mutex<Vec<Opytane>>,
        /// adresa a telo toho, čo sa zapisovalo
        pub poslane: Mutex<Vec<(String, String)>>,
    }
    impl Server {
        pub fn novy(odpovedaj: impl Fn(&Otazka<'_>) -> Result<Zo, Chyba> + Send + Sync + 'static) -> Arc<Self> {
            Arc::new(Self { odpovedaj: Box::new(odpovedaj), otazky: Mutex::default(), poslane: Mutex::default() })
        }
        pub fn pocet(&self) -> usize {
            self.otazky.lock().unwrap().len()
        }
    }
    impl Siet for Server {
        fn opytaj(&self, o: &Otazka<'_>) -> Result<Zo, Chyba> {
            let hlavicky = o.hlavicky.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
            self.otazky.lock().unwrap().push((format!("{}{}", o.server, o.cesta), hlavicky));
            (self.odpovedaj)(o)
        }
        fn posli(&self, o: &Otazka<'_>, telo: &[u8]) -> Result<Zo, Chyba> {
            self.poslane.lock().unwrap().push((format!("{}{}", o.server, o.cesta), String::from_utf8(telo.to_vec()).unwrap()));
            self.opytaj(o)
        }
        fn stiahni(&self, server: &str, cesta: &str, velkost: u64, von: &mut dyn Write, dalej: &dyn Fn() -> bool) -> Result<(), Chyba> {
            let o = self.opytaj(&Otazka { server, cesta, hlavicky: &[], najviac: velkost as usize, presmerovanie: true })?;
            if !dalej() {
                return Err(Chyba::Zastavene);
            }
            von.write_all(&o.telo).unwrap();
            Ok(())
        }
        fn stiahni_vlastne(&self, a: &Adresa, etag: Option<&str>, najviac: u64, von: &mut dyn Write) -> Result<Zo, Chyba> {
            let hlavicky: Vec<_> = etag.map(|e| ("If-None-Match", e)).into_iter().collect();
            let o = self.opytaj(&Otazka { server: &a.server, cesta: &a.cesta, hlavicky: &hlavicky, najviac: najviac as usize, presmerovanie: true })?;
            if o.stav == 200 {
                von.write_all(&o.telo).unwrap();
            }
            Ok(Zo { telo: Vec::new(), ..o })
        }
    }

    /// Trezor na skúšky: iba obráti bajty, aby sa dalo overiť, že v súbore nie je token.
    pub struct Obrat;
    impl Trezor for Obrat {
        fn zamkni(&self, t: &[u8]) -> Result<Vec<u8>, String> {
            Ok(t.iter().map(|b| !b).collect())
        }
        fn odomkni(&self, z: &[u8]) -> Result<Vec<u8>, String> {
            self.zamkni(z)
        }
    }

    const TOKEN: &str = "tajny-skuska-0123456789/+==";
    const HLADAJ: &str = "/most/histra?cesta=%2Fapi%2Fv1%2Fcatalog%2Fmovies%2Fsearch%3Fq%3Dvlak";

    fn most(d: &Priecinok, server: Arc<Server>) -> Most {
        let (h, _) = rucne_hodiny();
        let a = aktualizacie(&d.0, server.clone(), h.clone(), &KLUCE);
        let mut m = Most::novy(d.0.clone(), b"<!doctype html>", server, Arc::new(Obrat), Arc::new(Vymyslene { videa: Some(d.0.join("videa")), vyberie: Mutex::default() }), h.clone(), a);
        m.setrnost = Setrnost::nova(d.0.join("pamat"), h).bez_rozostupu();
        m
    }
    fn get(m: &Most, cesta: &str) -> Odpoved {
        m.obsluz(&Poziadavka { metoda: "GET", cesta, od_vecernice: true, test: false, telo: b"" })
    }
    fn put(m: &Most, cesta: &str, telo: &str) -> Odpoved {
        m.obsluz(&Poziadavka { metoda: "PUT", cesta, od_vecernice: true, test: false, telo: telo.as_bytes() })
    }
    fn hodnota(o: &Odpoved) -> Value {
        serde_json::from_slice(&o.telo).unwrap()
    }
    fn prazdny() -> Arc<Server> {
        Server::novy(|_| Ok(Zo { stav: 200, telo: b"{\"results\":[]}".to_vec(), ..Zo::default() }))
    }

    #[test]
    fn program_od_poskytovatela() {
        let d = priecinok();
        let m = most(&d, Server::novy(|_| Ok(Zo { stav: 200, telo: b"<tv></tv>".to_vec(), ..Zo::default() })));
        assert_eq!(hodnota(&get(&m, "/most/stav"))["mojEpg"]["adresa"], json!(false));
        assert_eq!((get(&m, "/most/moj-epg").stav, put(&m, "/most/moj-epg", "hned").stav), (404, 502));
        assert_eq!(put(&m, "/most/moj-epg/adresa", "nezmysel").stav, 422);
        let o = put(&m, "/most/moj-epg/adresa", "https://server.invalid/x.xml?kluc=tajne");
        assert!(o.stav == 200 && !String::from_utf8_lossy(&o.telo).contains("tajne"));
        assert_eq!(put(&m, "/most/moj-epg", "vzdy").stav, 400);
        assert!(hodnota(&put(&m, "/most/moj-epg", "denne"))["stiahnute"].is_u64());
        assert_eq!(get(&m, "/most/moj-epg").telo, b"<tv></tv>");
        assert!(!String::from_utf8_lossy(&get(&m, "/most/stav").telo).contains("server.invalid"));
    }

    #[test]
    fn testovaci_rezim_sa_skutocnych_udajov_nedotkne() {
        let d = priecinok();
        let server = Server::novy(|_| Ok(Zo { stav: 200, telo: b"<tv></tv>".to_vec(), ..Zo::default() }));
        let m = most(&d, server);
        assert_eq!(put(&m, "/most/token", TOKEN).stav, 200);
        assert_eq!(put(&m, "/most/moj-epg/adresa", "https://server.invalid/x.xml?kluc=tajne").stav, 200);
        assert_eq!(put(&m, "/most/moj-epg", "hned").stav, 200);
        assert_eq!(put(&m, "/most/vyber/priecinok", "potvrd").stav, 200);
        let test = |metoda: &str, cesta: &str, telo: &str| m.obsluz(&Poziadavka { metoda, cesta, od_vecernice: true, test: true, telo: telo.as_bytes() });
        let subory = || {
            let (mut v, mut rad) = (Vec::new(), vec![d.0.clone()]);
            while let Some(p) = rad.pop() {
                for s in fs::read_dir(p).unwrap().flatten() {
                    if s.path().is_dir() { rad.push(s.path()) } else { v.push((s.path(), fs::read(s.path()).unwrap())) }
                }
            }
            v.sort();
            v
        };
        let pred = subory();
        let stav = hodnota(&test("GET", "/most/stav", ""));
        assert_eq!((&stav["histra"], &stav["histraZapis"], &stav["pocasie"], &stav["stranky"], &stav["epg"]), (&json!(false), &json!(false), &json!(false), &json!([]), &json!([])));
        assert!(stav["mojEpg"].is_null() && stav["vyber"].is_null() && stav["dnes"].is_null());
        assert_eq!(stav["vymena"]["stav"], "vypnuta");
        // všetko, čo stránka vie žiadať
        for (metoda, cesta) in [
            ("GET", "histra?cesta=%2Fapi%2Fv1%2Fcustom-lists"), ("PUT", "histra/chcem-vidiet"), ("PUT", "token"), ("GET", "moj-epg"), ("PUT", "moj-epg"), ("PUT", "moj-epg/adresa"), ("GET", "moj-epg/stanice"),
            ("GET", "vyber/stav"), ("PUT", "vyber"), ("PUT", "vyber/priecinok"), ("GET", "vyber/subory/moje-stanice"), ("PUT", "vyber/subory/moje-stanice"), ("GET", "epg/x.xml"), ("GET", "stranka?zdroj=ct&den=2026-12-29"),
            ("GET", "pocasie?miesto=48.1%2C17.1"), ("GET", "obce?hladaj=a"),
        ] {
            assert_eq!(test(metoda, &format!("/most/{cesta}"), "hned").stav, 403, "{metoda} {cesta}");
        }
        assert_eq!(subory(), pred, "skutočné údaje sa nezmenili");
        assert_eq!(hodnota(&get(&m, "/most/stav"))["histra"], json!(true));
        assert_eq!(m.obsluz(&Poziadavka { metoda: "GET", cesta: "/most/stav", od_vecernice: false, test: true, telo: b"" }).stav, 403);
    }

    #[test]
    fn vyber_ide_iba_do_potvrdeneho_priecinka() {
        let d = priecinok();
        let m = most(&d, prazdny());
        let telo = r#"{"format":"vyber-relacii","verzia":1,"relacie":[{"stanica":"a"}]}"#;
        assert_eq!(hodnota(&get(&m, "/most/stav"))["vyber"]["nastaveny"], json!(false));
        assert_eq!(put(&m, "/most/vyber", telo).stav, 422);
        assert_eq!(put(&m, "/most/vyber/priecinok", "C:\\Windows").stav, 400);
        assert_eq!(hodnota(&put(&m, "/most/vyber/priecinok", "potvrd"))["nastaveny"], json!(true));
        assert!(hodnota(&put(&m, "/most/vyber", telo))["subor"].as_str().unwrap().ends_with(".json"));
        assert_eq!(put(&m, "/most/vyber", "{}").stav, 422);
        assert_eq!(get(&m, "/most/vyber/stav").telo, b"null");
        assert_ne!(put(&m, "/most/vyber/stav", "{}").stav, 200);
        assert_eq!(put(&m, "/most/vyber/subory/moje-stanice", r#"{"format":"moje-stanice","verzia":1,"zmenene":0,"stanice":[]}"#).stav, 200);
        assert_eq!(put(&m, "/most/vyber/subory/moje-stanice", "{}").stav, 422);
        assert_eq!(hodnota(&get(&m, "/most/vyber/subory/stav-titulov"))["subory"], json!([]));
        assert_eq!(get(&m, "/most/vyber/subory/cokolvek").stav, 404);
        let cudzie = hodnota(&get(&m, "/most/vyber/subory/moje-stanice"));
        assert_eq!(cudzie["subory"], json!([]));
        assert_eq!(get(&m, &format!("/most/vyber/subory/moje-stanice?znacka={}", cudzie["znacka"].as_str().unwrap())).telo, b"null");
    }

    #[test]
    fn stranka_a_hranice() {
        let (d, s) = (priecinok(), prazdny());
        let m = most(&d, s.clone());
        let o = get(&m, "/");
        assert!(o.stav == 200 && o.csp.contains("connect-src 'self'"));
        assert_eq!(get(&m, "/histra.token").stav, 404);
        assert_eq!(m.obsluz(&Poziadavka { metoda: "GET", cesta: "/most/stav", od_vecernice: false, test: false, telo: b"" }).stav, 403);
        // Maľby si žiada prehliadač sám, bez hlavičky. Vizáž ich musí mať celú sadu a nič iné sa tadiaľ nedostane.
        let malba = |cesta: &str| m.obsluz(&Poziadavka { metoda: "GET", cesta, od_vecernice: false, test: false, telo: b"" });
        for vizaz in ["rukopis", "renesancia"] {
            for meno in ["krimi", "vecera", "ikona-domov", "obraz-den", "obraz-noc", "ram", "lem", "linka"] {
                let o = malba(&format!("/vizaz/{vizaz}/{meno}.webp"));
                assert_eq!((o.stav, o.typ), (200, "image/webp"), "{vizaz}/{meno}");
            }
        }
        for zla in ["/vizaz/rukopis/../ram.webp", "/vizaz/ine/ram.webp", "/vizaz/rukopis/ram", "/vizaz/"] {
            assert_eq!(malba(zla).stav, 404, "{zla}");
        }
        assert_eq!(m.obsluz(&Poziadavka { metoda: "POST", cesta: "/most/histra", od_vecernice: true, test: false, telo: b"" }).stav, 404);
        assert_eq!(s.pocet(), 0);
    }

    #[test]
    fn token_sa_ulozi_zamknuty_a_nikdy_nevrati() {
        let d = priecinok();
        let s = Server::novy(|o| {
            let t = o.hlavicky.iter().find(|(k, _)| *k == "Authorization").map(|(_, v)| *v).unwrap_or_default();
            let telo = format!(r#"{{"a":"{t}","b":"{}","c":"{}"}}"#, t.replace('/', r"\/"), t.replace('/', r"\u002f"));
            Ok(Zo { stav: 200, telo: telo.into_bytes(), ..Zo::default() })
        });
        let m = most(&d, s.clone());
        assert_eq!(get(&m, HLADAJ).stav, 401);
        assert_eq!(put(&m, "/most/token", "zlý token").stav, 422);
        assert_eq!(put(&m, "/most/token", &format!(" {TOKEN}\n")).stav, 200);
        assert!(!fs::read(d.0.join("histra.token")).unwrap().windows(5).any(|w| w == b"tajny"));
        assert_eq!(hodnota(&get(&m, "/most/stav"))["histra"], json!(true));
        let o = get(&m, HLADAJ);
        assert!(!String::from_utf8_lossy(&o.telo).contains("skuska"), "{}", String::from_utf8_lossy(&o.telo));
        let otazky = s.otazky.lock().unwrap().clone();
        assert_eq!(otazky[0].0, "histra.net/api/v1/catalog/movies/search?q=vlak");
        assert!(otazky[0].1.contains(&("Authorization".to_owned(), format!("Bearer {TOKEN}"))));
        assert_eq!(put(&m, "/most/token", "").stav, 200);
        assert_eq!(hodnota(&get(&m, "/most/stav"))["histra"], json!(false));
    }

    #[test]
    fn iba_povolene_cesty() {
        let (d, s) = (priecinok(), prazdny());
        let m = most(&d, s.clone());
        put(&m, "/most/token", TOKEN);
        for zla in ["", "/", "/api/v1/me", "/api/v1/lists/7/items", "/api/v1/lists/", "/api/v1/lists/..", "/api/v1/watched",
            "//zla.example/api/v1/lists", "@zla.example/api/v1/lists", "/api/v1/lists%5C7", "/api/v1/lists%23x", "/api/v1/lists%0a",
            "/api/v1/lists%3Fq=a%20b", "/API/v1/lists", "/api/v1/lists/%2537", "%zz", "/api/v1/catalog/lookup%3Ftmdb=1"] {
            assert_eq!(get(&m, &format!("/most/histra?cesta={zla}")).stav, 400, "{zla}");
        }
        assert_eq!(get(&m, "/most/histra?cesta=/api/v1/lists&cesta=/api/v1/me").stav, 400);
        assert_eq!(s.pocet(), 0);
        assert_eq!(get(&m, "/most/histra?cesta=/api/v1/lists/7%3Flimit=5").stav, 200);
        assert_eq!(s.pocet(), 1);
    }

    #[test]
    fn do_histry_ide_iba_titul_a_iba_od_vecernice() {
        let d = priecinok();
        let s = Server::novy(|_| Ok(Zo { stav: 201, telo: br#"{"lists":[],"id":7,"visibility":"private"}"#.to_vec(), ..Zo::default() }));
        let m = most(&d, s.clone());
        let posli = |telo: &str| put(&m, "/most/histra/chcem-vidiet", telo);
        assert_eq!(posli(r#"{"druh":"movie","tmdb":603}"#).stav, 401, "bez tokenu nič");
        assert_eq!(hodnota(&get(&m, "/most/stav"))["histraZapis"], json!(false));
        put(&m, "/most/token", TOKEN);
        assert_eq!(hodnota(&get(&m, "/most/stav"))["histraZapis"], json!(true));
        assert_eq!(posli(r#"{"druh":"movie"}"#).stav, 400);
        assert_eq!(m.obsluz(&Poziadavka { metoda: "DELETE", cesta: "/most/histra/chcem-vidiet", od_vecernice: true, test: false, telo: b"" }).stav, 404);
        assert_eq!(m.obsluz(&Poziadavka { metoda: "PUT", cesta: "/most/histra/chcem-vidiet", od_vecernice: false, test: false, telo: br#"{"druh":"movie","tmdb":603}"# }).stav, 403);
        assert_eq!(s.pocet(), 0);
        assert_eq!(hodnota(&posli(r#"{"druh":"movie","tmdb":603}"#))["telo"], json!({ "pridane": true }));
        let poslane: Vec<_> = s.poslane.lock().unwrap().iter().map(|p| p.0.clone()).collect();
        assert_eq!(poslane, ["histra.net/api/v1/lists", "histra.net/api/v1/lists/7/items"], "zapisuje sa iba sem");
    }

    #[test]
    fn pocasie_iba_pre_znamy_tvar_a_raz_za_tri_hodiny() {
        let (d, s) = (priecinok(), Server::novy(|_| Ok(Zo { stav: 200, telo: br#"{"current":{}}"#.to_vec(), ..Zo::default() })));
        let m = most(&d, s.clone());
        assert_eq!(hodnota(&get(&m, "/most/obce?hladaj=%C5%BDilina"))[0]["nazov"], json!("Žilina"));
        for zle in ["", "?miesto=", "?miesto=48.23,17.1", "?miesto=48.2,17.1&miesto=1.0,1.0"] {
            assert_eq!(get(&m, &format!("/most/pocasie{zle}")).stav, 400, "{zle}");
        }
        assert_eq!(s.pocet(), 0);
        for _ in 0..3 {
            assert_eq!(hodnota(&get(&m, "/most/pocasie?miesto=48.2%2C17.1"))["telo"], json!({ "current": {} }));
        }
        assert_eq!(s.pocet(), 1);
        assert!(s.otazky.lock().unwrap()[0].0.starts_with("api.open-meteo.com/v1/forecast?latitude=48.2&longitude=17.1&"));
    }

    #[test]
    fn adresy_stranok_maju_den_v_tvare_stanice() {
        let den = Den { zapis: "2027-01-05".to_owned(), cislo: 0 };
        let adresa = |id: &str| STRANKY.iter().find(|s| s.id == id).map(|s| format!("{}{}", s.server, (s.cesta)(&den))).unwrap();
        assert_eq!(adresa("lux"), "www.tvlux.sk/program/05-01-2027");
        assert_eq!(adresa("noe"), "www.tvnoe.cz/program?d=2027-01-05");
        assert_eq!(adresa("filmeurope"), "www.filmeurope.sk/en/tv/?day=2027-01-05");
        assert_eq!(adresa("golf"), "www.golfchannel.cz/stranky/tv-program_40_stranka.html?day=2027-01-05");
        assert_eq!(adresa("barrandov"), "barrandov.tv/program/");
        assert_eq!(adresa("relax"), "televizerelax.cz/program/?den=2027-01-05");
        assert_eq!(adresa("minimax"), "minimaxcz.tv/pages/getEpgByDate?date=2027-01-05&id=23");
    }

    #[test]
    fn den_cez_odkaz_na_stranke() {
        let d = priecinok();
        let stranka = r#"<li class="lane-item ds-day ds-selected" data-x="0"><a title="Heute" href="/program/orf1/index~_day-26-12-2026_-ab12.html">x</a></li>
<li class="lane-item ds-day "><a href="/program/orf1/index~_day-27-12-2026_-cd34.html">y</a></li><li><a href="/program/orf1/index~_day-28-12-2026_-..%2fx.html">z</a></li>"#;
        let s = Server::novy(move |_| Ok(Zo { stav: 200, telo: stranka.into(), ..Zo::default() }));
        let m = most(&d, s.clone());
        let stav = |den: &str| hodnota(&get(&m, &format!("/most/stranka?zdroj=orf1&den={den}")))["stav"].clone();
        assert_eq!([stav("2026-12-26"), stav("2026-12-27"), stav("2026-12-28"), stav("2026-12-29")], [json!(200), json!(200), json!(404), json!(404)]);
        let adresy: Vec<_> = s.otazky.lock().unwrap().iter().map(|o| o.0.clone()).collect();
        assert_eq!(adresy, ["tv.orf.at/program/orf1/", "tv.orf.at/program/orf1/index~_day-27-12-2026_-cd34.html"]);
    }

    #[test]
    fn iny_den_sa_neuklada() {
        let d = priecinok();
        let s = Server::novy(|_| Ok(Zo { stav: 200, telo: r#"[[{"PROGRAM_DATETIME":"2026-12-27 00:00:00"}],["2026-12-26","2026-12-27"]]"#.into(), ..Zo::default() }));
        let m = most(&d, s.clone());
        let stav = |den: &str| hodnota(&get(&m, &format!("/most/stranka?zdroj=minimax&den={den}")))["stav"].clone();
        assert_eq!((stav("2026-12-26"), stav("2026-12-27")), (json!(409), json!(200)));
    }

    #[test]
    fn stranky_stanic_iba_zname_a_minulost_iba_raz() {
        let d = priecinok();
        let s = Server::novy(|_| Ok(Zo { stav: 200, telo: "<html>Večer</html>".into(), ..Zo::default() }));
        let m = most(&d, s.clone());
        // ručné hodiny ukazujú 26. 12. 2026
        for zle in ["", "zdroj=ct", "zdroj=ct&den=2026-12-32", "zdroj=ct&den=2026-13-01", "zdroj=ct&den=../../x-y-", "zdroj=ina&den=2026-12-26",
            "zdroj=ct&den=2027-02-01", "zdroj=ct&den=2026-12-26&den=2026-12-27", "zdroj=ct&den=2025-02-29"] {
            assert_eq!(get(&m, &format!("/most/stranka?{zle}")).stav, 400, "{zle}");
        }
        assert_eq!(s.pocet(), 0);
        for _ in 0..3 {
            assert_eq!(hodnota(&get(&m, "/most/stranka?zdroj=ct&den=2026-12-05"))["telo"], json!("<html>Večer</html>"));
            get(&m, "/most/stranka?zdroj=stvr&den=2024-02-29");
        }
        let adresy: Vec<_> = s.otazky.lock().unwrap().iter().map(|o| o.0.clone()).collect();
        assert_eq!(adresy, ["www.ceskatelevize.cz/tv-program/05.12.2026/", "www.stvr.sk/televizia/program?date=2024-02-29"]);
        assert!(s.otazky.lock().unwrap().iter().all(|o| o.1.iter().all(|(k, _)| k != "Authorization")));
        // týždeň na jednej adrese sa stiahne iba raz
        for den in ["2026-12-26", "2026-12-27", "2026-12-25"] {
            get(&m, &format!("/most/stranka?zdroj=ta3&den={den}"));
        }
        get(&m, "/most/stranka?zdroj=joj&den=2026-12-27");
        let adresy: Vec<_> = s.otazky.lock().unwrap().iter().skip(2).map(|o| o.0.clone()).collect();
        assert_eq!(adresy, ["www.ta3.com/program", "www.joj.sk/api/v1/program/details?channels=1,2,3,5,6,10,11,12,15,16,114,180&date=2026-12-27"]);
    }

    #[test]
    fn cislo_dna() {
        for (t, n) in [("1970-01-01", 0), ("1970-12-31", 364), ("2000-02-29", 11_016), ("2026-12-26", 20_813), ("2100-03-01", 47_541)] {
            assert_eq!(Den::precitaj(t).map(|d| d.cislo), Some(n), "{t}");
        }
    }

    #[test]
    fn chyby_servera_su_zrozumitelne() {
        for (o, text) in [
            (Ok(Zo { stav: 302, ..Zo::default() }), "presmerovala"),
            (Ok(Zo { stav: 200, telo: b"<html>".to_vec(), ..Zo::default() }), "nedá prečítať"),
            (Err(Chyba::Privelka), "priveľká"),
            (Err(Chyba::Nedostupny("server neodpovedá".to_owned())), "server neodpovedá"),
        ] {
            let d = priecinok();
            let m = most(&d, Server::novy(move |_| o.clone()));
            put(&m, "/most/token", TOKEN);
            let v = hodnota(&get(&m, HLADAJ));
            assert_eq!(v["stav"], json!(502));
            assert!(v["telo"]["chyba"].as_str().unwrap().contains(text), "{v}");
        }
    }

    #[test]
    fn epg_iba_z_vlastneho_priecinka() {
        let (d, s) = (priecinok(), prazdny());
        let m = most(&d, s);
        let epg = d.0.join("epg");
        fs::create_dir_all(epg.join("priecinok.xml")).unwrap();
        fs::write(epg.join("môj program.xml"), "<tv/>").unwrap();
        fs::write(epg.join("b.XML.GZ"), "x").unwrap();
        fs::write(epg.join("poznamky.txt"), "nie").unwrap();
        fs::write(d.0.join("tajne.xml"), "tajné").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(d.0.join("tajne.xml"), epg.join("odkaz.xml")).unwrap();
        assert_eq!(hodnota(&get(&m, "/most/stav"))["epg"], json!(["b.XML.GZ", "môj program.xml"]));
        assert_eq!(get(&m, "/most/epg/m%C3%B4j%20program.xml").telo, b"<tv/>");
        for zle in ["odkaz.xml", "poznamky.txt", "priecinok.xml", "", "..", "../tajne.xml", "..%2Ftajne.xml", "%zz", "%ff"] {
            assert_eq!(get(&m, &format!("/most/epg/{zle}")).stav, 404, "{zle}");
        }
    }
}

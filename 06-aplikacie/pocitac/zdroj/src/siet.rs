// SPDX-License-Identifier: Apache-2.0
//! Čo program potrebuje od siete. Skutočnú sieť dodá systém, v skúškach ju nahrádza vymyslený server.

use std::io::Write;
use std::time::Duration;

/// Ako sa program predstaví každému serveru. Posiela to každá skutočná sieť sama.
pub const PREDSTAVENIE: &str =
    concat!("Vecernica/", env!("CARGO_PKG_VERSION"), " (+https://github.com/tarzanislav/vecernica)");

/// Otázka pre server, vždy https.
#[derive(Debug, Clone)]
pub struct Otazka<'a> {
    pub server: &'a str,
    /// Cesta aj s parametrami, začína sa lomkou.
    pub cesta: &'a str,
    pub hlavicky: &'a [(&'a str, &'a str)],
    /// Najväčšia odpoveď v bajtoch.
    pub najviac: usize,
    /// Smie server presmerovať na inú adresu https?
    pub presmerovanie: bool,
}

/// Adresa, ktorú si divák nastavil sám. Býva v nej meno a heslo, preto sa nikdy nevypisuje.
#[derive(Clone, PartialEq, Eq)]
pub struct Adresa {
    pub sifrovane: bool,
    pub server: String,
    pub port: u16,
    pub cesta: String,
}

impl std::fmt::Debug for Adresa {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Adresa(***)")
    }
}

impl Adresa {
    pub fn precitaj(text: &str) -> Option<Self> {
        let text = text.trim();
        let (schema, zvysok) = text.split_once("://")?;
        let sifrovane = match schema.to_ascii_lowercase().as_str() {
            "https" => true,
            "http" => false,
            _ => return None,
        };
        if text.len() > 4096 || !text.bytes().all(|b| (0x21..=0x7e).contains(&b) && b != b'\\') {
            return None;
        }
        let zvysok = zvysok.split('#').next()?;
        let (hostitel, cesta) = zvysok.split_at(zvysok.find(['/', '?']).unwrap_or(zvysok.len()));
        let (server, port) = match hostitel.split_once(':') {
            Some((s, p)) => (s, p.parse().ok().filter(|p| *p != 0)?),
            None => (hostitel, if sifrovane { 443 } else { 80 }),
        };
        let platny = !server.is_empty() && !server.starts_with(['.', '-']) && server.bytes().all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b));
        let cesta = if cesta.starts_with('/') { cesta.to_owned() } else { format!("/{cesta}") };
        platny.then(|| Self { sifrovane, server: server.to_ascii_lowercase(), port, cesta })
    }
}

/// Odpoveď servera.
#[derive(Debug, Clone, Default)]
pub struct Odpoved {
    pub stav: u16,
    pub telo: Vec<u8>,
    pub etag: Option<String>,
    /// O koľko si server praje ďalšiu otázku (`Retry-After`).
    pub cakaj: Option<Duration>,
}

/// Prečo odpoveď neprišla.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Chyba {
    /// Server sa nenašiel, neodpovedal alebo sa spojenie prerušilo. Text je pre človeka.
    Nedostupny(String),
    /// Odpoveď je väčšia, než smie byť.
    Privelka,
    /// Sťahovanie zastavil program.
    Zastavene,
}

impl std::fmt::Display for Chyba {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::Nedostupny(preco) => preco,
            Self::Privelka => "odpoveď je priveľká",
            Self::Zastavene => "sťahovanie sa zastavilo",
        })
    }
}

pub trait Siet: Send + Sync {
    /// Opýta sa a vráti celú odpoveď. Iba číta.
    fn opytaj(&self, otazka: &Otazka<'_>) -> Result<Odpoved, Chyba>;

    /// Pošle údaje (POST) a vráti odpoveď.
    fn posli(&self, otazka: &Otazka<'_>, telo: &[u8]) -> Result<Odpoved, Chyba>;

    /// Ľubovoľná metóda, iba pre prenos medzi počítačmi, ktorý si človek zapol.
    fn volaj(&self, _metoda: &str, _otazka: &Otazka<'_>, _telo: &[u8]) -> Result<Odpoved, Chyba> {
        Err(Chyba::Nedostupny("na tomto systéme to zatiaľ nejde".to_owned()))
    }

    /// Stiahne súbor, ktorý má presne `velkost` bajtov. `dalej` povie, či pokračovať.
    fn stiahni(
        &self,
        server: &str,
        cesta: &str,
        velkost: u64,
        von: &mut dyn Write,
        dalej: &dyn Fn() -> bool,
    ) -> Result<(), Chyba>;

    /// Stiahne súbor z adresy diváka, najviac `najviac` bajtov. Do `von` ide iba telo odpovede 200.
    fn stiahni_vlastne(&self, adresa: &Adresa, etag: Option<&str>, najviac: u64, von: &mut dyn Write) -> Result<Odpoved, Chyba>;
}

#[cfg(test)]
mod skusky {
    use super::*;

    #[test]
    fn adresa_divaka() {
        let a = |t| Adresa::precitaj(t).map(|a| (a.sifrovane, a.server, a.port, a.cesta));
        assert_eq!(a(" http://Server.invalid:8080/x.php?u=ja&p=tajne#k\n"), Some((false, "server.invalid".into(), 8080, "/x.php?u=ja&p=tajne".into())));
        assert_eq!(a("https://server.invalid"), Some((true, "server.invalid".into(), 443, "/".into())));
        assert_eq!(a("http://server.invalid?a=1"), Some((false, "server.invalid".into(), 80, "/?a=1".into())));
        for zla in ["", "server.invalid/x", "file:///c:/x", "ftp://a/x", "http://", "http://ja:heslo@a/x", "http://a:0/", "http://a:99999/", "http://a b/", "http://[::1]/", "http://a\\b/", "http://-a/"] {
            assert_eq!(a(zla), None, "{zla}");
        }
        assert_eq!(format!("{:?}", Adresa::precitaj("http://a/?p=tajne")), "Some(Adresa(***))");
    }
}

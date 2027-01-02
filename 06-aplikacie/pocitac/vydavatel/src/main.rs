// SPDX-License-Identifier: Apache-2.0
//! Podpíše vydanie na počítači vlastníka. Tajné kľúče z neho nikdy neodídu a program ich nevypíše.
//!
//! `vecernica-vydavatel <súbor s tajnými kľúčmi> <priečinok s inštalátorom> <verzia> [účel]`
//! `vecernica-vydavatel odtlacky <priečinok s inštalátorom> <verzia>` iba ukáže, čo v priečinku je
//!
//! Súbor s kľúčmi má riadky `odtlacok=` a `dpapi=`; obsah chráni Windows a otvorí ho iba ten istý používateľ
//! na tom istom počítači. „Účel“ je text, s ktorým ho Windows zašifrovali.
//!
//! Opis sa skladá zo súborov, ktoré v priečinku naozaj sú, a hotový podpis sa overí tou istou cestou a tými
//! istými verejnými kľúčmi ako v programe. Ak nesedia, nič sa nezapíše.

#![allow(clippy::print_stdout, clippy::print_stderr)]

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use vecernica_podpis::dvojpodpis::{KONTEXT_VYDANIE, TajneKluce};
use vecernica_podpis::sha2::Sha256;
use vecernica_podpis::{Odtlacok, zotri};
use vecernica_zdroj::podpis::Kluce;
use vecernica_zdroj::vydanie::{OPIS, Verzia, novsie};

const VEREJNE: &str = include_str!("../../verejne-kluce.txt");

fn main() {
    let argumenty: Vec<String> = std::env::args().skip(1).collect();
    let vysledok = match argumenty.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["odtlacky", priecinok, verzia] => subory(priecinok.as_ref(), verzia).map(|s| suhrn(&s)),
        [kluce, priecinok, verzia] => podpis(kluce.as_ref(), priecinok.as_ref(), verzia, ""),
        [kluce, priecinok, verzia, ucel] => podpis(kluce.as_ref(), priecinok.as_ref(), verzia, ucel),
        _ => Err("Použitie: vecernica-vydavatel <tajné kľúče> <priečinok s inštalátorom> <verzia> [účel]".to_owned()),
    };
    match vysledok {
        Ok(text) => println!("{text}"),
        Err(e) => {
            eprintln!("CHYBA: {e}");
            std::process::exit(1);
        }
    }
}

fn podpis(kluce: &Path, priecinok: &Path, verzia: &str, ucel: &str) -> Result<String, String> {
    let verejne = Kluce::z_textu(VEREJNE)?;
    if !verejne.nastavene() {
        return Err("v programe ešte nie sú verejné kľúče".to_owned());
    }
    let den = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs() / 86_400;
    let subory = subory(priecinok, verzia)?;
    let opis = opis(&subory, verzia, &datum(den));
    let tajne = tajne(&fs::read_to_string(kluce).map_err(|e| format!("tajné kľúče: {e}"))?, ucel)?;
    let balik = podpisany(&tajne, &opis)?;
    over(&verejne, &balik, verzia)?;
    // Hotové vydanie sa neprepisuje.
    let ciel = priecinok.join(OPIS);
    let chyba = |e: io::Error| format!("{}: {e}", ciel.display());
    let mut subor = File::create_new(&ciel).map_err(chyba)?;
    if let Err(e) = subor.write_all(balik.as_bytes()).and_then(|()| subor.sync_all()) {
        // Súbor sme práve vytvorili my, nedopísaný neostane.
        drop(subor);
        let _ = fs::remove_file(&ciel);
        return Err(chyba(e));
    }
    Ok(format!("Vydanie {verzia} je podpísané oboma podpismi: {}\n\nPorovnaj so súhrnom behu na GitHube:\n{}", ciel.display(), suhrn(&subory)))
}

struct Subor {
    nazov: String,
    zariadenie: String,
    velkost: u64,
    sha256: String,
}

/// Súbory vydania. Názov hovorí, pre ktoré zariadenie je: Vecernica-1.2.3-windows-x64.exe
///
/// Pri pochybnosti sa nepodpíše nič: cudzia verzia, druhý súbor pre to isté zariadenie ani „Vecernica-… (1).exe“
/// od opakovaného sťahovania v priečinku byť nesmú.
fn subory(priecinok: &Path, verzia: &str) -> Result<Vec<Subor>, String> {
    Verzia::try_from(verzia.to_owned())?;
    let mut nazvy = Vec::new();
    for subor in fs::read_dir(priecinok).map_err(|e| format!("{}: {e}", priecinok.display()))? {
        nazvy.push(subor.map_err(|e| e.to_string())?.file_name().to_string_lossy().into_owned());
    }
    nazvy.sort();
    let mut subory: Vec<Subor> = Vec::new();
    for nazov in nazvy {
        if !nazov.to_lowercase().starts_with("vecernica-") || nazov == OPIS {
            continue;
        }
        let (jeho, zariadenie) = nazov.strip_prefix("Vecernica-").and_then(zo_zvysku).ok_or_else(|| format!("{nazov}: nečakaný názov súboru"))?;
        if jeho != verzia {
            return Err(format!("{nazov}: iná verzia než {verzia}"));
        }
        if subory.iter().any(|s| s.zariadenie == zariadenie) {
            return Err(format!("{nazov}: druhý súbor pre {zariadenie}"));
        }
        let (velkost, sha256) = odtlacok(&priecinok.join(&nazov)).map_err(|e| format!("{nazov}: {e}"))?;
        subory.push(Subor { zariadenie: zariadenie.to_owned(), nazov, velkost, sha256 });
    }
    if subory.is_empty() { Err("v priečinku nie je žiadny súbor vydania".to_owned()) } else { Ok(subory) }
}

fn opis(subory: &[Subor], verzia: &str, den: &str) -> String {
    let subory: Vec<_> = subory
        .iter()
        .map(|s| serde_json::json!({ "nazov": s.nazov, "zariadenie": s.zariadenie, "velkost": s.velkost, "sha256": s.sha256 }))
        .collect();
    format!("{}\n", serde_json::json!({ "format": 1, "druh": "vecernica-vydanie", "vydane": den, "verzia": verzia, "subory": subory }))
}

fn suhrn(subory: &[Subor]) -> String {
    subory.iter().map(|s| format!("{}  {} ({} bajtov)", s.sha256, s.nazov, s.velkost)).collect::<Vec<_>>().join("\n")
}

/// „1.2.3-windows-x64.exe“ → verzia a zariadenie. Prípona musí k systému patriť.
fn zo_zvysku(zvysok: &str) -> Option<(&str, &str)> {
    let (meno, pripona) = zvysok.rsplit_once('.')?;
    let (verzia, zariadenie) = meno.split_once('-')?;
    let (system, procesor) = zariadenie.split_once('-')?;
    let sedi = [("windows", "exe"), ("linux", "AppImage"), ("macos", "dmg")].contains(&(system, pripona)) && ["x64", "arm64"].contains(&procesor);
    sedi.then_some((verzia, zariadenie))
}

fn odtlacok(cesta: &Path) -> io::Result<(u64, String)> {
    let (mut h, mut subor) = (Sha256::novy(), File::open(cesta)?);
    let mut kus = vec![0; 64 * 1024];
    let mut spolu = 0;
    loop {
        let n = io::Read::read(&mut subor, &mut kus)?;
        if n == 0 {
            return Ok((spolu, na_hex(&h.hotovo())));
        }
        h.pridaj(&kus[..n]);
        spolu += n as u64;
    }
}

fn podpisany(tajne: &TajneKluce, opis: &str) -> Result<String, String> {
    let podpis = tajne.podpis(KONTEXT_VYDANIE, opis.as_bytes(), &system::nahoda()?).ok_or("podpis sa nepodaril")?;
    Ok(format!("{podpis}\n{opis}"))
}

/// Prijal by toto vydanie program, ktorý ešte nijaké nevidel?
fn over(verejne: &Kluce, balik: &str, verzia: &str) -> Result<(), String> {
    let v = novsie(verejne, balik.as_bytes(), Verzia([0, 0, 0]), None).map_err(|e| format!("program by vydanie neprijal: {e}"))?;
    if v.verzia.to_string() == verzia { Ok(()) } else { Err("v opise je iná verzia".to_owned()) }
}

fn tajne(text: &str, ucel: &str) -> Result<TajneKluce, String> {
    let pole = |meno: &str| text.lines().find_map(|r| r.strip_prefix(meno)?.strip_prefix('='));
    let blok = pole("dpapi").and_then(z_hex).ok_or("nie je to súbor s tajnými kľúčmi")?;
    let mut bajty = system::otvor(&blok, ucel.as_bytes())?;
    let kluce = TajneKluce::z_bajtov(&bajty);
    zotri(&mut bajty);
    kluce.filter(|k| pole("odtlacok") == Some(&k.odtlacok())).ok_or_else(|| "súbor s tajnými kľúčmi je poškodený".to_owned())
}

/// Dátum v tvare 2027-01-01 z počtu dní od 1. 1. 1970.
fn datum(den: u64) -> String {
    let (mut rok, mut zvysok) = (1970, den);
    let priestupny = |r: u64| r.is_multiple_of(4) && (!r.is_multiple_of(100) || r.is_multiple_of(400));
    while zvysok >= 365 + u64::from(priestupny(rok)) {
        zvysok -= 365 + u64::from(priestupny(rok));
        rok += 1;
    }
    let mut mesiac = 1;
    for dni in [31, 28 + u64::from(priestupny(rok)), 31, 30, 31, 30, 31, 31, 30, 31, 30] {
        if zvysok < dni {
            break;
        }
        zvysok -= dni;
        mesiac += 1;
    }
    format!("{rok}-{mesiac:02}-{:02}", zvysok + 1)
}

fn na_hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn z_hex(t: &str) -> Option<Vec<u8>> {
    let sedi = t.len().is_multiple_of(2) && !t.is_empty() && t.bytes().all(|b| b.is_ascii_hexdigit());
    if !sedi {
        return None;
    }
    (0..t.len()).step_by(2).map(|i| u8::from_str_radix(&t[i..i + 2], 16).ok()).collect()
}

#[cfg(windows)]
#[path = "windows.rs"]
mod system;

/// Tajné kľúče vie chrániť iba Windows, inde sa nepodpisuje.
#[cfg(not(windows))]
mod system {
    pub fn otvor(_: &[u8], _: &[u8]) -> Result<Vec<u8>, String> {
        Err("podpisuje sa iba vo Windows".to_owned())
    }
    pub fn nahoda() -> Result<[u8; 16], String> {
        if cfg!(test) { Ok([3; 16]) } else { Err("podpisuje sa iba vo Windows".to_owned()) }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic)]
mod skusky {
    use super::*;
    use vecernica_podpis::dvojpodpis::{VerejneKluce, odtlacok_klucov};

    fn kluce() -> (TajneKluce, Kluce) {
        let t = TajneKluce::z_nahody(&std::array::from_fn(|j| (j as u8).wrapping_mul(53) ^ 5));
        let (p, s) = t.verejne();
        let v = Kluce::z_textu(&format!("odtlacok={}\np384={p}\nslhdsa={s}", odtlacok_klucov(&VerejneKluce { p384: &p, slhdsa: &s }))).unwrap();
        (t, v)
    }

    #[test]
    fn opis_podpis_a_overenie() {
        let d = std::env::temp_dir().join(format!("vecernica-vydavatel-{}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        let chyba = |verzia: &str| subory(&d, verzia).err().unwrap();
        assert!(chyba("1.2.3").contains("žiadny"));
        fs::write(d.join("Vecernica-1.2.3-windows-x64.exe"), "obsah").unwrap();
        for iny in ["poznamka.txt", OPIS] {
            fs::write(d.join(iny), "nepatrí do opisu").unwrap();
        }
        let subory_d = subory(&d, "1.2.3").unwrap();
        let o = opis(&subory_d, "1.2.3", "2027-01-01");
        let j: serde_json::Value = serde_json::from_str(&o).unwrap();
        let sha = "2006a0f36b24189a91b68eeb39258c2a4f23ee1502dc63309602c819b0378c60";
        assert_eq!(j["subory"], serde_json::json!([{ "nazov": "Vecernica-1.2.3-windows-x64.exe", "zariadenie": "windows-x64", "velkost": 5, "sha256": sha }]));
        assert!(suhrn(&subory_d).contains(sha));
        assert!(chyba("1.2.4").contains("iná verzia"));
        assert!(subory(&d, "v1.2.3").is_err());
        for zly in ["Vecernica-1.2.3-windows-x64.bat", "Vecernica-1.2.3-windows-x64 (1).exe", "vecernica-1.2.3-windows-arm64.exe", "Vecernica-1.2.2-windows-arm64.exe", "Vecernica-setup.exe"] {
            fs::write(d.join(zly), "x").unwrap();
            assert!(subory(&d, "1.2.3").is_err(), "{zly}");
            fs::remove_file(d.join(zly)).unwrap();
        }
        fs::remove_dir_all(&d).unwrap();

        let (t, v) = kluce();
        let b = podpisany(&t, &o).unwrap();
        assert_eq!(over(&v, &b, "1.2.3"), Ok(()));
        assert!(over(&v, &b.replace("2027-01-01", "2027-01-02"), "1.2.3").is_err());
        assert!(over(&v, &b, "1.2.4").is_err());
    }

    #[test]
    fn datumy() {
        for (den, d) in [(0, "1970-01-01"), (364, "1970-12-31"), (11_016, "2000-02-29"), (20_819, "2027-01-01"), (21_243, "2028-02-29"), (21_244, "2028-03-01")] {
            assert_eq!(datum(den), d);
        }
    }

    #[cfg(windows)]
    #[test]
    fn kluce_chranene_windows() {
        let (t, _) = kluce();
        let blok = system::chran(&t.do_bajtov(), b"skuska").unwrap();
        let text = format!("# poznámka\nodtlacok={}\ndpapi={}\n", t.odtlacok(), na_hex(&blok));
        assert_eq!(tajne(&text, "skuska").unwrap().odtlacok(), t.odtlacok());
        assert!(tajne(&text, "iny ucel").is_err());
        assert!(tajne(&text.replace("odtlacok=", "odtlacok=0"), "skuska").is_err());
        assert!(tajne("nic", "").is_err());
        assert_ne!(system::nahoda().unwrap(), system::nahoda().unwrap());
    }
}

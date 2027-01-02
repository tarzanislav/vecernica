// SPDX-License-Identifier: Apache-2.0
//! Podpísaný balík: najprv riadky s podpismi, prázdny riadok a za ním obsah.
//!
//! Balík môže prísť odkiaľkoľvek, preto sa mu neverí. Najprv sa overia podpisy nad surovými bajtmi
//! obsahu a až potom sa obsah číta. Prvé tri riadky sú `alg=`, `p384=` a `slhdsa=`. Musia platiť oba
//! podpisy, ECDSA P-384 aj SLH-DSA; jeden nestačí nikdy.
//!
//! Za nimi môžu byť ďalšie riadky `názov=hodnota`. Novšia verzia nimi pridá podpis, ktorý táto ešte
//! nepozná. Preskočia sa a na platnosť prvých dvoch nemajú vplyv.

use vecernica_podpis::dvojpodpis::{self, KONTEXT_VYDANIE, VerejneKluce};

/// Najväčší balík v bajtoch.
pub const NAJVIAC: usize = 64 * 1024;

/// Kľúče, ktorým program verí. Bez nich neplatí žiadny podpis.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Kluce(Option<(String, String)>);

impl Kluce {
    /// Prečíta súbor s verejnými kľúčmi, tri riadky v tomto poradí: `odtlacok=`, `p384=`, `slhdsa=`.
    /// Vyplnené sú všetky, alebo žiadny. Preklep prezradí odtlačok.
    pub fn z_textu(text: &str) -> Result<Self, &'static str> {
        let mut riadky = text.lines().map(str::trim).filter(|r| !r.is_empty() && !r.starts_with('#'));
        let mut hodnota = |meno| riadky.next()?.strip_prefix(meno)?.strip_prefix('=');
        let (Some(odtlacok), Some(p384), Some(slhdsa)) = (hodnota("odtlacok"), hodnota("p384"), hodnota("slhdsa")) else {
            return Err("čakám riadky „odtlacok=“, „p384=“ a „slhdsa=“");
        };
        if riadky.next().is_some() {
            return Err("za kľúčmi je riadok navyše");
        }
        if [odtlacok, p384, slhdsa].iter().all(|h| h.is_empty()) {
            return Ok(Self(None));
        }
        let kluce = VerejneKluce { p384, slhdsa };
        if dvojpodpis::skontroluj_kluce(&kluce).is_err() {
            return Err("verejný kľúč nemá správny tvar alebo chýba");
        }
        if dvojpodpis::odtlacok_klucov(&kluce) != odtlacok {
            return Err("odtlačok nesedí s kľúčmi");
        }
        // Tajná časť skúšobných kľúčov je verejná, podpísať by nimi vedel ktokoľvek.
        if dvojpodpis::su_skusobne(&kluce) {
            return Err("toto sú verejné skúšobné kľúče");
        }
        Ok(Self(Some((p384.to_owned(), slhdsa.to_owned()))))
    }

    pub fn nastavene(&self) -> bool {
        self.0.is_some()
    }
}

/// Overí balík a vráti podpísaný obsah. `None`, keď nesedí čo i len jeden z dvoch podpisov.
pub fn otvor<'b>(kluce: &Kluce, balik: &'b [u8]) -> Option<&'b [u8]> {
    let (p384, slhdsa) = kluce.0.as_ref()?;
    if balik.len() > NAJVIAC {
        return None;
    }
    let hranica = balik.windows(2).position(|w| w == b"\n\n")?;
    let (hlavicka, obsah) = (std::str::from_utf8(&balik[..=hranica]).ok()?, &balik[hranica + 2..]);
    let (podpis, dalsie) = hlavicka.split_at_checked(dvojpodpis::TEXT_B)?;
    if !dalsie.split_terminator('\n').all(je_dalsi_podpis) {
        return None;
    }
    dvojpodpis::over(&VerejneKluce { p384, slhdsa }, KONTEXT_VYDANIE, obsah, podpis).ok()?;
    Some(obsah)
}

/// Riadok `názov=hodnota` s podpisom, ktorý tento program nepozná. Známy názov sa opakovať nesmie.
fn je_dalsi_podpis(riadok: &str) -> bool {
    riadok.split_once('=').is_some_and(|(nazov, hodnota)| {
        !nazov.is_empty()
            && nazov.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            && !["alg", "p384", "slhdsa"].contains(&nazov)
            && !hodnota.is_empty()
            && hodnota.bytes().all(|b| b.is_ascii_graphic())
    })
}

#[cfg(test)]
pub(crate) mod skusky {
    use super::*;
    use std::sync::LazyLock;
    use vecernica_podpis::dvojpodpis::{NAHODA_KLUCOV_B, SKUSOBNE_KLUCE, TajneKluce};

    /// Skúšobné kľúče zo známych bajtov, iba v testoch. `i` rozlíši vlastníka od cudzieho.
    fn tajne(i: u8) -> TajneKluce {
        TajneKluce::z_nahody(&std::array::from_fn::<_, NAHODA_KLUCOV_B, _>(|j| (j as u8).wrapping_mul(29) ^ i))
    }

    fn text(p384: &str, slhdsa: &str) -> String {
        format!("# poznámka\nodtlacok={}\np384={p384}\nslhdsa={slhdsa}\n", dvojpodpis::odtlacok_klucov(&VerejneKluce { p384, slhdsa }))
    }

    /// Súbor s verejnými kľúčmi, ktorým skúšobný program verí.
    pub static KLUCE: LazyLock<String> = LazyLock::new(|| {
        let (p, s) = tajne(1).verejne();
        text(&p, &s)
    });
    pub const BEZ_KLUCOV: &str = "odtlacok=\np384=\nslhdsa=\n";

    pub fn podpisany(i: u8, obsah: &str) -> Vec<u8> {
        format!("{}\n{obsah}", tajne(i).podpis(KONTEXT_VYDANIE, obsah.as_bytes(), &[7; 16]).unwrap()).into_bytes()
    }

    const OBSAH: &str = "{\"a\":1}\n\nďalší riadok\n";
    static BALIK: LazyLock<Vec<u8>> = LazyLock::new(|| podpisany(1, OBSAH));

    /// Balík s inými riadkami podpisu: `uprav` dostane tri riadky a môže ich meniť.
    fn s_riadkami(uprav: impl FnOnce(&mut Vec<String>)) -> Vec<u8> {
        let t = String::from_utf8(BALIK.clone()).unwrap();
        let (h, o) = t.split_once("\n\n").unwrap();
        let mut r: Vec<String> = h.lines().map(str::to_owned).collect();
        uprav(&mut r);
        format!("{}\n\n{o}", r.join("\n")).into_bytes()
    }

    #[test]
    fn platia_iba_oba_podpisy() {
        let k = Kluce::z_textu(&KLUCE).unwrap();
        assert_eq!(otvor(&k, &BALIK), Some(OBSAH.as_bytes()));
        let cudzi = String::from_utf8(podpisany(2, OBSAH)).unwrap();
        let cudzi: Vec<String> = cudzi.lines().take(3).map(str::to_owned).collect();
        for i in [1, 2] {
            assert_eq!(otvor(&k, &s_riadkami(|r| r[i].clone_from(&cudzi[i]))), None, "vymenený riadok {i}");
            assert_eq!(otvor(&k, &s_riadkami(|r| { r.remove(i); })), None, "chýba riadok {i}");
        }
        assert_eq!(otvor(&k, &s_riadkami(|r| *r = cudzi.clone())), None, "cudzie kľúče");
        assert_eq!(otvor(&k, &s_riadkami(|r| r.swap(1, 2))), None, "iné poradie");
        // podpis na iný účel
        let iny = tajne(1).podpis("INY ucel v1", OBSAH.as_bytes(), &[7; 16]).unwrap();
        assert_eq!(otvor(&k, format!("{iny}\n{OBSAH}").as_bytes()), None);
        assert_eq!(otvor(&Kluce::z_textu(BEZ_KLUCOV).unwrap(), &BALIK), None);
    }

    #[test]
    fn neznamy_podpis_sa_preskoci_ale_nic_nenahradi() {
        let k = Kluce::z_textu(&KLUCE).unwrap();
        let dlhy = format!("iny-podpis-2={}", "A".repeat(30_000));
        assert_eq!(otvor(&k, &s_riadkami(|r| r.extend(["novy=00".to_owned(), dlhy.clone()]))), Some(OBSAH.as_bytes()));
        for zly in ["", "x", "=1", "novy=", "Novy=1", "novy=a b", "novy=č", "p384=00", "slhdsa=AA", "alg=iny", "# nie", "novy=1\r"] {
            assert!(otvor(&k, &s_riadkami(|r| r.push(zly.to_owned()))).is_none(), "{zly:?}");
        }
        assert_eq!(otvor(&k, &s_riadkami(|r| { r.truncate(1); r.push(dlhy.clone()); })), None, "iba neznámy podpis");
        assert_eq!(otvor(&k, &s_riadkami(|r| r.insert(0, "novy=00".to_owned()))), None, "pred povinnými nič nie je");
        assert_eq!(otvor(&k, &s_riadkami(|r| r.push(format!("novy={}", "A".repeat(NAJVIAC))))), None, "priveľký");
        for zly in [&b""[..], b"\n\n", b"a\n\nb", &[0xff; 20_000]] {
            assert_eq!(otvor(&k, zly), None);
        }
    }

    #[test]
    fn subor_s_klucmi() {
        let (p, s) = tajne(1).verejne();
        assert!(Kluce::z_textu(&KLUCE).unwrap().nastavene());
        assert!(!Kluce::z_textu(BEZ_KLUCOV).unwrap().nastavene());
        let odt = dvojpodpis::odtlacok_klucov(&VerejneKluce { p384: &p, slhdsa: &s });
        let iny = tajne(2).verejne().1;
        for zly in [
            String::new(),
            format!("p384={p}\nslhdsa={s}\n"),
            format!("odtlacok=\np384={p}\nslhdsa={s}\n"),
            format!("odtlacok={odt}\np384={p}\nslhdsa=\n"),
            format!("odtlacok={odt}\np384={p}\nslhdsa={iny}\n"),
            format!("odtlacok={odt}\np384={}\nslhdsa={s}\n", p.to_uppercase()),
            format!("{}navyse=1\n", *KLUCE),
            text(SKUSOBNE_KLUCE.p384, SKUSOBNE_KLUCE.slhdsa),
        ] {
            assert!(Kluce::z_textu(&zly).is_err(), "{zly}");
        }
    }

    /// Balík podpísal nezávislý program OpenSSL vlastnými kľúčmi, nie tento kód.
    #[test]
    fn podpis_z_openssl() {
        let k = Kluce::z_textu(include_str!("../tests/vzorky/kluce-openssl.txt")).unwrap();
        let balik = include_bytes!("../tests/vzorky/vydanie-openssl.txt");
        assert!(otvor(&k, balik).unwrap().starts_with(b"{\"format\":1"));
        let mut zly = balik.to_vec();
        *zly.last_mut().unwrap() = b' ';
        assert_eq!(otvor(&k, &zly), None);
        assert_eq!(otvor(&Kluce::z_textu(&KLUCE).unwrap(), balik), None);
    }

    /// Kľúče, ktoré sa vkladajú do programu, majú správny tvar, alebo sú prázdne.
    #[test]
    fn kluce_v_programe() {
        let k = Kluce::z_textu(include_str!("../../verejne-kluce.txt")).unwrap();
        // Bez kľúčov by sa vydaný program nikdy neaktualizoval.
        assert!(k.nastavene());
        // Kľúče z testov majú tajnú časť v repozitári alebo zahodenú.
        for zly in [1, 2].map(|i| tajne(i).verejne()).iter().map(|(p, s)| text(p, s)).chain([include_str!("../tests/vzorky/kluce-openssl.txt").to_owned()]) {
            assert_ne!(k, Kluce::z_textu(&zly).unwrap());
        }
    }
}

// SPDX-License-Identifier: Apache-2.0
//! Maľované obrazy a ikony vizáží. Sú v programe, na internet sa kvôli nim nejde. Stránka si ich
//! vyžiada, až keď si divák takú vizáž zvolí, takže spustenie programu nespomaľujú.

use std::collections::BTreeMap;

pub struct Malba {
    vizaz: &'static str,
    meno: &'static str,
    obraz: &'static [u8],
}

static MALBY: &[Malba] = include!(concat!(env!("OUT_DIR"), "/malby.rs"));

/// Obraz pre cestu `rukopis/krimi.webp`. Iné súbory sa cez ňu prečítať nedajú, hľadá sa iba v tabuľke.
pub fn obraz(cesta: &str) -> Option<&'static [u8]> {
    let (vizaz, meno) = cesta.strip_suffix(".webp")?.split_once('/')?;
    MALBY.iter().find(|m| m.vizaz == vizaz && m.meno == meno).map(|m| m.obraz)
}

/// Mená obrazov podľa vizáže.
pub fn zoznam() -> BTreeMap<&'static str, Vec<&'static str>> {
    let mut v: BTreeMap<_, Vec<_>> = BTreeMap::new();
    for m in MALBY {
        v.entry(m.vizaz).or_default().push(m.meno);
    }
    v
}

#[cfg(test)]
mod skusky {
    use super::*;

    #[test]
    fn kazda_malba_sa_da_vyziadat_a_je_to_webp() {
        for (vizaz, mena) in zoznam() {
            assert!(["rukopis", "renesancia"].contains(&vizaz), "{vizaz}");
            for meno in mena {
                let o = obraz(&format!("{vizaz}/{meno}.webp")).unwrap();
                assert!(o.starts_with(b"RIFF") && o[8..].starts_with(b"WEBP"), "{vizaz}/{meno}");
                assert!(o.len() < 700_000, "{vizaz}/{meno} je priveľký");
            }
        }
    }

    #[test]
    fn ina_cesta_neprejde() {
        for zla in ["", "rukopis", "rukopis/", "rukopis/.webp", "../rukopis/krimi.webp", "rukopis/../../tajne.webp", "rukopis/krimi.png"] {
            assert!(obraz(zla).is_none(), "{zla}");
        }
    }
}

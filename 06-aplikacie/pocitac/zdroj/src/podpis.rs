// SPDX-License-Identifier: Apache-2.0
//! Podpísaný balík: najprv riadky s podpismi, prázdny riadok a za ním obsah.
//!
//! Balík môže prísť odkiaľkoľvek, preto sa mu neverí. Najprv sa overí podpis nad surovými bajtmi
//! obsahu a až potom sa obsah číta. Na riadku je slovo „podpis“, odtlačok SHA-256 verejného kľúča
//! a podpis ECDSA P-256. Stačí jeden platný; riadky neznámych kľúčov sa preskočia, lebo novšia verzia
//! môže priniesť kľúč, ktorý staršia ešte nepozná.

use crate::sifry::ec;
use crate::sifry::sha2::Sha256;

/// Najväčší balík v bajtoch.
pub const NAJVIAC: usize = 16 * 1024;

/// Kľúče, ktorým program verí. Bez nich neplatí žiadny podpis.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Kluce(Vec<[u8; 64]>);

impl Kluce {
    /// Prečíta súbor s verejnými kľúčmi. Nastavené musia byť oba, alebo žiadny.
    pub fn z_textu(text: &str) -> Result<Self, &'static str> {
        let mut riadky = text.lines().map(str::trim).filter(|r| !r.is_empty() && !r.starts_with('#'));
        let mut hodnota = |meno| Some(riadky.next()?.strip_prefix(meno)?.trim());
        let (Some(hlavny), Some(zalozny)) = (hodnota("hlavny:"), hodnota("zalozny:")) else {
            return Err("čakám riadok „hlavny:“ a po ňom „zalozny:“");
        };
        if riadky.next().is_some() {
            return Err("za kľúčmi je riadok navyše");
        }
        if hlavny.is_empty() && zalozny.is_empty() {
            return Ok(Self(Vec::new()));
        }
        let (Some(hlavny), Some(zalozny)) = (hex(hlavny), hex(zalozny)) else {
            return Err("kľúč musí mať 128 malých šestnástkových číslic a nastavené musia byť oba");
        };
        if hlavny == zalozny {
            return Err("hlavný a záložný kľúč sú rovnaké");
        }
        Ok(Self(vec![hlavny, zalozny]))
    }

    pub fn nastavene(&self) -> bool {
        !self.0.is_empty()
    }
}

/// Overí balík a vráti podpísaný obsah. `None`, keď platný podpis známym kľúčom chýba.
pub fn otvor<'b>(kluce: &Kluce, balik: &'b [u8]) -> Option<&'b [u8]> {
    if balik.len() > NAJVIAC {
        return None;
    }
    let hranica = balik.windows(2).position(|w| w == b"\n\n")?;
    let (podpisy, obsah) = (std::str::from_utf8(&balik[..hranica]).ok()?, &balik[hranica + 2..]);
    // Pri jedinom riadku iného tvaru neplatí celý balík.
    let podpisy: Vec<([u8; 32], [u8; 64])> = podpisy
        .lines()
        .map(|riadok| {
            let (kto, podpis) = riadok.strip_prefix("podpis ")?.split_once(' ')?;
            Some((hex(kto)?, hex(podpis)?))
        })
        .collect::<Option<_>>()?;
    let sprava = Sha256::z(obsah);
    kluce
        .0
        .iter()
        .any(|kluc| {
            let kto = Sha256::z(kluc);
            let bod: Vec<u8> = std::iter::once(4).chain(kluc.iter().copied()).collect();
            podpisy.iter().any(|(podpisal, p)| *podpisal == kto && ec::over(&bod, &sprava, &p[..32], &p[32..]).is_ok())
        })
        .then_some(obsah)
}

/// Presne `N` bajtov zapísaných malými šestnástkovými číslicami.
pub(crate) fn hex<const N: usize>(text: &str) -> Option<[u8; N]> {
    let cislica = |b: u8| match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        _ => None,
    };
    let text = text.as_bytes();
    if text.len() != 2 * N {
        return None;
    }
    let mut bajty = [0; N];
    for (bajt, [a, b]) in bajty.iter_mut().zip(text.as_chunks().0) {
        *bajt = cislica(*a)? << 4 | cislica(*b)?;
    }
    Some(bajty)
}

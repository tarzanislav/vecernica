// SPDX-License-Identifier: Apache-2.0
// Pôvod a úpravy súboru sú v LICENCIE-TRETICH-STRAN.md.
//! Podpis vydaní: dva podpisy naraz nad tým istým obsahom, ECDSA P-384 a SLH-DSA-SHA2-128s.
//! Platia iba spolu. Bez cudzích balíkov, podľa textu noriem; používateľ programu iba overuje.
//!
//! | Modul | Čo | Norma |
//! |---|---|---|
//! | [`sha2`] | odtlačky SHA-256, SHA-384, SHA-512 | FIPS 180-4 |
//! | [`hmac`] | overovací kód správy | RFC 2104, FIPS 198-1 |
//! | [`velke`] | veľké čísla, Montgomeryho násobenie | Math. Comp. 44 (1985) |
//! | [`ec`] | overenie podpisu ECDSA P-384 | FIPS 186-5, SP 800-186, SEC 1 |
//! | [`p384`] | podpis ECDSA P-384 v konštantnom čase | FIPS 186-5, RFC 6979 |
//! | [`slhdsa`] | podpis postavený iba na SHA-256 | FIPS 205 |
//! | [`dvojpodpis`] | oba podpisy spolu a ich zápis | |

#![forbid(unsafe_code)]
// Kód je zo spoločného základu a má ostať zhodný s ním.
#![allow(clippy::chunks_exact_to_as_chunks)]
#![cfg_attr(test, allow(clippy::unwrap_used, clippy::panic))]

pub mod dvojpodpis;
pub mod ec;
pub mod hmac;
pub mod p384;
pub mod sha2;
pub mod slhdsa;
pub mod velke;

/// Odtlačok (hash) so spoločným rozhraním pre HMAC.
pub trait Odtlacok: Clone {
    /// dĺžka výsledku v bajtoch
    const DLZKA: usize;
    /// dĺžka bloku v bajtoch (HMAC)
    const BLOK: usize;
    fn novy() -> Self;
    fn pridaj(&mut self, data: &[u8]);
    fn hotovo(self) -> Vec<u8>;

    /// Odtlačok celých údajov naraz.
    fn z(data: &[u8]) -> Vec<u8> {
        let mut h = Self::novy();
        h.pridaj(data);
        h.hotovo()
    }
}

/// Porovnanie v konštantnom čase (overovacie kódy, značky) – čas nezávisí od toho, kde sa líšia.
pub fn rovnake(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |r, (x, y)| r | (x ^ y)) == 0
}

/// Prepíše tajné bajty nulami, keď už netreba. Bez `unsafe` ide len o najlepšiu snahu – `black_box` bráni prekladaču
/// zápis vynechať, kópie v registroch a na zásobníku však ostať môžu.
pub fn zotri(b: &mut [u8]) {
    b.fill(0);
    std::hint::black_box(b);
}

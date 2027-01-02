// SPDX-License-Identifier: Apache-2.0
//! Úschova tajných údajov. Vo Windows ich zašifruje samotný systém pre prihlásené konto.

use std::fs;
use std::path::Path;

pub trait Trezor: Send + Sync {
    fn zamkni(&self, tajne: &[u8]) -> Result<Vec<u8>, String>;
    fn odomkni(&self, zamknute: &[u8]) -> Result<Vec<u8>, String>;

    // Prenos medzi počítačmi. Systém, ktorý to nevie, ho jednoducho nezapne.
    /// Naplní miesto náhodnými bajtmi zo systému. `false` = nedal ich.
    fn nahoda(&self, _: &mut [u8]) -> bool {
        false
    }
    /// AES-256-GCM: zašifrovaný text a za ním 16 bajtov značky.
    fn zasifruj(&self, _kluc: &[u8; 32], _nonce: &[u8; 12], _overovane: &[u8], _cisty: &[u8]) -> Option<Vec<u8>> {
        None
    }
    /// Opak [`Trezor::zasifruj`]. Bez platnej značky nevráti nič.
    fn desifruj(&self, _kluc: &[u8; 32], _nonce: &[u8; 12], _overovane: &[u8], _sifra: &[u8]) -> Option<Vec<u8>> {
        None
    }
    /// Pozvánka, ktorú pod týmto názvom nechal v tomto konte iný program toho istého človeka.
    fn spolocna(&self, _nazov: &str) -> Option<String> {
        None
    }
    /// Nechá pozvánku pre iný program, `None` ju zmaže.
    fn nechaj_spolocnu(&self, _nazov: &str, _: Option<&str>) -> bool {
        false
    }
}

/// Token v bežnom tvare pre hlavičku Bearer (RFC 6750, token68).
pub fn platny_token(t: &str) -> bool {
    let bez = t.trim_end_matches('=');
    (8..=4096).contains(&t.len())
        && !bez.is_empty()
        && bez.bytes().all(|b| b.is_ascii_alphanumeric() || b"-._~+/".contains(&b))
}

/// Uloží akýkoľvek tajný text.
pub fn uloz_text(trezor: &dyn Trezor, subor: &Path, text: &str) -> Result<(), String> {
    let zamknute = trezor.zamkni(text.as_bytes())?;
    crate::zapis_trvalo(subor, &zamknute).map_err(|_| "Údaj sa nepodarilo uložiť.".to_owned())
}

/// Prečíta tajný text. Poškodený alebo z iného konta sa správa, akoby nebol.
pub fn nacitaj_text(trezor: &dyn Trezor, subor: &Path) -> Option<String> {
    String::from_utf8(trezor.odomkni(&fs::read(subor).ok()?).ok()?).ok()
}

/// Uloží token, prázdny ho zmaže.
pub fn uloz(trezor: &dyn Trezor, subor: &Path, token: &str) -> Result<(), String> {
    if token.is_empty() {
        return match fs::remove_file(subor) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err("Token sa nepodarilo zmazať.".to_owned()),
            _ => Ok(()),
        };
    }
    if !platny_token(token) {
        return Err("Toto nevyzerá ako token. Skopíruj ho celý, bez medzier.".to_owned());
    }
    uloz_text(trezor, subor, token)
}

/// Prečíta uložený token. Poškodený alebo z iného konta sa správa, akoby nebol.
pub fn nacitaj(trezor: &dyn Trezor, subor: &Path) -> Option<String> {
    nacitaj_text(trezor, subor).filter(|t| platny_token(t))
}

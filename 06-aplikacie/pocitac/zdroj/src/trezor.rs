// SPDX-License-Identifier: Apache-2.0
//! Úschova tajných údajov. Vo Windows ich zašifruje samotný systém pre prihlásené konto.

use std::fs;
use std::path::Path;

pub trait Trezor: Send + Sync {
    fn zamkni(&self, tajne: &[u8]) -> Result<Vec<u8>, String>;
    fn odomkni(&self, zamknute: &[u8]) -> Result<Vec<u8>, String>;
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
    crate::zapis(subor, &zamknute).map_err(|_| "Údaj sa nepodarilo uložiť.".to_owned())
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

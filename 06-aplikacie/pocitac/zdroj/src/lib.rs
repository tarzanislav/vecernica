// SPDX-License-Identifier: Apache-2.0
//! Domáci zdroj Večernice: podáva stránku programu, za ňu sa pýta databáz titulov, šetrí cudzie
//! servery a stará sa o podpísané aktualizácie.
//!
//! Nevie nič o okne ani o konkrétnom systéme. Sieť a úschovu tokenu zastupujú [`siet::Siet`]
//! a [`trezor::Trezor`], takže sa celé správanie dá skúšať bez internetu na každom počítači.

#![deny(unsafe_code)]

pub mod aktualizacia;
pub mod epg;
pub mod histra;
pub mod malby;
pub mod most;
pub mod pocasie;
pub mod podpis;
pub mod setrnost;
pub mod siet;
mod sifry;
pub mod trezor;
pub mod vyber;
pub mod vydanie;
#[cfg(windows)]
#[allow(unsafe_code)]
pub mod windows;

use std::fs;
use std::io;
use std::path::Path;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

/// Milisekundy od roku 1970. V skúškach sa posúvajú ručne.
pub type Hodiny = Arc<dyn Fn() -> u64 + Send + Sync>;

/// Skutočné hodiny počítača.
pub fn hodiny_pocitaca() -> Hodiny {
    Arc::new(|| {
        SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
    })
}

/// Deň podľa času UTC, počet dní od roku 1970.
pub(crate) const DEN_MS: u64 = 86_400_000;

/// Zapíše súbor naraz: buď je v ňom celý nový obsah, alebo ostane starý.
pub(crate) fn zapis(cesta: &Path, obsah: &[u8]) -> io::Result<()> {
    if let Some(priecinok) = cesta.parent() {
        fs::create_dir_all(priecinok)?;
    }
    let mut nove = cesta.as_os_str().to_owned();
    nove.push(".nove");
    fs::write(&nove, obsah)?;
    fs::rename(&nove, cesta)
}

/// Bajty malými šestnástkovými číslicami.
pub(crate) fn na_hex(bajty: &[u8]) -> String {
    bajty.iter().map(|b| format!("{b:02x}")).collect()
}

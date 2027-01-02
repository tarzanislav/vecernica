// SPDX-License-Identifier: Apache-2.0
//! Otvorenie súboru chráneného systémom Windows a náhoda zo systému.

use std::ptr::{null, null_mut};

use vecernica_podpis::zotri;
use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom, CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptUnprotectData,
};

fn blok(bajty: &[u8]) -> Result<CRYPT_INTEGER_BLOB, String> {
    let dlzka = u32::try_from(bajty.len()).map_err(|_| "priveľký súbor".to_owned())?;
    Ok(CRYPT_INTEGER_BLOB { cbData: dlzka, pbData: bajty.as_ptr().cast_mut() })
}

/// Skopíruje výstup systému, prepíše ho nulami a uvoľní.
fn prevezmi(ok: i32, von: &CRYPT_INTEGER_BLOB) -> Result<Vec<u8>, String> {
    let chyba = std::io::Error::last_os_error();
    if ok == 0 || von.pbData.is_null() {
        return Err(format!("Windows tajné kľúče neotvoril, asi je to iný počítač alebo používateľ ({chyba})"));
    }
    // SAFETY: systém vrátil pbData s dĺžkou cbData a už ho nepoužíva; uvoľní sa práve raz.
    unsafe {
        let data = std::slice::from_raw_parts_mut(von.pbData, von.cbData as usize);
        let kopia = data.to_vec();
        zotri(data);
        LocalFree(von.pbData.cast());
        Ok(kopia)
    }
}

pub fn otvor(chranene: &[u8], ucel: &[u8]) -> Result<Vec<u8>, String> {
    let (dnu, ucel) = (blok(chranene)?, blok(ucel)?);
    let mut von = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
    // SAFETY: vstupy žijú počas volania a systém ich nemení, výstup vyplní sám.
    let ok = unsafe { CryptUnprotectData(&raw const dnu, null_mut(), &raw const ucel, null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &raw mut von) };
    prevezmi(ok, &von)
}

#[cfg(test)]
pub fn chran(data: &[u8], ucel: &[u8]) -> Result<Vec<u8>, String> {
    let (dnu, ucel) = (blok(data)?, blok(ucel)?);
    let mut von = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
    // SAFETY: ako v `otvor`.
    let ok = unsafe { windows_sys::Win32::Security::Cryptography::CryptProtectData(&raw const dnu, null(), &raw const ucel, null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &raw mut von) };
    prevezmi(ok, &von)
}

pub fn nahoda() -> Result<[u8; 16], String> {
    let mut v = [0; 16];
    // SAFETY: miesto má presne uvedenú dĺžku.
    let stav = unsafe { BCryptGenRandom(null_mut(), v.as_mut_ptr(), 16, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if stav == 0 { Ok(v) } else { Err("náhoda systému".to_owned()) }
}

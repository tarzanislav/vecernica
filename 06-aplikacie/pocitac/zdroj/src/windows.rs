// SPDX-License-Identifier: Apache-2.0
//! Sieť a úschova tokenu cez služby samotných Windows: WinHTTP a DPAPI.
//!
//! Iba https, bez cookies a bez prihlasovania účtom Windows. Server sa dozvie len názov programu,
//! jeho verziu a adresu projektu.

use std::ffi::c_void;
use std::io::Write;
use std::ptr::{null, null_mut};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use windows_sys::Win32::Foundation::{GetLastError, LocalFree};
use windows_sys::Win32::Networking::WinHttp::{
    ERROR_WINHTTP_CANNOT_CONNECT, ERROR_WINHTTP_CONNECTION_ERROR, ERROR_WINHTTP_NAME_NOT_RESOLVED,
    ERROR_WINHTTP_REDIRECT_FAILED, ERROR_WINHTTP_SECURE_FAILURE, ERROR_WINHTTP_TIMEOUT, INTERNET_DEFAULT_HTTPS_PORT,
    WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_ADDREQ_FLAG_ADD, WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH,
    WINHTTP_DECOMPRESSION_FLAG_GZIP, WINHTTP_DISABLE_COOKIES, WINHTTP_FLAG_SECURE, WINHTTP_OPTION_AUTOLOGON_POLICY,
    WINHTTP_OPTION_DECOMPRESSION, WINHTTP_OPTION_DISABLE_FEATURE, WINHTTP_OPTION_REDIRECT_POLICY,
    WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP, WINHTTP_OPTION_REDIRECT_POLICY_NEVER, WINHTTP_QUERY_CUSTOM,
    WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
    WinHttpAddRequestHeaders, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders,
    WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption, WinHttpSetTimeouts,
};
use windows_sys::Win32::Security::Credentials::{
    CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree, CredReadW, CredWriteW,
};
use windows_sys::Win32::Security::Cryptography::{
    BCRYPT_AES_GCM_ALG_HANDLE, BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO, BCRYPT_KEY_HANDLE, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
    BCryptDecrypt, BCryptDestroyKey, BCryptEncrypt, BCryptGenRandom, BCryptGenerateSymmetricKey, CRYPT_INTEGER_BLOB,
    CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
};
use windows_sys::core::BOOL;

use crate::siet::{Adresa, Chyba, Odpoved, Otazka, PREDSTAVENIE, Siet};
use crate::trezor::Trezor;

/// Najdlhšie čakanie na jeden krok spojenia v milisekundách.
const CAKANIE: i32 = 15_000;
/// Poskytovateľ skladá veľký program aj minúty, kým pošle prvý bajt.
const CAKANIE_VLASTNE: i32 = 180_000;
/// Najdlhší čas na celú malú odpoveď.
const SPOLU: Duration = Duration::from_secs(30);

fn siroke(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

/// Spojenie alebo jeho časť; zatvorí sa samo.
struct Spojenie(*mut c_void);

impl Drop for Spojenie {
    fn drop(&mut self) {
        // SAFETY: hodnotu vrátil WinHTTP, patrí iba nám a zatvára sa raz.
        unsafe { WinHttpCloseHandle(self.0) };
    }
}

impl Spojenie {
    fn nove(h: *mut c_void) -> Result<Self, Chyba> {
        if h.is_null() { Err(posledna_chyba()) } else { Ok(Self(h)) }
    }

    fn nastav(&self, volba: u32, hodnota: u32) -> Result<(), Chyba> {
        // SAFETY: spojenie je otvorené a `hodnota` je číslo s presne uvedenou dĺžkou.
        over(unsafe { WinHttpSetOption(self.0, volba, (&raw const hodnota).cast(), 4) })
    }

    /// Hlavička odpovede do pripraveného miesta. Vráti počet zapísaných bajtov.
    fn hlavicka<T>(&self, co: u32, meno: *const u16, miesto: &mut [T]) -> Option<usize> {
        let mut dlzka = u32::try_from(size_of_val(miesto)).ok()?;
        // SAFETY: odpoveď je prijatá a `dlzka` je skutočná veľkosť miesta; `meno` je text ukončený nulou alebo
        // nulový ukazovateľ, poradie hlavičky netreba.
        let mame = unsafe {
            WinHttpQueryHeaders(self.0, co, meno, miesto.as_mut_ptr().cast(), &raw mut dlzka, null_mut())
        };
        (mame != 0).then_some(dlzka as usize)
    }

    fn cislo(&self, co: u32) -> Option<u32> {
        let mut c = [0_u32];
        self.hlavicka(co | WINHTTP_QUERY_FLAG_NUMBER, null(), &mut c)?;
        Some(c[0])
    }

    /// Hlavička podľa mena, tak ako prišla. Prevod na číslo Windows pri `Retry-After` nezvládnu.
    fn text(&self, meno: &str) -> Option<String> {
        let (meno, mut t) = (siroke(meno), [0_u16; 256]);
        let bajtov = self.hlavicka(WINHTTP_QUERY_CUSTOM, meno.as_ptr(), &mut t)?;
        String::from_utf16(t.get(..bajtov / 2)?).ok()
    }
}

/// `Retry-After` smie byť počet sekúnd alebo dátum v tvare „Sat, 02 Jan 2027 12:05:00 GMT“.
fn cakanie(text: &str, teraz: SystemTime) -> Option<Duration> {
    let text = text.trim();
    if let Ok(sekund) = text.parse::<u32>() {
        return Some(Duration::from_secs(sekund.into()));
    }
    let casti: Vec<&str> = text.split([' ', ':']).collect();
    let [_, den, mesiac, rok, hodina, minuta, sekunda, "GMT"] = casti[..] else { return None };
    let cislo = |t: &str, od: u64, po: u64| t.parse().ok().filter(|c| (od..=po).contains(c));
    let mesiac = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].iter().position(|m| *m == mesiac)? as u64;
    let (den, rok) = (cislo(den, 1, 31)?, cislo(rok, 1970, 9999)?);
    // Rok sa počíta od marca, aby bol priestupný deň posledný.
    let (r, m) = if mesiac < 2 { (rok - 1, mesiac + 10) } else { (rok, mesiac - 2) };
    let dni = (365 * r + r / 4 - r / 100 + r / 400 + (153 * m + 2) / 5 + den).checked_sub(719_469)?;
    let sekund = dni * 86_400 + cislo(hodina, 0, 23)? * 3600 + cislo(minuta, 0, 59)? * 60 + cislo(sekunda, 0, 60)?;
    (UNIX_EPOCH + Duration::from_secs(sekund)).duration_since(teraz).ok()
}

/// Kam sa spája. Všetko okrem adresy diváka je vždy https.
struct Ciel {
    sifrovane: bool,
    port: u16,
    cakanie: i32,
}
const BEZNY: Ciel = Ciel { sifrovane: true, port: INTERNET_DEFAULT_HTTPS_PORT, cakanie: CAKANIE };

/// Sieť tohto počítača.
#[derive(Debug, Clone, Copy, Default)]
pub struct SietWindows;

impl SietWindows {
    /// Pošle otázku a odpoveď prečíta po kúskoch. `kus` smie čítanie zastaviť chybou.
    fn spoj(ciel: &Ciel, o: &Otazka<'_>, (metoda, telo): (&str, &[u8]), kus: &mut dyn FnMut(u16, &[u8]) -> Result<(), Chyba>) -> Result<Odpoved, Chyba> {
        let (server, cesta, meno, metoda) = (siroke(o.server), siroke(o.cesta), siroke(PREDSTAVENIE), siroke(metoda));
        // SAFETY: názov je ukončený nulou; server proxy určia Windows, preto sú ukazovatele nulové.
        let relacia = Spojenie::nove(unsafe {
            WinHttpOpen(meno.as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, null(), null(), 0)
        })?;
        // SAFETY: spojenie je otvorené, ostatné sú čísla.
        over(unsafe { WinHttpSetTimeouts(relacia.0, CAKANIE, CAKANIE, CAKANIE, ciel.cakanie) })?;
        // SAFETY: spojenie je otvorené a `server` je ukončený nulou.
        let host = Spojenie::nove(unsafe { WinHttpConnect(relacia.0, server.as_ptr(), ciel.port, 0) })?;
        // SAFETY: spojenie je otvorené, `metoda` aj `cesta` sú ukončené nulou; nulové ukazovatele znamenajú bežnú
        // verziu HTTP, žiadnu predošlú stránku a akýkoľvek druh obsahu.
        let p = Spojenie::nove(unsafe {
            let ako = if ciel.sifrovane { WINHTTP_FLAG_SECURE } else { 0 };
            WinHttpOpenRequest(host.0, metoda.as_ptr(), cesta.as_ptr(), null(), null(), null(), ako)
        })?;
        p.nastav(
            WINHTTP_OPTION_REDIRECT_POLICY,
            if o.presmerovanie { WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP } else { WINHTTP_OPTION_REDIRECT_POLICY_NEVER },
        )?;
        p.nastav(WINHTTP_OPTION_DISABLE_FEATURE, WINHTTP_DISABLE_COOKIES)?;
        p.nastav(WINHTTP_OPTION_AUTOLOGON_POLICY, WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH)?;
        // Stlačená odpoveď šetrí aj server. Staré Windows to nevedia, príde nestlačená.
        let _ = p.nastav(WINHTTP_OPTION_DECOMPRESSION, WINHTTP_DECOMPRESSION_FLAG_GZIP);
        for (nazov, hodnota) in o.hlavicky {
            let riadok = siroke(&format!("{nazov}: {hodnota}"));
            // SAFETY: požiadavka je otvorená a riadok je ukončený nulou, na to ukazuje dĺžka −1.
            over(unsafe { WinHttpAddRequestHeaders(p.0, riadok.as_ptr(), u32::MAX, WINHTTP_ADDREQ_FLAG_ADD) })?;
        }
        let dlzka = u32::try_from(telo.len()).map_err(|_| Chyba::Privelka)?;
        // SAFETY: požiadavka je otvorená, ďalšie hlavičky nemá a `telo` má uvedenú dĺžku až do konca
        // spojenia; Windows ho iba čítajú.
        over(unsafe { WinHttpSendRequest(p.0, null(), 0, telo.as_ptr().cast(), dlzka, dlzka, 0) })?;
        // SAFETY: požiadavka je odoslaná; druhý ukazovateľ má byť nulový.
        over(unsafe { WinHttpReceiveResponse(p.0, null_mut()) })?;
        let stav = p.cislo(WINHTTP_QUERY_STATUS_CODE).and_then(|s| u16::try_from(s).ok()).unwrap_or(0);
        let mut miesto = vec![0_u8; 64 * 1024];
        loop {
            let mut n = 0;
            // SAFETY: odpoveď je prijatá, `miesto` má uvedenú dĺžku a `n` je miesto na výsledok.
            over(unsafe { WinHttpReadData(p.0, miesto.as_mut_ptr().cast(), miesto.len() as u32, &raw mut n) })?;
            match miesto.get(..n as usize) {
                Some(cast) if !cast.is_empty() => kus(stav, cast)?,
                _ => break,
            }
        }
        Ok(Odpoved { stav, telo: Vec::new(), etag: p.text("ETag"), cakaj: p.text("Retry-After").and_then(|t| cakanie(&t, SystemTime::now())) })
    }

    /// Celá odpoveď, najviac taká veľká a najviac tak dlho, ako smie byť.
    fn cela(otazka: &Otazka<'_>, posli: (&str, &[u8])) -> Result<Odpoved, Chyba> {
        let (mut telo, zaciatok) = (Vec::new(), Instant::now());
        let o = Self::spoj(&BEZNY, otazka, posli, &mut |_, kus| {
            if telo.len() + kus.len() > otazka.najviac {
                return Err(Chyba::Privelka);
            }
            if zaciatok.elapsed() > SPOLU {
                return Err(Chyba::Nedostupny("server neodpovedal včas".to_owned()));
            }
            telo.extend_from_slice(kus);
            Ok(())
        })?;
        Ok(Odpoved { telo, ..o })
    }
}

impl Siet for SietWindows {
    fn opytaj(&self, otazka: &Otazka<'_>) -> Result<Odpoved, Chyba> {
        Self::cela(otazka, ("GET", &[]))
    }

    fn posli(&self, otazka: &Otazka<'_>, telo: &[u8]) -> Result<Odpoved, Chyba> {
        Self::cela(otazka, ("POST", telo))
    }

    fn volaj(&self, metoda: &str, otazka: &Otazka<'_>, telo: &[u8]) -> Result<Odpoved, Chyba> {
        Self::cela(otazka, (metoda, telo))
    }

    fn stiahni(
        &self,
        server: &str,
        cesta: &str,
        velkost: u64,
        von: &mut dyn Write,
        dalej: &dyn Fn() -> bool,
    ) -> Result<(), Chyba> {
        let mut spolu = 0;
        let otazka = Otazka { server, cesta, hlavicky: &[], najviac: 0, presmerovanie: true };
        let o = Self::spoj(&BEZNY, &otazka, ("GET", &[]), &mut |stav, kus| {
            if stav != 200 {
                return Ok(());
            }
            spolu += kus.len() as u64;
            if spolu > velkost {
                return Err(Chyba::Privelka);
            }
            if !dalej() {
                return Err(Chyba::Zastavene);
            }
            von.write_all(kus).map_err(|e| Chyba::Nedostupny(format!("súbor sa nedá uložiť ({e})")))
        })?;
        match o.stav {
            200 if spolu == velkost => Ok(()),
            200 => Err(Chyba::Nedostupny("spojenie sa skončilo skôr, než prišiel celý súbor".to_owned())),
            stav => Err(Chyba::Nedostupny(format!("súbor na serveri nie je, odpoveď {stav}"))),
        }
    }

    fn stiahni_vlastne(&self, a: &Adresa, etag: Option<&str>, najviac: u64, von: &mut dyn Write) -> Result<Odpoved, Chyba> {
        let hlavicky: Vec<_> = etag.map(|e| ("If-None-Match", e)).into_iter().collect();
        let otazka = Otazka { server: &a.server, cesta: &a.cesta, hlavicky: &hlavicky, najviac: 0, presmerovanie: true };
        let mut spolu = 0;
        Self::spoj(&Ciel { sifrovane: a.sifrovane, port: a.port, cakanie: CAKANIE_VLASTNE }, &otazka, ("GET", &[]), &mut |stav, kus| {
            spolu += kus.len() as u64;
            if spolu > najviac {
                return Err(Chyba::Privelka);
            }
            if stav != 200 {
                return Ok(());
            }
            von.write_all(kus).map_err(|e| Chyba::Nedostupny(format!("súbor sa nedá uložiť ({e})")))
        })
    }
}

fn over(vysledok: BOOL) -> Result<(), Chyba> {
    if vysledok == 0 { Err(posledna_chyba()) } else { Ok(()) }
}

/// Čo sa stalo pri poslednom volaní. Chyby siete Windows inak neopíšu.
fn posledna_chyba() -> Chyba {
    // SAFETY: volanie nemá podmienky.
    Chyba::Nedostupny(match unsafe { GetLastError() } {
        ERROR_WINHTTP_NAME_NOT_RESOLVED => "server sa nenašiel, skontroluj internet".to_owned(),
        ERROR_WINHTTP_TIMEOUT | ERROR_WINHTTP_CANNOT_CONNECT => "server neodpovedá".to_owned(),
        ERROR_WINHTTP_CONNECTION_ERROR => "spojenie so serverom sa prerušilo".to_owned(),
        ERROR_WINHTTP_SECURE_FAILURE => "server sa nepreukázal dôveryhodným certifikátom".to_owned(),
        ERROR_WINHTTP_REDIRECT_FAILED => "server presmeroval inam, než smie".to_owned(),
        kod => format!("sieť hlási chybu {kod}"),
    })
}

/// Úschova tokenu: Windows ho zašifrujú pre prihlásené konto, iné konto ani iný počítač ho neprečíta.
#[derive(Debug, Clone, Copy, Default)]
pub struct TrezorWindows;

type Dpapi = unsafe extern "system" fn(*const CRYPT_INTEGER_BLOB, *mut CRYPT_INTEGER_BLOB) -> BOOL;

fn dpapi(vstup: &[u8], volaj: Dpapi) -> Result<Vec<u8>, String> {
    let nejde = || "Windows tajný údaj neuložili ani neprečítali.".to_owned();
    let dnu = CRYPT_INTEGER_BLOB { cbData: u32::try_from(vstup.len()).map_err(|_| nejde())?, pbData: vstup.as_ptr().cast_mut() };
    let mut von = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
    // SAFETY: vstup sa iba číta a má uvedenú dĺžku, výstup pridelia Windows.
    if unsafe { volaj(&raw const dnu, &raw mut von) } == 0 || von.pbData.is_null() {
        return Err(nejde());
    }
    // SAFETY: Windows vrátili miesto s uvedenou dĺžkou; skopíruje sa a raz uvoľní.
    unsafe {
        let v = std::slice::from_raw_parts(von.pbData, von.cbData as usize).to_vec();
        LocalFree(von.pbData.cast());
        Ok(v)
    }
}

impl Trezor for TrezorWindows {
    fn zamkni(&self, tajne: &[u8]) -> Result<Vec<u8>, String> {
        unsafe extern "system" fn volaj(dnu: *const CRYPT_INTEGER_BLOB, von: *mut CRYPT_INTEGER_BLOB) -> BOOL {
            // SAFETY: ukazovatele pripravila `dpapi`; opis, soľ ani okno sa nepoužívajú.
            unsafe { CryptProtectData(dnu, null(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, von) }
        }
        dpapi(tajne, volaj)
    }

    fn odomkni(&self, zamknute: &[u8]) -> Result<Vec<u8>, String> {
        unsafe extern "system" fn volaj(dnu: *const CRYPT_INTEGER_BLOB, von: *mut CRYPT_INTEGER_BLOB) -> BOOL {
            // SAFETY: ukazovatele pripravila `dpapi`; opis, soľ ani okno sa nepoužívajú.
            unsafe { CryptUnprotectData(dnu, null_mut(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, von) }
        }
        dpapi(zamknute, volaj)
    }

    fn nahoda(&self, miesto: &mut [u8]) -> bool {
        // SAFETY: miesto má uvedenú dĺžku a patrí iba nám; systémový zdroj nepotrebuje vlastný algoritmus.
        u32::try_from(miesto.len()).is_ok_and(|n| unsafe { BCryptGenRandom(null_mut(), miesto.as_mut_ptr(), n, BCRYPT_USE_SYSTEM_PREFERRED_RNG) } == 0)
    }

    fn zasifruj(&self, kluc: &[u8; 32], nonce: &[u8; 12], overovane: &[u8], cisty: &[u8]) -> Option<Vec<u8>> {
        let mut znacka = [0; ZNACKA];
        let mut von = Kluc::novy(kluc)?.gcm(nonce, overovane, &mut znacka, cisty, true)?;
        von.extend_from_slice(&znacka);
        Some(von)
    }

    fn desifruj(&self, kluc: &[u8; 32], nonce: &[u8; 12], overovane: &[u8], sifra: &[u8]) -> Option<Vec<u8>> {
        let (telo, znacka) = sifra.split_at_checked(sifra.len().checked_sub(ZNACKA)?)?;
        let mut znacka: [u8; ZNACKA] = znacka.try_into().ok()?;
        Kluc::novy(kluc)?.gcm(nonce, overovane, &mut znacka, telo, false)
    }

    fn spolocna(&self, nazov: &str) -> Option<String> {
        precitaj_udaj(nazov)
    }

    fn nechaj_spolocnu(&self, nazov: &str, pozvanka: Option<&str>) -> bool {
        zapis_udaj(nazov, pozvanka)
    }
}

/// Dĺžka značky AES-GCM.
const ZNACKA: usize = 16;

/// Kľúč AES-256 v šifrách systému (CNG); zahodí sa sám.
struct Kluc(BCRYPT_KEY_HANDLE);

impl Drop for Kluc {
    fn drop(&mut self) {
        // SAFETY: kľúč vytvoril systém, patrí iba nám a zahodí sa raz.
        unsafe { BCryptDestroyKey(self.0) };
    }
}

impl Kluc {
    fn novy(kluc: &[u8; 32]) -> Option<Self> {
        let mut k = null_mut();
        // SAFETY: kľúč má uvedenú dĺžku a iba sa číta; miesto na objekt si systém pridelí sám.
        let stav = unsafe { BCryptGenerateSymmetricKey(BCRYPT_AES_GCM_ALG_HANDLE, &raw mut k, null_mut(), 0, kluc.as_ptr(), 32, 0) };
        (stav == 0).then_some(Self(k))
    }

    /// Zašifruje a doplní značku, alebo rozšifruje, len ak značka sedí.
    fn gcm(&self, nonce: &[u8; 12], overovane: &[u8], znacka: &mut [u8; ZNACKA], dnu: &[u8], sifruj: bool) -> Option<Vec<u8>> {
        let (n, mut hotovo) = (u32::try_from(dnu.len()).ok()?, 0);
        let mut von = vec![0; dnu.len()];
        let udaje = BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO {
            cbSize: size_of::<BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO>() as u32,
            dwInfoVersion: 1,
            pbNonce: nonce.as_ptr().cast_mut(),
            cbNonce: 12,
            pbAuthData: overovane.as_ptr().cast_mut(),
            cbAuthData: u32::try_from(overovane.len()).ok()?,
            pbTag: znacka.as_mut_ptr(),
            cbTag: ZNACKA as u32,
            ..Default::default()
        };
        let f = if sifruj { BCryptEncrypt } else { BCryptDecrypt };
        // SAFETY: všetky miesta majú uvedenú dĺžku a prežijú volanie; do nonce ani overovaných údajov sa nepíše,
        // do značky iba pri šifrovaní.
        let stav = unsafe { f(self.0, dnu.as_ptr(), n, (&raw const udaje).cast(), null_mut(), 0, von.as_mut_ptr(), n, &raw mut hotovo, 0) };
        (stav == 0 && hotovo == n).then_some(von)
    }
}

/// Viac Windows do jedného údaja neuložia.
const NAJVIAC_UDAJ: usize = 2560;

fn precitaj_udaj(nazov: &str) -> Option<String> {
    let mut c: *mut CREDENTIALW = null_mut();
    // SAFETY: názov je ukončený nulou a `c` je miesto na výsledok.
    if unsafe { CredReadW(siroke(nazov).as_ptr(), CRED_TYPE_GENERIC, 0, &raw mut c) } == 0 || c.is_null() {
        return None;
    }
    // SAFETY: Windows vrátili platný údaj s uvedenou dĺžkou; skopíruje sa a raz uvoľní.
    unsafe {
        let (kde, n) = ((*c).CredentialBlob, (*c).CredentialBlobSize as usize);
        let text = if kde.is_null() { Vec::new() } else { std::slice::from_raw_parts(kde, n).to_vec() };
        CredFree(c.cast());
        String::from_utf8(text).ok()
    }
}

fn zapis_udaj(nazov: &str, text: Option<&str>) -> bool {
    let mut meno = siroke(nazov);
    let Some(text) = text.filter(|t| t.len() <= NAJVIAC_UDAJ) else {
        // SAFETY: názov je ukončený nulou.
        return unsafe { CredDeleteW(meno.as_ptr(), CRED_TYPE_GENERIC, 0) } != 0;
    };
    let c = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: meno.as_mut_ptr(),
        CredentialBlobSize: text.len() as u32,
        CredentialBlob: text.as_ptr().cast_mut(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        ..Default::default()
    };
    // SAFETY: Windows údaj iba čítajú; názov aj text prežijú volanie a dĺžka textu sedí.
    unsafe { CredWriteW(&raw const c, 0) != 0 }
}

#[cfg(test)]
mod skusky {
    use super::*;

    #[test]
    fn token_tam_a_spat() {
        let t = TrezorWindows;
        let zamknute = t.zamkni(b"tajny-token").unwrap();
        assert!(!zamknute.windows(5).any(|w| w == b"tajny"));
        assert_eq!(t.odomkni(&zamknute).unwrap(), b"tajny-token");
        assert!(t.odomkni(b"nezmysel").is_err());
    }

    #[test]
    fn cakanie_ako_sekundy_aj_datum() {
        // 2. 1. 2027 12:00:00 GMT
        let teraz = UNIX_EPOCH + Duration::from_secs(1_798_891_200);
        let s = |t: &str| cakanie(t, teraz).map(|d| d.as_secs());
        assert_eq!((s("120"), s(" 7 "), s("Sat, 02 Jan 2027 12:05:00 GMT")), (Some(120), Some(7), Some(300)));
        // Priestupný február a prelom roka.
        assert_eq!((s("Tue, 29 Feb 2028 12:00:00 GMT"), s("Wed, 01 Mar 2028 12:00:00 GMT")), (Some(423 * 86_400), Some(424 * 86_400)));
        for zle in ["Sat, 02 Jan 2027 11:00:00 GMT", "-1", "neskôr", "", "Sat, 32 Jan 2027 12:05:00 GMT", "Sat, 02 Jan 2027 12:05:00", "Sat, 02 Foo 2027 12:05:00 GMT", "Sat, 02 Jan 1969 12:05:00 GMT"] {
            assert_eq!(s(zle), None, "{zle}");
        }
    }

    /// Prenos medzi počítačmi potrebuje aj PUT a DELETE; server beží priamo v skúške.
    #[test]
    fn dalsie_metody() {
        use std::io::Read;
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let beh = std::thread::spawn(move || {
            let mut otazky = Vec::new();
            for _ in 0..3 {
                let (mut s, _) = server.accept().unwrap();
                s.set_read_timeout(Some(Duration::from_millis(700))).unwrap();
                let (mut b, mut spolu) = ([0_u8; 65_536], Vec::new());
                while let Ok(n) = s.read(&mut b) {
                    spolu.extend_from_slice(&b[..n]);
                    if n == 0 || spolu.ends_with(b"OBAL") || !spolu.starts_with(b"PUT") {
                        break;
                    }
                }
                otazky.push(String::from_utf8(spolu).unwrap());
                s.write_all(b"HTTP/1.1 503 Porucha\r\nRetry-After: 1\r\nETag: \"a7\"\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").unwrap();
            }
            otazky
        });
        let ciel = Ciel { sifrovane: false, port, cakanie: CAKANIE };
        let telo = "x".repeat(130_000) + "OBAL";
        for (metoda, telo) in [("PUT", telo.as_bytes()), ("DELETE", &[][..]), ("POST", &[][..])] {
            let otazka = Otazka { server: "127.0.0.1", cesta: "/zaznam/a", hlavicky: &[("Poradie", "7")], najviac: 10, presmerovanie: false };
            let o = SietWindows::spoj(&ciel, &otazka, (metoda, telo), &mut |_, _| Ok(())).unwrap();
            assert_eq!((o.stav, o.cakaj, o.etag.as_deref()), (503, Some(Duration::from_secs(1)), Some("\"a7\"")), "{metoda}");
        }
        let otazky = beh.join().unwrap();
        for (o, zaciatok) in otazky.iter().zip(["PUT /zaznam/a HTTP/1.1\r\n", "DELETE /zaznam/a HTTP/1.1\r\n", "POST /zaznam/a HTTP/1.1\r\n"]) {
            assert!(o.starts_with(zaciatok) && o.contains("Poradie: 7\r\n") && (o.contains("Content-Length: ") || zaciatok.starts_with("DELETE")), "{}", &o[..o.len().min(400)]);
        }
        assert!(otazky[0].ends_with("OBAL"));
    }

    /// Šifry systému musia dať to isté ako nezávislý kód, ktorý prešiel vzormi.
    #[test]
    fn sifry_systemu() {
        use crate::vymena::skusky::Skusobny;
        let (t, s) = (TrezorWindows, Skusobny::novy(1));
        let (mut a, mut b) = ([0; 32], [0; 32]);
        assert!(t.nahoda(&mut a) && t.nahoda(&mut b) && a != b);
        for n in [1, 16, 4096, 94_208] {
            let text: Vec<u8> = (0..n).map(|i: usize| (i % 251) as u8).collect();
            let sifra = t.zasifruj(&a, &[7; 12], b"overene", &text).unwrap();
            assert!(n > 4096 || sifra == s.zasifruj(&a, &[7; 12], b"overene", &text).unwrap());
            assert_eq!(t.desifruj(&a, &[7; 12], b"overene", &sifra).unwrap(), text);
            assert!(t.desifruj(&a, &[7; 12], b"ine", &sifra).is_none() && t.desifruj(&b, &[7; 12], b"overene", &sifra).is_none());
            assert!(t.desifruj(&a, &[7; 12], b"overene", &sifra[..sifra.len() - 1]).is_none());
        }
        assert!(t.desifruj(&a, &[7; 12], b"", b"kratke").is_none());
    }

    #[test]
    fn spolocny_udaj() {
        let nazov = format!("vymena/skuska/{}", std::process::id());
        assert_eq!(precitaj_udaj(&nazov), None);
        assert!(zapis_udaj(&nazov, Some("https://a.invalid ČÍSLO")));
        assert_eq!(precitaj_udaj(&nazov).as_deref(), Some("https://a.invalid ČÍSLO"));
        assert!(zapis_udaj(&nazov, None) && !zapis_udaj(&nazov, None));
        assert_eq!(precitaj_udaj(&nazov), None);
    }

    #[test]
    fn neznamy_server_ma_zrozumitelnu_chybu() {
        let o = Otazka { server: "neexistuje.invalid", cesta: "/", hlavicky: &[], najviac: 10, presmerovanie: false };
        assert!(matches!(SietWindows.opytaj(&o), Err(Chyba::Nedostupny(_))));
    }

    /// Poskytovatelia bývajú na http a na vlastnom porte; server beží priamo v skúške.
    #[test]
    fn vlastna_adresa_bez_sifrovania() {
        use std::io::Read;
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let beh = std::thread::spawn(move || {
            let mut otazky = Vec::new();
            for hlavicka in ["200 OK\r\nETag: \"a\"", "304 Not Modified", "200 OK"] {
                let (mut s, _) = server.accept().unwrap();
                let mut b = [0_u8; 4096];
                let n = s.read(&mut b).unwrap();
                otazky.push(String::from_utf8_lossy(&b[..n]).into_owned());
                let telo = if hlavicka.starts_with("200") { "<tv></tv>" } else { "" };
                write!(s, "HTTP/1.1 {hlavicka}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{telo}", telo.len()).unwrap();
            }
            otazky
        });
        let a = Adresa::precitaj(&format!("http://127.0.0.1:{port}/x?u=ja")).unwrap();
        let mut von = Vec::new();
        let o = SietWindows.stiahni_vlastne(&a, None, 100, &mut von).unwrap();
        assert_eq!((o.stav, o.etag.as_deref(), &von[..]), (200, Some("\"a\""), &b"<tv></tv>"[..]));
        assert_eq!(SietWindows.stiahni_vlastne(&a, Some("\"a\""), 100, &mut von).unwrap().stav, 304);
        assert_eq!(SietWindows.stiahni_vlastne(&a, None, 5, &mut Vec::new()).unwrap_err(), Chyba::Privelka);
        let otazky = beh.join().unwrap();
        assert!(otazky[0].starts_with("GET /x?u=ja HTTP/1.1") && otazky[1].contains("If-None-Match: \"a\""));
    }

    #[test]
    fn telo_odide_cele_ako_post() {
        use std::io::Read;
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let beh = std::thread::spawn(move || {
            let (mut s, _) = server.accept().unwrap();
            let (mut vsetko, mut b) = (Vec::new(), [0_u8; 4096]);
            while !vsetko.ends_with(b"}}") {
                let n = s.read(&mut b).unwrap();
                assert!(n > 0, "spojenie sa skončilo pred koncom tela");
                vsetko.extend_from_slice(&b[..n]);
            }
            write!(s, "HTTP/1.1 201 Created\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
            String::from_utf8(vsetko).unwrap()
        });
        let telo = br#"{"movie":{"tmdb":603}}"#;
        let o = Otazka { server: "127.0.0.1", cesta: "/api/v1/lists/7/items", hlavicky: &[("Content-Type", "application/json")], najviac: 10, presmerovanie: false };
        let v = SietWindows::spoj(&Ciel { sifrovane: false, port, cakanie: CAKANIE }, &o, ("POST", telo), &mut |_, _| Ok(())).unwrap();
        assert_eq!(v.stav, 201);
        let prislo = beh.join().unwrap();
        assert!(prislo.starts_with("POST /api/v1/lists/7/items HTTP/1.1"), "{prislo}");
        assert!(prislo.contains("Content-Length: 22") && prislo.contains("Content-Type: application/json") && prislo.ends_with("\r\n\r\n{\"movie\":{\"tmdb\":603}}"), "{prislo}");
    }

    /// Skutočný internet, bežne sa nespúšťa. Pred vydaním ho skúša GitHub: cargo test -- --ignored skutocny_server
    #[test]
    #[ignore = "potrebuje internet"]
    fn skutocny_server() {
        let o = Otazka { server: "github.com", cesta: "/robots.txt", hlavicky: &[], najviac: 1 << 20, presmerovanie: true };
        let v = SietWindows.opytaj(&o).unwrap();
        assert!(v.stav == 200 && !v.telo.is_empty());
        assert_eq!(SietWindows.opytaj(&Otazka { najviac: 10, ..o }).unwrap_err(), Chyba::Privelka);
        // Rovnaká cesta, akou si program pýta nové verzie. Kým nič nevyšlo, je to 404, potom presmerovanie na súbor.
        let cesta = format!("{}/latest/download/{}", crate::vydanie::MIESTO, crate::vydanie::OPIS);
        let v = SietWindows.opytaj(&Otazka { server: crate::vydanie::SERVER, cesta: &cesta, hlavicky: &[], najviac: crate::podpis::NAJVIAC, presmerovanie: true }).unwrap();
        assert!(v.stav == 404 || (v.stav == 200 && v.telo.starts_with(b"alg=")), "{}", v.stav);
    }
}

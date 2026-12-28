// SPDX-License-Identifier: Apache-2.0
//! Sieť a úschova tokenu cez služby samotných Windows: WinHTTP a DPAPI.
//!
//! Iba https, bez cookies a bez prihlasovania účtom Windows. Server sa dozvie len názov programu,
//! jeho verziu a adresu projektu.

use std::ffi::c_void;
use std::io::Write;
use std::ptr::{null, null_mut};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use windows_sys::Win32::Foundation::{FILETIME, GetLastError, LocalFree, SYSTEMTIME};
use windows_sys::Win32::Networking::WinHttp::{
    ERROR_WINHTTP_CANNOT_CONNECT, ERROR_WINHTTP_CONNECTION_ERROR, ERROR_WINHTTP_NAME_NOT_RESOLVED,
    ERROR_WINHTTP_REDIRECT_FAILED, ERROR_WINHTTP_SECURE_FAILURE, ERROR_WINHTTP_TIMEOUT, INTERNET_DEFAULT_HTTPS_PORT,
    WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_ADDREQ_FLAG_ADD, WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH,
    WINHTTP_DECOMPRESSION_FLAG_GZIP, WINHTTP_DISABLE_COOKIES, WINHTTP_FLAG_SECURE, WINHTTP_OPTION_AUTOLOGON_POLICY,
    WINHTTP_OPTION_DECOMPRESSION, WINHTTP_OPTION_DISABLE_FEATURE, WINHTTP_OPTION_REDIRECT_POLICY,
    WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP, WINHTTP_OPTION_REDIRECT_POLICY_NEVER, WINHTTP_QUERY_ETAG,
    WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_FLAG_SYSTEMTIME, WINHTTP_QUERY_RETRY_AFTER, WINHTTP_QUERY_STATUS_CODE,
    WinHttpAddRequestHeaders, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders,
    WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption, WinHttpSetTimeouts,
};
use windows_sys::Win32::Security::Cryptography::{
    CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
};
use windows_sys::Win32::System::Time::SystemTimeToFileTime;
use windows_sys::core::{BOOL, w};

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
    fn hlavicka<T>(&self, co: u32, miesto: &mut [T]) -> Option<usize> {
        let mut dlzka = u32::try_from(size_of_val(miesto)).ok()?;
        // SAFETY: odpoveď je prijatá a `dlzka` je skutočná veľkosť miesta; názov a poradie hlavičky
        // netreba, tie ukazovatele smú byť nulové.
        let mame = unsafe {
            WinHttpQueryHeaders(self.0, co, null(), miesto.as_mut_ptr().cast(), &raw mut dlzka, null_mut())
        };
        (mame != 0).then_some(dlzka as usize)
    }

    fn cislo(&self, co: u32) -> Option<u32> {
        let mut c = [0_u32];
        self.hlavicka(co | WINHTTP_QUERY_FLAG_NUMBER, &mut c)?;
        Some(c[0])
    }

    fn text(&self, co: u32) -> Option<String> {
        let mut t = [0_u16; 256];
        let bajtov = self.hlavicka(co, &mut t)?;
        String::from_utf16(t.get(..bajtov / 2)?).ok()
    }

    /// `Retry-After` smie byť počet sekúnd alebo dátum.
    fn cakaj(&self) -> Option<Duration> {
        if let Some(sekund) = self.cislo(WINHTTP_QUERY_RETRY_AFTER) {
            return Some(Duration::from_secs(sekund.into()));
        }
        // SAFETY: obe štruktúry sú iba čísla, samé nuly sú platná hodnota.
        let (mut datum, mut ft): ([SYSTEMTIME; 1], FILETIME) = unsafe { std::mem::zeroed() };
        self.hlavicka(WINHTTP_QUERY_RETRY_AFTER | WINHTTP_QUERY_FLAG_SYSTEMTIME, &mut datum)?;
        // SAFETY: oba ukazovatele vedú na naše štruktúry.
        if unsafe { SystemTimeToFileTime(&raw const datum[0], &raw mut ft) } == 0 {
            return None;
        }
        // Windows počítajú čas po 100 ns od roku 1601.
        let po_100_ns = u64::from(ft.dwHighDateTime) << 32 | u64::from(ft.dwLowDateTime);
        let kedy = UNIX_EPOCH + Duration::from_nanos(po_100_ns.checked_sub(116_444_736_000_000_000)?.saturating_mul(100));
        kedy.duration_since(SystemTime::now()).ok()
    }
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
    /// S telom je to POST, bez neho GET.
    fn spoj(ciel: &Ciel, o: &Otazka<'_>, telo: Option<&[u8]>, kus: &mut dyn FnMut(u16, &[u8]) -> Result<(), Chyba>) -> Result<Odpoved, Chyba> {
        let (server, cesta, meno) = (siroke(o.server), siroke(o.cesta), siroke(PREDSTAVENIE));
        // SAFETY: názov je ukončený nulou; server proxy určia Windows, preto sú ukazovatele nulové.
        let relacia = Spojenie::nove(unsafe {
            WinHttpOpen(meno.as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, null(), null(), 0)
        })?;
        // SAFETY: spojenie je otvorené, ostatné sú čísla.
        over(unsafe { WinHttpSetTimeouts(relacia.0, CAKANIE, CAKANIE, CAKANIE, ciel.cakanie) })?;
        // SAFETY: spojenie je otvorené a `server` je ukončený nulou.
        let host = Spojenie::nove(unsafe { WinHttpConnect(relacia.0, server.as_ptr(), ciel.port, 0) })?;
        // SAFETY: spojenie je otvorené a `cesta` ukončená nulou; nulové ukazovatele znamenajú bežnú
        // verziu HTTP, žiadnu predošlú stránku a akýkoľvek druh obsahu.
        let p = Spojenie::nove(unsafe {
            let ako = if ciel.sifrovane { WINHTTP_FLAG_SECURE } else { 0 };
            let metoda = if telo.is_some() { w!("POST") } else { w!("GET") };
            WinHttpOpenRequest(host.0, metoda, cesta.as_ptr(), null(), null(), null(), ako)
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
        let telo = telo.unwrap_or_default();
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
        Ok(Odpoved { stav, telo: Vec::new(), etag: p.text(WINHTTP_QUERY_ETAG), cakaj: p.cakaj() })
    }

    /// Celá odpoveď, najviac taká veľká a najviac tak dlho, ako smie byť.
    fn cela(otazka: &Otazka<'_>, posli: Option<&[u8]>) -> Result<Odpoved, Chyba> {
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
        Self::cela(otazka, None)
    }

    fn posli(&self, otazka: &Otazka<'_>, telo: &[u8]) -> Result<Odpoved, Chyba> {
        Self::cela(otazka, Some(telo))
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
        let o = Self::spoj(&BEZNY, &otazka, None, &mut |stav, kus| {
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
        Self::spoj(&Ciel { sifrovane: a.sifrovane, port: a.port, cakanie: CAKANIE_VLASTNE }, &otazka, None, &mut |stav, kus| {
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
        let v = SietWindows::spoj(&Ciel { sifrovane: false, port, cakanie: CAKANIE }, &o, Some(telo), &mut |_, _| Ok(())).unwrap();
        assert_eq!(v.stav, 201);
        let prislo = beh.join().unwrap();
        assert!(prislo.starts_with("POST /api/v1/lists/7/items HTTP/1.1"), "{prislo}");
        assert!(prislo.contains("Content-Length: 22") && prislo.contains("Content-Type: application/json") && prislo.ends_with("\r\n\r\n{\"movie\":{\"tmdb\":603}}"), "{prislo}");
    }

    /// Skutočný internet, spúšťa sa iba ručne: cargo test -- --ignored
    #[test]
    #[ignore = "potrebuje internet"]
    fn skutocny_server() {
        let o = Otazka { server: "github.com", cesta: "/robots.txt", hlavicky: &[], najviac: 1 << 20, presmerovanie: true };
        let v = SietWindows.opytaj(&o).unwrap();
        assert!(v.stav == 200 && !v.telo.is_empty());
        assert_eq!(SietWindows.opytaj(&Otazka { najviac: 10, ..o }).unwrap_err(), Chyba::Privelka);
    }
}

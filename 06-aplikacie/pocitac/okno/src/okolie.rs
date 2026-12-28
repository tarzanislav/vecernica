// SPDX-License-Identifier: Apache-2.0
//! Čo program potrebuje od systému: jediné spustenie, otvorenie adresy, správa a inštalátor.

use tauri::Url;

/// Otvorí adresu v prehliadači počítača. Iba https, nič iné sa von nespúšťa.
pub fn otvor_von(adresa: &Url) {
    if adresa.scheme() == "https" && adresa.username().is_empty() && adresa.password().is_none() {
        system::otvor(adresa.as_str());
    }
}

pub use system::{Priecinky, Sietove, Uschova, instaluj, jediny, sprava};
#[cfg(windows)]
pub use system::TRIEDA;

#[cfg(windows)]
#[allow(unsafe_code)]
mod system {
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::ptr::{null, null_mut};

    pub use vecernica_zdroj::windows::{SietWindows as Sietove, TrezorWindows as Uschova};
    use windows_sys::Win32::Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE};
    use windows_sys::Win32::System::Threading::CreateMutexW;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        FindWindowW, IsIconic, MB_ICONERROR, MB_OK, MessageBoxW, SW_RESTORE, SW_SHOWNORMAL, SetForegroundWindow, ShowWindow,
    };
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize};
    use windows::Win32::UI::Shell::{
        FOLDERID_Videos, FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, FileOpenDialog, IFileOpenDialog, IShellItem, KF_FLAG_DEFAULT,
        SHCreateItemFromParsingName, SHGetKnownFolderPath, SIGDN_FILESYSPATH,
    };
    use windows::core::{HSTRING, PWSTR, w as sw};
    use windows_sys::core::w;

    /// Priečinky konta: kde sú videá a kam chce divák ukladať.
    pub struct Priecinky;

    /// Prevezme text, ktorý vyrobil Windows, a uvoľní ho.
    fn cesta(text: PWSTR) -> Option<PathBuf> {
        // SAFETY: Windows vrátil platný text ukončený nulou, po prečítaní sa uvoľní práve raz.
        unsafe {
            let c = text.to_string().ok().map(PathBuf::from);
            CoTaskMemFree(Some(text.0.cast()));
            c
        }
    }

    impl vecernica_zdroj::vyber::Priecinky for Priecinky {
        fn videa(&self) -> Option<PathBuf> {
            // SAFETY: iba čítanie známeho priečinka prihláseného konta.
            unsafe { SHGetKnownFolderPath(&FOLDERID_Videos, KF_FLAG_DEFAULT, None) }.ok().and_then(cesta)
        }

        fn vyber(&self, zaciatok: &Path) -> Option<PathBuf> {
            // SAFETY: okno beží na vlastnom vlákne požiadavky, ktoré si COM samo zapne aj vypne.
            // Všetky objekty zaniknú pred vypnutím.
            unsafe {
                CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok().ok()?;
                let vysledok = okno_priecinka(zaciatok);
                CoUninitialize();
                vysledok
            }
        }
    }

    /// Bežné okno Windows na výber priečinka.
    ///
    /// # Safety
    /// Vlákno musí mať zapnuté COM.
    unsafe fn okno_priecinka(zaciatok: &Path) -> Option<PathBuf> {
        // SAFETY: COM je zapnuté, texty sú ukončené nulou a vlastné okno hľadáme podľa jeho triedy.
        unsafe {
            let okno: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
            okno.SetOptions(FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST).ok()?;
            let _ = okno.SetTitle(sw!("Kam ukladať relácie označené na stiahnutie"));
            if let Ok(p) = SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(zaciatok), None) {
                let _ = okno.SetFolder(&p);
            }
            let nase = FindWindowW(siroke(TRIEDA).as_ptr(), null());
            okno.Show(Some(windows::Win32::Foundation::HWND(nase))).ok()?;
            cesta(okno.GetResult().ok()?.GetDisplayName(SIGDN_FILESYSPATH).ok()?)
        }
    }

    /// Trieda okna, podľa ktorej druhé spustenie nájde to prvé.
    pub const TRIEDA: &str = "VecernicaOkno";

    fn siroke(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }

    /// Kým existuje, program beží. Druhé spustenie iba ukáže otvorené okno.
    pub struct Jediny(HANDLE);

    impl Drop for Jediny {
        fn drop(&mut self) {
            // SAFETY: hodnotu vrátil Windows, patrí nám a zatvára sa raz.
            unsafe { CloseHandle(self.0) };
        }
    }

    pub fn jediny() -> Option<Jediny> {
        // SAFETY: názov je ukončený nulou, ostatné parametre smú byť nulové.
        let (zamok, chyba) = unsafe { (CreateMutexW(null(), 0, w!("Local\\io.github.tarzanislav.vecernica")), GetLastError()) };
        let zamok = Jediny(zamok);
        if zamok.0.is_null() || chyba != ERROR_ALREADY_EXISTS {
            return Some(zamok);
        }
        // SAFETY: názov triedy je ukončený nulou, s nájdeným oknom sa iba manipuluje.
        unsafe {
            let okno = FindWindowW(siroke(TRIEDA).as_ptr(), null());
            if !okno.is_null() {
                if IsIconic(okno) != 0 {
                    ShowWindow(okno, SW_RESTORE);
                }
                SetForegroundWindow(okno);
            }
        }
        None
    }

    pub fn otvor(adresa: &str) {
        // SAFETY: texty sú ukončené nulou, ostatné parametre smú byť nulové.
        unsafe { ShellExecuteW(null_mut(), w!("open"), siroke(adresa).as_ptr(), null(), null(), SW_SHOWNORMAL) };
    }

    pub fn sprava(text: &str) {
        // SAFETY: texty sú ukončené nulou, správa nepatrí žiadnemu oknu.
        unsafe { MessageBoxW(null_mut(), siroke(text).as_ptr(), w!("Večernica"), MB_OK | MB_ICONERROR) };
    }

    /// Spustí overený inštalátor: ukáže iba priebeh, nahradí program a znova ho otvorí.
    pub fn instaluj(subor: &Path) -> Result<(), String> {
        Command::new(subor).args(["/P", "/UPDATE", "/R"]).spawn().map(drop).map_err(|e| format!("Inštalácia sa nespustila: {e}."))
    }
}

#[cfg(all(test, windows))]
mod skusky {
    use vecernica_zdroj::vyber::Priecinky as _;

    #[test]
    fn videa_su_skutocny_priecinok() {
        assert!(super::Priecinky.videa().is_some_and(|p| p.is_absolute()));
    }

    /// Otvorí skutočné okno, preto iba na povel: `cargo test -- --ignored`.
    #[test]
    #[ignore = "treba vybrať priečinok rukou"]
    fn okno_na_vyber_priecinka() {
        let zaciatok = std::env::temp_dir();
        let vybrany = super::Priecinky.vyber(&zaciatok);
        assert!(vybrany.is_some_and(|p| p.is_dir()));
    }
}

/// Iné systémy zatiaľ slúžia na vývoj: okno a stránka fungujú, databázy a aktualizácie nie.
#[cfg(not(windows))]
mod system {
    use std::io::Write;
    use std::path::{Path, PathBuf};

    use vecernica_zdroj::siet::{Adresa, Chyba, Odpoved, Otazka, Siet};
    use vecernica_zdroj::trezor::Trezor;

    const ZATIAL_NIE: &str = "na tomto systéme to zatiaľ nejde";

    pub struct Sietove;
    impl Siet for Sietove {
        fn opytaj(&self, _: &Otazka<'_>) -> Result<Odpoved, Chyba> {
            Err(Chyba::Nedostupny(ZATIAL_NIE.to_owned()))
        }
        fn posli(&self, _: &Otazka<'_>, _: &[u8]) -> Result<Odpoved, Chyba> {
            Err(Chyba::Nedostupny(ZATIAL_NIE.to_owned()))
        }
        fn stiahni(&self, _: &str, _: &str, _: u64, _: &mut dyn Write, _: &dyn Fn() -> bool) -> Result<(), Chyba> {
            Err(Chyba::Nedostupny(ZATIAL_NIE.to_owned()))
        }
        fn stiahni_vlastne(&self, _: &Adresa, _: Option<&str>, _: u64, _: &mut dyn Write) -> Result<Odpoved, Chyba> {
            Err(Chyba::Nedostupny(ZATIAL_NIE.to_owned()))
        }
    }

    pub struct Uschova;
    impl Trezor for Uschova {
        fn zamkni(&self, _: &[u8]) -> Result<Vec<u8>, String> {
            Err("Token sa na tomto systéme zatiaľ uložiť nedá.".to_owned())
        }
        fn odomkni(&self, _: &[u8]) -> Result<Vec<u8>, String> {
            Err(ZATIAL_NIE.to_owned())
        }
    }

    pub struct Priecinky;
    impl vecernica_zdroj::vyber::Priecinky for Priecinky {
        fn videa(&self) -> Option<PathBuf> {
            std::env::var_os("HOME").map(|d| PathBuf::from(d).join("Videos"))
        }
        fn vyber(&self, _: &Path) -> Option<PathBuf> {
            None
        }
    }

    pub fn jediny() -> Option<()> {
        Some(())
    }
    pub fn otvor(adresa: &str) {
        let program = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
        let _ = std::process::Command::new(program).arg(adresa).spawn();
    }
    pub fn sprava(text: &str) {
        eprintln!("{text}");
    }
    pub fn instaluj(_: &Path) -> Result<(), String> {
        Err(ZATIAL_NIE.to_owned())
    }
}

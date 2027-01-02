// SPDX-License-Identifier: Apache-2.0
//! Večernica pre počítač: okno, v ktorom beží tá istá stránka ako všade inde.
//!
//! Stránku aj mostík podáva program sám sebe cez vlastnú adresu `vecernica`, na žiadnom porte
//! nepočúva. Stránka nemá prístup k systému, vie sa iba opýtať mostíka.

#![cfg_attr(windows, windows_subsystem = "windows")]
#![deny(unsafe_code)]

mod okolie;

use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::http::{Request, Response};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use vecernica_zdroj::aktualizacia::Aktualizacie;
use vecernica_zdroj::hodiny_pocitaca;
use vecernica_zdroj::most::{Most, Poziadavka};
use vecernica_zdroj::podpis::Kluce;
use vecernica_zdroj::vydanie::Verzia;

const STRANKA: &[u8] = include_bytes!("../../../../10-vydania/vecernica-okno.html");
const KLUCE: &str = include_str!("../../verejne-kluce.txt");
const NAZOV: &str = "Večernica";
const OKNO: &str = "hlavne";
/// Táto zostava, ako ju volá opis vydania. Inde sa program zatiaľ sám neaktualizuje.
const ZARIADENIE: Option<&str> = if cfg!(all(windows, target_arch = "x86_64")) { Some("windows-x64") } else { None };
/// Prvá kontrola počká, kým program nabehne. Potom sa každú hodinu pozrie, či nezačal nový deň.
const PRVA_KONTROLA: Duration = Duration::from_secs(20);
const DALSIA_KONTROLA: Duration = Duration::from_secs(3600);
const NAJDLHSIE_ZATVARANIE: Duration = Duration::from_secs(6);

fn main() {
    let Some(_jediny) = okolie::jediny() else { return };
    let beh = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("vecernica", |ctx, poziadavka, odpovedz| {
            let app = ctx.app_handle().clone();
            // Odpoveď Histry môže trvať sekundy, okno na ňu nesmie čakať.
            thread::spawn(move || odpovedz.respond(obsluz(&app, &poziadavka)));
        })
        .setup(|app| {
            // Chybu odtiaľto by Tauri ohlásilo tam, kde ju pri programe s oknom nik neuvidí.
            if let Err(e) = priprav(app.handle()) {
                zlyhanie(&*e);
            }
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(e) = beh {
        zlyhanie(&e);
    }
}

fn zlyhanie(e: &dyn Error) -> ! {
    okolie::sprava(&format!(
        "Večernica sa nedá spustiť.\n\n{e}\n\nNajčastejšie pomôže znova spustiť jej inštalátor, doplní aj súčasť Windows menom WebView2."
    ));
    std::process::exit(1)
}

fn priprav(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    let data = app.path().app_local_data_dir()?;
    let siet: Arc<dyn vecernica_zdroj::siet::Siet> = Arc::new(okolie::Sietove);
    let ukonci = app.clone();
    let aktualizacie = Aktualizacie::nove(
        data.join("aktualizacia"),
        siet.clone(),
        hodiny_pocitaca(),
        Kluce::z_textu(KLUCE)?,
        Verzia::try_from(env!("CARGO_PKG_VERSION").to_owned())?,
        ZARIADENIE,
        Box::new(move |subor| okolie::instaluj(subor).map(|()| ukonci.exit(0))),
    );
    // Nová verzia stiahnutá minule sa nainštaluje skôr, než sa otvorí okno. Keď sa nedá, beží táto.
    if aktualizacie.nainstaluj() == Ok(true) {
        return Ok(());
    }
    let most = Arc::new(Most::novy(data.clone(), STRANKA, siet, Arc::new(okolie::Uschova), Arc::new(okolie::Priecinky), hodiny_pocitaca(), aktualizacie));
    app.manage(most.clone());
    let otvorene = otvor(app, data.join("okno.json"));
    // Keď sa okno otvoriť nedá, hľadá sa oprava hneď, kým divák číta správu. Nainštaluje sa pri ďalšom spustení.
    let prva = if otvorene.is_ok() { PRVA_KONTROLA } else { Duration::ZERO };
    thread::spawn(move || {
        thread::sleep(prva);
        loop {
            // Bez internetu sa nič nedeje, skúsi sa zajtra.
            let _ = most.aktualizacie.skontroluj(false, &|| true);
            thread::sleep(DALSIA_KONTROLA);
        }
    });
    otvorene
}

fn obsluz(app: &AppHandle, p: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let znacka = |x: &str| p.headers().get("X-Vecernica").is_some_and(|h| h == x);
    let odpoved = app.state::<Arc<Most>>().obsluz(&Poziadavka {
        metoda: p.method().as_str(),
        cesta: p.uri().path_and_query().map_or("/", |c| c.as_str()),
        od_vecernice: znacka("1") || znacka("test"),
        test: znacka("test"),
        telo: p.body(),
    });
    Response::builder()
        .status(odpoved.stav)
        .header("Content-Type", odpoved.typ)
        .header("Content-Security-Policy", odpoved.csp)
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .body(odpoved.telo)
        .unwrap_or_default()
}

/// Vlastná adresa programu. Windows ju zapisujú inak než ostatné systémy.
fn je_nasa(u: &Url) -> bool {
    (u.scheme(), u.host_str()) == if cfg!(windows) { ("https", Some("vecernica.localhost")) } else { ("vecernica", Some("localhost")) }
}

fn otvor(app: &AppHandle, pamat: PathBuf) -> Result<(), Box<dyn Error>> {
    let okno = WebviewWindowBuilder::new(app, OKNO, WebviewUrl::CustomProtocol("vecernica://localhost/".parse()?))
        .title(NAZOV)
        .inner_size(1240.0, 820.0)
        .min_inner_size(360.0, 480.0)
        .center()
        .visible(false)
        .use_https_scheme(true)
        .disable_drag_drop_handler() // súbor s programom pustený na okno číta stránka
        .on_navigation(|u| {
            let nasa = je_nasa(u) || matches!(u.scheme(), "about" | "blob");
            if !nasa {
                okolie::otvor_von(u);
            }
            nasa
        })
        .on_new_window(|u, _| {
            okolie::otvor_von(&u);
            NewWindowResponse::Deny
        })
        .on_page_load(|okno, stav| {
            if stav.event() == PageLoadEvent::Finished {
                let _ = okno.show();
            }
        });
    #[cfg(windows)]
    let okno = okno.window_classname(okolie::TRIEDA);
    let okno = okno.build()?;
    Rozmery::obnov(&okno, &pamat);
    // Keby sa stránka nenačítala, prázdne okno je zrozumiteľnejšie než žiadne.
    let zaloha = okno.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(4));
        let _ = zaloha.show();
    });
    let zdroj = okno.clone();
    okno.on_window_event(move |u| {
        if let WindowEvent::CloseRequested { api, .. } = u {
            Rozmery::uloz(&zdroj, &pamat);
            if zdroj.state::<Arc<Most>>().caka() {
                api.prevent_close();
                dokonci_prenos(&zdroj);
            }
        }
    });
    Ok(())
}

/// Posledné zmeny pre iný počítač odídu ešte pred koncom. Okno zmizne hneď a dlho sa nečaká: čo sa nestihne,
/// odíde pri ďalšom spustení.
fn dokonci_prenos(okno: &WebviewWindow) {
    let _ = okno.hide();
    let app = okno.app_handle().clone();
    let koniec = app.clone();
    thread::spawn(move || {
        app.state::<Arc<Most>>().zatvor();
        app.exit(0);
    });
    thread::spawn(move || {
        thread::sleep(NAJDLHSIE_ZATVARANIE);
        koniec.exit(0);
    });
}

/// Kde a aké veľké bolo okno naposledy.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Rozmery {
    x: i32,
    y: i32,
    sirka: u32,
    vyska: u32,
    #[serde(default)]
    cele: bool,
}

impl Rozmery {
    fn obnov(okno: &WebviewWindow, pamat: &Path) {
        let Some(r) = fs::read(pamat).ok().and_then(|b| serde_json::from_slice::<Self>(&b).ok()) else { return };
        // Odpojený monitor: okno sa otvorí tam, kde ho vidno.
        let vidno = okno.available_monitors().is_ok_and(|m| {
            m.iter().any(|m| {
                let (p, v) = (m.position(), m.size());
                let v_ramci = |bod: i32, od: i32, dlzka: u32| i64::from(bod) >= i64::from(od) && i64::from(bod) < i64::from(od) + i64::from(dlzka);
                v_ramci(r.x.saturating_add(60), p.x, v.width) && v_ramci(r.y.saturating_add(10), p.y, v.height)
            })
        });
        if vidno && r.sirka >= 300 && r.vyska >= 300 {
            let _ = okno.set_size(PhysicalSize::new(r.sirka, r.vyska));
            let _ = okno.set_position(PhysicalPosition::new(r.x, r.y));
        }
        if r.cele {
            let _ = okno.maximize();
        }
    }

    fn uloz(okno: &WebviewWindow, pamat: &Path) {
        let mut r = fs::read(pamat).ok().and_then(|b| serde_json::from_slice::<Self>(&b).ok()).unwrap_or_default();
        r.cele = okno.is_maximized().unwrap_or(false);
        // Pri okne na celú obrazovku alebo na lište ostanú posledné bežné rozmery.
        if !r.cele && !okno.is_minimized().unwrap_or(false) {
            let (Ok(p), Ok(v)) = (okno.outer_position(), okno.inner_size()) else { return };
            (r.x, r.y, r.sirka, r.vyska) = (p.x, p.y, v.width, v.height);
        }
        if let Ok(b) = serde_json::to_vec(&r) {
            let _ = fs::write(pamat, b);
        }
    }
}

// SPDX-License-Identifier: Apache-2.0
//! Zozbiera maľby vizáží z `02-dizajn/malby/<vizáž>/*.webp` do tabuľky v programe. Priečinok môže
//! byť aj prázdny, vtedy vizáž ukazuje kreslené ikony a obrazy.

use std::error::Error;
use std::fmt::Write as _;
use std::path::PathBuf;
use std::{env, fs};

fn main() -> Result<(), Box<dyn Error>> {
    let koren = PathBuf::from(env::var("CARGO_MANIFEST_DIR")?).join("../../../02-dizajn/malby");
    println!("cargo:rerun-if-changed={}", koren.display());
    let mut najdene = Vec::new();
    for vizaz in fs::read_dir(&koren).into_iter().flatten().flatten().map(|p| p.path()).filter(|p| p.is_dir()) {
        println!("cargo:rerun-if-changed={}", vizaz.display());
        for subor in fs::read_dir(&vizaz)?.flatten().map(|p| p.path()).filter(|p| p.extension().is_some_and(|x| x == "webp")) {
            let meno = |p: &PathBuf| p.file_stem().map(|m| m.to_string_lossy().into_owned()).unwrap_or_default();
            println!("cargo:rerun-if-changed={}", subor.display());
            najdene.push((meno(&vizaz), meno(&subor), subor.canonicalize()?));
        }
    }
    najdene.sort();
    let mut kod = String::from("&[\n");
    for (vizaz, meno, cesta) in najdene {
        writeln!(kod, "    Malba {{ vizaz: {vizaz:?}, meno: {meno:?}, obraz: include_bytes!({:?}) }},", cesta.display().to_string())?;
    }
    kod.push(']');
    fs::write(PathBuf::from(env::var("OUT_DIR")?).join("malby.rs"), kod)?;
    Ok(())
}

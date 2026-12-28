// SPDX-License-Identifier: Apache-2.0
//! Počasie pre obec, ktorú si divák vybral. Obec sa hľadá v zozname priamo v programe; von ide iba
//! poloha zaokrúhlená na desatinu stupňa, asi 10 km. Údaje sú zo služby Open-Meteo (CC BY 4.0).

use serde::Serialize;

pub const SERVER: &str = "api.open-meteo.com";
/// Strop na deň. Pri platnosti troch hodín sa program pýta najviac osemkrát.
pub const STROP: u32 = 12;
/// Predpoveď sa skôr neobnovuje.
pub const PLATNOST: u64 = 3 * 3_600_000;
const NAJVIAC_OBCI: usize = 12;
/// Zoznam obcí je z projektu Wikidata (CC0).
const OBCE: &str = include_str!("../../../../03-data/obce.tsv");

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Obec {
    pub krajina: &'static str,
    pub kraj: &'static str,
    pub nazov: &'static str,
    /// poloha pre [`cesta`], napríklad `48.2,17.1`
    pub miesto: String,
}

/// Malé písmená bez diakritiky, medzery a pomlčky rovnako.
fn hladka(text: &str) -> String {
    text.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'á' | 'ä' => 'a',
            'č' => 'c',
            'ď' => 'd',
            'é' | 'ě' => 'e',
            'í' => 'i',
            'ĺ' | 'ľ' => 'l',
            'ň' => 'n',
            'ó' | 'ô' | 'ö' | 'ő' => 'o',
            'ŕ' | 'ř' => 'r',
            'š' => 's',
            'ť' => 't',
            'ú' | 'ů' | 'ü' | 'ű' => 'u',
            'ý' => 'y',
            'ž' => 'z',
            '-' | '–' => ' ',
            c => c,
        })
        .collect()
}

/// Obce podľa začiatku názvu alebo niektorého jeho slova. Presná zhoda je prvá, potom Slovensko.
pub fn hladaj(text: &str) -> Vec<Obec> {
    let hladam = hladka(text.trim());
    if hladam.is_empty() || hladam.len() > 60 {
        return Vec::new();
    }
    let mut v: Vec<_> = OBCE
        .lines()
        .filter(|r| !r.starts_with('#'))
        .filter_map(|r| {
            let mut s = r.split('\t');
            let (krajina, kraj, nazov, sirka, dlzka) = (s.next()?, s.next()?, s.next()?, s.next()?, s.next()?);
            let h = hladka(nazov);
            let poradie = if h == hladam {
                0
            } else if h.starts_with(&hladam) {
                1
            } else if h.contains(&format!(" {hladam}")) {
                2
            } else {
                return None;
            };
            Some(((poradie, krajina != "SK", h), Obec { krajina, kraj, nazov, miesto: format!("{sirka},{dlzka}") }))
        })
        .collect();
    v.sort_by(|a, b| a.0.cmp(&b.0));
    v.into_iter().take(NAJVIAC_OBCI).map(|(_, o)| o).collect()
}

/// Cesta otázky pre miesto `48.2,17.1`. Iný tvar ani presnejšia poloha neprejde.
pub fn cesta(miesto: &str) -> Option<String> {
    let suradnica = |t: &str, najviac: f64| {
        let (cele, desatina) = t.strip_prefix('-').unwrap_or(t).split_once('.')?;
        let tvar = (1..=3).contains(&cele.len()) && desatina.len() == 1 && (cele.to_owned() + desatina).bytes().all(|b| b.is_ascii_digit());
        (tvar && t.parse::<f64>().ok()?.abs() <= najviac).then(|| t.to_owned())
    };
    let (sirka, dlzka) = miesto.split_once(',')?;
    let (sirka, dlzka) = (suradnica(sirka, 90.0)?, suradnica(dlzka, 180.0)?);
    Some(format!(
        "/v1/forecast?latitude={sirka}&longitude={dlzka}\
         &current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m\
         &hourly=temperature_2m,weather_code,precipitation_probability\
         &daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max\
         &timezone=Europe%2FBratislava&timeformat=unixtime&forecast_days=7"
    ))
}

#[cfg(test)]
mod skusky {
    use super::*;

    #[test]
    fn obce_sa_najdu_aj_bez_makcenov() {
        let mena = |t| hladaj(t).into_iter().map(|o| (o.nazov, o.krajina, o.miesto)).collect::<Vec<_>>();
        assert_eq!(mena("bratislava")[0], ("Bratislava", "SK", "48.2,17.1".to_owned()));
        assert_eq!(mena("  KOSICE ")[0], ("Košice", "SK", "48.7,21.2".to_owned()));
        assert_eq!(mena("Žilina")[0].0, "Žilina");
        assert!(mena("mikulas").iter().any(|o| o.0 == "Liptovský Mikuláš"));
        assert!(hladaj("").is_empty() && hladaj("xyzxyz").is_empty() && hladaj("a").len() == NAJVIAC_OBCI);
        assert_eq!(OBCE.lines().filter(|r| !r.starts_with('#')).count(), 9185);
        assert!(hladaj("n").iter().all(|o| cesta(&o.miesto).is_some()));
    }

    #[test]
    fn von_ide_iba_zaokruhlena_poloha() {
        let c = cesta("48.2,17.1").unwrap();
        assert!(c.starts_with("/v1/forecast?latitude=48.2&longitude=17.1&current=") && !c.contains(' '));
        assert!(cesta("-0.1,-120.0").is_some());
        for zle in ["", "48.2", "48.21,17.1", "48,17", "91.0,1.0", "1.0,181.0", "48.2,17.1&x=1", "48.2,17.1,3", "a.1,1.0", ".1,1.0", "--1.0,1.0", "nan,1.0"] {
            assert_eq!(cesta(zle), None, "{zle}");
        }
    }
}

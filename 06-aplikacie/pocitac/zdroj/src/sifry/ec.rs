// SPDX-License-Identifier: Apache-2.0
// Pôvod a úpravy súboru sú v LICENCIE-TRETICH-STRAN.md.
//! Overenie podpisu ECDSA na krivke P-256 podľa FIPS 186-5 (6.4.2), parametre podľa NIST SP 800-186
//! (3.2.1.3) a kontrola verejného kľúča podľa SEC 1 v2 (3.2.2.1). Vzorce v Jakobiho súradniciach pre
//! a = −3: zdvojenie „dbl-2001-b“ a sčítanie „add-2007-bl“ z Explicit-Formulas Database (Bernstein,
//! Lange). Súčet u₁·G + u₂·Q naraz Shamirovým postupom.
//!
//! Pracuje iba s verejnými údajmi, preto výpočet nemusí trvať vždy rovnako dlho.

use super::velke::{self, Modul, Slova};

/// Krivka y² = x³ − 3x + b nad prvočíselným telesom p, rád bázového bodu n.
struct Parametre {
    p: &'static str,
    n: &'static str,
    b: &'static str,
    gx: &'static str,
    gy: &'static str,
}

const P256: Parametre = Parametre {
    p: "ffffffff00000001000000000000000000000000ffffffffffffffffffffffff",
    n: "ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551",
    b: "5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b",
    gx: "6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296",
    gy: "4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5",
};

fn z_hex(s: &str) -> Slova {
    let b: Vec<u8> =
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap_or(0)).collect();
    velke::z_bajtov(&b)
}

/// Dĺžka súradnice v bajtoch.
const DLZKA: usize = 32;

/// Bod v Jakobiho súradniciach (X/Z², Y/Z³), súradnice v Montgomeryho tvare; Z = 0 je nekonečno.
#[derive(Clone, Debug)]
struct Bod {
    x: Slova,
    y: Slova,
    z: Slova,
}

struct Teleso {
    p: Modul,
    b: Slova,
}

impl Teleso {
    fn nekonecno(&self) -> Bod {
        let k = self.p.slov();
        Bod { x: self.p.jedna(), y: self.p.jedna(), z: vec![0; k] }
    }

    fn zdvoj(&self, a: &Bod) -> Bod {
        let p = &self.p;
        if velke::je_nula(&a.z) || velke::je_nula(&a.y) {
            return self.nekonecno();
        }
        let delta = p.nasob(&a.z, &a.z);
        let gama = p.nasob(&a.y, &a.y);
        let beta = p.nasob(&a.x, &gama);
        let t = p.nasob(&p.odcitaj(&a.x, &delta), &p.pricitaj(&a.x, &delta));
        let alfa = p.pricitaj(&p.pricitaj(&t, &t), &t);
        let beta2 = p.pricitaj(&beta, &beta);
        let beta4 = p.pricitaj(&beta2, &beta2);
        let beta8 = p.pricitaj(&beta4, &beta4);
        let x3 = p.odcitaj(&p.nasob(&alfa, &alfa), &beta8);
        let yz = p.pricitaj(&a.y, &a.z);
        let z3 = p.odcitaj(&p.odcitaj(&p.nasob(&yz, &yz), &gama), &delta);
        let g2 = p.nasob(&gama, &gama);
        let g4 = p.pricitaj(&g2, &g2);
        let g8 = p.pricitaj(&p.pricitaj(&g4, &g4), &p.pricitaj(&g4, &g4));
        let y3 = p.odcitaj(&p.nasob(&alfa, &p.odcitaj(&beta4, &x3)), &g8);
        Bod { x: x3, y: y3, z: z3 }
    }

    fn scitaj(&self, a: &Bod, b: &Bod) -> Bod {
        let p = &self.p;
        if velke::je_nula(&a.z) {
            return b.clone();
        }
        if velke::je_nula(&b.z) {
            return a.clone();
        }
        let z1z1 = p.nasob(&a.z, &a.z);
        let z2z2 = p.nasob(&b.z, &b.z);
        let u1 = p.nasob(&a.x, &z2z2);
        let u2 = p.nasob(&b.x, &z1z1);
        let s1 = p.nasob(&p.nasob(&a.y, &b.z), &z2z2);
        let s2 = p.nasob(&p.nasob(&b.y, &a.z), &z1z1);
        let h = p.odcitaj(&u2, &u1);
        let rr = p.odcitaj(&s2, &s1);
        if velke::je_nula(&h) {
            return if velke::je_nula(&rr) { self.zdvoj(a) } else { self.nekonecno() };
        }
        let r = p.pricitaj(&rr, &rr);
        let h2 = p.pricitaj(&h, &h);
        let i = p.nasob(&h2, &h2);
        let j = p.nasob(&h, &i);
        let v = p.nasob(&u1, &i);
        let x3 = p.odcitaj(&p.odcitaj(&p.nasob(&r, &r), &j), &p.pricitaj(&v, &v));
        let s1j = p.nasob(&s1, &j);
        let y3 = p.odcitaj(&p.nasob(&r, &p.odcitaj(&v, &x3)), &p.pricitaj(&s1j, &s1j));
        let zz = p.pricitaj(&a.z, &b.z);
        let z3 = p.nasob(&p.odcitaj(&p.odcitaj(&p.nasob(&zz, &zz), &z1z1), &z2z2), &h);
        Bod { x: x3, y: y3, z: z3 }
    }

    /// Afinná súradnica x (bežný tvar); `None` pre nekonečno.
    fn afinne_x(&self, a: &Bod) -> Option<Slova> {
        if velke::je_nula(&a.z) {
            return None;
        }
        let zi = self.p.inverzia_prvocislo(&a.z);
        Some(self.p.z_tvaru(&self.p.nasob(&a.x, &self.p.nasob(&zi, &zi))))
    }

    /// Je bod (x, y) v Montgomeryho tvare na krivke? y² = x³ − 3x + b.
    fn na_krivke(&self, x: &[u64], y: &[u64]) -> bool {
        let p = &self.p;
        let y2 = p.nasob(y, y);
        let x3 = p.nasob(&p.nasob(x, x), x);
        let tri_x = p.pricitaj(&p.pricitaj(x, x), x);
        let prava = p.pricitaj(&p.odcitaj(&x3, &tri_x), &self.b);
        y2 == prava
    }
}

/// Chyba overenia (dôvod pre záznam).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Chyba {
    /// verejný kľúč nie je bod krivky v nekomprimovanom tvare 04‖X‖Y alebo neleží na krivke
    ZlyKluc,
    /// r alebo s mimo 1 … n − 1
    ZlyPodpis,
    /// podpis nesedí
    Nesedi,
}

/// Overí podpis ECDSA (r, s – celé čísla vo veľkom endiane) nad odtlačkom `odtlacok` správy kľúčom
/// `kluc` = 04 ‖ X ‖ Y (SEC 1, 2.3.3, nekomprimovaný bod).
pub fn over(kluc: &[u8], odtlacok: &[u8; 32], r: &[u8], s: &[u8]) -> Result<(), Chyba> {
    let (par, d) = (P256, DLZKA);
    let pm = Modul::novy(&z_hex(par.p)).ok_or(Chyba::ZlyKluc)?;
    let nm = Modul::novy(&z_hex(par.n)).ok_or(Chyba::ZlyKluc)?;
    let k = pm.slov();
    let teleso = Teleso { b: pm.do_tvaru(&z_hex(par.b)), p: pm };
    // verejný kľúč: tvar, rozsah súradníc, bod na krivke (SEC 1, 3.2.2.1; rád kofaktor 1 – stačí ≠ nekonečno)
    if kluc.len() != 1 + 2 * d || kluc[0] != 4 {
        return Err(Chyba::ZlyKluc);
    }
    let (qx, qy) = (velke::z_bajtov(&kluc[1..1 + d]), velke::z_bajtov(&kluc[1 + d..]));
    let pn = teleso.p.n().to_vec();
    if velke::porovnaj(&qx, &pn).is_ge() || velke::porovnaj(&qy, &pn).is_ge() {
        return Err(Chyba::ZlyKluc);
    }
    let (qx, qy) = (teleso.p.do_tvaru(&qx), teleso.p.do_tvaru(&qy));
    if !teleso.na_krivke(&qx, &qy) {
        return Err(Chyba::ZlyKluc);
    }
    // r, s v 1 … n − 1
    let nn = nm.n().to_vec();
    let (rv, sv) = (velke::z_bajtov(r), velke::z_bajtov(s));
    for v in [&rv, &sv] {
        if velke::je_nula(v) || velke::porovnaj(v, &nn).is_ge() {
            return Err(Chyba::ZlyPodpis);
        }
    }
    let e = velke::z_bajtov(odtlacok);
    let e = nm.redukuj(&e).ok_or(Chyba::ZlyPodpis)?;
    let w = nm.inverzia_prvocislo(&nm.do_tvaru(&sv));
    let u1 = nm.z_tvaru(&nm.nasob(&nm.do_tvaru(&e), &w));
    let u2 = nm.z_tvaru(&nm.nasob(&nm.do_tvaru(&rv), &w));
    let jedna = teleso.p.jedna();
    let g =
        Bod { x: teleso.p.do_tvaru(&z_hex(par.gx)), y: teleso.p.do_tvaru(&z_hex(par.gy)), z: jedna.clone() };
    let q = Bod { x: qx, y: qy, z: jedna };
    let gq = teleso.scitaj(&g, &q);
    let mut a = teleso.nekonecno();
    for i in (0..velke::bity(&u1).max(velke::bity(&u2))).rev() {
        a = teleso.zdvoj(&a);
        a = match (velke::bit(&u1, i), velke::bit(&u2, i)) {
            (true, true) => teleso.scitaj(&a, &gq),
            (true, false) => teleso.scitaj(&a, &g),
            (false, true) => teleso.scitaj(&a, &q),
            (false, false) => a,
        };
    }
    let x = teleso.afinne_x(&a).ok_or(Chyba::Nesedi)?;
    // x mod n == r
    let mut x = x;
    x.resize(k.max(nm.slov()), 0);
    let x = nm.redukuj(&x).ok_or(Chyba::Nesedi)?;
    let mut rr = rv;
    rr.resize(x.len(), 0);
    if velke::porovnaj(&x, &rr).is_eq() { Ok(()) } else { Err(Chyba::Nesedi) }
}

#[cfg(test)]
mod skusky {
    use super::*;

    fn hx(t: &str) -> Vec<u8> {
        (0..t.len()).step_by(2).map(|i| u8::from_str_radix(&t[i..i + 2], 16).unwrap()).collect()
    }

    /// Bázový bod leží na krivke a n·G = nekonečno. Chyba v jedinej číslici parametrov by to porušila.
    #[test]
    fn parametre_krivky() {
        let pm = Modul::novy(&z_hex(P256.p)).unwrap();
        let t = Teleso { b: pm.do_tvaru(&z_hex(P256.b)), p: pm };
        let (gx, gy) = (t.p.do_tvaru(&z_hex(P256.gx)), t.p.do_tvaru(&z_hex(P256.gy)));
        assert!(t.na_krivke(&gx, &gy));
        let g = Bod { x: gx, y: gy, z: t.p.jedna() };
        let n = z_hex(P256.n);
        let mut a = t.nekonecno();
        for i in (0..velke::bity(&n)).rev() {
            a = t.zdvoj(&a);
            if velke::bit(&n, i) {
                a = t.scitaj(&a, &g);
            }
        }
        assert!(velke::je_nula(&a.z));
    }

    /// Podpis vytvorila nezávislá knižnica (OpenSSL).
    #[test]
    fn podpis_nezavislej_kniznice() {
        let kluc = hx("04e061ee6f57e49d75e9f076bee598d9cbb242c13c768f3c48fc2c99aa5ea80a0f8d9ef297f9faf97d6d2f4320c49ab34b748af5a6ed838d0a3f39032f66adab7e");
        let odt: [u8; 32] = hx("88283268dbaa68e70a5cc361b2bd796c9ac8d4bb48360fc908e6ee284760306d").try_into().unwrap();
        let r = hx("cd5ab24b876b8ef7420d79fd83513ebe4ca62bd9825100151803fcfa47a99007");
        let s = hx("f47974f446671efdf2ab88646f5a353be358efd09c5a24e9f7ff6a62fbcea522");
        assert_eq!(over(&kluc, &odt, &r, &s), Ok(()));
        let mut zly = odt;
        zly[5] ^= 0x10;
        assert_eq!(over(&kluc, &zly, &r, &s), Err(Chyba::Nesedi), "zmenená správa");
        assert_eq!(over(&kluc, &odt, &s, &r), Err(Chyba::Nesedi), "prehodené r a s");
        let mut iny = kluc.clone();
        iny[10] ^= 1;
        assert_eq!(over(&iny, &odt, &r, &s), Err(Chyba::ZlyKluc), "bod mimo krivky");
        assert_eq!(over(&kluc, &odt, &[0], &s), Err(Chyba::ZlyPodpis));
        assert_eq!(over(&kluc, &odt, &r, &hx(P256.n)), Err(Chyba::ZlyPodpis));
        assert_eq!(over(&kluc[..33], &odt, &r, &s), Err(Chyba::ZlyKluc), "komprimovaný tvar");
    }
}

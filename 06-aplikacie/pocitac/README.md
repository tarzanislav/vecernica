# Večernica pre počítač

| Časť | Čo robí |
| --- | --- |
| `zdroj` | podáva stránku, pýta sa za ňu služieb, šetrí ich servery, overuje a sťahuje nové verzie; okno ani systém nepozná, takže sa dá celý skúšať bez internetu |
| `okno` | okno cez Tauri, ikona, inštalátor a to málo, čo treba od Windows |
| `podpis` | dva podpisy vydania naraz, ECDSA P-384 a SLH-DSA-SHA2-128s (FIPS 205), bez cudzích knižníc |
| `vydavatel` | podpíše vydanie na počítači vlastníka; používateľ ho nedostane |
| `verejne-kluce.txt` | kľúče, ktorými program overí, že nová verzia je od vlastníka |

Stránka nemá prístup k systému. Vie sa iba opýtať programu na adrese `/most/…`, tie isté otázky zodpovedá aj `07-server`. Program nepočúva na žiadnom porte.

Zo služieb sa iba číta, s jednou výnimkou: `PUT /most/histra/chcem-vidiet` pridá titul do zoznamu „Z TV programu – chcem vidieť“ v účte diváka a keď taký zoznam nie je, vytvorí ho ako súkromný. Názov zoznamu je pevný, telo skladá mostík iba z druhu a čísla titulu a deje sa to len po ťuknutí diváka. Odoberať ani meniť iné zoznamy sa cez mostík nedá.

Prenos medzi počítačmi (`/most/vymena/…`, `zdroj/src/vymena`) je vypnutý, kým ho divák nezapne. Stránka pri každom kole povie, čo má byť v našich záznamoch, a dostane záznamy z iných počítačov. Šifruje program: AES-256-GCM a náhodné čísla dodajú Windows, kľúče sa odvodia cez HKDF-SHA-256 z kódu domácnosti. Adresa služby v kóde nie je. Služba sa pýta najviac raz za päť minút a iba pri otvorenom programe, celý obsah raz za deň. Keď ten istý stav používa aj skopírovaný počítač, jeden z nich dostane nové označenie a svoje záznamy zapíše znova. Po výpadku prúdu alebo strate údajov stránky sa jej najprv vráti to, čo už odišlo. Dohodnuté vzory sú v `zdroj/testy/vymena-sifrovanie.json`. Skúška proti službe spustenej miestne: `VYMENA_SLUZBA=127.0.0.1:8787 VYMENA_KOD=… cargo test -- --ignored miestna_sluzba`.

Počasie: `GET /most/obce?hladaj=` hľadá v zozname obcí v programe, bez internetu. `GET /most/pocasie?miesto=48.2,17.1` sa opýta služby Open-Meteo, odpoveď platí tri hodiny a za deň odíde najviac 12 požiadaviek.

## Zostavenie

Treba [Node.js](https://nodejs.org) 22.6, [Rust](https://rustup.rs) 1.97 a na Windows nástroje C++ od Microsoftu.

```
npm install
npm run okno
```

Inštalátor bude v `06-aplikacie/pocitac/target/release/bundle/nsis`. Testy: `cargo test` v tomto priečinku.

Vlastná zostava sa sama aktualizuje iba na vydania podpísané kľúčmi v `verejne-kluce.txt`. Upravená verzia musí mať vlastné kľúče, adresu vydaní v `zdroj/src/vydanie.rs`, názov aj znak (`ZNACKA.md`).

## Kde má program údaje

`%LOCALAPPDATA%\io.github.tarzanislav.vecernica`: nastavenia, uložený program staníc, zapamätané odpovede služieb, stiahnutá nová verzia, program od poskytovateľa, stav prenosu medzi počítačmi a zašifrovane token Histry, adresa programu od poskytovateľa a kód domácnosti. Pozvánka pre iný program je v Správcovi poverení ako `vymena/v1/domacnost` a pri odpojení sa zmaže. Kým je prenos vypnutý, program sa doň pozrie iba vtedy, keď človek klikne na pripojenie tohto počítača. Odinštalovanie ich ponechá, ak v ňom nezaškrtneš zmazanie.

Kto zostavuje program pre seba, môže v premennej `VECERNICA_SLUZBA` dať adresu svojej služby na prenos medzi počítačmi; pole v Nastaveniach bude predvyplnené.

Testovací režim sa zapína v Nastaveniach. Stránka má vtedy vlastnú pamäť a na mostík sa pýta s hlavičkou `X-Vecernica: test`; na ňu program vydá iba stav, aktualizácie a prenos testovacej domácnosti (podpriečinok `test`, pozvánka `vymena/v1/domacnost-skuska`), všetko ostatné odmietne. Pravidlá spoločné s inými programami sú v `03-data/ROZHRANIE.md`.

## Nové vydanie

1. Zvýš verziu v `Cargo.toml` a opíš zmeny v `ZMENY.md`.
2. Po nahratí do `main` GitHub zostaví inštalátor a vyskúša ho: nainštaluje, spustí, aktualizuje a odinštaluje.
3. Vlastník vydanie schváli a vznikne koncept s inštalátorom.
4. Inštalátor si stiahne do prázdneho priečinka a na svojom počítači ho podpíše programom `vydavatel`. Vznikne `vecernica-vydanie.txt`, pridá ho ku konceptu a vydanie zverejní.

Program sa raz za deň opýta na `vecernica-vydanie.txt` pri najnovšom vydaní. Novú verziu stiahne, overí a použije pri ďalšom spustení. Zmenený, nepodpísaný alebo starší súbor odmietne.

### Podpis

Súbor `vecernica-vydanie.txt` má najprv podpisy, potom prázdny riadok a za ním opis v JSON: verziu, veľkosť a odtlačok SHA-256 inštalátora.

```text
alg=ecdsa-p384-sha384+slh-dsa-sha2-128s
p384=<192 malých šestnástkových číslic, r a s>
slhdsa=<7 856 bajtov v base64>

{"format":1,"druh":"vecernica-vydanie",…}
```

Podpisuje sa `VECERNICA vydanie v1`, znak nového riadka a celý opis. ECDSA podpisuje SHA-384 z toho, SLH-DSA to isté v čistom režime a s rovnakým kontextom. **Platia iba oba naraz.** Za tretím riadkom môžu byť ďalšie riadky `názov=hodnota`; program ich preskočí, aby staršia verzia prijala aj vydanie s podpisom, ktorý ešte nepozná. Povinné dva nenahradia.

Tajné kľúče sú iba na počítači vlastníka, chránené systémom Windows, a v zálohe zašifrovanej heslom. Na GitHube nie sú. Programu `vydavatel` treba ako posledný údaj dať účel, s ktorým Windows kľúče zašifrovali, inak ich neotvorí. Vypíše odtlačok inštalátora, ten musí sedieť so súhrnom behu na GitHube. Vzor v `zdroj/tests/vzorky` podpísal OpenSSL.

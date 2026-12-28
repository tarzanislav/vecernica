# Večernica pre počítač

| Časť | Čo robí |
| --- | --- |
| `zdroj` | podáva stránku, pýta sa za ňu služieb, šetrí ich servery, overuje a sťahuje nové verzie; okno ani systém nepozná, takže sa dá celý skúšať bez internetu |
| `okno` | okno cez Tauri, ikona, inštalátor a to málo, čo treba od Windows |
| `verejne-kluce.txt` | kľúče, ktorými program overí, že nová verzia je od vlastníka |

Stránka nemá prístup k systému. Vie sa iba opýtať programu na adrese `/most/…`, tie isté otázky zodpovedá aj `07-server`. Program nepočúva na žiadnom porte.

Zo služieb sa iba číta, s jedinou výnimkou: `PUT /most/histra/chcem-vidiet` pridá titul do zoznamu „Z TV programu – chcem vidieť“ v účte diváka a keď taký zoznam nie je, vytvorí ho ako súkromný. Názov zoznamu je pevný, telo skladá mostík iba z druhu a čísla titulu a deje sa to len po ťuknutí diváka. Odoberať ani meniť iné zoznamy sa cez mostík nedá.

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

`%LOCALAPPDATA%\io.github.tarzanislav.vecernica`: nastavenia, uložený program staníc, zapamätané odpovede služieb, stiahnutá nová verzia, program od poskytovateľa a zašifrovane token Histry a adresa programu od poskytovateľa. Odinštalovanie ich ponechá, ak v ňom nezaškrtneš zmazanie.

## Nové vydanie

1. Zvýš verziu v `Cargo.toml` a opíš zmeny v `ZMENY.md`.
2. Po nahratí do `main` GitHub zostaví inštalátor a vyskúša ho: nainštaluje, spustí, aktualizuje a odinštaluje.
3. Vlastník vydanie schváli. Až potom sa podpíše a zverejní.

Program sa raz za deň opýta na `vecernica-vydanie.txt` pri najnovšom vydaní. Je v ňom podpis, verzia, veľkosť a odtlačok inštalátora. Novú verziu stiahne, overí a použije pri ďalšom spustení. Zmenený, nepodpísaný alebo starší súbor odmietne.

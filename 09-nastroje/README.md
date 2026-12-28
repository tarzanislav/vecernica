# 09 Nástroje

- `zostav.mjs`: celý program v jednom súbore, ktorý funguje aj bez internetu
- `starsie-prehliadace.mjs`: úprava štýlu pre prehliadače v televízoroch od ročníka 2020
- `testuj.mjs`: všetky testy
- `vektory.mjs`, `velky-program.mjs`: skúšobné vzory pre jadro v inom jazyku
- `zobrazenie.mjs`, `rozlozenie.mjs`: farby, miery, ovládanie a nastavenia v JSON pre iné zariadenia
- `strazca.mjs`, `git-hooks`: git odmietne súkromné EPG, zoznamy a prístupy
- `zapni-strazcu.mjs`: zapne strážcu po `npm install`
- `licencie-kniznic.mjs`: zoberie licencie knižníc v programe pre počítač
- `vytvor-kluce.ps1`: raz vytvorí podpisové kľúče vlastníka
- `podpis-vydania.mjs`, `skuska-instalacie.ps1`, `skuska-klucov.ps1`: podpis a skúšky vydania, spúšťa ich GitHub

## Strážca súkromia

Pred každým commitom hľadá známe tvary: XMLTV, M3U, program v JSON, tokeny, kľúče, prihlásenia, cesty z počítača a e-maily. `npm test` skontroluje celý repozitár. Zaručiť, že zachytí všetko, sa nedá.

Vlastné slová, ktoré nesmú von (mená, projekty, poskytovatelia), napíš do `sukromne/zakazane.txt`, jedno na riadok. Súbor ostáva iba u teba. Ak slovo niekde byť musí, napríklad v licencii, pridaj za dvojbodku súbor: `slovo : LICENCIE.md`.

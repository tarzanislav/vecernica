# 09 Nástroje

- `zostav.mjs`: celý program v jednom súbore, ktorý funguje aj bez internetu
- `starsie-prehliadace.mjs`: úprava štýlu pre prehliadače v televízoroch od ročníka 2020
- `testuj.mjs`: všetky testy
- `vektory.mjs`, `velky-program.mjs`: skúšobné vzory pre jadro v inom jazyku
- `strazca.mjs`, `git-hooks`: git odmietne súkromné EPG, zoznamy a prístupy
- `zapni-strazcu.mjs`: zapne strážcu po `npm install`

## Strážca súkromia

Pred každým commitom hľadá známe tvary: XMLTV, M3U, program v JSON, tokeny, kľúče, prihlásenia, cesty z počítača a e-maily. `npm test` skontroluje celý repozitár. Zaručiť, že zachytí všetko, sa nedá.

Vlastné slová, ktoré nesmú von (mená, projekty, poskytovatelia), napíš do `sukromne/zakazane.txt`, jedno na riadok. Súbor ostáva iba u teba.

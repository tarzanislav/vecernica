# Katalóg staníc

`stanice.json` dáva každej stanici trvalé označenie, ktoré je rovnaké u každého dodávateľa programu, v každom zariadení a po každej zmene názvu. Obsahuje iba bežne známe názvy staníc a naše vlastné označenia. Čísla kanálov, adresy ani zoznamy poskytovateľov v ňom nie sú a nepatria doň.

```json
{ "format": "katalog-stanic", "verzia": 1, "stanice": [
  { "id": "sk.jednotka", "nazov": "Jednotka", "krajina": "SK", "jazyk": "sk", "poradie": 1, "plati": ["SK", "CZ"], "aliasy": ["STV1", "STVR 1"] }
] }
```

## Označenie

- Tvar: krajina, bodka, malé písmená a číslice bez medzier. Znamienko + sa píše `plus`.
- Medzinárodná stanica so spoločnou verziou pre Česko a Slovensko má predponu `cs`.
- Označenie sa nikdy nemení, nemaže ani nepoužije pre inú stanicu. Preto sa z neho nič nečíta a neskladá sa z názvu, iba sa hľadá v katalógu.
- HD, SD a 4K je tá istá stanica. Regionálna mutácia je samostatný záznam s vlastným označením bez ďalšej bodky.
- Časový posun v katalógu nie je. Tvorí sa z neho pevným pravidlom: `sk.joj.plus1` je `sk.joj` o hodinu neskôr.
- Premenovaná stanica si označenie nechá, starý názov ostane medzi ďalšími názvami.
- Zaniknutá stanica v katalógu ostane s príznakom `"zaniknuta": true`. Jej názov môže prevziať nová stanica, označenie nie.

## Polia

| Pole | Význam |
| --- | --- |
| `id`, `nazov` | trvalé označenie a dnešný názov |
| `krajina` | domovská krajina; chýba pri medzinárodných staniciach |
| `jazyk` | hlavný jazyk; chýba, keď ich je viac alebo nie je istý |
| `poradie` | 1 Slovensko a Česko, 2 Poľsko a Maďarsko, 3 ostatné |
| `plati` | krajiny, v ktorých názov znamená túto stanicu |
| `aliasy` | ďalšie názvy |
| `aliasyDoma` | názvy, ktoré platia, iba keď je známa domovská krajina („Šport“, „Cool“) |
| `tvgId` | id v programe alebo v zozname staníc, ktoré sa nedá odvodiť z názvu |
| `dvb` | anténa: `sieť.transport.služba` desiatkovo; zatiaľ nie je vyplnené pri žiadnej stanici |

Čitateľ neznáme polia preskočí.

## Ako sa stanica spozná

1. **Názov** sa prevedie na malé písmená bez diakritiky, + je slovo plus. Odstráni sa označenie kvality na konci (HD, SD, FHD, UHD, 4K, HEVC), krajina na začiatku („SK: “, „CZ|“) alebo v zátvorke a časový posun („+1“). Porovnáva sa bez medzier. Skrátený názov s aspoň desiatimi znakmi platí, keď ním začína názov jedinej stanice.
2. **Krajina** je z koncovky id (`.sk`, `.cz`), inak z názvu, inak tá, ktorú uvádza celý zoznam. S neznámou krajinou platí názov, iba ak patrí jedinej stanici.
3. **Poradie:** `tvg-id` → trojica DVB → názov. `tvg-id` v tvare `Názov.krajina` sa číta ako názov s krajinou. Číselné `tvg-id` sa neberie.
4. **Poistka:** ak `tvg-id` alebo anténa ukazuje na jednu známu stanicu a názov na inú, platí názov. Posun sa berie vždy z názvu, lebo stanica a jej „+1“ mávajú rovnaké `tvg-id`.
5. **Neznáma alebo nejasná stanica označenie nedostane.** Pole `idStanice` pri nej chýba a platí pôvodné id s názvom. Radšej žiadne označenie než nesprávne.

Číslo kanála od poskytovateľa je iba dočasný odkaz a do porovnania nevstupuje.

## Pripravené stanice

`stanice-pripravene.json` má rovnaký tvar záznamov, navyše pole `za`: id stanice, za ktorú sa v poradí zaradí. Program podľa neho stanicu zaradí do správnej skupiny, **trvalé označenie jej však nedá** a pole `idStanice` pri nej chýba.

Dôvod: programy, ktoré si vymieňajú `moje-stanice`, musia nové označenia začať používať naraz. Kto by ich poznal skôr, považoval by stanicu, ktorú mu druhý ešte poslať nevie, za zmazanú. Označenia v tomto súbore sú zatiaľ návrh a môžu sa zmeniť. Zmrazia sa až presunom do `stanice.json`.

Patria doň iba verejne známe názvy. Súbor nie je zoznamom žiadneho poskytovateľa.

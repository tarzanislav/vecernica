# 02 Dizajn

- `tokeny`: farby, veľkosti, odstupy a pohyb, jeden zdroj pre všetky zariadenia; v neutrálnom JSON sú v `03-data/zobrazenie`
- `vizaze`: kláštorný rukopis a talianska renesancia; `vizaze.css` pridáva k farbám písmo, rámy a obraz, v podpriečinkoch je po 32 ikon, obraz na domovskú stránku a ozdobné rámy (ikony zloží do programu `09-nastroje/kresby.mjs`)
- `malby`: miesto pre maľované výjavy, ikony a obrazy vizáží (WebP), pozri `malby/README.md`
- `obrazy`: večerné mesto na prvé spustenie a do okna O programe, bežné a zimné; `pocasie.webp` je 29 ikon počasia, šesť v rade, poradie je v `05-rozhranie/src/pocasie.ts`
- `kresby`: vlastné kresby, každá v jednom SVG. Farby v nich nie sú, iba úlohy 1 až 4 (tmavá, stredná, svetlá, hviezda), skutočnú farbu im dá téma. Nové hárky prevezme `node 09-nastroje/kresby.mjs hárok.svg`.

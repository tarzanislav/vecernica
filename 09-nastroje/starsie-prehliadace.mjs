// SPDX-License-Identifier: Apache-2.0
// Prispôsobí štýl prehliadačom v televízoroch od ročníka 2020 (Chromium 68 a 69).
// Novým prehliadačom sa nemení nič: náhrady stoja pred pôvodným zápisom alebo za podmienkou.

/* ---------- farby: OKLCH → sRGB, prevodné čísla farebného priestoru Oklab (Björn Ottosson) ---------- */
const naLinearne = (L, C, H) => {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const gama = (x) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)));
/** Farba mimo rozsahu obrazovky sa odsýti, odtieň aj jas ostanú. */
export function oklchNaRgb(L, C, H) {
  let c = C;
  while (c > 0 && naLinearne(L, c, H).some((x) => x < -0.0005 || x > 1.0005)) c -= 0.002;
  return naLinearne(L, Math.max(0, c), H).map(gama);
}
const vyrataj = (vyraz) => { if (!/^[\d.\s*+()/%-]+$/.test(vyraz)) throw new Error(`Neznámy výraz ${vyraz}`); return Function(`return ${vyraz.replace(/([\d.]+)%/g, '($1/100)')}`)(); };

/** Dosadí premenné a vráti „rgb(…)“ alebo „rgba(…)“. */
function farba(zapis, premenne) {
  let v = zapis;
  for (let i = 0; i < 9 && v.includes('var('); i++) v = v.replace(/var\((--[\w-]+)\)/g, (_, k) => { if (premenne[k] === undefined) throw new Error(`Chýba ${k}`); return premenne[k]; });
  v = v.replace(/calc\(/g, '(');
  const mix = /^color-mix\(in oklab, (rgb\([^)]*\)) ([\d.]+)%, (transparent|rgb\([^)]*\))\)$/.exec(v);
  if (mix) {
    const [r, g, b] = mix[1].match(/\d+/g).map(Number), k = Number(mix[2]) / 100;
    if (mix[3] === 'transparent') return `rgba(${r}, ${g}, ${b}, ${k})`;
    const druha = mix[3].match(/\d+/g).map(Number);
    return `rgb(${[r, g, b].map((x, i) => Math.round(x * k + druha[i] * (1 - k))).join(', ')})`;
  }
  const casti = [], obsah = v.slice(v.indexOf('(') + 1, v.lastIndexOf(')'));
  let hlbka = 0, kus = '';
  for (const z of `${obsah} `) { if (z === '(') hlbka++; if (z === ')') hlbka--; if (z === ' ' && !hlbka) { if (kus) casti.push(kus); kus = ''; } else kus += z; }
  const [L, C, H, , alfa] = casti, rgb = oklchNaRgb(vyrataj(L), vyrataj(C), vyrataj(H));
  return alfa ? `rgba(${rgb.join(', ')}, ${alfa})` : `rgb(${rgb.join(', ')})`;
}

const deklaracie = (telo) => Object.fromEntries([...telo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

/** Všetky farby prerátané z tokenov: témy a druhy relácií, každá pre deň a noc. */
export function vyrataneFarby(tokeny) {
  const temy = [...tokeny.matchAll(/(?<!:root)\[data-tema='(\w+)'\]\s*\{([^}]*)\}/g)].map((m) => [m[1], deklaracie(m[2])]);
  /** Vizáže: vlastné plochy témy a vlastné farby druhov. */
  const plochy = Object.fromEntries([...tokeny.matchAll(/:root\[data-tema='(\w+)'\]\s*\{([^}]*)\}/g)].map((m) => [m[1], deklaracie(m[2].replace(/ !important/g, ''))]));
  const druhyTem = {};
  for (const m of tokeny.matchAll(/\[data-tema='(\w+)'\] \[data-druh='(\w+)'\]\s*\{([^}]*)\}/g)) (druhyTem[m[1]] ??= []).push([m[2], deklaracie(m[3])]);
  const bloky = [...tokeny.matchAll(/\n:root \{\n([\s\S]*?)\n\}/g)].map((m) => deklaracie(m[1]));
  const tmavy = deklaracie(/:root\[data-svetlo='noc'\][^{]*\{([\s\S]*?)\n\}/.exec(tokeny)[1]);
  const svetly = bloky[0], odvodene = bloky[1];
  const druhy = [...tokeny.matchAll(/(?<!\] )\[data-druh='(\w+)'\]\s*\{([^}]*)\}/g)].map((m) => [m[1], deklaracie(m[2])]);
  const zaklad = deklaracie(/\n\[data-druh\]\s*\{([^}]*)\}/.exec(tokeny)[1]);
  const farbyDruhov = (v, premenneRezimu) => v.map(([druh, d]) => { const p = { ...zaklad, ...premenneRezimu, ...d }; return [druh, Object.fromEntries(Object.entries(zaklad).filter(([, x]) => /^oklch\(/.test(x)).map(([k, x]) => [k, farba(x, p)]))]; });
  const rezim = (premenneRezimu) => ({
    temy: temy.map(([tema, cisla]) => {
      const p = { ...cisla, ...premenneRezimu, ...plochy[tema] }, farby = {};
      for (const [k, x] of Object.entries(p)) if (/^oklch\(/.test(x)) farby[k] = farba(x, p);
      for (const [k, x] of Object.entries(odvodene)) farby[k] = farba(x, { ...p, ...farby });
      return [tema, farby];
    }),
    druhy: farbyDruhov(druhy, premenneRezimu),
    druhyTem: Object.fromEntries(Object.entries(druhyTem).map(([tema, v]) => [tema, farbyDruhov(v, premenneRezimu)])),
  });
  return { cisla: temy, plochy, den: rezim(svetly), noc: rezim({ ...svetly, ...tmavy }) };
}

/** Hotové farby pre každú tému a režim, pre prehliadače bez oklch(). */
export function nahradneFarby(tokeny) {
  const { cisla: temy, plochy, den, noc } = vyrataneFarby(tokeny);
  const zapis = (farby, tema) => Object.entries(farby).map(([k, x]) => `${k}: ${x}${plochy[tema]?.[k] ? ' !important' : ''};`).join(' ');
  const rezim = ({ temy: t, druhy, druhyTem }, selektory) => [
    ...t.map(([tema, farby]) => `${selektory(tema === 'vecernica' ? ':not([data-tema])' : null).concat(selektory(`[data-tema='${tema}']`)).filter((s) => !(tema !== 'vecernica' && s.includes(':not([data-tema])'))).join(', ')} { ${zapis(farby, tema)} }`),
    ...druhy.map(([druh, farby]) => `${selektory('').map((s) => `${s} [data-druh='${druh}']`).join(', ')} { ${zapis(farby)} }`),
    ...Object.entries(druhyTem).flatMap(([tema, v]) => v.map(([druh, farby]) => `${selektory(`[data-tema='${tema}']`).map((s) => `${s} [data-druh='${druh}']`).join(', ')} { ${zapis(farby)} }`)),
  ].join('\n');
  const s = (tvary) => (t) => (t === null ? [] : tvary.map((x) => x.replace(':root', `:root${t}`)));
  const vzorky = temy.map(([tema, c]) => `.prep[data-tema='${tema}'] i { background: linear-gradient(90deg, rgb(${oklchNaRgb(0.35, Number(c['--c']) * 4, Number(c['--h'])).join(', ')}) 50%, rgb(${oklchNaRgb(0.62, Number(c['--ca']), Number(c['--ha'])).join(', ')}) 50%); }`).join('\n');
  return `@supports not (color: oklch(0% 0 0)) {
${rezim(den, s([':root']))}
@media (prefers-color-scheme: dark) {
${rezim(noc, s([":root:not([data-svetlo='den']):not([data-theme='light'])"]))}
}
${rezim(noc, s([":root[data-svetlo='noc']", ":root[data-theme='dark']:not([data-svetlo='den'])"]))}
${vzorky}
}`;
}

/* ---------- zápisy, ktoré starší prehliadač nepozná ---------- */
const rozdel = (t) => { const v = []; let h = 0, k = ''; for (const z of `${t} `) { if (z === '(') h++; if (z === ')') h--; if (/\s/.test(z) && !h) { if (k) v.push(k); k = ''; } else k += z; } return v; };
const HRANY = { inline: ['left', 'right'], block: ['top', 'bottom'] };
/** min(), max() a clamp() pred Chromium 79: jednoduchá náhrada pred pôvodným zápisom. */
function bezMinMax(hodnota) {
  let v = hodnota;
  for (let i = 0; i < 6 && /\b(min|max|clamp)\(/.test(v.replace(/minmax\(/g, 'MM(')); i++) {
    v = v.replace(/\b(min|max|clamp)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g, (_, f, obsah) => {
      const a = []; let h = 0, k = ''; for (const z of `${obsah},`) { if (z === '(') h++; if (z === ')') h--; if (z === ',' && !h) { a.push(k.trim()); k = ''; } else k += z; }
      return f === 'clamp' ? a[2] : a.find((x) => /^[\d.]+px$/.test(x)) ?? a[0];
    });
  }
  return v;
}
export function preStarsie(styl) {
  const medzery = [];
  const v = styl.replace(/([^{}]*)\{([^{}]*)\}/g, (cele, selektor, telo) => {
    if (/@font-face/.test(selektor)) return cele;
    const nove = [];
    let gap = null, zalamuje = /flex-wrap\s*:\s*wrap/.test(telo);
    for (const d of telo.split(/;(?![^(]*\))/)) {
      const m = /^(\s*)([\w-]+)\s*:\s*([\s\S]+)$/.exec(d);
      if (!m) { if (d.trim()) nove.push(d); continue; }
      const [, odsek, vlastnost, hodnota] = m;
      const os = /^(padding|margin)-(inline|block)$/.exec(vlastnost);
      const hodnoty = os ? rozdel(hodnota.trim()) : null;
      const riadky = os ? HRANY[os[2]].map((h, i) => [`${os[1]}-${h}`, hodnoty[i] ?? hodnoty[0]]) : [[vlastnost, hodnota.trim()]];
      for (const [k, x] of riadky) {
        if (!k.startsWith('--') && /\b(min|max|clamp)\(/.test(x.replace(/minmax\(/g, 'MM('))) nove.push(`${odsek}${k}: ${bezMinMax(x)}`);
        nove.push(`${odsek}${k}: ${x}`);
      }
      if (vlastnost === 'gap') gap = rozdel(hodnota.trim());
    }
    if (gap && /display\s*:\s*(inline-)?flex/.test(telo) && !/@/.test(selektor)) {
      const s = selektor.replace(/\/\*[\s\S]*?\*\//g, '').trim().split(',').map((x) => `.bezMedzier ${x.trim()} > *`).join(', ');
      medzery.push(`${s} { margin-right: ${gap[1] ?? gap[0]};${zalamuje ? ` margin-bottom: ${gap[0]};` : ''} }`);
    }
    return `${selektor}{${nove.join(';')}${nove.length ? '; ' : ''}}`;
  });
  return `${v}\n/* Staršie prehliadače zle merajú šírku písmen v písme s premenlivou hrúbkou, preto dostanú písmo zariadenia. */\n@supports not (inset: 0) { body, .blok { font-family: 'Segoe UI', 'SamsungOne', 'LG Smart UI', 'Roboto', sans-serif; } }\n/* Chromium pred verziou 84 nepozná medzery vo flexboxe. */\n${medzery.join('\n')}\n`;
}

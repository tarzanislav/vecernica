// SPDX-License-Identifier: Apache-2.0

/** Jednopísmenové predložky a spojky sa viažu k ďalšiemu slovu, aby neostali na konci riadka. */
export function zviaz(t: string): string {
  return t.replace(/(^|[\s(„"·–])([aikosuvzAIKOSUVZ])\s+(?=\S)/g, '$1$2\u00a0').replace(/\u00a0([aikosuvz])\s+(?=\S)/g, '\u00a0$1\u00a0');
}

/** Do úzkeho políčka názov bez podtitulu za dvojbodkou; číslo dielu ostáva. */
export function bezPodtitulu(t: string): string {
  const i = t.indexOf(': ');
  return i < 4 || /^\d+$/.test(t.slice(0, i)) ? t : t.slice(0, i);
}

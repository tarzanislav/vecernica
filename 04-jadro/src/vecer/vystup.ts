// SPDX-License-Identifier: Apache-2.0
import type { Relacia } from '../../../03-data/schema/program.ts';

const dve = (n: number) => String(n).padStart(2, '0');
export const hhmm = (t: number) => { const d = new Date(t); return `${d.getHours()}:${dve(d.getMinutes())}`; };

/** Text pozvánky na spoločný večer, na vloženie do správy. */
export function pozvanka(relacie: Relacia[], nazovStanice: (id: string) => string, nadpis = 'Televízny večer'): string {
  if (!relacie.length) return '';
  const den = new Date(relacie[0].od).toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' });
  return [`${nadpis}, ${den}:`, ...relacie.map((r) => `${hhmm(r.od)} ${r.nazov} (${nazovStanice(r.stanica)}, do ${hhmm(r.do)})`)].join('\n');
}

/** Kalendár vo formáte iCalendar (RFC 5545) s pripomienkou desať minút vopred. */
export function kalendar(relacie: Relacia[], nazovStanice: (id: string) => string, teraz: number): string {
  const utc = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const text = (s: string) => s.replace(/[\\;,]/g, (z) => '\\' + z).replace(/\r?\n/g, '\\n');
  const riadok = (s: string) => {
    let v = '', dlzka = 0;
    for (const z of s) {
      const b = z.codePointAt(0)! < 128 ? 1 : z.codePointAt(0)! < 2048 ? 2 : z.codePointAt(0)! < 65536 ? 3 : 4;
      if (dlzka + b > 74) { v += '\r\n '; dlzka = 1; }
      v += z; dlzka += b;
    }
    return v;
  };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vecernica//SK', ...relacie.flatMap((r) => [
    'BEGIN:VEVENT', `UID:${r.stanica}-${r.od}@vecernica`, `DTSTAMP:${utc(teraz)}`, `DTSTART:${utc(r.od)}`, `DTEND:${utc(r.do)}`,
    `SUMMARY:${text(r.nazov)}`, `LOCATION:${text(nazovStanice(r.stanica))}`, ...(r.opis ? [`DESCRIPTION:${text(r.opis)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', `DESCRIPTION:${text(r.nazov)}`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR', '']
    .map(riadok).join('\r\n');
}

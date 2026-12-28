// SPDX-License-Identifier: Apache-2.0
import type { Vaha } from '../../04-jadro/index.ts';

/** Od akej šírky políčka v Prehľade pribudne ďalší stupeň obsahu. Písmo sa nezmenšuje, ubúda obsah. */
export const HRANICE = [26, 52, 104, 156];
/** Pod akou šírkou sa susedné drobnosti spoja do jedného políčka, podľa váhy relácie. */
export const SPOJ: Record<Vaha, number> = { 0: 104, 1: 52, 2: 40, 3: 0 };

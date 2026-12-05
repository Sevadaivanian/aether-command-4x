import type { HexTile } from './types.ts';

export function hexKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function hexDistance(aq: number, ar: number, bq: number, br: number): number {
  const dq = aq - bq;
  const dr = ar - br;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

export const HEX_DIRS: readonly [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function getNeighbors(q: number, r: number, tiles: Record<string, HexTile>): HexTile[] {
  const out: HexTile[] = [];
  for (const [dq, dr] of HEX_DIRS) {
    const t = tiles[hexKey(q + dq, r + dr)];
    if (t) out.push(t);
  }
  return out;
}

/** Pointy-top axial to pixel coordinates */
export function axialToPixel(q: number, r: number, size: number): { x: number; y: number } {
  const x = size * Math.sqrt(3) * (q + r / 2);
  const y = size * (3 / 2) * r;
  return { x, y };
}

/** Pixel to nearest axial hex */
export function pixelToAxial(px: number, py: number, size: number): { q: number; r: number } {
  const q = ((Math.sqrt(3) / 3) * px - (1 / 3) * py) / size;
  const r = ((2 / 3) * py) / size;
  return axialRound(q, r);
}

function axialRound(qf: number, rf: number): { q: number; r: number } {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);

  const qDiff = Math.abs(q - qf);
  const rDiff = Math.abs(r - rf);
  const sDiff = Math.abs(s - sf);

  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }
  return { q, r };
}

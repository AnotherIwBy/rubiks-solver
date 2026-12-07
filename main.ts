// Rubik's Cube solver for make.fun's "Build the best Rubik's Cube solver" bounty.
//
// A two-phase (Kociemba) solver written from scratch, tuned for SHORT solutions:
// the score rewards brevity heavily, so instead of returning the first solution
// found, the search enumerates many phase-1 solutions (in increasing length),
// solves phase 2 optimally for each, tries the inverse cube as a second view,
// and keeps the shortest result. All limits are deterministic node budgets —
// no wall-clock or randomness anywhere — so two runs write identical bytes.
//
// Input:  <input>/<id>/cube.txt   54 facelets, Kociemba order U,R,F,D,L,B
// Output: <output>/<id>/solution.txt   whitespace-separated moves, HTM
// Dirs come from MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR, defaulting to
// /input and /output, exactly as the kit's starter does.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Cubie model. Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7).
// Edges: UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
// A move is face*3 + power, faces U R F D L B = 0..5, power 0/1/2 =
// quarter / half / counter-quarter turn (half-turn metric).
// ---------------------------------------------------------------------------

interface Cubie {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

const SOLVED_CP = [0, 1, 2, 3, 4, 5, 6, 7];
const SOLVED_EP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// The six clockwise quarter turns as cubie permutations/orientation deltas.
const BASIC: Cubie[] = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

function identityCubie(): Cubie {
  return { cp: SOLVED_CP.slice(), co: [0, 0, 0, 0, 0, 0, 0, 0], ep: SOLVED_EP.slice(), eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

/** Returns a * b: the cube a followed by the move/cube b (kit convention). */
function multiply(a: Cubie, b: Cubie): Cubie {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = a.cp[b.cp[i]];
    co[i] = (a.co[b.cp[i]] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = a.ep[b.ep[i]];
    eo[i] = (a.eo[b.ep[i]] + b.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}

/** MOVE_CUBE[m] for all 18 moves. */
const MOVE_CUBE: Cubie[] = [];
for (let f = 0; f < 6; f++) {
  let c = identityCubie();
  for (let p = 0; p < 3; p++) {
    c = multiply(c, BASIC[f]);
    MOVE_CUBE.push(c);
  }
}

function inverseCubie(c: Cubie): Cubie {
  const cpInv = new Array<number>(8);
  const epInv = new Array<number>(12);
  for (let i = 0; i < 8; i++) cpInv[c.cp[i]] = i;
  for (let i = 0; i < 12; i++) epInv[c.ep[i]] = i;
  const co = new Array<number>(8);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) co[i] = (3 - c.co[cpInv[i]]) % 3;
  for (let i = 0; i < 12; i++) eo[i] = c.eo[epInv[i]];
  return { cp: cpInv, co, ep: epInv, eo };
}

// ---------------------------------------------------------------------------
// Facelet string -> cubie cube (Kociemba facelet order, faces U R F D L B).
// ---------------------------------------------------------------------------

const FACES = 'URFDLB';
const fl = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fl('U', 9), fl('R', 1), fl('F', 3)], [fl('U', 7), fl('F', 1), fl('L', 3)],
  [fl('U', 1), fl('L', 1), fl('B', 3)], [fl('U', 3), fl('B', 1), fl('R', 3)],
  [fl('D', 3), fl('F', 9), fl('R', 7)], [fl('D', 1), fl('L', 9), fl('F', 7)],
  [fl('D', 7), fl('B', 9), fl('L', 7)], [fl('D', 9), fl('R', 9), fl('B', 7)],
];
const EDGE_FACELET = [
  [fl('U', 6), fl('R', 2)], [fl('U', 8), fl('F', 2)],
  [fl('U', 4), fl('L', 2)], [fl('U', 2), fl('B', 2)],
  [fl('D', 6), fl('R', 8)], [fl('D', 2), fl('F', 8)],
  [fl('D', 4), fl('L', 8)], [fl('D', 8), fl('B', 8)],
  [fl('F', 6), fl('R', 4)], [fl('F', 4), fl('L', 6)],
  [fl('B', 6), fl('L', 4)], [fl('B', 4), fl('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function fromFacelets(s: string): Cubie | null {
  if (s.length !== 54) return null;
  const cp = new Array<number>(8).fill(-1);
  const co = new Array<number>(8).fill(0);
  const ep = new Array<number>(12).fill(-1);
  const eo = new Array<number>(12).fill(0);
  for (let i = 0; i < 8; i++) {
    let ori = -1;
    for (let n = 0; n < 3; n++) {
      const ch = s[CORNER_FACELET[i][n]];
      if (ch === 'U' || ch === 'D') { ori = n; break; }
    }
    if (ori < 0) return null;
    const key =
      s[CORNER_FACELET[i][ori]] +
      s[CORNER_FACELET[i][(ori + 1) % 3]] +
      s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.indexOf(key);
    if (j < 0) return null;
    cp[i] = j;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let found = false;
    for (let j = 0; j < 12; j++) {
      if (EDGE_COLOR[j][0] === a && EDGE_COLOR[j][1] === b) { ep[i] = j; eo[i] = 0; found = true; break; }
      if (EDGE_COLOR[j][0] === b && EDGE_COLOR[j][1] === a) { ep[i] = j; eo[i] = 1; found = true; break; }
    }
    if (!found) return null;
  }
  return { cp, co, ep, eo };
}

// ---------------------------------------------------------------------------
// Coordinates.
// Phase 1: twist (0..2186), flip (0..2047), slice (0..494; 494 = slice home).
// Phase 2: cornerPerm (0..40319), udEdgePerm (0..40319), slicePerm (0..23).
// ---------------------------------------------------------------------------

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM: number[][] = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push([]);
  for (let k = 0; k <= 5; k++) {
    BINOM[n].push(k === 0 ? 1 : n < k ? 0 : (BINOM[n - 1][k - 1] + BINOM[n - 1][k]));
  }
}

function getTwist(co: number[]): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
function setTwist(t: number, co: number[]): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
function getFlip(eo: number[]): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + eo[i];
  return f;
}
function setFlip(f: number, eo: number[]): void {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f % 2; sum += eo[i]; f = (f / 2) | 0; }
  eo[11] = sum % 2;
}
function getSlice(ep: number[]): number {
  let s = 0;
  let k = 4;
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (ep[i] >= 8) { s += BINOM[i][k]; k--; }
  }
  return s;
}
function setSliceEp(s: number, ep: number[]): void {
  // Place slice edges (8..11, in order) at the positions the coordinate names;
  // fill the other positions with edges 0..7 in order. Only the positions of
  // the slice edges matter for the slice coordinate of any successor.
  const pos: number[] = [];
  let k = 4;
  let rest = s;
  for (let i = 11; i >= 0 && k > 0; i--) {
    if (rest >= BINOM[i][k]) { pos.push(i); rest -= BINOM[i][k]; k--; }
  }
  const isSlicePos = new Array<boolean>(12).fill(false);
  for (const p of pos) isSlicePos[p] = true;
  let sliceVal = 8;
  let otherVal = 0;
  for (let i = 0; i < 12; i++) ep[i] = isSlicePos[i] ? sliceVal++ : otherVal++;
}
function permRank(p: number[]): number {
  const n = p.length;
  let rank = 0;
  for (let i = 0; i < n - 1; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    rank += smaller * FACT[n - 1 - i];
  }
  return rank;
}
function permUnrank(rank: number, n: number, out: number[]): void {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  let r = rank;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = (r / f) | 0;
    r -= idx * f;
    out[i] = avail.splice(idx, 1)[0];
  }
}

// ---------------------------------------------------------------------------
// Move tables over coordinates, built once at startup.
// ---------------------------------------------------------------------------

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_PERM = 40320;
const SLICE_SOLVED = 494;

const twistMove = new Uint16Array(N_TWIST * 18);
const flipMove = new Uint16Array(N_FLIP * 18);
const sliceMove = new Uint16Array(N_SLICE * 18);
// Phase-2 moves, in a fixed order: U U2 U' D D2 D' R2 F2 L2 B2.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const cornerPermMove = new Uint16Array(N_PERM * 10);
const edgePermMove = new Uint16Array(N_PERM * 10);
const slicePermMove = new Uint8Array(24 * 10);

function buildMoveTables(): void {
  const tmp = identityCubie();
  const co = new Array<number>(8);
  const eo = new Array<number>(12);
  const ep = new Array<number>(12);
  const perm = new Array<number>(8);
  const perm4 = new Array<number>(4);

  for (let t = 0; t < N_TWIST; t++) {
    setTwist(t, co);
    tmp.co = co.slice(); tmp.cp = SOLVED_CP.slice(); tmp.ep = SOLVED_EP.slice(); tmp.eo = new Array(12).fill(0);
    for (let m = 0; m < 18; m++) {
      const r = multiply(tmp, MOVE_CUBE[m]);
      twistMove[t * 18 + m] = getTwist(r.co);
    }
  }
  for (let f = 0; f < N_FLIP; f++) {
    setFlip(f, eo);
    tmp.eo = eo.slice(); tmp.cp = SOLVED_CP.slice(); tmp.co = new Array(8).fill(0); tmp.ep = SOLVED_EP.slice();
    for (let m = 0; m < 18; m++) {
      const r = multiply(tmp, MOVE_CUBE[m]);
      flipMove[f * 18 + m] = getFlip(r.eo);
    }
  }
  for (let s = 0; s < N_SLICE; s++) {
    setSliceEp(s, ep);
    tmp.ep = ep.slice(); tmp.cp = SOLVED_CP.slice(); tmp.co = new Array(8).fill(0); tmp.eo = new Array(12).fill(0);
    for (let m = 0; m < 18; m++) {
      const r = multiply(tmp, MOVE_CUBE[m]);
      sliceMove[s * 18 + m] = getSlice(r.ep);
    }
  }
  for (let c = 0; c < N_PERM; c++) {
    permUnrank(c, 8, perm);
    tmp.cp = perm.slice(); tmp.co = new Array(8).fill(0); tmp.ep = SOLVED_EP.slice(); tmp.eo = new Array(12).fill(0);
    for (let mi = 0; mi < 10; mi++) {
      const r = multiply(tmp, MOVE_CUBE[P2_MOVES[mi]]);
      cornerPermMove[c * 10 + mi] = permRank(r.cp);
    }
  }
  for (let e = 0; e < N_PERM; e++) {
    permUnrank(e, 8, perm);
    const full = perm.concat([8, 9, 10, 11]);
    tmp.ep = full; tmp.cp = SOLVED_CP.slice(); tmp.co = new Array(8).fill(0); tmp.eo = new Array(12).fill(0);
    for (let mi = 0; mi < 10; mi++) {
      const r = multiply(tmp, MOVE_CUBE[P2_MOVES[mi]]);
      edgePermMove[e * 10 + mi] = permRank(r.ep.slice(0, 8));
    }
  }
  for (let s = 0; s < 24; s++) {
    permUnrank(s, 4, perm4);
    const full = [0, 1, 2, 3, 4, 5, 6, 7].concat(perm4.map((v) => v + 8));
    tmp.ep = full; tmp.cp = SOLVED_CP.slice(); tmp.co = new Array(8).fill(0); tmp.eo = new Array(12).fill(0);
    for (let mi = 0; mi < 10; mi++) {
      const r = multiply(tmp, MOVE_CUBE[P2_MOVES[mi]]);
      slicePermMove[s * 10 + mi] = permRank(r.ep.slice(8).map((v) => v - 8));
    }
  }
}

// ---------------------------------------------------------------------------
// Pruning tables: breadth-first distances in projected coordinate spaces.
// ---------------------------------------------------------------------------

function buildPrune(size: number, goal: number, step: (idx: number, m: number) => number, moveCount: number): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  dist[goal] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = goal;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur] + 1;
    for (let m = 0; m < moveCount; m++) {
      const nxt = step(cur, m);
      if (dist[nxt] === 255) {
        dist[nxt] = d;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

let pruneTwistFlip: Uint8Array;
let pruneSliceTwist: Uint8Array;
let pruneSliceFlip: Uint8Array;
let pruneSliceCorner: Uint8Array;
let pruneSliceEdge: Uint8Array;

function buildPruneTables(): void {
  // Orientation interaction: distance in the (twist, flip) projection. This
  // third phase-1 table prunes much harder than either slice table alone.
  pruneTwistFlip = buildPrune(N_TWIST * N_FLIP, 0, (idx, m) => {
    const tw = (idx / N_FLIP) | 0;
    const fl = idx % N_FLIP;
    return twistMove[tw * 18 + m] * N_FLIP + flipMove[fl * 18 + m];
  }, 18);
  pruneSliceTwist = buildPrune(N_SLICE * N_TWIST, SLICE_SOLVED * N_TWIST + 0, (idx, m) => {
    const sl = (idx / N_TWIST) | 0;
    const tw = idx % N_TWIST;
    return sliceMove[sl * 18 + m] * N_TWIST + twistMove[tw * 18 + m];
  }, 18);
  pruneSliceFlip = buildPrune(N_SLICE * N_FLIP, SLICE_SOLVED * N_FLIP + 0, (idx, m) => {
    const sl = (idx / N_FLIP) | 0;
    const fl = idx % N_FLIP;
    return sliceMove[sl * 18 + m] * N_FLIP + flipMove[fl * 18 + m];
  }, 18);
  pruneSliceCorner = buildPrune(N_PERM * 24, 0, (idx, mi) => {
    const cp = (idx / 24) | 0;
    const sp = idx % 24;
    return cornerPermMove[cp * 10 + mi] * 24 + slicePermMove[sp * 10 + mi];
  }, 10);
  pruneSliceEdge = buildPrune(N_PERM * 24, 0, (idx, mi) => {
    const ep = (idx / 24) | 0;
    const sp = idx % 24;
    return edgePermMove[ep * 10 + mi] * 24 + slicePermMove[sp * 10 + mi];
  }, 10);
}

// ---------------------------------------------------------------------------
// Search. Move-adjacency pruning shared by both phases: never the same face
// twice in a row, and of an opposite pair only the lower face may come first
// (opposite turns commute, so this loses no solution).
// ---------------------------------------------------------------------------

const OPP = [3, 4, 5, 0, 1, 2];
function allowedAfter(prevFace: number, face: number): boolean {
  if (prevFace < 0) return true;
  if (face === prevFace) return false;
  if (OPP[face] === prevFace && face < prevFace) return false;
  return true;
}

/** Merge adjacent same-face turns; the cube effect is unchanged. */
function simplify(seq: number[]): number[] {
  const stack: number[] = [];
  for (const m of seq) {
    const f = (m / 3) | 0;
    const q = (m % 3) + 1;
    if (stack.length > 0 && ((stack[stack.length - 1] / 3) | 0) === f) {
      const top = stack.pop() as number;
      const sum = (q + ((top % 3) + 1)) % 4;
      if (sum !== 0) stack.push(f * 3 + sum - 1);
    } else {
      stack.push(m);
    }
  }
  return stack;
}

const INV_POW = [2, 1, 0];
function invertSequence(seq: number[]): number[] {
  const out = new Array<number>(seq.length);
  for (let i = 0; i < seq.length; i++) {
    const m = seq[seq.length - 1 - i];
    out[i] = ((m / 3) | 0) * 3 + INV_POW[m % 3];
  }
  return out;
}

// Per-cube deterministic search state.
let nodes = 0;
let nodeBudget = 0;
let aborted = false;
let best: number[] | null = null;
let bestLen = 99;
let curMaxTotal = 22;
let curMergeSlack = 0;

const seq1: number[] = [];
const seq2: number[] = [];

/** Phase-2 IDA*: find a solution of exactly `depth` (iterating up outside). */
function dfs2(cp: number, ep: number, sp: number, depth: number, prevFace: number, level: number): boolean {
  if (aborted) return false;
  if (cp === 0 && ep === 0 && sp === 0) { seq2.length = level; return true; }
  if (depth === 0) return false;
  nodes++;
  if (nodes > nodeBudget) { aborted = true; return false; }
  const h = Math.max(pruneSliceCorner[cp * 24 + sp], pruneSliceEdge[ep * 24 + sp]);
  if (h > depth) return false;
  for (let mi = 0; mi < 10; mi++) {
    const m = P2_MOVES[mi];
    const f = (m / 3) | 0;
    if (!allowedAfter(prevFace, f)) continue;
    seq2[level] = m;
    if (dfs2(cornerPermMove[cp * 10 + mi], edgePermMove[ep * 10 + mi], slicePermMove[sp * 10 + mi], depth - 1, f, level + 1)) {
      return true;
    }
  }
  return false;
}

/** Solve phase 2 for the cube reached by seq1, improving on bestLen. */
function tryPhase2(cube: Cubie, len1: number): void {
  const head = seq1.slice(0, len1);
  let c = cube;
  for (const m of head) c = multiply(c, MOVE_CUBE[m]);
  const cp = permRank(c.cp);
  const ep = permRank(c.ep.slice(0, 8));
  const sp = permRank(c.ep.slice(8).map((v) => v - 8));
  const h2 = Math.max(pruneSliceCorner[cp * 24 + sp], pruneSliceEdge[ep * 24 + sp]);
  // Only totals that beat bestLen matter; the merge slack lets a phase 2 one
  // move longer still win when the boundary turns merge into one.
  const limit = Math.min(bestLen - len1 - 1 + curMergeSlack, curMaxTotal - len1);
  if (h2 > limit) return;
  for (let d = h2; d <= limit; d++) {
    seq2.length = 0;
    if (dfs2(cp, ep, sp, d, -1, 0)) {
      const candidate = simplify(head.concat(seq2.slice(0, seq2.length)));
      if (candidate.length < bestLen) {
        best = candidate;
        bestLen = candidate.length;
      }
      return;
    }
    if (aborted) return;
  }
}

/** Phase-1 DFS: enumerate phase-1 solutions of exactly len1 moves. */
function dfs1(cube: Cubie, tw: number, fl: number, sl: number, depth: number, prevFace: number, len1: number): void {
  if (aborted) return;
  if (depth === 0) {
    if (tw === 0 && fl === 0 && sl === SLICE_SOLVED) tryPhase2(cube, len1);
    return;
  }
  // A prefix already in G1 belongs to a shorter len1's enumeration; prune it.
  if (tw === 0 && fl === 0 && sl === SLICE_SOLVED) return;
  nodes++;
  if (nodes > nodeBudget) { aborted = true; return; }
  const h = Math.max(
    pruneSliceTwist[sl * N_TWIST + tw],
    pruneSliceFlip[sl * N_FLIP + fl],
    pruneTwistFlip[tw * N_FLIP + fl],
  );
  if (h > depth) return;
  const level = len1 - depth;
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (!allowedAfter(prevFace, f)) continue;
    seq1[level] = m;
    dfs1(cube, twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], depth - 1, f, len1);
    if (aborted) return;
  }
}

/**
 * Two-phase search on one orientation of the cube. With stopAtFirst, returns
 * as soon as any solution of at most maxTotal is found (the guarantee pass);
 * otherwise keeps improving best until the node budget runs out.
 */
function searchOrientation(cube: Cubie, maxTotal: number, stopAtFirst: boolean): void {
  curMaxTotal = maxTotal;
  curMergeSlack = stopAtFirst ? 0 : 1;
  const tw0 = getTwist(cube.co);
  const fl0 = getFlip(cube.eo);
  const sl0 = getSlice(cube.ep);
  const h0 = Math.max(
    pruneSliceTwist[sl0 * N_TWIST + tw0],
    pruneSliceFlip[sl0 * N_FLIP + fl0],
    pruneTwistFlip[tw0 * N_FLIP + fl0],
  );
  // Phase-1 lengths beyond h0 + LEN1_DELTA essentially never win: phase 2
  // would have to be implausibly short. Capping the range keeps every view's
  // enumeration close to exhaustive within its node budget.
  for (let len1 = h0; len1 < bestLen && len1 <= maxTotal && len1 <= h0 + LEN1_DELTA; len1++) {
    seq1.length = 0;
    dfs1(cube, tw0, fl0, sl0, len1, -1, len1);
    if (aborted) return;
    if (stopAtFirst && best !== null) return;
  }
}

/** Cubie cube -> its 54-letter facelet string (same net as fromFacelets). */
function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

// ---------------------------------------------------------------------------
// Whole-cube rotations, used to run the two-phase search on all three axes:
// the subgroup <U,D,R2,F2,L2,B2> has one conjugate per axis pair, and a
// different axis often yields a shorter split. A rotation is built from the
// 3D coordinates of the facelets (position + outward normal per facelet), so
// no hand-derived permutation tables are needed.
// ---------------------------------------------------------------------------

type Vec = [number, number, number];
const FACE_NORMAL: Vec[] = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

function faceletPos(face: number, r: number, c: number): Vec {
  switch (face) {
    case 0: return [c - 1, 1, r - 1]; // U: F at the bottom of its picture
    case 1: return [1, 1 - r, 1 - c]; // R: F to the left as seen from outside
    case 2: return [c - 1, 1 - r, 1]; // F
    case 3: return [c - 1, -1, 1 - r]; // D: F at the top of its picture
    case 4: return [-1, 1 - r, c - 1]; // L: F to the right as seen from outside
    default: return [1 - c, 1 - r, -1]; // B: R to the left as seen from outside
  }
}

function faceletIndexAt(p: Vec, n: Vec): number {
  const face = FACE_NORMAL.findIndex((v) => v[0] === n[0] && v[1] === n[1] && v[2] === n[2]);
  let r = 0;
  let c = 0;
  switch (face) {
    case 0: c = p[0] + 1; r = p[2] + 1; break;
    case 1: r = 1 - p[1]; c = 1 - p[2]; break;
    case 2: c = p[0] + 1; r = 1 - p[1]; break;
    case 3: c = p[0] + 1; r = 1 - p[2]; break;
    case 4: r = 1 - p[1]; c = p[2] + 1; break;
    default: c = 1 - p[0]; r = 1 - p[1]; break;
  }
  return face * 9 + r * 3 + c;
}

interface Rotation {
  srcFor: number[]; // rotated facelet t comes from original facelet srcFor[t]
  letterMap: number[]; // original face index -> face index after rotation
  faceBack: number[]; // spatial face in the rotated frame -> original face
}

function buildRotation(rot: (v: Vec) => Vec): Rotation {
  const letterMap = new Array<number>(6);
  for (let f = 0; f < 6; f++) {
    const n2 = rot(FACE_NORMAL[f]);
    letterMap[f] = FACE_NORMAL.findIndex((v) => v[0] === n2[0] && v[1] === n2[1] && v[2] === n2[2]);
  }
  const srcFor = new Array<number>(54);
  for (let i = 0; i < 54; i++) {
    const f = (i / 9) | 0;
    const r = ((i % 9) / 3) | 0;
    const c = i % 3;
    srcFor[faceletIndexAt(rot(faceletPos(f, r, c)), rot(FACE_NORMAL[f]))] = i;
  }
  const faceBack = new Array<number>(6);
  for (let f = 0; f < 6; f++) faceBack[letterMap[f]] = f;
  return { srcFor, letterMap, faceBack };
}

const ROT_X = buildRotation(([x, y, z]) => [x, -z, y]); // U/D axis -> F/B axis
const ROT_Z = buildRotation(([x, y, z]) => [-y, x, z]); // U/D axis -> L/R axis

function rotateFacelets(s: string, rot: Rotation): string {
  const out = new Array<string>(54);
  for (let t = 0; t < 54; t++) {
    out[t] = FACES[rot.letterMap[FACES.indexOf(s[rot.srcFor[t]])]];
  }
  return out.join('');
}

/** Map a solution found in a rotated frame back to the original frame. */
function unrotateSequence(seq: number[], rot: Rotation): number[] {
  return seq.map((m) => rot.faceBack[(m / 3) | 0] * 3 + (m % 3));
}

// How far past the phase-1 lower bound the search enumerates phase-1
// solutions. Measured on the practice set and generated sets: every winning
// solution found by the uncapped search had len1 <= h0 + 4.
const LEN1_DELTA = 4;

// Node budget per search view (one axis, one orientation). Deterministic:
// the search explores a fixed tree in a fixed order and stops at a fixed
// node count, so the output depends only on the cube, never on machine speed.
const VIEW_BUDGET = 3_000_000;

/** Run the improving search on one cube state; returns its best solution. */
function solveOneView(cube: Cubie, budget: number, capLen: number): number[] | null {
  best = null;
  bestLen = capLen;
  nodes = 0;
  nodeBudget = budget;
  aborted = false;
  searchOrientation(cube, 24, false);
  return best;
}

function solve(cube: Cubie): number[] {
  if (
    cube.cp.every((v, i) => v === i) && cube.co.every((v) => v === 0) &&
    cube.ep.every((v, i) => v === i) && cube.eo.every((v) => v === 0)
  ) {
    return [];
  }

  // Pass 1 (guarantee): first solution of at most 22 moves, plain view.
  best = null;
  bestLen = 99;
  nodes = 0;
  nodeBudget = 3_000_000;
  aborted = false;
  searchOrientation(cube, 22, true);
  let result: number[] | null = best;

  // Pass 2 (optimise): every axis (plain + two rotations), each in the plain
  // and the inverse view. Later views only need to beat the current best.
  const facelets = toFacelets(cube);
  const axes: { cube: Cubie; back: ((s: number[]) => number[]) | null }[] = [
    { cube, back: null },
  ];
  for (const rot of [ROT_X, ROT_Z]) {
    const rc = fromFacelets(rotateFacelets(facelets, rot));
    if (rc !== null) axes.push({ cube: rc, back: (s) => simplify(unrotateSequence(s, rot)) });
  }
  for (const axis of axes) {
    const cap = () => (result === null ? 99 : result.length);
    const plain = solveOneView(axis.cube, VIEW_BUDGET, cap());
    if (plain !== null) {
      const cand = axis.back === null ? plain : axis.back(plain);
      if (result === null || cand.length < result.length) result = cand;
    }
    if (result !== null && result.length <= 1) break;
    const inv = solveOneView(inverseCubie(axis.cube), VIEW_BUDGET, cap());
    if (inv !== null) {
      const solved = simplify(invertSequence(inv));
      const cand = axis.back === null ? solved : axis.back(solved);
      if (result === null || cand.length < result.length) result = cand;
    }
    if (result !== null && result.length <= 1) break;
  }
  return result ?? [];
}

// ---------------------------------------------------------------------------
// Driver.
// ---------------------------------------------------------------------------

const MOVE_NAME = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];

function main(): void {
  buildMoveTables();
  buildPruneTables();
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  for (const id of readdirSync(inputDir).sort()) {
    let answer = '';
    try {
      const facelets = readFileSync(join(inputDir, id, 'cube.txt'), 'utf8').trim();
      const cube = fromFacelets(facelets);
      if (cube !== null) {
        answer = solve(cube).map((m) => MOVE_NAME[m]).join(' ');
      }
    } catch {
      answer = '';
    }
    mkdirSync(join(outputDir, id), { recursive: true });
    writeFileSync(join(outputDir, id, 'solution.txt'), answer + '\n');
  }
}

main();

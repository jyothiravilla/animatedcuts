// Shared timeline for the chilli pepper cut video.
// Pure JS (no three.js) so the browser scene and the Node audio-event export use the same numbers.

// ------------------------------------------------------------------ chilli shape (rest space, centred)
// Long red pod along x: round shoulder at -x under a green calyx and stalk, tapering and curving to a point at +x.
// The same formulas are in COMMON at the top of scene.js (numbers interpolated from CH and SH).
export const SH = { L: 2.1, R: 0.6, EY: 1, K: 0.7 };
export const CH = { XS: -1.7, XT: 2.12, cal: [0.12, 0.41], stemA: [-1.76, 0.0], stemB: [-2.1, 0.2], stemR: [0.065, 0.05], kc: 0.06 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tOf = (x) => clamp((x - CH.XS) / (CH.XT - CH.XS), 0, 1);
export const prof = (x) => {
  const t = tOf(x), a = Math.min(t / 0.12, 1);
  return SH.R * Math.pow(1 - t, 0.8) * Math.sqrt(1 - (1 - a) * (1 - a));
};
export const cyOf = (x) => { const t = tOf(x); return 0.06 * Math.sin(t * Math.PI); };
export const czOf = (x) => { const t = tOf(x); return 0.55 * t * t * t - 0.12; };
export const lump = (x, y, z) => {
  const th = Math.atan2(z - czOf(x), y - cyOf(x));
  return 0.028 * (prof(x) / SH.R) * Math.sin(3 * th + x * 0.7) + 0.008 * Math.sin(x * 4.3 + th);
};
const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h); };
export function bodyD(x, y, z) {
  let d = Math.hypot(y - cyOf(x), z - czOf(x)) - prof(x);
  d = Math.max(d, CH.XS - x, x - CH.XT);
  return d - lump(x, y, z);
}
export function calyxD(x, y, z) {
  const cy = cyOf(CH.XS), cz = czOf(CH.XS);
  const th = Math.atan2(z - cz, y - cy);
  const rr = CH.cal[1] * (1 + 0.12 * Math.sin(5 * th));
  const qx = (x - CH.XS) / CH.cal[0], qr = Math.hypot(y - cy, z - cz) / rr;
  const e = (Math.hypot(qx, qr) - 1) * Math.min(CH.cal[0], rr);
  // stalk: capsule from the calyx outwards
  const [ax, ay] = CH.stemA, [bx, by] = CH.stemB;
  const px = x - ax, py = y - (ay + cy), pz = z - cz, vx = bx - ax, vy = by - ay;
  const h = clamp((px * vx + py * vy) / (vx * vx + vy * vy), 0, 1);
  const s = Math.hypot(px - vx * h, py - vy * h, pz) - (CH.stemR[0] + h * (CH.stemR[1] - CH.stemR[0]));
  return smin(e, s, 0.04);
}
// lower-bound signed distance (scaled by K), the same formula as potatoBase() in the shader
export function potatoSDF(x, y, z) {
  return smin(bodyD(x, y, z), calyxD(x, y, z), CH.kc) * SH.K;
}

// sampled extents of the real shape (so the potato sits exactly on the board)
function measure() {
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9, z0 = 9, z1 = -9, n = 0;
  const s = 0.02;
  for (let x = -2.2; x <= 2.2; x += s)
    for (let y = -1.1; y <= 1.1; y += s)
      for (let z = -1.3; z <= 1.3; z += s)
        if (potatoSDF(x, y, z) < 0) {
          n++;
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
  return { x0, x1, y0, y1, z0, z1, volume: n * s * s * s };
}
export const EXT = measure();
const M = 0.025; // margin for skin wrinkles
export const DOM = { x0: EXT.x0 - M, x1: EXT.x1 + M, y0: EXT.y0 - M, y1: EXT.y1 + M, z0: EXT.z0 - M, z1: EXT.z1 + M };
DOM.dx = DOM.x1 - DOM.x0; DOM.dy = DOM.y1 - DOM.y0; DOM.dz = DOM.z1 - DOM.z0;
export const Y0 = -EXT.y0; // world y of the rest-space origin (bottom touches the board at y=0)

// ------------------------------------------------------------------ variants
export const VARIANTS = {
  short: {
    duration: 26,
    rounds: [
      { cuts: 10, dur: 5.8, slump: 0.35 },
      { cuts: 100, dur: 6.0, slump: 0.8 },
      { cuts: 1000, dur: 6.2, slump: 1.0, dispCell: 0.05 },
      { cuts: 10000, dur: 8.0, slump: 1.1, dispCell: 0.036, finale: true, tail: 0.6 },
    ],
  },
  long: {
    duration: 65,
    rounds: [
      { cuts: 10, dur: 10.0, slump: 0.35 },
      { cuts: 25, dur: 10.4, slump: 0.5 },
      { cuts: 50, dur: 10.6, slump: 0.65 },
      { cuts: 100, dur: 10.8, slump: 0.8 },
      { cuts: 500, dur: 11.0, slump: 0.95, dispCell: 0.055 },
      { cuts: 1000, dur: 12.2, slump: 1.05, dispCell: 0.045, finale: true },
    ],
  },
};

export const T_IN = 0.7, T_HOLD = 0.24, CUT_TAIL = 1.75, EASE_P = 1.7, MAX_CHOPS = 36;

function splitCuts(N) {
  const k = N / (DOM.dx + DOM.dy + DOM.dz);
  const nx = Math.max(1, Math.round(k * DOM.dx));
  const ny = Math.max(1, Math.round(k * DOM.dy));
  const nz = Math.max(1, N - nx - ny);
  return [nx, ny, nz];
}

// pieces that really exist on a coarse grid (cells whose centre is inside the potato)
function countCells(NX, NY, NZ) {
  let n = 0;
  const cx = DOM.dx / NX, cy = DOM.dy / NY, cz = DOM.dz / NZ;
  for (let i = 0; i < NX; i++) for (let k = 0; k < NY; k++) for (let j = 0; j < NZ; j++)
    if (potatoSDF(DOM.x0 + (i + 0.5) * cx, DOM.y0 + (k + 0.5) * cy, DOM.z0 + (j + 0.5) * cz) < 0) n++;
  return n;
}

export function buildRounds(variant) {
  const V = VARIANTS[variant];
  let start = 0;
  return V.rounds.map((r, idx) => {
    const [nx, ny, nz] = splitCuts(r.cuts);
    let ndx = nx, ndy = ny, ndz = nz;
    if (r.dispCell) {
      ndx = Math.round(DOM.dx / r.dispCell) - 1;
      ndy = Math.round(DOM.dy / r.dispCell) - 1;
      ndz = Math.round(DOM.dz / r.dispCell) - 1;
    }
    const NX = ndx + 1, NY = ndy + 1, NZ = ndz + 1;
    const cx = DOM.dx / NX, cy = DOM.dy / NY, cz = DOM.dz / NZ;
    const ndTot = ndx + ndy + ndz;
    const m = Math.max(1, Math.ceil(ndTot / MAX_CHOPS));
    const Kx = Math.ceil(ndx / m), Kz = Math.ceil(ndz / m), Ky = Math.ceil(ndy / m);
    const K = Kx + Kz + Ky;
    const gx = Math.min(0.22 * cx, 0.75 / ndx);
    const gz = Math.min(0.2 * cz, 0.4 / ndz);
    const gy = Math.min(0.1 * cy, 0.12 / ndy);
    const cutEnd = r.dur - CUT_TAIL - (r.tail || 0);
    const W = cutEnd - T_IN - 2 * T_HOLD;
    // real cubes after this round, from the volume (cells of the real grid)
    const realCell = (DOM.dx / (nx + 1)) * (DOM.dy / (ny + 1)) * (DOM.dz / (nz + 1));
    const R = {
      idx, start, dur: r.dur, tail: r.tail || 0, cuts: r.cuts, slump: r.slump, finale: !!r.finale,
      n: [nx, ny, nz], nd: [ndx, ndy, ndz], NX, NY, NZ, cx, cy, cz, m, Kx, Kz, Ky, K, gx, gy, gz,
      cutEnd, W, cubes: r.dispCell ? EXT.volume / realCell : countCells(nx + 1, ny + 1, nz + 1), pitch: 1 + 0.1 * idx,
    };
    start += r.dur;
    return R;
  });
}

// chop progress q (in chops) at round-local time tl, with a short hold between X, Z and Y phases
export function qOfT(R, tl) {
  if (tl <= T_IN) return 0;
  let tt = tl - T_IN;
  const bounds = [R.Kx, R.Kx + R.Ky];
  const ub = bounds.map((b) => Math.pow(b / R.K, 1 / EASE_P) * R.W);
  // walk through segments
  let used = 0;
  for (let i = 0; i < 2; i++) {
    const seg = ub[i] - used;
    if (tt <= seg) return R.K * Math.pow(Math.min(1, (used + tt) / R.W), EASE_P);
    tt -= seg; used = ub[i];
    if (tt <= T_HOLD) return bounds[i];
    tt -= T_HOLD;
  }
  return R.K * Math.pow(Math.min(1, (used + tt) / R.W), EASE_P);
}
export function tOfQ(R, q) {
  // inverse of qOfT (q strictly inside a phase)
  const u = Math.pow(q / R.K, 1 / EASE_P) * R.W;
  const ub = [R.Kx, R.Kx + R.Ky].map((b) => Math.pow(b / R.K, 1 / EASE_P) * R.W);
  let holds = 0;
  for (const b of ub) if (u > b + 1e-9) holds += T_HOLD;
  return T_IN + u + holds;
}
export const CONTACT = 0.45, SEP = 0.6;

// cut order: X (slices), then Y (horizontal), then Z (front-to-back)
const axisOfChop = (R, n) => (n < R.Kx ? 0 : n < R.Kx + R.Ky ? 1 : 2);
function doneAfter(R, nc) {
  // display cuts done per axis [x,y,z] after nc chops
  const cx = Math.min(nc, R.Kx), cy = clamp(nc - R.Kx, 0, R.Ky), cz = clamp(nc - R.Kx - R.Ky, 0, R.Kz);
  return [Math.min(R.nd[0], cx * R.m), Math.min(R.nd[1], cy * R.m), Math.min(R.nd[2], cz * R.m)];
}

export function roundState(R, tl) {
  const q = qOfT(R, tl);
  const nc = clamp(Math.floor(q - CONTACT) + 1, 0, R.K);
  const done = doneAfter(R, nc);
  const old = doneAfter(R, Math.max(0, nc - 1));
  const lastAxis = nc > 0 ? axisOfChop(R, nc - 1) : -1;
  const e = nc > 0 ? clamp((q - (nc - 1 + CONTACT)) / SEP, 0, 1) : 0;
  const dq = (qOfT(R, tl + 0.02) - qOfT(R, tl - 0.02)) / 0.04;
  const ndTot = R.nd[0] + R.nd[1] + R.nd[2];
  const dispDone = done[0] + done[1] + done[2];
  const counter = Math.round((R.cuts * dispDone) / ndTot);
  return { q, nc, done, old, lastAxis, e, rate: dq, counter, allDone: nc >= R.K };
}

// displacement of a cell index along an axis (gap spreading as cuts happen)
export function dispX(R, S, i) { return axisDisp(R.gx, S.done[0], S.old[0], S.lastAxis === 0 ? S.e : 1, i); }
export function dispZ(R, S, j) { return axisDisp(R.gz, S.done[2], S.old[2], S.lastAxis === 2 ? S.e : 1, j); }
function axisDisp(g, done, old, e, i) {
  const cnt = Math.min(i, old) + e * clamp(i - old, 0, done - old);
  const tot = old + e * (done - old);
  return g * (cnt - tot / 2);
}
export function dispY(R, S, k) {
  const done = S.done[1], old = S.old[1], e = S.lastAxis === 1 ? S.e : 1;
  const a = R.NY - 1 - k;
  const cntOld = Math.max(0, old - a);
  const cntNew = Math.max(0, done - Math.max(a, old));
  return R.gy * (cntOld + e * cntNew);
}

// which round is active at global time t
export function roundAt(rounds, t) {
  for (const R of rounds) if (t < R.start + R.dur) return R;
  return rounds[rounds.length - 1];
}

// finale only: round-local time at which front-to-back column j is cut free (falls right after)
export const PROG_DELAY = 0.08;
export function colCutTime(R, j) {
  const c = R.Kx + R.Ky + Math.min(Math.floor(j / R.m), R.Kz - 1);
  return tOfQ(R, c + CONTACT) + PROG_DELAY;
}

export const DROP_LAND = 0.4;
export const collapseStart = (R) => R.dur - 1.6 - (R.tail || 0);

// sound events for the audio mix
export function buildEvents(variant) {
  const rounds = buildRounds(variant);
  const ev = [];
  for (const R of rounds) {
    ev.push({ t: R.start + DROP_LAND, type: "thud", gain: 0.9, pitch: 1 });
    ev.push({ t: R.start + DROP_LAND + 0.16, type: "thud", gain: 0.25, pitch: 1.15 });
    for (let n = 0; n < R.K; n++) {
      const tl = tOfQ(R, n + CONTACT);
      const rate = (qOfT(R, tl + 0.02) - qOfT(R, tl - 0.02)) / 0.04;
      const frac = n / Math.max(1, R.K - 1);
      ev.push({
        t: R.start + tl, type: "slice", round: R.idx, n,
        pitch: R.pitch * (1 + 0.12 * frac),
        gain: clamp(1.0 - 0.025 * Math.max(0, rate - 4), 0.45, 1.0),
        layers: R.m > 1 ? Math.min(3, R.m) : 1,
      });
    }
    if (R.finale) {
      // the pile collapses column by column as the front-to-back chops free it
      for (let c = 0; c < R.Kz; c++)
        ev.push({ t: R.start + colCutTime(R, c * R.m) + 0.1, type: "collapse", round: R.idx, fine: 1, gain: c === R.Kz - 1 ? 0.75 : 0.45 });
    } else {
      ev.push({ t: R.start + collapseStart(R) + 0.1, type: "collapse", round: R.idx, fine: R.cuts >= 500 ? 1 : R.cuts >= 100 ? 0.6 : 0, gain: 1 });
    }
  }
  return { rounds: rounds.map((R) => ({ idx: R.idx, start: R.start, dur: R.dur, cuts: R.cuts, K: R.K, m: R.m, nd: R.nd, n: R.n, cubes: R.cubes })), events: ev, volume: EXT.volume, ext: EXT };
}

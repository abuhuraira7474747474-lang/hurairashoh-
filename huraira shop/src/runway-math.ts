export interface FeelConfig {
  k: number;
  c: number;
  lag: number;
}

export const FEEL_BALANCED: FeelConfig = {
  k: 95,
  c: 2 * Math.sqrt(95),
  lag: 0.04,
};

export interface Pose {
  x: number;
  bottom: number;
  scale: number;
  opacity: number;
  blur: number;
  z: number;
}

export interface ClassicBodyState {
  x: number;
  g: number;
  v: number;
  goal: number;
  from: number;
  trip: boolean;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function wrap(i: number, n: number): number {
  return ((i % n) + n) % n;
}

export function bodyCount(n: number): number {
  return n * Math.ceil(8 / n);
}

export function shortestDelta(fromIndex: number, toIndex: number, n: number): number {
  let d = wrap(toIndex - fromIndex, n);
  if (d > n / 2) d -= n;
  return d;
}

export function ringRank(bodyIndex: number, activeTarget: number, N: number): number {
  const raw = wrap(bodyIndex - Math.round(activeTarget), N);
  return raw > N / 2 ? raw - N : raw;
}

export function classicRank(bodyIndex: number, activeTarget: number, N: number): number {
  return wrap(bodyIndex - Math.round(activeTarget), N);
}

export function stepSpring(
  cur: number,
  vel: number,
  target: number,
  k: number,
  c: number,
  dt: number,
  tol = 0.0005,
): { cur: number; vel: number; settled: boolean } {
  const steps = 3;
  const h = dt / steps;
  let x = cur;
  let v = vel;
  for (let s = 0; s < steps; s++) {
    const acc = -k * (x - target) - c * v;
    v += acc * h;
    x += v * h;
  }
  const settled = Math.abs(x - target) <= tol && Math.abs(v) <= tol;
  if (settled) {
    return { cur: target, vel: 0, settled: true };
  }
  return { cur: x, vel: v, settled: false };
}

export function computeRingPose(
  bodyIndex: number,
  cur: number,
  N: number,
  W: number,
  H: number,
  fs: number,
  still: boolean,
  isMobile: boolean,
  useBlur = true,
): Pose {
  const cx = 0.5 * W;
  const R = (isMobile ? 0.72 : 0.62) * W;
  const P = (isMobile ? 1.9 : 1.65) * W;
  const floor = H - 34;
  const horizon = 0.36 * H;
  const step = (Math.PI * 2) / N;

  let phi = ((bodyIndex - cur) * step) % (Math.PI * 2);
  if (phi <= -Math.PI) phi += Math.PI * 2;
  if (phi > Math.PI) phi -= Math.PI * 2;

  const zDepth = R * (1 - Math.cos(phi));
  const persp = P / (P + zDepth);
  const sl = Math.abs(phi) / step;
  const scale = persp * (1 + (fs - 1) * clamp(1 - sl, 0, 1));
  const x = cx + R * Math.sin(phi) * persp;
  const feet = horizon + (floor - horizon) * persp;
  const bottom = H - feet;
  const blur = useBlur
    ? sl <= 1
      ? 1.8 * sl
      : Math.min(1.8 + (sl - 1) * 2, 6.5)
    : 0;
  let opacity = clamp((Math.cos(phi) + 0.55) / 0.3, 0, 1);
  if (still && sl < 0.02) {
    opacity = 0;
  }
  const z = Math.round(scale * 1000);

  return { x, bottom, scale, opacity, blur, z };
}

export function computeClassicPose(
  state: ClassicBodyState,
  W: number,
  isMobile: boolean,
  still: boolean,
  useBlur = true,
): Pose {
  const ax = isMobile ? 0.3 : 0.4;
  const ay = isMobile ? 22 : 36;
  const sx = isMobile ? 0.32 : 0.125;
  const sy = isMobile ? 22 : 58;
  const sr = 0.76;
  const ex = isMobile ? 0.55 : 0.38;
  const d = isMobile ? 4 : 5;

  let k = state.x;
  let e = -1;

  if (state.trip) {
    const span = Math.abs(state.goal - state.from) || 1;
    const u = clamp(Math.abs(state.x - state.from) / span, 0, 1);
    if (state.goal > state.from) {
      if (u < 0.5) {
        e = 2 * u * 1.4;
      } else {
        k = state.goal + 2 * (1 - u);
      }
    } else {
      if (u < 0.5) {
        k = state.from + 2 * u;
      } else {
        e = 2 * (1 - u) * 1.4;
      }
    }
  } else if (k < 0) {
    e = Math.min(-k, 1.4);
  }

  if (e >= 0) {
    return {
      x: W * (ax - ex * e),
      bottom: ay - 22 * e,
      scale: 1 + 0.14 * e,
      opacity: Math.max(0, 1 - 1.05 * e),
      blur: useBlur ? 4 * Math.min(e, 1) : 0,
      z: 1100,
    };
  }

  let opacity =
    k <= d - 1 ? 1 - 0.13 * k : Math.max(0, (1 - 0.13 * (d - 1)) * (d - k));
  if (still && Math.abs(k) < 0.02) {
    opacity = 0;
  }
  const blur = useBlur ? Math.min(0.9 * k, 3.2) : 0;

  return {
    x: W * (ax + sx * k),
    bottom: ay + sy * k,
    scale: Math.pow(sr, k),
    opacity,
    blur,
    z: 1000 - Math.round(10 * k),
  };
}

export function stepClassicBody(
  state: ClassicBodyState,
  goal: number,
  N: number,
  dt: number,
  dragging: boolean,
  feel: FeelConfig = FEEL_BALANCED,
): boolean {
  if (Math.abs(goal - state.goal) > N / 2) {
    state.trip = true;
    state.from = state.x;
  }
  state.goal = goal;

  const tau = dragging
    ? 0.016
    : state.trip
      ? 0.1
      : 0.03 + feel.lag * Math.min(goal, 4);

  const alpha = 1 - Math.exp(-dt / tau);
  state.g += (goal - state.g) * alpha;

  const res = stepSpring(state.x, state.v, state.g, feel.k, feel.c, dt, 0.0006);
  state.x = res.cur;
  state.v = res.vel;

  if (state.trip && Math.abs(state.x - goal) < 0.02) {
    state.trip = false;
  }

  return res.settled && !state.trip && Math.abs(state.g - goal) <= 0.0006;
}

export function computeMeasure(
  mode: 'ring' | 'classic',
  isMobile: boolean,
  innerHeight: number,
  headerHeight: number,
  stageW: number,
  stageH: number,
  mheightVh = 109,
): {
  frameH: number;
  fs: number;
  modelH: number;
  hx: number;
  hy: number;
  unit: number;
  axPct: number;
} {
  const frameH = isMobile
    ? innerHeight * (clamp(mheightVh, 50, 120) / 100)
    : Math.max(380, innerHeight - headerHeight);
  const fs = mode === 'ring' ? 1.08 : 1;
  const modelH =
    mode === 'ring'
      ? Math.max(200, Math.round((stageH - 34 - 18) / 1.08))
      : Math.max(200, Math.round(stageH - (isMobile ? 24 : 36) - 18));
  const hx = mode === 'ring' ? 0.5 * stageW : isMobile ? 0.3 * stageW : 0.4 * stageW;
  const hy = mode === 'ring' ? 34 : isMobile ? 22 : 36;
  const unit =
    mode === 'ring'
      ? Math.max(isMobile ? 90 : 120, 0.3 * stageW)
      : Math.max(90, stageW * (isMobile ? 0.32 : 0.125) * 1.6);
  const axPct = stageW > 0 ? (hx / stageW) * 100 : 40;

  return { frameH, fs, modelH, hx, hy, unit, axPct };
}

export function computeFootOffset(alphaData: Uint8ClampedArray, w: number, h: number): number {
  let lastRow = -1;
  for (let y = h - 1; y >= 0; y--) {
    let found = false;
    for (let x = 0; x < w; x++) {
      if (alphaData[(y * w + x) * 4 + 3] > 40) {
        found = true;
        break;
      }
    }
    if (found) {
      lastRow = y;
      break;
    }
  }
  if (lastRow < 0) return 0;
  return clamp((h - 1 - lastRow) / h, 0, 0.4);
}

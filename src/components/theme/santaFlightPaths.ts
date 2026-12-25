export type SantaFlightPatternId =
  | 'diagonal-br-ul'
  | 'diagonal-ul-br'
  | 'zigzag-ltr'
  | 'zigzag-rtl'
  | 'bottom-to-top'
  | 'top-to-bottom'
  | 'curved-cross'
  | 'random-zigzag';

export const FLIGHT_PATTERN_IDS: readonly SantaFlightPatternId[] = [
  'diagonal-br-ul',
  'diagonal-ul-br',
  'zigzag-ltr',
  'zigzag-rtl',
  'bottom-to-top',
  'top-to-bottom',
  'curved-cross',
  'random-zigzag',
] as const;

export type ViewportEdge = 'left' | 'right' | 'top' | 'bottom' | 'bottom-right' | 'upper-left' | 'upper-right' | 'bottom-left';

export interface FlightPoint {
  x: number;
  y: number;
}

export interface FlightSample {
  x: number;
  y: number;
  angleDeg: number;
  flipX: boolean;
  scale: number;
  opacity: number;
  bobY: number;
}

export interface FlightTrajectory {
  patternId: SantaFlightPatternId;
  entryEdge: ViewportEdge;
  exitEdge: ViewportEdge;
  durationMs: number;
  baseScale: number;
  flipX: boolean;
  artWidth: number;
  artHeight: number;
  sample: (progress: number) => FlightSample;
}

export interface SantaArtworkSize {
  width: number;
  height: number;
}

/** Natural aspect ratio of SantaReindeerArtwork viewBox (640 x 210) */
export const SANTA_ARTWORK_ASPECT = 210 / 640;

/**
 * Computes responsive transparent artwork dimensions adapting from 320px phones up to 3840px 4K screens.
 */
export function getResponsiveSantaSize(viewportWidth: number, viewportHeight: number): SantaArtworkSize {
  const safeW = Math.max(280, viewportWidth || 1280);
  const safeH = Math.max(320, viewportHeight || 720);

  // Smooth clamp scaling between 148px (320px phone) and 420px (4K wallboard)
  const widthFromViewport = safeW * 0.21;
  const maxByHeight = safeH * 0.26 / SANTA_ARTWORK_ASPECT;
  const clamped = Math.min(Math.max(148, widthFromViewport), 420, maxByHeight);
  const width = Math.round(Math.max(132, clamped));
  const height = Math.round(width * SANTA_ARTWORK_ASPECT);

  return { width, height };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth cubic Hermite / Catmull-Rom interpolation across ordered control points */
function evaluatePolylineSmooth(points: FlightPoint[], t: number): FlightPoint {
  const n = points.length;
  if (n === 0) return { x: 0, y: 0 };
  if (n === 1) return points[0];

  const clampedT = clamp(t, 0, 1);
  const scaled = clampedT * (n - 1);
  const idx = Math.min(Math.floor(scaled), n - 2);
  const localT = scaled - idx;

  const p0 = points[Math.max(0, idx - 1)];
  const p1 = points[idx];
  const p2 = points[idx + 1];
  const p3 = points[Math.min(n - 1, idx + 2)];

  const tt = localT * localT;
  const ttt = tt * localT;

  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * localT +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * tt +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * ttt);
  const y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * localT +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * tt +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * ttt);

  return { x, y };
}

/** Cubic Bezier evaluation for graceful corner-to-corner curved arcs */
function evaluateCubicBezier(p0: FlightPoint, p1: FlightPoint, p2: FlightPoint, p3: FlightPoint, t: number): FlightPoint {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;

  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

/** Picks the next flight pattern while avoiding consecutive identical trajectories */
export function pickNextFlightPattern(
  lastPatternId: SantaFlightPatternId | null,
  rng: () => number = Math.random
): SantaFlightPatternId {
  const pool = lastPatternId
    ? FLIGHT_PATTERN_IDS.filter((id) => id !== lastPatternId)
    : [...FLIGHT_PATTERN_IDS];
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx];
}

/**
 * Generates a bounded, viewport-aware full-screen Santa & reindeer flight trajectory.
 * Always enters cleanly outside one viewport edge/corner and exits beyond the opposite edge/corner.
 */
export function buildFlightTrajectory(
  patternId: SantaFlightPatternId,
  viewportWidth: number,
  viewportHeight: number,
  options?: {
    rng?: () => number;
    targetOpacity?: number;
  }
): FlightTrajectory {
  const rng = options?.rng ?? Math.random;
  const targetOpacity = clamp(options?.targetOpacity ?? 0.92, 0.4, 1);

  const vw = Math.max(280, viewportWidth || 1280);
  const vh = Math.max(320, viewportHeight || 720);
  const { width: artWidth, height: artHeight } = getResponsiveSantaSize(vw, vh);

  const baseScale = Number((0.92 + rng() * 0.16).toFixed(3));
  const effW = artWidth * baseScale;
  const effH = artHeight * baseScale;
  const padX = effW * 0.7 + 44;
  const padY = effH * 0.9 + 56;

  // Bounded duration scaled gently with viewport diagonal so speed feels natural on phone & 4K TV
  const diagonal = Math.hypot(vw, vh);
  const baseDurationMs = clamp(10500 + (diagonal / 2200) * 4200, 10500, 16800);
  const durationMs = Math.round(baseDurationMs + (rng() - 0.5) * 1800);

  let entryEdge: ViewportEdge = 'left';
  let exitEdge: ViewportEdge = 'right';
  let evalPosition: (t: number) => FlightPoint;
  let defaultFlipX = false;

  const randBand = (minFrac: number, maxFrac: number) => lerp(minFrac, maxFrac, rng());

  switch (patternId) {
    // Pattern A: Bottom-right corner -> Upper-left corner diagonal
    case 'diagonal-br-ul': {
      entryEdge = 'bottom-right';
      exitEdge = 'upper-left';
      defaultFlipX = true;
      const startY = vh * randBand(0.76, 0.94);
      const endY = vh * randBand(0.06, 0.24);
      const pts: FlightPoint[] = [
        { x: vw + padX, y: startY + padY * 0.35 },
        { x: vw * 0.68, y: lerp(startY, endY, 0.32) - vh * 0.04 },
        { x: vw * 0.32, y: lerp(startY, endY, 0.68) + vh * 0.03 },
        { x: -padX, y: endY - padY * 0.35 },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }

    // Pattern B: Upper-left corner -> Bottom-right corner diagonal
    case 'diagonal-ul-br': {
      entryEdge = 'upper-left';
      exitEdge = 'bottom-right';
      defaultFlipX = false;
      const startY = vh * randBand(0.06, 0.24);
      const endY = vh * randBand(0.76, 0.94);
      const pts: FlightPoint[] = [
        { x: -padX, y: startY - padY * 0.35 },
        { x: vw * 0.34, y: lerp(startY, endY, 0.34) + vh * 0.04 },
        { x: vw * 0.68, y: lerp(startY, endY, 0.68) - vh * 0.03 },
        { x: vw + padX, y: endY + padY * 0.35 },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }

    // Pattern C: Left-to-right zigzag (upward then downward across full viewport)
    case 'zigzag-ltr': {
      entryEdge = 'left';
      exitEdge = 'right';
      defaultFlipX = false;
      const midY = vh * randBand(0.42, 0.58);
      const amp = vh * randBand(0.24, 0.34);
      const pts: FlightPoint[] = [
        { x: -padX, y: clamp(midY + amp * 0.35, vh * 0.14, vh * 0.86) },
        { x: vw * 0.22, y: clamp(midY - amp, vh * 0.10, vh * 0.45) },
        { x: vw * 0.50, y: clamp(midY + amp * 0.15, vh * 0.38, vh * 0.65) },
        { x: vw * 0.78, y: clamp(midY + amp, vh * 0.58, vh * 0.88) },
        { x: vw + padX, y: clamp(midY - amp * 0.45, vh * 0.16, vh * 0.82) },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }

    // Pattern D: Right-to-left zigzag (downward then upward across full viewport)
    case 'zigzag-rtl': {
      entryEdge = 'right';
      exitEdge = 'left';
      defaultFlipX = true;
      const midY = vh * randBand(0.42, 0.58);
      const amp = vh * randBand(0.24, 0.34);
      const pts: FlightPoint[] = [
        { x: vw + padX, y: clamp(midY - amp * 0.45, vh * 0.14, vh * 0.84) },
        { x: vw * 0.78, y: clamp(midY + amp, vh * 0.56, vh * 0.88) },
        { x: vw * 0.50, y: clamp(midY - amp * 0.2, vh * 0.30, vh * 0.62) },
        { x: vw * 0.22, y: clamp(midY - amp, vh * 0.10, vh * 0.44) },
        { x: -padX, y: clamp(midY + amp * 0.4, vh * 0.18, vh * 0.84) },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }

    // Pattern E: Bottom-to-top flight with gentle horizontal S-movement
    case 'bottom-to-top': {
      entryEdge = 'bottom';
      exitEdge = 'top';
      const goRight = rng() >= 0.5;
      defaultFlipX = !goRight;
      const center = vw * randBand(0.38, 0.62);
      const sway = Math.min(vw * 0.32, vw * randBand(0.18, 0.30));
      const pts: FlightPoint[] = [
        { x: center + (goRight ? -sway * 0.7 : sway * 0.7), y: vh + padY },
        { x: center + (goRight ? sway * 0.9 : -sway * 0.9), y: vh * 0.64 },
        { x: center + (goRight ? -sway * 0.6 : sway * 0.6), y: vh * 0.34 },
        { x: center + (goRight ? sway * 0.8 : -sway * 0.8), y: -padY },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }

    // Pattern F: Top-to-bottom flight with gentle horizontal S-movement
    case 'top-to-bottom': {
      entryEdge = 'top';
      exitEdge = 'bottom';
      const goRight = rng() >= 0.5;
      defaultFlipX = !goRight;
      const center = vw * randBand(0.38, 0.62);
      const sway = Math.min(vw * 0.32, vw * randBand(0.18, 0.30));
      const pts: FlightPoint[] = [
        { x: center + (goRight ? -sway * 0.7 : sway * 0.7), y: -padY },
        { x: center + (goRight ? sway * 0.85 : -sway * 0.85), y: vh * 0.34 },
        { x: center + (goRight ? -sway * 0.65 : sway * 0.65), y: vh * 0.68 },
        { x: center + (goRight ? sway * 0.75 : -sway * 0.75), y: vh + padY },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }

    // Pattern G: Cross-screen curved cubic Bezier flight from corner to opposite corner
    case 'curved-cross': {
      const fromBottomLeft = rng() >= 0.5;
      if (fromBottomLeft) {
        entryEdge = 'bottom-left';
        exitEdge = 'upper-right';
        defaultFlipX = false;
        const p0 = { x: -padX, y: vh * randBand(0.76, 0.94) };
        const p1 = { x: vw * 0.28, y: vh * randBand(0.08, 0.26) };
        const p2 = { x: vw * 0.72, y: vh * randBand(0.74, 0.92) };
        const p3 = { x: vw + padX, y: vh * randBand(0.08, 0.24) };
        evalPosition = (t) => evaluateCubicBezier(p0, p1, p2, p3, t);
      } else {
        entryEdge = 'upper-right';
        exitEdge = 'bottom-left';
        defaultFlipX = true;
        const p0 = { x: vw + padX, y: vh * randBand(0.08, 0.24) };
        const p1 = { x: vw * 0.72, y: vh * randBand(0.74, 0.92) };
        const p2 = { x: vw * 0.28, y: vh * randBand(0.08, 0.26) };
        const p3 = { x: -padX, y: vh * randBand(0.76, 0.94) };
        evalPosition = (t) => evaluateCubicBezier(p0, p1, p2, p3, t);
      }
      break;
    }

    // Pattern H: Randomized zigzag with alternating edges & smooth waves
    case 'random-zigzag':
    default: {
      const leftToRight = rng() >= 0.5;
      const startHigh = rng() >= 0.5;
      entryEdge = leftToRight ? 'left' : 'right';
      exitEdge = leftToRight ? 'right' : 'left';
      defaultFlipX = !leftToRight;

      const x0 = leftToRight ? -padX : vw + padX;
      const x1 = leftToRight ? vw * 0.20 : vw * 0.80;
      const x2 = leftToRight ? vw * 0.44 : vw * 0.56;
      const x3 = leftToRight ? vw * 0.68 : vw * 0.32;
      const x4 = leftToRight ? vw * 0.86 : vw * 0.14;
      const x5 = leftToRight ? vw + padX : -padX;

      const high = vh * randBand(0.12, 0.26);
      const low = vh * randBand(0.70, 0.86);
      const mid = vh * randBand(0.40, 0.58);

      const pts: FlightPoint[] = [
        { x: x0, y: startHigh ? high : low },
        { x: x1, y: startHigh ? low * 0.9 : high * 1.15 },
        { x: x2, y: startHigh ? high : low },
        { x: x3, y: startHigh ? low : high },
        { x: x4, y: mid },
        { x: x5, y: startHigh ? high * 1.1 : low * 0.9 },
      ];
      evalPosition = (t) => evaluatePolylineSmooth(pts, t);
      break;
    }
  }

  const sample = (rawT: number): FlightSample => {
    const t = clamp(rawT, 0, 1);
    const curr = evalPosition(t);
    const eps = 0.008;
    const prev = evalPosition(Math.max(0, t - eps));
    const next = evalPosition(Math.min(1, t + eps));
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;

    // Gentle vertical bobbing layered cleanly over the trajectory without jitter
    const bobY = Math.sin(t * Math.PI * 6) * clamp(vh * 0.012, 4, 11);

    // Orient composition along tangent while never turning upside-down.
    // Because `scaleX(-1) rotate(θ)` maps local nose (1, 0) to (-cos θ, sin θ),
    // the screen Y pitch sign is identical for both left-to-right and flipped flights.
    let angleDeg = 0;
    if (Math.hypot(dx, dy) > 0.001) {
      const pitchRad = Math.atan2(dy, Math.max(Math.abs(dx), 24));
      angleDeg = clamp((pitchRad * 180) / Math.PI, -34, 34);
    }

    // Smooth entry & exit opacity ramp (zero popping/flashing)
    let opacity = targetOpacity;
    if (t < 0.08) {
      opacity = targetOpacity * (t / 0.08);
    } else if (t > 0.92) {
      opacity = targetOpacity * ((1 - t) / 0.08);
    }

    return {
      x: curr.x,
      y: curr.y + bobY,
      angleDeg,
      flipX: defaultFlipX,
      scale: baseScale,
      opacity: clamp(opacity, 0, 1),
      bobY,
    };
  };

  return {
    patternId,
    entryEdge,
    exitEdge,
    durationMs,
    baseScale,
    flipX: defaultFlipX,
    artWidth,
    artHeight,
    sample,
  };
}

// Lightweight typed event bus so ThemeController's "Test Flyby" launches the real viewport overlay
type TestFlybyListener = (patternId?: SantaFlightPatternId) => void;
const testFlybyListeners = new Set<TestFlybyListener>();

export function subscribeSantaTestFlyby(listener: TestFlybyListener): () => void {
  testFlybyListeners.add(listener);
  return () => {
    testFlybyListeners.delete(listener);
  };
}

export function triggerSantaTestFlyby(patternId?: SantaFlightPatternId): boolean {
  if (testFlybyListeners.size === 0) return false;
  testFlybyListeners.forEach((listener) => {
    try {
      listener(patternId);
    } catch {
      // Defensive isolation so a subscriber error never breaks callers
    }
  });
  return true;
}

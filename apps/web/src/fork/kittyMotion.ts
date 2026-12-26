export interface Perch {
  left: number;
  right: number;
  y: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Move extends Point {
  pose: "WALK" | "RUN" | "JUMP" | "CLIMB";
  duration: number;
}

export function footing(perch: Perch, x: number, scale: number): Point {
  const inset = Math.min(26 * scale, (perch.right - perch.left) / 2);
  return { x: Math.max(perch.left + inset, Math.min(x, perch.right - inset)), y: perch.y };
}

export function walk(from: Point, to: Point, scale: number): Move {
  const distance = Math.abs(to.x - from.x) / scale;
  const run = distance > 120;
  return {
    ...to,
    pose: run ? "RUN" : "WALK",
    duration: Math.max(900, (distance / (run ? 120 : 50)) * 1000),
  };
}

const MIN_CLEARANCE = 16;

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(value, hi));
}

function clearRange(
  lo: number,
  hi: number,
  edge: number,
  side: 1 | -1,
  surfaceY: number,
  ignore: Perch[],
  ledges: Perch[],
  clearance: number,
  scale: number,
): { lo: number; hi: number } | null {
  let openLo = lo;
  let openHi = hi;
  for (const ledge of ledges) {
    if (ignore.includes(ledge) || surfaceY - ledge.y <= 8 * scale) continue;
    if (side < 0) {
      if (ledge.right < edge) openLo = Math.max(openLo, ledge.right + clearance);
      else if (ledge.left < edge) return null;
    } else {
      if (ledge.left > edge) openHi = Math.min(openHi, ledge.left - clearance);
      else if (ledge.right > edge) return null;
    }
  }
  return openLo <= openHi ? { lo: openLo, hi: openHi } : null;
}

export function trip(
  from: Point,
  current: Perch,
  target: Perch,
  scale: number,
  ledges: Perch[] = [],
): Move[] {
  const clearance = MIN_CLEARANCE * scale;
  const currentInset = Math.min(26 * scale, (current.right - current.left) / 2);
  const targetInset = Math.min(26 * scale, (target.right - target.left) / 2);
  const climb = current.y - target.y > 8 * scale;
  const candidates: Array<{
    launch: Point;
    jump: Point;
    climb?: Point;
    clear: boolean;
  }> = [];

  for (const direction of [1, -1] as const) {
    if (climb) {
      const edge = direction > 0 ? target.left : target.right;
      const side = direction > 0 ? -1 : 1;
      const lo =
        direction > 0
          ? current.left + currentInset
          : Math.max(current.left + currentInset, edge + clearance);
      const hi =
        direction > 0
          ? Math.min(current.right - currentInset, edge - clearance)
          : current.right - currentInset;
      if (lo > hi) continue;

      const open = clearRange(
        lo,
        hi,
        edge,
        side,
        current.y,
        [current, target],
        ledges,
        clearance,
        scale,
      );
      const ideal = edge - direction * 90 * scale;
      const launch = {
        x: open ? clamp(ideal, open.lo, open.hi) : clamp(ideal, lo, hi),
        y: current.y,
      };
      const jump = { x: edge, y: target.y + 16 * scale };
      // CLIMB animates the pull-up in place and finishes 13 sprite px past the corner.
      const landing = {
        x: edge + direction * Math.min(13 * scale, (target.right - target.left) / 2),
        y: target.y,
      };
      candidates.push({ launch, jump, climb: landing, clear: open !== null });
    } else {
      const overlap = direction > 0 ? target.left < current.right : target.right > current.left;
      const edge =
        direction > 0 ? Math.max(target.left, current.right) : Math.min(target.right, current.left);
      const lo =
        direction > 0
          ? Math.max(target.left + targetInset, current.right + clearance)
          : target.left + targetInset;
      const hi =
        direction > 0
          ? target.right - targetInset
          : Math.min(target.right - targetInset, current.left - clearance);
      if (lo > hi) continue;

      const open = clearRange(
        lo,
        hi,
        edge,
        direction,
        target.y,
        [current, target],
        ledges,
        clearance,
        scale,
      );
      const ideal = edge + direction * 54 * scale;
      const landing = {
        x: open ? clamp(ideal, open.lo, open.hi) : clamp(ideal, lo, hi),
        y: target.y,
      };
      const launch = overlap
        ? footing(current, direction > 0 ? current.right : current.left, scale)
        : footing(current, edge - direction * 90 * scale, scale);
      candidates.push({ launch, jump: landing, clear: open !== null });
    }
  }

  if (!candidates.length) return [];
  candidates.sort(
    (a, b) =>
      Number(b.clear) - Number(a.clear) ||
      Math.abs(a.launch.x - from.x) - Math.abs(b.launch.x - from.x),
  );
  const chosen = candidates[0]!;
  const moves: Move[] = [];
  if (Math.abs(chosen.launch.x - from.x) > 3 * scale) moves.push(walk(from, chosen.launch, scale));
  const distance =
    Math.hypot(chosen.launch.x - chosen.jump.x, chosen.launch.y - chosen.jump.y) / scale;
  moves.push({
    ...chosen.jump,
    pose: "JUMP",
    duration: 600 + (distance / 400) * 1000,
  });
  // CLIMB is one pull-up: the paws catch the lip, then the hind feet come over.
  if (chosen.climb) moves.push({ ...chosen.climb, pose: "CLIMB", duration: 1170 });
  return moves;
}

export function jumpPath(from: Point, to: Point, scale: number): Point[] {
  const clearance = Math.min(48 * scale, Math.min(from.y, to.y) - 32 * scale);
  const apex = Math.min(from.y, to.y) - Math.max(0, clearance);
  const lift = (Math.sqrt(from.y - apex) + Math.sqrt(to.y - apex)) ** 2;
  return Array.from({ length: 17 }, (_, index) => {
    const t = index / 16;
    return {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t - lift * t * (1 - t),
    };
  });
}

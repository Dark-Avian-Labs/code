export const NOTCHED_GAP = 4;
export const NOTCHED_STROKE = 1;
export const NOTCHED_WELL_INSET = 6;
export const NOTCHED_ICON_TOP_W = 54;
export const NOTCHED_SLOPE = 0.34;
export const NOTCHED_MAX_SLOPE_DX = 24;

export interface NotchedPoint {
  readonly x: number;
  readonly y: number;
}

export interface NotchedGeometry {
  readonly width: number;
  readonly height: number;
  readonly mainPath: string;
  readonly iconPath: string;
  readonly wellRect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly rx: number;
  };
  readonly footerInset: number;
  readonly iconBox: {
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
}

function fmt(value: number): string {
  return Number(value.toFixed(3)).toString();
}

export function buildRoundedPolygonPath(
  points: ReadonlyArray<NotchedPoint>,
  radii: ReadonlyArray<number>,
): string {
  const count = points.length;
  if (count < 3) return "";

  const segments: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const prev = points[(index - 1 + count) % count]!;
    const curr = points[index]!;
    const next = points[(index + 1) % count]!;

    const inX = curr.x - prev.x;
    const inY = curr.y - prev.y;
    const lenIn = Math.hypot(inX, inY);
    const outX = next.x - curr.x;
    const outY = next.y - curr.y;
    const lenOut = Math.hypot(outX, outY);

    if (lenIn < 1e-6 || lenOut < 1e-6) continue;

    const dInX = inX / lenIn;
    const dInY = inY / lenIn;
    const dOutX = outX / lenOut;
    const dOutY = outY / lenOut;

    const cross = dInX * dOutY - dInY * dOutX;
    const dot = dInX * dOutX + dInY * dOutY;
    const sweep = cross >= 0 ? 1 : 0;
    const denom = 1 + dot;
    const tanHalf = denom > 1e-6 ? Math.abs(cross) / denom : 0;
    const requestedRadius = radii[index] ?? 0;

    if (requestedRadius <= 0 || tanHalf <= 1e-6) {
      const command = segments.length === 0 ? "M" : "L";
      segments.push(`${command} ${fmt(curr.x)} ${fmt(curr.y)}`);
      continue;
    }

    const maxPullback = 0.48 * Math.min(lenIn, lenOut);
    const pullback = Math.min(requestedRadius * tanHalf, maxPullback);
    const effectiveRadius = pullback / tanHalf;

    const startX = curr.x - dInX * pullback;
    const startY = curr.y - dInY * pullback;
    const endX = curr.x + dOutX * pullback;
    const endY = curr.y + dOutY * pullback;

    segments.push(
      `${segments.length === 0 ? "M" : "L"} ${fmt(startX)} ${fmt(startY)}`,
      `A ${fmt(effectiveRadius)} ${fmt(effectiveRadius)} 0 0 ${sweep} ${fmt(endX)} ${fmt(endY)}`,
    );
  }

  segments.push("Z");
  return segments.join(" ");
}

export function computeNotchedGeometry(input: {
  readonly width: number;
  readonly height: number;
  readonly footerHeight: number;
}): NotchedGeometry | null {
  const { width, height, footerHeight } = input;
  if (width < 160 || height < 80 || footerHeight <= 0) return null;

  const x0 = NOTCHED_STROKE / 2;
  const y0 = NOTCHED_STROKE / 2;
  const x1 = width - NOTCHED_STROKE / 2;
  const y1 = height - NOTCHED_STROKE / 2;
  const gapCenter = NOTCHED_GAP + NOTCHED_STROKE;

  const minShelfY = NOTCHED_WELL_INSET * 2 + 20;
  const maxFooterH = Math.max(1, Math.floor(y1 - minShelfY - gapCenter + NOTCHED_STROKE));
  const footerH = Math.min(Math.round(footerHeight), maxFooterH);
  const iconH = Math.max(1, footerH - NOTCHED_STROKE);
  const yTop = y1 - iconH;
  const yShelf = yTop - gapCenter;

  const dx = Math.min(iconH * NOTCHED_SLOPE, NOTCHED_MAX_SLOPE_DX);
  const diagLen = Math.hypot(dx, iconH);

  const rIconTopRight = 12;
  const iconPoints: ReadonlyArray<NotchedPoint> = [
    { x: x0, y: yTop },
    { x: x0 + NOTCHED_ICON_TOP_W, y: yTop },
    { x: x0 + NOTCHED_ICON_TOP_W + dx, y: y1 },
    { x: x0, y: y1 },
  ];
  const iconRadii = [12, rIconTopRight, 8, 16];

  const q3X = x0 + NOTCHED_ICON_TOP_W + dx + gapCenter * (diagLen / iconH);
  const q4X = x0 + NOTCHED_ICON_TOP_W + gapCenter * ((diagLen - dx) / iconH);
  const mainPoints: ReadonlyArray<NotchedPoint> = [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: q3X, y: y1 },
    { x: q4X, y: yShelf },
    { x: x0, y: yShelf },
  ];
  const mainRadii = [16, 16, 16, 14, rIconTopRight + gapCenter, 12];

  const wellInsetCenter = NOTCHED_WELL_INSET + NOTCHED_STROKE / 2;
  const footerInset = Math.ceil(q3X + 14 * Math.tan(Math.atan2(iconH, dx) / 2) + 8);

  return {
    width,
    height,
    mainPath: buildRoundedPolygonPath(mainPoints, mainRadii),
    iconPath: buildRoundedPolygonPath(iconPoints, iconRadii),
    wellRect: {
      x: wellInsetCenter,
      y: wellInsetCenter,
      width: Math.max(0, width - wellInsetCenter * 2),
      height: Math.max(0, yShelf - wellInsetCenter - NOTCHED_WELL_INSET),
      rx: 11,
    },
    footerInset,
    iconBox: {
      top: yTop - NOTCHED_STROKE / 2,
      width: Math.ceil(NOTCHED_ICON_TOP_W + dx + NOTCHED_STROKE),
      height: footerH,
    },
  };
}

import { describe, expect, it } from "vite-plus/test";

import {
  buildRoundedPolygonPath,
  computeNotchedGeometry,
  NOTCHED_GAP,
  NOTCHED_ICON_TOP_W,
  NOTCHED_MAX_SLOPE_DX,
  NOTCHED_SLOPE,
  NOTCHED_STROKE,
  NOTCHED_WELL_INSET,
} from "./notched-surface.geometry";

function parseArcRadii(path: string): number[] {
  return [...path.matchAll(/A ([\d.]+) ([\d.]+)/g)].map((match) => Number(match[1]));
}

function parseCommands(path: string): Array<{ cmd: string; nums: number[] }> {
  return [...path.matchAll(/([MLA])([^MLAZ]+)/g)].map((match) => ({
    cmd: match[1]!,
    nums: match[2]!
      .trim()
      .split(/\s+/)
      .map((value) => Number(value)),
  }));
}

describe("notched-surface geometry", () => {
  it("returns null for tiny or zero dimensions", () => {
    expect(computeNotchedGeometry({ width: 0, height: 0, footerHeight: 0 })).toBeNull();
    expect(computeNotchedGeometry({ width: 159, height: 120, footerHeight: 54 })).toBeNull();
    expect(computeNotchedGeometry({ width: 320, height: 79, footerHeight: 54 })).toBeNull();
    expect(computeNotchedGeometry({ width: 320, height: 160, footerHeight: 0 })).toBeNull();
  });

  it("maintains an exact 4px horizontal and perpendicular diagonal gap with concentric shoulder radii", () => {
    for (const dims of [
      { width: 512, height: 180, footerHeight: 54 },
      { width: 220, height: 140, footerHeight: 52 },
      { width: 480, height: 420, footerHeight: 96 },
      { width: 640, height: 260, footerHeight: 56 },
    ]) {
      const geom = computeNotchedGeometry(dims);
      expect(geom).not.toBeNull();
      if (!geom) continue;

      const mainRadii = parseArcRadii(geom.mainPath);
      const iconRadii = parseArcRadii(geom.iconPath);
      expect(mainRadii).toHaveLength(6);
      expect(iconRadii).toHaveLength(4);
      // Concentric concave shoulder (Q4) equals icon top-right radius (P1) + gap + stroke.
      expect(mainRadii[4]! - iconRadii[1]!).toBeCloseTo(NOTCHED_GAP + NOTCHED_STROKE, 2);

      // Horizontal gap between outer edges of main shelf (Q4 arc end) and icon top (P0 arc end).
      const mainCmds = parseCommands(geom.mainPath);
      const iconCmds = parseCommands(geom.iconPath);
      const shelfY = mainCmds[9]!.nums[6]!;
      const iconTopY = iconCmds[1]!.nums[6]!;
      expect(iconTopY - shelfY - NOTCHED_STROKE).toBeCloseTo(NOTCHED_GAP, 2);

      // Perpendicular diagonal gap between icon right edge and main diagonal edge.
      const iconH = Math.min(dims.footerHeight, Math.floor(dims.height - 0.5 - 32 - 5 + 1)) - 1;
      const dx = Math.min(iconH * NOTCHED_SLOPE, NOTCHED_MAX_SLOPE_DX);
      const diagLen = Math.hypot(dx, iconH);
      const iconDiagEnd = iconCmds[4]!.nums;
      const mainDiagStart = mainCmds[7]!.nums;
      const p1 = { x: 0.5 + NOTCHED_ICON_TOP_W, y: dims.height - 0.5 - iconH };
      const p2 = { x: p1.x + dx, y: dims.height - 0.5 };
      const perpDistance = (pt: { x: number; y: number }) =>
        ((pt.x - p1.x) * iconH - (pt.y - p1.y) * dx) / diagLen;
      expect(perpDistance({ x: iconDiagEnd[0]!, y: iconDiagEnd[1]! })).toBeCloseTo(0, 2);
      expect(
        perpDistance({ x: mainDiagStart[5]!, y: mainDiagStart[6]! }) - NOTCHED_STROKE,
      ).toBeCloseTo(NOTCHED_GAP, 2);
      expect(geom.wellRect.width).toBeCloseTo(dims.width - (NOTCHED_WELL_INSET * 2 + 1), 2);
      expect(geom.wellRect.height).toBeGreaterThan(0);
      expect(geom.footerInset).toBeGreaterThan(p2.x);
      expect(geom.iconBox.height).toBeGreaterThan(0);
    }
  });

  it("handles degenerate polygon inputs cleanly", () => {
    expect(buildRoundedPolygonPath([], [])).toBe("");
    expect(
      buildRoundedPolygonPath(
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
        [2, 2],
      ),
    ).toBe("");
  });
});

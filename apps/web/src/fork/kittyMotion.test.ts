import { expect, it } from "vite-plus/test";
import { footing, jumpPath, trip } from "./kittyMotion";

it("runs to the edge, catches the higher lip and finishes inside the new perch", () => {
  const sidebar = { left: 0, right: 240, y: 650 };
  const composer = { left: 340, right: 1060, y: 300 };
  const [run, jump, climb] = trip({ x: 48, y: sidebar.y }, sidebar, composer, 2);
  expect(run).toMatchObject({ pose: "WALK", x: 160, y: sidebar.y });
  expect(jump).toMatchObject({ pose: "JUMP", x: composer.left });
  expect(climb).toMatchObject({ pose: "CLIMB", x: 366, y: composer.y });
  const back = trip(climb!, composer, sidebar, 2);
  expect(back.at(-1)).toMatchObject({ pose: "JUMP", y: sidebar.y });
  expect(back.at(-1)!.x).toBeLessThan(sidebar.right);
});

it("keeps a tall jump on screen and the feet on a resized ledge", () => {
  const start = { x: 900, y: 1000 };
  const end = footing({ left: 120, right: 220, y: 78 }, start.x, 2);
  const path = jumpPath(start, end, 2);
  expect(end).toEqual({ x: 170, y: 78 });
  expect(path[0]).toEqual(start);
  expect(path.at(-1)).toEqual(end);
  expect(Math.min(...path.map(({ y }) => y))).toBeGreaterThanOrEqual(64);
});

it("walks out to the closer side of the composer before climbing from the floor, clearing the sidebar", () => {
  const floor = { left: 0, right: 1280, y: 800 };
  const sidebar = { left: 0, right: 240, y: 650 };
  const composer = { left: 320, right: 1040, y: 700 };
  const ledges = [floor, sidebar, composer];

  const [leftWalk, leftJump, leftClimb] = trip(
    { x: 600, y: floor.y },
    floor,
    composer,
    1.5,
    ledges,
  );
  expect(leftWalk).toMatchObject({ pose: "RUN", y: floor.y });
  expect(leftWalk!.x).toBeGreaterThanOrEqual(sidebar.right + 16 * 1.5);
  expect(leftWalk!.x).toBeLessThanOrEqual(composer.left - 16 * 1.5);
  expect(leftJump).toMatchObject({ pose: "JUMP", x: composer.left });
  expect(leftClimb).toMatchObject({ pose: "CLIMB", x: composer.left + 13 * 1.5, y: composer.y });

  const [rightWalk, rightJump, rightClimb] = trip(
    { x: 900, y: floor.y },
    floor,
    composer,
    1.5,
    ledges,
  );
  expect(rightWalk).toMatchObject({ pose: "RUN", y: floor.y });
  expect(rightWalk!.x).toBeGreaterThanOrEqual(composer.right + 16 * 1.5);
  expect(rightJump).toMatchObject({ pose: "JUMP", x: composer.right });
  expect(rightClimb).toMatchObject({ pose: "CLIMB", x: composer.right - 13 * 1.5, y: composer.y });
});

it("leaves a flush left sidebar to the right and drops off edges onto the floor", () => {
  const floor = { left: 0, right: 1280, y: 800 };
  const sidebar = { left: 0, right: 240, y: 650 };
  const composer = { left: 320, right: 1040, y: 700 };
  const ledges = [floor, sidebar, composer];

  const [upWalk, upJump, upClimb] = trip({ x: 60, y: floor.y }, floor, sidebar, 1.5, ledges);
  expect(upWalk).toMatchObject({ pose: "RUN", y: floor.y });
  expect(upWalk!.x).toBeGreaterThanOrEqual(sidebar.right + 16 * 1.5);
  expect(upWalk!.x).toBeLessThanOrEqual(composer.left - 16 * 1.5);
  expect(upJump).toMatchObject({ pose: "JUMP", x: sidebar.right });
  expect(upClimb).toMatchObject({ pose: "CLIMB", x: sidebar.right - 13 * 1.5, y: sidebar.y });

  const [sideDropWalk, sideDropJump] = trip({ x: 60, y: sidebar.y }, sidebar, floor, 1.5, ledges);
  expect(sideDropWalk).toMatchObject({ pose: "WALK", y: sidebar.y });
  expect(sideDropJump).toMatchObject({ pose: "JUMP", y: floor.y });
  expect(sideDropJump!.x).toBeGreaterThanOrEqual(sidebar.right + 16 * 1.5);
  expect(sideDropJump!.x).toBeLessThanOrEqual(composer.left - 16 * 1.5);

  const [compDropWalk, compDropJump] = trip(
    { x: 960, y: composer.y },
    composer,
    floor,
    1.5,
    ledges,
  );
  expect(compDropWalk).toMatchObject({ pose: "WALK", y: composer.y });
  expect(compDropJump).toMatchObject({ pose: "JUMP", y: floor.y });
  expect(compDropJump!.x).toBeGreaterThanOrEqual(composer.right + 16 * 1.5);
});

it("returns no route when a full-width ledge blocks the floor", () => {
  const floor = { left: 0, right: 1280, y: 800 };
  const bar = { left: 0, right: 1280, y: 600 };
  expect(trip({ x: 600, y: floor.y }, floor, bar, 1.5, [floor, bar])).toEqual([]);
  expect(trip({ x: 600, y: bar.y }, bar, floor, 1.5, [floor, bar])).toEqual([]);
});

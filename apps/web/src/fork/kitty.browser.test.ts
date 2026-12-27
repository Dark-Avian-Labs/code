import { expect, it, vi } from "vite-plus/test";
import { fakeTimers } from "../../test/render";
import { startKitty } from "./kitty";

function createCat(stack: DisposableStack) {
  const cat = document.createElement("div");
  const frame = document.createElement("div");
  const strip = document.createElement("img");
  frame.append(strip);
  cat.append(frame);
  document.body.append(cat);
  stack.defer(() => cat.remove());
  return { cat, frame, strip };
}

function addLedge(
  stack: DisposableStack,
  attr: string,
  value: string,
  left: number,
  top: number,
  width: number,
) {
  const el = document.createElement("div");
  el.setAttribute(attr, value);
  el.style.position = "fixed";
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  el.style.width = `${width}px`;
  el.style.height = "40px";
  document.body.append(el);
  stack.defer(() => el.remove());
  return el;
}

it("keeps the cat still at the corner during climb and lands where the sprite ends", async () => {
  using stack = new DisposableStack();
  stack.use(fakeTimers());
  stack.use(vi.spyOn(Math, "random").mockReturnValue(0.4));
  addLedge(stack, "data-slot", "composer-shell", 20, 450, 200);
  addLedge(stack, "data-terminal-owner", "drawer", 300, 200, 300);
  const { cat, frame, strip } = createCat(stack);

  const pet = startKitty(cat, strip, 2, "roam", false);
  stack.defer(() => pet.dispose());

  vi.advanceTimersByTime(6000);
  await vi.waitFor(() => expect(["WALK", "RUN"]).toContain(cat.dataset.pose));
  cat.getAnimations()[0]!.finish();

  await vi.waitFor(() => expect(cat.dataset.pose).toBe("JUMP"));
  cat.getAnimations()[0]!.finish();

  await vi.waitFor(() => expect(cat.dataset.pose).toBe("CLIMB"));
  expect(cat.style.transform).toBe("translate(300px, 200px)");
  const climbAnim = cat.getAnimations()[0]!;
  const keyframes = (climbAnim.effect as KeyframeEffect).getKeyframes();
  expect(keyframes.length).toBeGreaterThanOrEqual(2);
  for (const kf of keyframes) {
    expect(kf.transform).toBe("translate(300px, 200px)");
  }
  expect(frame.style.transform).toBe("scale(-2, 2) translate(-40px, -34px)");

  climbAnim.finish();
  await vi.waitFor(() => expect(cat.dataset.pose).toBe("IDLE"));
  expect(cat.style.transform).toBe("translate(326px, 200px)");
});

it("loops sleep mode Zzz continuously without freezing and respects reduced motion", () => {
  using stack = new DisposableStack();
  const { cat, strip } = createCat(stack);
  const pet = startKitty(cat, strip, 1.5, "sleep", false);
  stack.defer(() => pet.dispose());

  expect(cat.dataset.pose).toBe("SLEEP");
  const anim = strip.getAnimations()[0]!;
  expect(anim.playState).toBe("running");
  expect(anim.effect!.getTiming().iterations).toBe(Infinity);
  expect(anim.effect!.getTiming().duration).toBe(1500);

  anim.pause();
  anim.currentTime = 5000;
  const at5000 = getComputedStyle(strip).transform;
  anim.currentTime = 5400;
  const at5400 = getComputedStyle(strip).transform;
  anim.currentTime = 20000;
  const at20000 = getComputedStyle(strip).transform;

  expect(at5000).not.toBe(at5400);
  expect(at20000).not.toBe("matrix(1, 0, 0, 1, -560, 0)");

  pet.dispose();
  const reduced = createCat(stack);
  const reducedPet = startKitty(reduced.cat, reduced.strip, 1.5, "sleep", true);
  stack.defer(() => reducedPet.dispose());
  expect(reduced.strip.getAnimations()).toHaveLength(0);
});

it("loops idle continuously in roam and stay modes and respects reduced motion", () => {
  using stack = new DisposableStack();
  stack.use(fakeTimers());
  const { cat, strip } = createCat(stack);
  const pet = startKitty(cat, strip, 1.5, "roam", false);
  stack.defer(() => pet.dispose());

  expect(cat.dataset.pose).toBe("IDLE");
  const anim = strip.getAnimations()[0]!;
  expect(anim.playState).toBe("running");
  expect(anim.effect!.getTiming().iterations).toBe(Infinity);
  expect(anim.effect!.getTiming().duration).toBe(880);

  anim.pause();
  anim.currentTime = 2500;
  const at2500 = getComputedStyle(strip).transform;
  anim.currentTime = 2700;
  const at2700 = getComputedStyle(strip).transform;
  anim.currentTime = 6000;
  const at6000 = getComputedStyle(strip).transform;

  expect(at2500).not.toBe(at2700);
  expect(at6000).not.toBe("matrix(1, 0, 0, 1, -560, 0)");

  pet.dispose();
  const stay = createCat(stack);
  const stayPet = startKitty(stay.cat, stay.strip, 1.5, "stay", false);
  stack.defer(() => stayPet.dispose());
  expect(stay.cat.dataset.pose).toBe("IDLE");
  const stayAnim = stay.strip.getAnimations()[0]!;
  expect(stayAnim.playState).toBe("running");
  expect(stayAnim.effect!.getTiming().iterations).toBe(Infinity);
  expect(stayAnim.effect!.getTiming().duration).toBe(880);

  stayPet.dispose();
  const reduced = createCat(stack);
  const reducedPet = startKitty(reduced.cat, reduced.strip, 1.5, "roam", true);
  stack.defer(() => reducedPet.dispose());
  expect(reduced.strip.getAnimations()).toHaveLength(0);
});

it("loops a random nap continuously until waking up", () => {
  using stack = new DisposableStack();
  stack.use(fakeTimers());
  stack.use(vi.spyOn(Math, "random").mockReturnValue(0.05));
  addLedge(stack, "data-slot", "composer-shell", 20, 450, 200);
  const { cat, strip } = createCat(stack);

  const pet = startKitty(cat, strip, 1.5, "roam", false);
  stack.defer(() => pet.dispose());

  vi.advanceTimersByTime(3250);
  expect(cat.dataset.pose).toBe("SLEEP");
  const sleepAnim = strip.getAnimations()[0]!;
  expect(sleepAnim.playState).toBe("running");
  expect(sleepAnim.effect!.getTiming().iterations).toBe(Infinity);
  expect(sleepAnim.effect!.getTiming().duration).toBe(1500);

  vi.advanceTimersByTime(12000);
  expect(cat.dataset.pose).toBe("WAKE");
  const wakeAnim = strip.getAnimations()[0]!;
  expect(wakeAnim.effect!.getTiming().iterations).toBe(1);
});

it("jumps down from a flush left sidebar onto the window bottom and climbs back from outside it", async () => {
  using stack = new DisposableStack();
  stack.use(fakeTimers());
  stack.use(vi.spyOn(Math, "random").mockReturnValue(0.4));
  const sidebarRight = 200;
  const sidebarTop = 450;
  const floorY = document.documentElement.clientHeight;
  addLedge(stack, "data-slot", "sidebar-footer", 0, sidebarTop, sidebarRight);
  const { cat, strip } = createCat(stack);

  const pet = startKitty(cat, strip, 1.5, "roam", false);
  stack.defer(() => pet.dispose());

  vi.advanceTimersByTime(5000);
  await vi.waitFor(() => expect(["WALK", "RUN", "JUMP"]).toContain(cat.dataset.pose));
  if (cat.dataset.pose !== "JUMP") {
    cat.getAnimations()[0]!.finish();
    await vi.waitFor(() => expect(cat.dataset.pose).toBe("JUMP"));
  }
  const downKeyframes = (cat.getAnimations()[0]!.effect as KeyframeEffect).getKeyframes();
  const downEnd = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(
    String(downKeyframes.at(-1)?.transform),
  );
  expect(Number(downEnd?.[1])).toBeGreaterThanOrEqual(sidebarRight + 16 * 1.5);
  expect(Number(downEnd?.[2])).toBe(floorY);
  cat.getAnimations()[0]!.finish();
  await vi.waitFor(() => expect(cat.dataset.pose).toBe("IDLE"));

  vi.advanceTimersByTime(5000);
  await vi.waitFor(() => expect(["WALK", "RUN", "JUMP"]).toContain(cat.dataset.pose));
  if (cat.dataset.pose !== "JUMP") {
    cat.getAnimations()[0]!.finish();
    await vi.waitFor(() => expect(cat.dataset.pose).toBe("JUMP"));
  }
  const upKeyframes = (cat.getAnimations()[0]!.effect as KeyframeEffect).getKeyframes();
  const upStart = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(String(upKeyframes[0]?.transform));
  expect(Number(upStart?.[1])).toBeGreaterThanOrEqual(sidebarRight + 16 * 1.5);
  expect(Number(upStart?.[2])).toBe(floorY);
  cat.getAnimations()[0]!.finish();

  await vi.waitFor(() => expect(cat.dataset.pose).toBe("CLIMB"));
  expect(cat.style.transform).toBe(`translate(${sidebarRight}px, ${sidebarTop}px)`);
  cat.getAnimations()[0]!.finish();
  await vi.waitFor(() => expect(cat.dataset.pose).toBe("IDLE"));
  const landed = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(cat.style.transform);
  expect(Number(landed?.[1])).toBeLessThan(sidebarRight);
  expect(Number(landed?.[2])).toBe(sidebarTop);
});

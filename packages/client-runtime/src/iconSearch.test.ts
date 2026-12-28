import { expect, it } from "vite-plus/test";

import { nearestIconColor, searchIconEmoji, searchIconNames } from "./iconSearch.ts";

it("keeps an exact icon name that sorts past the result limit", () => {
  const names = [...Array.from({ length: 70 }, (_, index) => `box-${index}-x`), "x"];

  const matches = searchIconNames(names, " X ");

  expect(matches?.[0]).toBe("x");
  expect(matches).toHaveLength(60);
  expect(new Set(matches).size).toBe(60);
});

it("respects a custom result limit", () => {
  const names = Array.from({ length: 10 }, (_, index) => `code-${index}`);

  expect(searchIconNames(names, "code", 10)).toHaveLength(10);
  expect(searchIconNames(names, "code", 3)).toHaveLength(3);
});

it("finds grid icons when the dimension separator is omitted", () => {
  const names = ["grid-2x-2", "grid-3x-3"];

  expect(searchIconNames(names, "3x3")).toEqual(["grid-3x-3"]);
  expect(searchIconNames(names, "grid 2x2")).toEqual(["grid-2x-2"]);
});

it("maps neutral and chromatic hex shades to the nearest named icon color", () => {
  expect(nearestIconColor("#808080")).toBe("gray");
  expect(nearestIconColor("#f0eeee")).toBe("gray");
  expect(nearestIconColor("#3b82f6")).toBe("blue");
  expect(nearestIconColor("#ef4444")).toBe("red");
});

it("searches curated emoji suggestions before emojibase entries without duplicates", () => {
  const entries = [
    { emoji: "🚀", version: 1, label: "rocket", tags: ["space", "launch"], order: 1 },
    { emoji: "🛸", version: 5, label: "flying saucer", tags: ["space", "ufo"], order: 2 },
  ];
  const suggestions = [{ value: "🚀", label: "Rocket" }];

  expect(searchIconEmoji(entries, "space", suggestions)).toEqual([
    { value: "🚀", label: "rocket" },
    { value: "🛸", label: "flying saucer" },
  ]);
  expect(searchIconEmoji(entries, "rocket", suggestions)).toEqual([
    { value: "🚀", label: "Rocket" },
  ]);
  expect(searchIconEmoji(entries, "", suggestions)).toEqual([
    { value: "🚀", label: "Rocket" },
    { value: "🛸", label: "flying saucer" },
  ]);
});

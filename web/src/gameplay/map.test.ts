// @vitest-environment node
import { expect, it } from "vitest";
import { closest, zoomCamera } from "./map";

it("picks the closest formation within the pointer radius", () => {
  const formation = { x: 4, y: 2 };
  expect(closest([{ x: 2, y: 2 }, formation], { x: 3.8, y: 2 }, 2)).toBe(formation);
  expect(closest([formation], { x: 9, y: 2 }, 2)).toBeUndefined();
});

it("keeps the world point under the pointer through zoom and clamping", () => {
  const cam = { x: 8, y: -3, zoom: 2 };
  const anchor = { x: 57, y: 40 }, center = { x: 54, y: 32 };
  const next = zoomCamera(cam, 3, anchor, center);
  expect(next.zoom).toBe(3.6);
  expect((anchor.x + next.x - center.x) * next.zoom).toBeCloseTo((anchor.x + cam.x - center.x) * cam.zoom);
  expect((anchor.y + next.y - center.y) * next.zoom).toBeCloseTo((anchor.y + cam.y - center.y) * cam.zoom);
});

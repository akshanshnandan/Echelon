// @vitest-environment node
import { expect, it } from "vitest";
import { cinematicTarget, FallenField, fallenLimit } from "./effects";
import type { Event, Frame } from "./field";
import { scoreSamples } from "./score";
import { makeSound, type Sound } from "./sounds";

const frame = { units: [{ x: 62, y: 38, side: "red", facing: 0 }] } as Frame;

it("places only fatal casualties and reconstructs them on backward and forward seeks", () => {
  const stream: Event[] = [
    { id: 0, tick: 1, type: "volley", target: 0, killed: 0, wounded: 12 },
    { id: 1, tick: 2, type: "route", unit: 0 },
    { id: 2, tick: 3, type: "cannon", target: 0, killed: 17, wounded: 2 },
  ];
  const frames = Array<Frame>(4).fill(frame);
  const field = new FallenField();
  const marks = field.update(stream, frames, 3);
  expect(marks).toHaveLength(3);
  expect(field.update(stream, frames, 2)).toEqual([]);
  expect(field.update(stream, frames, 3)).toEqual(marks);
  expect(new FallenField().update(stream, frames, 3)).toEqual(marks);
});

it("bounds persistent silhouettes and directs the camera toward a recorded break", () => {
  const events = Array.from({ length: 300 }, (_, id): Event => ({ id, tick: id, target: 0, killed: 25, type: "volley" }));
  expect(new FallenField().update(events, Array<Frame>(300).fill(frame), 299)).toHaveLength(fallenLimit);
  const wide = cinematicTarget(15, frame, []);
  const close = cinematicTarget(15, frame, [{ id: 1, tick: 10, type: "route", point: { x: 58, y: 51 } }]);
  expect(close.zoom).toBeGreaterThan(wide.zoom);
  expect(close.x).toBeGreaterThan(wide.x);
});

it("synthesizes bounded, distinct PCM for the score and battlefield cues", () => {
  const context = {
    sampleRate: 8000,
    createBuffer: (_: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
  } as unknown as AudioContext;
  const peak = (data: Float32Array) => data.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  for (const cue of ["cannon", "volley", "hoof", "charge", "march", "route"] as const satisfies readonly Sound[]) {
    const first = makeSound(context, cue, 0).getChannelData(0);
    expect(peak(first)).toBeGreaterThan(.025);
    expect(peak(first)).toBeLessThan(1);
    expect(first).not.toEqual(makeSound(context, cue, 1).getChannelData(0));
  }
  const music = scoreSamples(8000, 12);
  expect(music).toHaveLength(96_000);
  expect(peak(music)).toBeGreaterThan(.12);
  expect(peak(music)).toBeLessThan(1);
});

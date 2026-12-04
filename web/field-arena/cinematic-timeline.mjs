import { integrated } from "./cinematic-files.mjs";

export const duration = 23;
export const fps = 60;
export const shots = integrated ? [
  { start: 0, end: 3.1, first: 95, last: 113, camera: [75, 66, 2.62], endCamera: [77, 68, 2.52] },
  { start: 3.1, end: 7.2, first: 128, last: 153, camera: [74, 53, 1.80], endCamera: [76, 53, 1.91] },
  { start: 7.2, end: 12.2, first: 164, last: 190, camera: [74, 41, 2.81], endCamera: [79, 39, 3.02] },
  { start: 12.2, end: 17.4, first: 190, last: 218, camera: [83, 65, 2.83], endCamera: [86, 64, 2.96] },
  { start: 17.4, end: duration, first: 220, last: 249, camera: [79, 54, 1.93], endCamera: [77, 53, 1.75] },
] : [
  { start: 0, end: 3, first: 0, last: 70, camera: [76, 53, 1.16], endCamera: [76, 53, 1.24] },
  { start: 3, end: 7, first: 90, last: 185, camera: [79, 52, 1.76], endCamera: [86, 53, 1.92] },
  { start: 7, end: 13, first: 195, last: 320, camera: [87, 53, 2.42], endCamera: [91, 53, 2.58] },
  { start: 13, end: 19, first: 385, last: 525, camera: [86, 53, 1.57], endCamera: [83, 52, 1.75] },
  { start: 19, end: duration, first: 610, last: 699, camera: [80, 53, 1.72], endCamera: [77, 52, 1.64] },
];
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

export function moment(time) {
  const shot = shots.find(candidate => time >= candidate.start && time < candidate.end) ?? shots.at(-1);
  const progress = Math.max(0, Math.min(1, (time - shot.start) / (shot.end - shot.start)));
  const eased = smooth(progress);
  return { tick: mix(shot.first, shot.last, progress), x: mix(shot.camera[0], shot.endCamera[0], eased),
    y: mix(shot.camera[1], shot.endCamera[1], eased),
    zoom: mix(shot.camera[2], shot.endCamera[2], eased), shot: shots.indexOf(shot) };
}

export function eventTime(tick) {
  const shot = shots.find(candidate => tick >= candidate.first && tick < candidate.last);
  return shot ? mix(shot.start, shot.end, (tick - shot.first) / (shot.last - shot.first)) : null;
}

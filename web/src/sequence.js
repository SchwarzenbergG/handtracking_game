// One recorded gesture, shared with trainer/sequence.py.
// World landmarks sit on the wrist, so they cannot show the hand moving
// through the picture. Motion uses image landmarks. Shape still uses
// featureVector, which is the rotation-invariant hand shape.

import { FEATURE_NAMES, featureVector } from "./features.js";

export const MOTION_NAMES = [
  "duration",
  "wrist_path",
  "wrist_dx",
  "wrist_dy",
  "index_path",
  "index_dx",
  "index_dy",
];

export const SEQUENCE_NAMES = [
  ...MOTION_NAMES,
  ...FEATURE_NAMES.map((name) => `${name}_delta`),
  ...FEATURE_NAMES.map((name) => `${name}_mean`),
];

function pathLength(frames, index) {
  let total = 0;
  for (let step = 1; step < frames.length; step += 1) {
    const before = frames[step - 1].landmarks[index];
    const after = frames[step].landmarks[index];
    total += Math.hypot(after.x - before.x, after.y - before.y);
  }
  return total;
}

export function sequenceVector(frames) {
  const first = frames[0];
  const last = frames[frames.length - 1];
  const duration = Math.max(0, (last.t - first.t) / 1000);
  const start = featureVector(first);
  const end = featureVector(last);
  const totals = start.map(() => 0);
  for (const frame of frames) {
    featureVector(frame).forEach((value, index) => {
      totals[index] += value;
    });
  }
  const count = frames.length;
  return [
    duration,
    pathLength(frames, 0),
    last.landmarks[0].x - first.landmarks[0].x,
    last.landmarks[0].y - first.landmarks[0].y,
    pathLength(frames, 8),
    last.landmarks[8].x - first.landmarks[8].x,
    last.landmarks[8].y - first.landmarks[8].y,
    ...end.map((value, index) => value - start[index]),
    ...totals.map((value) => value / count),
  ];
}

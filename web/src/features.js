// Landmark features shared with trainer/features.py.
// Wrist at the origin, scaled by the wrist-to-middle-MCP length.
// Left hands mirror x after that scale, so one model covers both hands.
// The room view does not use this mirrored vector.

import { len, sub } from "./frames.js";

export const FEATURE_NAMES = [
  "thumb_ext", "thumb_curl",
  "index_ext", "index_curl",
  "middle_ext", "middle_curl",
  "ring_ext", "ring_curl",
  "pinky_ext", "pinky_curl",
];

// mcp, joint, adjacent point for the joint angle, tip for extension.
const FINGERS = [
  { mcp: 2, joint: 3, adj: 4, tip: 4 },
  { mcp: 5, joint: 6, adj: 7, tip: 8 },
  { mcp: 9, joint: 10, adj: 11, tip: 12 },
  { mcp: 13, joint: 14, adj: 15, tip: 16 },
  { mcp: 17, joint: 18, adj: 19, tip: 20 },
];

function angleAt(a, b, c) {
  const left = sub(a, b);
  const right = sub(c, b);
  const leftLen = len(left);
  const rightLen = len(right);
  if (leftLen < 1e-8 || rightLen < 1e-8) return 0;
  const cos = (left.x * right.x + left.y * right.y + left.z * right.z) / (leftLen * rightLen);
  return Math.acos(Math.max(-1, Math.min(1, cos)));
}

export function normalizeWorld(sample) {
  const world = sample.worldLandmarks;
  const wrist = world[0];
  const shifted = world.map((point) => sub(point, wrist));
  const palm = len(shifted[9]) || 1;
  const scaled = shifted.map((point) => ({
    x: point.x / palm,
    y: point.y / palm,
    z: point.z / palm,
  }));
  if (sample.handedness === "Left") {
    return scaled.map((point) => ({ x: -point.x, y: point.y, z: point.z }));
  }
  return scaled;
}

export function featureVector(sample) {
  const points = normalizeWorld(sample);
  const wrist = points[0];
  const values = [];
  for (const finger of FINGERS) {
    const mcp = points[finger.mcp];
    const tip = points[finger.tip];
    const mcpLen = len(sub(mcp, wrist));
    const extension = mcpLen < 1e-8 ? 0 : len(sub(tip, wrist)) / mcpLen;
    const curl = angleAt(points[finger.mcp], points[finger.joint], points[finger.adj]);
    values.push(extension, curl);
  }
  return values;
}

export function featureMap(sample) {
  const values = featureVector(sample);
  return Object.fromEntries(FEATURE_NAMES.map((name, index) => [name, values[index]]));
}

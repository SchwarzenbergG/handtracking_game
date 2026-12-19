// The only MediaPipe → room conversion.
//
// Image landmarks: x right, y down, origin at the top-left, both in [0, 1].
// They only place the wrist. The hand shape comes from world landmarks,
// meters with the origin at the hand center.
//
// Measured from a live upright hand: world +x is image right, world +y is
// up, and world +z points toward the camera. Fingers aimed at the far wall
// have negative world z. An earlier mapping negated y and z, so the hand
// was upside down and pointed at the viewer.
//
// Room: Three.js, y up. The camera sits on +z and looks toward −z, so a
// point nearer the camera has a larger z. World y and z already match that.

export const ROOM = {
  spanX: 2.4,
  spanY: 1.8,
  baseY: 1.25,
  handZ: 0.55,
  scale: 3.2,
  bounds: { minX: -2, maxX: 2, minY: 0, maxY: 3, minZ: -4, maxZ: 2 },
  target: { minX: -0.4, maxX: 0.4, minY: 1.1, maxY: 1.9, minZ: -3.95, maxZ: -3.65 },
};

export function imageWristToRoom(landmark) {
  return {
    x: (landmark.x - 0.5) * ROOM.spanX,
    y: ROOM.baseY + (0.5 - landmark.y) * ROOM.spanY,
    z: ROOM.handZ,
  };
}

export function worldOffsetToRoom(delta) {
  return {
    x: delta.x * ROOM.scale,
    y: delta.y * ROOM.scale,
    z: delta.z * ROOM.scale,
  };
}

export function placeHand(sample) {
  const anchor = imageWristToRoom(sample.landmarks[0]);
  const origin = sample.worldLandmarks[0];
  return sample.worldLandmarks.map((point) => {
    const offset = worldOffsetToRoom({
      x: point.x - origin.x,
      y: point.y - origin.y,
      z: point.z - origin.z,
    });
    return {
      x: anchor.x + offset.x,
      y: anchor.y + offset.y,
      z: anchor.z + offset.z,
    };
  });
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function mul(a, scale) {
  return { x: a.x * scale, y: a.y * scale, z: a.z * scale };
}

export function len(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function norm(a) {
  const length = len(a) || 1;
  return mul(a, 1 / length);
}

export function aimRay(points) {
  return {
    origin: points[8],
    direction: norm(sub(points[8], points[6])),
  };
}

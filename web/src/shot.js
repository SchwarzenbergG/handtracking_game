import { add, mul } from "./frames.js";

// Sag is in room units, applied as the strand travels. Hit tests use this
// same curve, so the drawn thread and the collision are one path.
export const SAG = 0.008;

export function curvePoint(origin, direction, distance) {
  return {
    x: origin.x + direction.x * distance,
    y: origin.y + direction.y * distance - SAG * distance * distance,
    z: origin.z + direction.z * distance,
  };
}

function contains(box, point) {
  return (
    point.x >= box.minX && point.x <= box.maxX &&
    point.y >= box.minY && point.y <= box.maxY &&
    point.z >= box.minZ && point.z <= box.maxZ
  );
}

export function traceCurve(origin, direction, room, target, maxDistance = 12, step = 0.02) {
  let previous = curvePoint(origin, direction, 0);
  for (let distance = step; distance <= maxDistance; distance += step) {
    const point = curvePoint(origin, direction, distance);
    if (contains(target, point)) {
      return { kind: "target", distance, point };
    }
    if (!contains(room, point)) {
      return { kind: "wall", distance, point: previous };
    }
    previous = point;
  }
  const end = curvePoint(origin, direction, maxDistance);
  return { kind: "none", distance: maxDistance, point: end };
}

export function travel(origin, direction, distance) {
  return add(origin, mul(direction, distance));
}

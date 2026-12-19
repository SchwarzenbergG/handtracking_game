// One orbit for the room camera. yaw 0 and pitch 0 put the camera on +z
// of the look target, which is behind the room looking toward −z.
// Positive yaw moves the camera to +x. Positive pitch raises it.

export const HOME_VIEW = {
  lookX: 0,
  lookY: 1.4,
  lookZ: -1.5,
  yaw: 0,
  pitch: Math.atan2(0.45, 5.8),
  radius: Math.hypot(0.45, 5.8),
};

export function orbitOffset(yaw, pitch, radius) {
  const flat = Math.cos(pitch);
  return {
    x: radius * Math.sin(yaw) * flat,
    y: radius * Math.sin(pitch),
    z: radius * Math.cos(yaw) * flat,
  };
}

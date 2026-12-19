// Hand-built landmark samples. World axes follow the laptop-webcam default
// in frames.js: +x image right, +y down, +z toward the camera.
// On a right hand facing the camera, the index sits at −x of the pinky.
// Fingers that point up have negative world y. Fingers aimed into the room
// have negative world z. The room view negates x; these numbers stay in
// the camera frame.

function point(x, y, z) {
  return { x, y, z };
}

function emptyWorld() {
  return Array.from({ length: 21 }, () => point(0, 0, 0));
}

function sample(handedness, world, wristImage) {
  const landmarks = world.map((joint) => point(wristImage.x, wristImage.y, joint.z));
  landmarks[0] = point(wristImage.x, wristImage.y, wristImage.z ?? 0);
  return { handedness, landmarks, worldLandmarks: world };
}

function put(world, index, x, y, z) {
  world[index] = point(x, y, z);
}

export function webPose(handedness = "Right") {
  const world = emptyWorld();
  put(world, 1, -0.02, -0.01, 0);
  put(world, 2, -0.045, -0.02, 0);
  put(world, 3, -0.07, -0.01, 0);
  put(world, 4, -0.09, 0.01, 0);
  put(world, 5, -0.03, -0.08, 0);
  put(world, 6, -0.032, -0.12, 0);
  put(world, 7, -0.034, -0.15, 0);
  put(world, 8, -0.036, -0.18, 0.02);
  put(world, 9, 0, -0.08, 0);
  put(world, 10, 0, -0.11, -0.02);
  put(world, 11, 0, -0.09, -0.05);
  put(world, 12, 0, -0.065, -0.035);
  put(world, 13, 0.018, -0.075, 0);
  put(world, 14, 0.018, -0.1, -0.02);
  put(world, 15, 0.018, -0.085, -0.045);
  put(world, 16, 0.018, -0.06, -0.03);
  put(world, 17, 0.032, -0.07, 0);
  put(world, 18, 0.034, -0.105, 0);
  put(world, 19, 0.036, -0.135, 0);
  put(world, 20, 0.038, -0.16, 0.02);
  const pose = sample(handedness, world, point(0.5, 0.62, 0));
  if (handedness === "Left") {
    pose.worldLandmarks = pose.worldLandmarks.map((joint) => point(-joint.x, joint.y, joint.z));
  }
  return pose;
}

function extendFinger(world, mcp, pip, dip, tip, x, y0, y1) {
  put(world, mcp, x, y0, 0);
  put(world, pip, x, y0 + (y1 - y0) * 0.4, 0);
  put(world, dip, x, y0 + (y1 - y0) * 0.7, 0);
  put(world, tip, x, y1, 0.01);
}

export function openPalm() {
  const world = emptyWorld();
  put(world, 1, -0.02, -0.02, 0);
  put(world, 2, -0.05, -0.03, 0);
  put(world, 3, -0.08, -0.02, 0);
  put(world, 4, -0.1, -0.04, 0);
  extendFinger(world, 5, 6, 7, 8, -0.03, -0.08, -0.18);
  extendFinger(world, 9, 10, 11, 12, 0, -0.085, -0.19);
  extendFinger(world, 13, 14, 15, 16, 0.02, -0.08, -0.175);
  extendFinger(world, 17, 18, 19, 20, 0.038, -0.07, -0.155);
  return sample("Right", world, point(0.5, 0.62, 0));
}

function curlFinger(world, mcp, pip, dip, tip, x) {
  put(world, mcp, x, -0.05, 0);
  put(world, pip, x, -0.07, -0.02);
  put(world, dip, x, -0.05, -0.045);
  put(world, tip, x, -0.03, -0.03);
}

export function fist() {
  const world = emptyWorld();
  put(world, 1, -0.015, -0.01, 0);
  put(world, 2, -0.03, -0.02, -0.01);
  put(world, 3, -0.02, -0.01, -0.03);
  put(world, 4, -0.01, 0.0, -0.025);
  curlFinger(world, 5, 6, 7, 8, -0.02);
  curlFinger(world, 9, 10, 11, 12, 0);
  curlFinger(world, 13, 14, 15, 16, 0.018);
  curlFinger(world, 17, 18, 19, 20, 0.032);
  return sample("Right", world, point(0.5, 0.62, 0));
}

// Index ray travels down −z from in front of the target. The pip is toward
// the camera and the tip is into the room, so placeHand aims at the target.
export function aimAtTarget() {
  const world = emptyWorld();
  put(world, 5, 0, -0.04, 0);
  put(world, 6, 0, -0.078125, 0.046875);
  put(world, 7, 0, -0.078125, 0);
  put(world, 8, 0, -0.078125, -0.046875);
  put(world, 9, 0, -0.05, 0);
  return sample("Right", world, point(0.5, 0.5, 0));
}

export function aimAtWall() {
  const world = emptyWorld();
  put(world, 5, -0.02, -0.04, 0);
  put(world, 6, -0.046875, -0.046875, 0);
  put(world, 7, 0.02, -0.046875, 0);
  put(world, 8, 0.0625, -0.046875, 0);
  put(world, 9, 0, -0.05, 0);
  return sample("Right", world, point(0.5, 0.5, 0));
}

export function allPoses() {
  return {
    web_pose: webPose("Right"),
    web_pose_left: webPose("Left"),
    open_palm: openPalm(),
    fist: fist(),
    aim_at_target: aimAtTarget(),
    aim_at_wall: aimAtWall(),
  };
}

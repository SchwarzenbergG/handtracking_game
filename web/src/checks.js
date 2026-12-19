import { ROOM, aimRay, placeHand } from "./frames.js";
import { featureVector } from "./features.js";
import { decideRule } from "./gestures.js";
import { allPoses } from "./poses.js";
import { traceCurve } from "./shot.js";

function close(a, b, epsilon = 1e-5) {
  return Math.abs(a - b) <= epsilon;
}

export function runChecks() {
  const failures = [];
  const poses = allPoses();
  const upright = placeHand(poses.web_pose);
  if (!(upright[9].y > upright[0].y)) {
    failures.push("middle MCP is not above the wrist");
  }
  if (!(upright[5].x < upright[17].x)) {
    failures.push("index MCP is not to the subject's right of the pinky");
  }
  if (!(upright[8].z > upright[5].z)) {
    failures.push("index tip is not nearer the camera than its MCP");
  }

  const probe = placeHand({
    handedness: "Right",
    landmarks: [{ x: 0.5, y: 0.5, z: 0 }],
    worldLandmarks: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0.1, z: -0.1 },
    ],
  });
  if (!(probe[1].y > probe[0].y)) failures.push("positive world y is not up");
  if (!(probe[1].z < probe[0].z)) failures.push("negative world z does not point into the room");

  const web = decideRule(poses.web_pose);
  const webLeft = decideRule(poses.web_pose_left);
  const open = decideRule(poses.open_palm);
  const closed = decideRule(poses.fist);
  if (web.name !== "web") failures.push("web pose was not recognized");
  if (webLeft.name !== "web") failures.push("mirrored left web pose was not recognized");
  if (open.name !== "none") failures.push("open palm fired the web rule");
  if (closed.name !== "none") failures.push("fist fired the web rule");

  const right = featureVector(poses.web_pose);
  const left = featureVector(poses.web_pose_left);
  for (let index = 0; index < right.length; index += 1) {
    if (!close(right[index], left[index])) {
      failures.push(`left/right feature ${index} differs`);
    }
  }

  const aimed = placeHand(poses.aim_at_target);
  const aimedRay = aimRay(aimed);
  const hit = traceCurve(aimedRay.origin, aimedRay.direction, ROOM.bounds, ROOM.target);
  if (hit.kind !== "target") failures.push(`aimed shot hit ${hit.kind}, not the target`);
  if (!(hit.distance > 0.2)) failures.push("aimed shot did not travel");

  const missed = placeHand(poses.aim_at_wall);
  const missedRay = aimRay(missed);
  const wall = traceCurve(missedRay.origin, missedRay.direction, ROOM.bounds, ROOM.target);
  if (wall.kind !== "wall") failures.push(`off-aim shot hit ${wall.kind}, not a wall`);
  if (!(wall.distance > 0.2)) failures.push("off-aim shot did not travel");

  return failures;
}

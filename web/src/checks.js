import { HOME_VIEW, orbitOffset } from "./camera.js";
import { ROOM, aimRay, handYNegated, placeHand } from "./frames.js";
import { FEATURE_NAMES, featureVector } from "./features.js";
import { decideRule } from "./gestures.js";
import { SEQUENCE_NAMES, sequenceVector } from "./sequence.js";
import { allPoses } from "./poses.js";
import { traceCurve } from "./shot.js";
import { collectShots, frameIndex, holdoutName, indexAtFraction, suggestName, timedRows } from "./playback.js";
import { createSmoother } from "./smooth.js";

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
  if (!(upright[5].x > upright[17].x)) {
    failures.push("index is not on the screen-right of the pinky");
  }
  if (!(upright[8].z > upright[5].z)) {
    failures.push("index tip is not nearer the camera than its MCP");
  }

  if (!handYNegated()) failures.push("laptop webcam default does not negate world y");
  const probe = placeHand({
    handedness: "Right",
    landmarks: [{ x: 0.5, y: 0.5, z: 0 }],
    worldLandmarks: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: -0.1, z: -0.1 },
    ],
  });
  if (!(probe[1].y > probe[0].y)) failures.push("negative world y is not up");
  if (!(probe[1].z < probe[0].z)) failures.push("negative world z does not point into the room");
  const imageRight = placeHand({
    handedness: "Right",
    landmarks: [{ x: 0.8, y: 0.5, z: 0 }],
    worldLandmarks: [
      { x: 0, y: 0, z: 0 },
      { x: 0.1, y: 0, z: 0 },
    ],
  });
  if (!(imageRight[0].x < 0)) failures.push("image right is not on the screen left");
  if (!(imageRight[1].x < imageRight[0].x)) failures.push("world +x is not on the screen left");

  const behind = orbitOffset(0, 0, 1);
  if (!(behind.z > 0.9 && Math.abs(behind.x) < 1e-6)) failures.push("zero yaw is not on +z");
  if (!(orbitOffset(0, 0.4, 1).y > 0)) failures.push("positive pitch does not raise the camera");
  if (!(orbitOffset(0.4, 0, 1).x > 0)) failures.push("positive yaw does not move the camera to +x");
  const home = orbitOffset(HOME_VIEW.yaw, HOME_VIEW.pitch, HOME_VIEW.radius);
  if (!(home.z > 4)) failures.push("home camera is not further back than the room front");

  const smoother = createSmoother(0.07);
  smoother.apply([{ x: 0, y: 0, z: 0 }], 0.016);
  const eased = smoother.apply([{ x: 1, y: 0, z: 0 }], 0.016);
  const alpha = 1 - Math.exp(-0.016 / 0.07);
  if (!close(eased[0].x, alpha)) failures.push("smoother step does not match the time constant");

  const flat = timedRows([{ t: 0 }, { t: 0 }]);
  if (!(flat[1].t === 33)) failures.push("untimed recording did not play at 30 fps");
  const timed = [{ t: 1000 }, { t: 1040 }, { t: 1080 }];
  if (frameIndex(timed, 0) !== 0) failures.push("replay started after the first frame");
  if (frameIndex(timed, 50) !== 1) failures.push("replay skipped a frame");
  if (frameIndex(timed, 80) !== 2) failures.push("replay did not reach the last frame");
  if (suggestName("web", []) !== "web_a.jsonl") failures.push("first recording name is wrong");
  if (suggestName("web", ["web_a.jsonl"]) !== "web_b.jsonl") failures.push("second recording name is wrong");
  if (holdoutName("web_a.jsonl", true) !== "web_a_b.jsonl") failures.push("hold-out name is wrong");
  if (holdoutName("web_a_b.jsonl", false) !== "web_a.jsonl") failures.push("training name is wrong");
  if (indexAtFraction(5, 0) !== 0) failures.push("timeline did not start at the first frame");
  if (indexAtFraction(5, 1) !== 4) failures.push("timeline did not reach the last frame");
  if (indexAtFraction(5, 0.5) !== 2) failures.push("timeline midpoint is wrong");
  const marks = collectShots([
    { seq: 1, t: 10, shot: 0 },
    { seq: 1, t: 20, shot: 1 },
    { seq: 1, t: 30, shot: 1 },
    { seq: 2, t: 40, shot: 1 },
  ]);
  if (marks.length !== 2 || marks[0].t !== 20 || marks[1].seq !== 2) {
    failures.push("shot marks were not one per gesture");
  }

  const web = decideRule(poses.web_pose);
  const webLeft = decideRule(poses.web_pose_left);
  const open = decideRule(poses.open_palm);
  const closed = decideRule(poses.fist);
  if (web.name !== "web") failures.push("web pose was not recognized");
  if (webLeft.name !== "web") failures.push("mirrored left web pose was not recognized");
  if (open.name !== "none") failures.push("open palm fired the web rule");
  if (closed.name !== "none") failures.push("fist fired the web rule");

  const start = poses.web_pose;
  const moved = {
    handedness: start.handedness,
    t: 500,
    worldLandmarks: start.worldLandmarks,
    landmarks: start.landmarks.map((point) => ({ x: point.x + 0.1, y: point.y, z: point.z })),
  };
  const motion = sequenceVector([{ ...start, t: 0 }, moved]);
  const still = sequenceVector([{ ...start, t: 0 }]);
  const shape = featureVector(start);
  if (!close(motion[SEQUENCE_NAMES.indexOf("duration")], 0.5)) {
    failures.push("gesture duration is not 0.5 s");
  }
  if (!close(motion[SEQUENCE_NAMES.indexOf("wrist_dx")], 0.1)) {
    failures.push("wrist did not move 0.1");
  }
  if (!close(motion[SEQUENCE_NAMES.indexOf("index_dx")], 0.1)) {
    failures.push("index tip did not move 0.1");
  }
  if (!close(motion[SEQUENCE_NAMES.indexOf("wrist_path")], 0.1)) {
    failures.push("wrist path is not 0.1");
  }
  if (!close(still[SEQUENCE_NAMES.indexOf("duration")], 0)) {
    failures.push("one frame has a duration");
  }
  if (!close(still[SEQUENCE_NAMES.indexOf("wrist_dx")], 0)) {
    failures.push("one frame has a wrist move");
  }
  if (!close(still[SEQUENCE_NAMES.indexOf("index_ext_delta")], 0)) {
    failures.push("one frame changed shape");
  }
  if (!close(still[SEQUENCE_NAMES.indexOf("index_ext_mean")], shape[FEATURE_NAMES.indexOf("index_ext")])) {
    failures.push("sequence mean dropped the hand shape");
  }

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

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { featureVector, FEATURE_NAMES } from "../src/features.js";
import { runChecks } from "../src/checks.js";
import { allPoses } from "../src/poses.js";
import { SEQUENCE_NAMES, sequenceVector } from "../src/sequence.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const fixtureDir = join(root, "fixtures");
mkdirSync(fixtureDir, { recursive: true });

const poses = allPoses();
writeFileSync(join(fixtureDir, "samples.json"), JSON.stringify(poses, null, 2));

const features = {};
for (const [name, sample] of Object.entries(poses)) {
  const values = featureVector(sample);
  features[name] = Object.fromEntries(FEATURE_NAMES.map((key, index) => [key, values[index]]));
}
writeFileSync(join(fixtureDir, "features.json"), JSON.stringify(features, null, 2));

const pose = poses.web_pose;
const sequenceFrames = [
  { ...pose, t: 0 },
  {
    handedness: pose.handedness,
    t: 500,
    worldLandmarks: pose.worldLandmarks,
    landmarks: pose.landmarks.map((point) => ({ x: point.x + 0.1, y: point.y, z: point.z })),
  },
];
writeFileSync(join(fixtureDir, "sequence.json"), JSON.stringify({
  names: SEQUENCE_NAMES,
  values: sequenceVector(sequenceFrames),
  frames: sequenceFrames,
}, null, 2));

const failures = runChecks();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("checks passed");
for (const name of ["web_pose", "open_palm", "fist"]) {
  console.log(name, JSON.stringify(features[name]));
}

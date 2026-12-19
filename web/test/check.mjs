import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { featureVector, FEATURE_NAMES } from "../src/features.js";
import { runChecks } from "../src/checks.js";
import { allPoses } from "../src/poses.js";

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

const failures = runChecks();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("checks passed");
for (const name of ["web_pose", "open_palm", "fist"]) {
  console.log(name, JSON.stringify(features[name]));
}

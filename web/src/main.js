import { createCapture } from "./capture.js";
import { runChecks } from "./checks.js";
import { aimRay, placeHand, ROOM, toggleHandY } from "./frames.js";
import { decide } from "./gestures.js";
import { allPoses } from "./poses.js";
import { createScene } from "./scene.js";
import { traceCurve } from "./shot.js";
import { createSmoother } from "./smooth.js";
import { createTracker, openCamera } from "./tracking.js";

const HOLD_FRAMES = 8;
const COOLDOWN_MS = 800;

const canvas = document.querySelector("#room");
const video = document.querySelector("#cam");
const overlay = document.querySelector("#overlay");
const status = document.querySelector("#status");
const scoreNode = document.querySelector("#score");
const gestureNode = document.querySelector("#gesture");
const deciderNode = document.querySelector("#decider");
const holdNode = document.querySelector("#hold");
const recordButton = document.querySelector("#record");
const downloadButton = document.querySelector("#download");
const labelSelect = document.querySelector("#label");
const checkNode = document.querySelector("#checks");

const view = createScene(canvas);
const hand = createSmoother(0.07);
const capture = createCapture();
const poses = allPoses();

let model = null;
let tracker = null;
let recording = false;
let hold = 0;
let score = 0;
let nextFireAt = 0;
let replay = null;
let lastTime = performance.now();

function setStatus(text) {
  status.textContent = text;
}

function showDecision(decision) {
  gestureNode.textContent = decision ? decision.name : "none";
  deciderNode.textContent = decision ? decision.decider : "rule";
  holdNode.textContent = `${Math.min(hold, HOLD_FRAMES)}/${HOLD_FRAMES}`;
}

function fireFrom(points) {
  const ray = aimRay(points);
  const hit = traceCurve(ray.origin, ray.direction, ROOM.bounds, ROOM.target);
  view.launch(ray.origin, ray.direction, hit);
}

function consider(sample, points) {
  const decision = decide(sample, model);
  if (decision.name === "web") hold += 1;
  else hold = 0;
  showDecision(decision);
  const now = performance.now();
  if (hold === HOLD_FRAMES && now >= nextFireAt) {
    fireFrom(points);
    nextFireAt = now + COOLDOWN_MS;
    hold = 0;
  }
  if (recording) capture.add(sample, labelSelect.value);
  recordButton.textContent = recording ? `Stop (${capture.count()})` : "Record";
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (replay) {
    hand.reset();
    view.updateHand(hand.apply(placeHand(replay), dt));
    replay = null;
  } else if (tracker) {
    const sample = tracker.detect();
    if (sample) {
      const points = hand.apply(placeHand(sample), dt);
      view.updateHand(points);
      consider(sample, points);
    } else {
      hand.reset();
      view.updateHand(null);
      hold = 0;
      showDecision(null);
    }
  }
  score += view.update(dt);
  scoreNode.textContent = String(score);
  requestAnimationFrame(frame);
}

function resizeOverlay() {
  overlay.width = video.videoWidth || 640;
  overlay.height = video.videoHeight || 480;
}

document.querySelector("#replay-hit").addEventListener("click", () => {
  replay = poses.aim_at_target;
  fireFrom(placeHand(replay));
});

document.querySelector("#replay-miss").addEventListener("click", () => {
  replay = poses.aim_at_wall;
  fireFrom(placeHand(replay));
});

recordButton.addEventListener("click", () => {
  recording = !recording;
  recordButton.textContent = recording ? `Stop (${capture.count()})` : "Record";
});

downloadButton.addEventListener("click", () => {
  capture.download();
});

window.addEventListener("resize", () => view.resize());

window.addEventListener("keydown", (event) => {
  const element = event.target;
  if (element && element.closest && element.closest("input, select, textarea, button, .guide")) return;
  if (event.code !== "KeyF") return;
  event.preventDefault();
  const negated = toggleHandY();
  hand.reset();
  setStatus(negated ? "Hand flip on, for the laptop webcam." : "Hand flip off.");
});

function publishChecks() {
  const failures = runChecks();
  checkNode.textContent = failures.length ? failures.join("; ") : "passed";
  checkNode.dataset.ok = failures.length ? "no" : "yes";
  return failures;
}

async function main() {
  publishChecks();
  const params = new URLSearchParams(location.search);
  if (params.has("shot")) {
    replay = poses.aim_at_target;
    fireFrom(placeHand(replay));
  }
  setStatus("Room ready. Requesting the camera...");
  requestAnimationFrame(frame);
  try {
    const response = await fetch("models/gesture.json");
    if (response.ok) model = await response.json();
  } catch {
    model = null;
  }
  deciderNode.textContent = model ? "classifier" : "rule";
  try {
    await openCamera(video);
    resizeOverlay();
    video.addEventListener("loadeddata", resizeOverlay);
    tracker = await createTracker(video, overlay);
    setStatus(`Camera on, landmarker ${tracker.delegate}. Decider ${model ? "classifier" : "rule"}.`);
  } catch (error) {
    setStatus(`Camera or model failed: ${error.message}. Run web/download_model.ps1 and open this page from web/start.bat.`);
  }
}

main();

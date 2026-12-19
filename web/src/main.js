import { createCapture } from "./capture.js";
import { runChecks } from "./checks.js";
import { aimRay, placeHand, ROOM, toggleHandY } from "./frames.js";
import { decide } from "./gestures.js";
import { mountLibrary } from "./library.js";
import { allPoses } from "./poses.js";
import { frameIndex, timedRows } from "./playback.js";
import { createScene } from "./scene.js";
import { traceCurve } from "./shot.js";
import { createSmoother } from "./smooth.js";
import { createTracker, openCamera } from "./tracking.js";
import { mountTraining } from "./training.js";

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
let clip = null;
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
  if (recording && !clip) capture.add(sample, labelSelect.value);
  recordButton.textContent = recording ? `Stop (${capture.count()})` : "Record";
  library.setUnsaved(capture.count());
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (clip) {
    const elapsed = now - clip.started;
    const index = frameIndex(clip.rows, elapsed);
    const sample = clip.rows[index];
    const points = hand.apply(placeHand(sample), dt);
    view.updateHand(points);
    consider(sample, points);
    library.setProgress(clip.name, index, clip.rows.length);
    const duration = clip.rows[clip.rows.length - 1].t - clip.rows[0].t;
    if (elapsed >= duration) {
      const finished = clip.name;
      clip = null;
      library.setPlaying(null);
      setStatus(`Replay finished: ${finished}.`);
    }
  } else if (replay) {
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

function stopClip() {
  if (!clip) return;
  clip = null;
  library.setPlaying(null);
}

function playClip(name, rows) {
  recording = false;
  recordButton.textContent = "Record";
  clip = { name, rows: timedRows(rows), started: performance.now() };
  hand.reset();
  library.setPlaying(name);
}

const library = mountLibrary({
  getRows: () => capture.rows(),
  onReplay: playClip,
  onStop: stopClip,
  onSaved() {
    recording = false;
    capture.clear();
    recordButton.textContent = "Record";
    library.setUnsaved(0);
  },
  onClear() {
    capture.clear();
    recordButton.textContent = recording ? "Stop (0)" : "Record";
    library.setUnsaved(0);
  },
  setStatus,
});

document.querySelector("#replay-hit").addEventListener("click", () => {
  stopClip();
  replay = poses.aim_at_target;
  fireFrom(placeHand(replay));
});

document.querySelector("#replay-miss").addEventListener("click", () => {
  stopClip();
  replay = poses.aim_at_wall;
  fireFrom(placeHand(replay));
});

recordButton.addEventListener("click", () => {
  if (!recording) stopClip();
  recording = !recording;
  recordButton.textContent = recording ? `Stop (${capture.count()})` : "Record";
});

labelSelect.addEventListener("change", () => library.suggest(labelSelect.value));

const training = mountTraining({
  setStatus,
  onModel(next) {
    model = next;
    deciderNode.textContent = next ? "classifier" : "rule";
  },
});

window.addEventListener("resize", () => view.resize());

window.addEventListener("keydown", (event) => {
  const element = event.target;
  if (element && element.closest && element.closest("input, select, textarea, button, .guide, .library, .side")) return;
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
  library.setUnsaved(0);
  library.load(labelSelect.value);
  training.load();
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

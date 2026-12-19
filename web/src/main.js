import { createCapture } from "./capture.js";
import { runChecks } from "./checks.js";
import { aimRay, placeHand, ROOM, toggleHandY } from "./frames.js";
import { decide, decideSequence } from "./gestures.js";
import { mountLibrary } from "./library.js";
import { allPoses } from "./poses.js";
import { collectShots, frameIndex, timedRows } from "./playback.js";
import { mountTimeline } from "./timeline.js";
import { createScene } from "./scene.js";
import { traceCurve } from "./shot.js";
import { createSmoother } from "./smooth.js";
import { createTracker, openCamera } from "./tracking.js";
import { mountTraining } from "./training.js";

const HOLD_FRAMES = 8;
const SEQUENCE_HOLD = 3;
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
let history = [];
let lastTime = performance.now();

function setStatus(text) {
  status.textContent = text;
}

function deciderName() {
  if (!model) return "rule";
  return model.kind === "sequence" ? "movement" : "classifier";
}

function confirmNeed() {
  if (model && model.kind === "sequence" && model.timing === "shot") return 1;
  return model && model.kind === "sequence" ? SEQUENCE_HOLD : HOLD_FRAMES;
}

function cooldownMs() {
  if (model && model.kind === "sequence") return Math.max(COOLDOWN_MS, model.windowMs || 1000);
  return COOLDOWN_MS;
}

function clearMotion() {
  history = [];
  hold = 0;
}

function showDecision(decision) {
  const need = confirmNeed();
  gestureNode.textContent = decision ? decision.name : "none";
  deciderNode.textContent = decision ? decision.decider : deciderName();
  holdNode.textContent = `${Math.min(hold, need)}/${need}`;
}

function fireFrom(points) {
  const ray = aimRay(points);
  const hit = traceCurve(ray.origin, ray.direction, ROOM.bounds, ROOM.target);
  view.launch(ray.origin, ray.direction, hit);
}

function consider(sample, points) {
  let decision;
  if (model && model.kind === "sequence") {
    const seen = performance.now();
    history.push({
      handedness: sample.handedness,
      landmarks: sample.landmarks,
      worldLandmarks: sample.worldLandmarks,
      t: seen,
    });
    const windowMs = model.windowMs || 1000;
    history = history.filter((frame) => seen - frame.t <= windowMs);
    decision = decideSequence(history, model);
  } else {
    decision = decide(sample, model);
  }
  if (decision.name === "web") hold += 1;
  else hold = 0;
  showDecision(decision);
  const now = performance.now();
  if (hold === confirmNeed() && now >= nextFireAt) {
    fireFrom(points);
    nextFireAt = now + cooldownMs();
    hold = 0;
  }
  if (recording && !clip) capture.add(sample);
  labelSelect.disabled = recording;
  recordButton.textContent = recording ? `Stop (${capture.gestures()})` : "Record";
  library.setUnsaved(capture.gestures(), capture.count(), capture.shots());
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (clip) {
    if (!clip.paused) {
      const elapsed = now - clip.started;
      clip.index = frameIndex(clip.playRows, elapsed);
      const duration = Number(clip.playRows[clip.playRows.length - 1].t) - Number(clip.playRows[0].t);
      if (elapsed >= duration) {
        clip.paused = true;
        clip.index = clip.rows.length - 1;
        setStatus(`Replay finished${clip.name ? `: ${clip.name}` : ""}. Shot here marks the release.`);
      }
    }
    const sample = clip.rows[clip.index];
    const points = hand.apply(placeHand(sample), clip.paused ? 1 : dt);
    view.updateHand(points);
    const marked = clip.rows.some((row) => Number(row.shot) === 1);
    if (marked) {
      if (Number(sample.shot) === 1 && clip.lastFired !== clip.index) {
        fireFrom(points);
        clip.lastFired = clip.index;
      }
      gestureNode.textContent = Number(sample.shot) === 1 ? "shot" : "none";
    } else {
      consider(sample, points);
    }
    timeline.setIndex(clip.index, clip.paused);
    library.setProgress(clip.name || "unsaved", clip.index, clip.rows.length);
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
      clearMotion();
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
  clearMotion();
  timeline.clear();
}

function playClip(name, rows, options = {}) {
  recording = false;
  capture.stop();
  labelSelect.disabled = false;
  recordButton.textContent = "Record";
  clearMotion();
  const index = options.index || 0;
  clip = {
    name,
    rows,
    playRows: timedRows(rows),
    started: performance.now(),
    paused: Boolean(options.paused),
    index,
    lastFired: options.paused ? index : -1,
  };
  if (clip.paused) {
    hand.reset();
    view.updateHand(hand.apply(placeHand(rows[index]), 1));
  } else {
    hand.reset();
  }
  library.setPlaying(name || "(unsaved)");
  timeline.show(rows, index, clip.paused);
}

function seekClip(index) {
  if (!clip) return;
  const next = Math.min(clip.rows.length - 1, Math.max(0, index));
  clip.paused = true;
  clip.index = next;
  clip.lastFired = next;
  const origin = Number(clip.playRows[0].t) || 0;
  clip.started = performance.now() - (Number(clip.playRows[next].t) - origin);
  hand.reset();
  view.updateHand(hand.apply(placeHand(clip.rows[next]), 1));
  timeline.setIndex(next, true);
}

function toggleClip() {
  if (!clip) return;
  if (!clip.paused) {
    clip.paused = true;
    timeline.setIndex(clip.index, true);
    return;
  }
  if (clip.index >= clip.rows.length - 1) {
    clip.index = 0;
    clip.lastFired = -1;
  }
  const origin = Number(clip.playRows[0].t) || 0;
  clip.started = performance.now() - (Number(clip.playRows[clip.index].t) - origin);
  clip.paused = false;
  timeline.setIndex(clip.index, false);
}

function shotSeconds(index) {
  const origin = Number(clip.rows[0].t) || 0;
  return Math.max(0, (Number(clip.rows[index].t) - origin) / 1000);
}

async function readError(response) {
  try {
    const body = await response.json();
    return body.error || response.statusText;
  } catch {
    return response.statusText;
  }
}

async function storeShots() {
  if (!clip || !clip.name) return true;
  const response = await fetch(`/api/recordings/${encodeURIComponent(clip.name)}/shots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shots: collectShots(clip.rows) }),
  });
  if (!response.ok) {
    setStatus(await readError(response));
    return false;
  }
  library.load(labelSelect.value);
  return true;
}

async function applyShot(index) {
  if (!clip) return;
  const row = clip.rows[index];
  const seq = Number(row.seq) || 0;
  if (!clip.name) {
    capture.setShot(seq, row.t);
    clip.rows = capture.rows();
    library.setUnsaved(capture.gestures(), capture.count(), capture.shots());
  } else {
    const previous = clip.rows.map((row) => row.shot);
    for (let at = 0; at < clip.rows.length; at += 1) {
      if ((Number(clip.rows[at].seq) || 0) === seq) clip.rows[at].shot = at === index ? 1 : 0;
    }
    if (!(await storeShots())) {
      clip.rows.forEach((row, at) => { row.shot = previous[at]; });
      return;
    }
  }
  clip.playRows = timedRows(clip.rows);
  clip.index = Math.min(index, clip.rows.length - 1);
  clip.lastFired = clip.index;
  const points = placeHand(clip.rows[clip.index]);
  hand.reset();
  view.updateHand(hand.apply(points, 1));
  fireFrom(points);
  timeline.show(clip.rows, clip.index, true);
  setStatus(`Shot marked at ${shotSeconds(clip.index).toFixed(2)} s.`);
}

async function clearShotAt(index) {
  if (!clip) return;
  const seq = Number(clip.rows[index].seq) || 0;
  if (!clip.name) {
    capture.clearShot(seq);
    clip.rows = capture.rows();
    library.setUnsaved(capture.gestures(), capture.count(), capture.shots());
  } else {
    const previous = clip.rows.map((row) => row.shot);
    for (const row of clip.rows) {
      if ((Number(row.seq) || 0) === seq) row.shot = 0;
    }
    if (!(await storeShots())) {
      clip.rows.forEach((row, at) => { row.shot = previous[at]; });
      return;
    }
  }
  clip.playRows = timedRows(clip.rows);
  timeline.show(clip.rows, clip.index, clip.paused);
  setStatus("Shot mark cleared.");
}

function markLiveShot() {
  if (clip) {
    applyShot(clip.index);
    return;
  }
  const marked = capture.markLatest();
  if (!marked) {
    setStatus("Record a gesture, then mark the shot.");
    return;
  }
  library.setUnsaved(capture.gestures(), capture.count(), capture.shots());
  setStatus("Shot marked on the latest frame. Open Timeline to move it.");
}

const library = mountLibrary({
  getRows: () => capture.rows(),
  onReplay: playClip,
  onStop: stopClip,
  onSaved() {
    recording = false;
    capture.stop();
    capture.clear();
    labelSelect.disabled = false;
    recordButton.textContent = "Record";
    library.setUnsaved(0, 0, 0);
    timeline.clear();
  },
  onClear() {
    capture.clear();
    recordButton.textContent = recording ? "Stop (0)" : "Record";
    library.setUnsaved(capture.gestures(), capture.count(), capture.shots());
    if (clip && !clip.name) stopClip();
  },
  onTimeline(name, rows) {
    const index = Math.max(0, rows.findIndex((row) => Number(row.shot) === 1));
    playClip(name, rows, { paused: true, index });
  },
  setStatus,
});

const timeline = mountTimeline({
  onSeek: seekClip,
  onMark() { applyShot(clip ? clip.index : 0); },
  onClear() { if (clip) clearShotAt(clip.index); },
  onToggle: toggleClip,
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
  if (!recording) {
    stopClip();
    capture.start(labelSelect.value);
    recording = true;
  } else {
    capture.stop();
    recording = false;
  }
  labelSelect.disabled = recording;
  recordButton.textContent = recording ? `Stop (${capture.gestures()})` : "Record";
});

document.querySelector("#clear-webs").addEventListener("click", () => {
  view.clearStrands();
});

document.querySelector("#timeline-unsaved").addEventListener("click", () => {
  const rows = capture.rows();
  if (!rows.length) {
    setStatus("Record a gesture, then open its timeline.");
    return;
  }
  const index = Math.max(0, rows.findIndex((row) => Number(row.shot) === 1));
  playClip(null, rows, { paused: true, index: index === 0 && Number(rows[0].shot) !== 1 ? rows.length - 1 : index });
});

labelSelect.addEventListener("change", () => library.suggest(labelSelect.value));

const training = mountTraining({
  setStatus,
  onModel(next) {
    model = next;
    clearMotion();
    deciderNode.textContent = deciderName();
  },
});

window.addEventListener("resize", () => view.resize());

window.addEventListener("keydown", (event) => {
  const element = event.target;
  if (element && element.closest && element.closest("input, select, textarea, button, .guide, .library, .side")) return;
  if (event.code === "KeyC") {
    event.preventDefault();
    view.clearStrands();
    return;
  }
  if (event.code === "KeyG") {
    event.preventDefault();
    markLiveShot();
    return;
  }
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
  library.setUnsaved(0, 0, 0);
  library.load(labelSelect.value);
  training.load();
  setStatus("Room ready. Requesting the camera...");
  requestAnimationFrame(frame);
  try {
    const response = await fetch("models/gesture.json");
    if (response.ok) {
      model = await response.json();
      clearMotion();
    }
  } catch {
    model = null;
  }
  deciderNode.textContent = deciderName();
  try {
    await openCamera(video);
    resizeOverlay();
    video.addEventListener("loadeddata", resizeOverlay);
    tracker = await createTracker(video, overlay);
    setStatus(`Camera on, landmarker ${tracker.delegate}. Decider ${deciderName()}.`);
  } catch (error) {
    setStatus(`Camera or model failed: ${error.message}. Run web/download_model.ps1 and open this page from web/start.bat.`);
  }
}

main();

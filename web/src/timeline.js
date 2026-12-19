// Timeline for one recording. The playhead scrubs the take.
// A red mark is the frame where the strand should fire. One mark per gesture.

import { collectShots, indexAtFraction } from "./playback.js";

export function mountTimeline({ onSeek, onMark, onClear, onToggle }) {
  const root = document.querySelector("#timeline");
  const caption = document.querySelector("#timeline-caption");
  const track = document.querySelector("#timeline-track");
  const readout = document.querySelector("#timeline-readout");
  const playButton = document.querySelector("#timeline-play");
  const markButton = document.querySelector("#mark-shot");
  const clearButton = document.querySelector("#clear-shot");
  let rows = [];
  let index = 0;
  let paused = true;

  function fraction(at) {
    if (rows.length <= 1) return 0;
    return at / (rows.length - 1);
  }

  function seconds(at) {
    if (!rows.length) return 0;
    const origin = Number(rows[0].t) || 0;
    return Math.max(0, (Number(rows[at].t) - origin) / 1000);
  }

  function paint() {
    track.replaceChildren();
    if (!rows.length) return;
    let previous = null;
    rows.forEach((row, at) => {
      const seq = Number(row.seq) || 0;
      if (previous !== null && seq !== previous) {
        const edge = document.createElement("span");
        edge.className = "gesture-edge";
        edge.style.left = `${fraction(at) * 100}%`;
        track.append(edge);
      }
      previous = seq;
      if (Number(row.shot) === 1) {
        const mark = document.createElement("span");
        mark.className = "shot";
        mark.style.left = `${fraction(at) * 100}%`;
        track.append(mark);
      }
    });
    const head = document.createElement("span");
    head.className = "playhead";
    head.style.left = `${fraction(index) * 100}%`;
    track.append(head);
  }

  function describe() {
    if (!rows.length) {
      caption.textContent = "Replay a recording, or open the unsaved take. Shot here sets when the strand fires.";
      readout.textContent = "";
      playButton.disabled = true;
      markButton.disabled = true;
      clearButton.disabled = true;
      playButton.textContent = "Play";
      paint();
      return;
    }
    const row = rows[index];
    const seq = Number(row.seq) || 0;
    const marked = Number(row.shot) === 1;
    const shots = collectShots(rows).length;
    caption.textContent = `${shots} shot${shots === 1 ? "" : "s"} on this recording.`;
    readout.textContent = `${seconds(index).toFixed(2)} s · gesture ${seq}${marked ? " · shot" : ""}`;
    playButton.disabled = false;
    markButton.disabled = false;
    clearButton.disabled = false;
    playButton.textContent = paused ? "Play" : "Pause";
    track.setAttribute("aria-valuenow", String(index));
    track.setAttribute("aria-valuemax", String(Math.max(0, rows.length - 1)));
    paint();
  }

  function seekFromEvent(event) {
    if (!rows.length) return;
    const rect = track.getBoundingClientRect();
    const span = rect.width || 1;
    const next = indexAtFraction(rows.length, (event.clientX - rect.left) / span);
    onSeek(next);
  }

  track.addEventListener("pointerdown", (event) => {
    if (!rows.length) return;
    track.setPointerCapture(event.pointerId);
    seekFromEvent(event);
  });
  track.addEventListener("pointermove", (event) => {
    if (!track.hasPointerCapture(event.pointerId)) return;
    seekFromEvent(event);
  });
  track.addEventListener("keydown", (event) => {
    if (!rows.length) return;
    if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const delta = event.code === "ArrowLeft" ? -step : step;
      onSeek(Math.min(rows.length - 1, Math.max(0, index + delta)));
    } else if (event.code === "KeyG" || event.code === "Enter") {
      event.preventDefault();
      onMark();
    }
  });
  playButton.addEventListener("click", () => onToggle());
  markButton.addEventListener("click", () => onMark());
  clearButton.addEventListener("click", () => onClear());

  describe();
  return {
    show(nextRows, nextIndex, nextPaused) {
      rows = nextRows;
      index = Math.min(Math.max(0, nextIndex), Math.max(0, rows.length - 1));
      paused = nextPaused;
      root.hidden = false;
      describe();
    },
    setIndex(nextIndex, nextPaused) {
      index = nextIndex;
      if (nextPaused !== undefined) paused = nextPaused;
      describe();
    },
    clear() {
      rows = [];
      index = 0;
      paused = true;
      describe();
    },
  };
}

// Recording list. The server keeps the JSONL files in trainer/data.

import { holdoutName, suggestName } from "./playback.js";

async function readError(response) {
  try {
    const body = await response.json();
    return body.error || response.statusText;
  } catch {
    return response.statusText;
  }
}

export function mountLibrary({ getRows, onReplay, onStop, onSaved, onClear, onTimeline, setStatus }) {
  const form = document.querySelector("#save-form");
  const nameInput = document.querySelector("#recording-name");
  const unsaved = document.querySelector("#unsaved");
  const list = document.querySelector("#recording-list");
  const clearButton = document.querySelector("#clear");
  const downloadButton = document.querySelector("#download");
  const stopButton = document.querySelector("#stop-replay");
  const progress = document.querySelector("#replay-state");
  let names = [];
  let playing = null;
  let nameDirty = false;

  function suggest(label) {
    if (nameDirty) return;
    nameInput.value = suggestName(label, names);
  }

  async function refresh() {
    const response = await fetch("/api/recordings");
    if (!response.ok) throw new Error(await readError(response));
    const items = await response.json();
    names = items.map((item) => item.name);
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "No recordings yet.";
      list.append(empty);
      return items;
    }
    for (const item of items) list.append(renderItem(item));
    return items;
  }

  function renderItem(item) {
    const row = document.createElement("li");
    if (item.name === playing) row.className = "playing";
    const title = document.createElement("strong");
    title.textContent = item.name;
    const meta = document.createElement("span");
    meta.className = "rec-meta";
    const labels = item.labels.length ? item.labels.join(", ") : "no label";
    const when = new Date(item.modified * 1000).toLocaleString();
    const gestures = item.gestures == null ? "" : `${item.gestures} gesture${item.gestures === 1 ? "" : "s"} · `;
    const shots = item.shots || 0;
    const shotText = ` · ${shots} shot${shots === 1 ? "" : "s"}`;
    meta.textContent = `${gestures}${item.frames} frames${shotText} · ${labels}${item.holdout ? " · hold-out" : ""} · ${when}`;
    if (item.error) meta.textContent += ` · ${item.error}`;
    const actions = document.createElement("div");
    actions.className = "row";
    actions.append(
      button(item.name === playing ? "Stop" : "Replay", () => {
        if (item.name === playing) onStop();
        else replay(item.name);
      }),
      button("Timeline", () => openTimeline(item.name)),
      button(item.holdout ? "Use in training" : "Hold out", () => toggleHoldout(item)),
      button("Rename", () => rename(item.name)),
      button("Download", () => downloadSaved(item.name)),
      button("Delete", () => remove(item.name)),
    );
    row.append(title, meta, actions);
    return row;
  }

  async function replay(name) {
    const response = await fetch(`/api/recordings/${encodeURIComponent(name)}`);
    if (!response.ok) {
      setStatus(await readError(response));
      return;
    }
    const body = await response.json();
    if (!body.rows || !body.rows.length) {
      setStatus(`${name} has no frames.`);
      return;
    }
    onReplay(name, body.rows);
  }

  async function openTimeline(name) {
    const response = await fetch(`/api/recordings/${encodeURIComponent(name)}`);
    if (!response.ok) {
      setStatus(await readError(response));
      return;
    }
    const body = await response.json();
    if (!body.rows || !body.rows.length) {
      setStatus(`${name} has no frames.`);
      return;
    }
    onTimeline(name, body.rows);
  }

  async function toggleHoldout(item) {
    const target = holdoutName(item.name, !item.holdout);
    await sendRename(item.name, target);
  }

  async function rename(name) {
    const target = window.prompt("New name", name);
    if (!target || target === name) return;
    await sendRename(name, target.trim());
  }

  async function sendRename(name, target) {
    const response = await fetch(`/api/recordings/${encodeURIComponent(name)}/rename`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: target }),
    });
    if (!response.ok) {
      setStatus(await readError(response));
      return;
    }
    if (playing === name) onStop();
    await refresh();
    setStatus(`Renamed to ${target}.`);
  }

  async function remove(name) {
    if (!window.confirm(`Delete ${name}?`)) return;
    const response = await fetch(`/api/recordings/${encodeURIComponent(name)}`, { method: "DELETE" });
    if (!response.ok) {
      setStatus(await readError(response));
      return;
    }
    if (playing === name) onStop();
    await refresh();
    suggest(document.querySelector("#label").value);
    setStatus(`Deleted ${name}.`);
  }

  async function downloadSaved(name) {
    const response = await fetch(`/api/recordings/${encodeURIComponent(name)}`);
    if (!response.ok) {
      setStatus(await readError(response));
      return;
    }
    const body = await response.json();
    download(name, body.rows);
  }

  function download(name, rows) {
    const body = rows.map((row) => JSON.stringify(row)).join("\n");
    const blob = new Blob([body ? `${body}\n` : ""], { type: "application/x-ndjson" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const rows = getRows();
    if (!rows.length) {
      setStatus("Nothing to save. Record a gesture first.");
      return;
    }
    const name = nameInput.value.trim();
    let response = await fetch("/api/recordings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, rows }),
    });
    if (response.status === 409) {
      if (!window.confirm(`${name} already exists. Replace it?`)) return;
      response = await fetch("/api/recordings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, rows, overwrite: true }),
      });
    }
    if (!response.ok) {
      setStatus(await readError(response));
      return;
    }
    nameDirty = false;
    onSaved();
    await refresh();
    suggest(document.querySelector("#label").value);
    setStatus(`Saved ${name}.`);
  });

  nameInput.addEventListener("input", () => {
    nameDirty = true;
  });

  clearButton.addEventListener("click", () => {
    if (getRows().length && !window.confirm("Clear the unsaved gestures?")) return;
    onClear();
    setStatus("Unsaved gestures cleared.");
  });

  downloadButton.addEventListener("click", () => {
    const rows = getRows();
    if (!rows.length) {
      setStatus("Nothing to download.");
      return;
    }
    download(nameInput.value.trim() || "capture.jsonl", rows);
  });

  stopButton.addEventListener("click", () => onStop());

  return {
    suggest,
    async load(label) {
      try {
        await refresh();
        suggest(label);
      } catch (error) {
        setStatus(`Recording list failed: ${error.message}. Run web/start.bat again.`);
      }
    },
    setUnsaved(gestures, frames, shots) {
      const takes = gestures || 0;
      const count = frames || 0;
      const marks = shots || 0;
      unsaved.textContent = `Unsaved: ${takes} gesture${takes === 1 ? "" : "s"}, ${count} frame${count === 1 ? "" : "s"}, ${marks} shot${marks === 1 ? "" : "s"}`;
    },
    setPlaying(name) {
      playing = name;
      stopButton.hidden = !name;
      progress.textContent = name ? `Replaying ${name}` : "";
      refresh().catch((error) => setStatus(error.message));
    },
    setProgress(name, index, total) {
      progress.textContent = `Replaying ${name} (${index + 1}/${total})`;
    },
  };
}

function button(text, onClick) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = text;
  node.addEventListener("click", onClick);
  return node;
}


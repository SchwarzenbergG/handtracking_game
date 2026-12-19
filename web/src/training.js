// Evaluate the hold-out takes and choose the live decider.

async function readError(response) {
  try {
    const body = await response.json();
    return body.error || response.statusText;
  } catch {
    return response.statusText;
  }
}

export function mountTraining({ setStatus, onModel }) {
  const note = document.querySelector("#decider-note");
  const report = document.querySelector("#report");
  const evaluateButton = document.querySelector("#evaluate");
  const activateButton = document.querySelector("#activate");
  const deactivateButton = document.querySelector("#deactivate");
  let synthetic = false;

  function busy(on) {
    evaluateButton.disabled = on;
    activateButton.disabled = on;
    deactivateButton.disabled = on;
  }

  function showStatus(body) {
    synthetic = Boolean(body.synthetic);
    if (!body.active) {
      note.textContent = "Live decider: geometric rule. Record each gesture as a movement, evaluate, then use the model.";
    } else if (body.kind === "sequence" && body.timing === "shot") {
      note.textContent = "Live decider: movement classifier. It fires when the motion matches a marked shot.";
    } else if (body.kind === "sequence") {
      note.textContent = "Live decider: movement classifier. It was fit on the training gestures. Hold-out takes were left out.";
    } else {
      note.textContent = "Live decider: still-frame classifier. Record each gesture as a movement, then use the model to recognize that motion.";
    }
    if (body.report) showReport(body.report);
  }

  function showReport(body) {
    report.replaceChildren();
    if (body.markdown && !body.labels) {
      const hint = document.createElement("p");
      hint.textContent = "This is the last saved report. Evaluate to score the recordings listed on this page.";
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Previous report";
      const pre = document.createElement("pre");
      pre.textContent = body.markdown;
      details.append(summary, pre);
      report.append(hint, details);
      return;
    }
    if (body.synthetic) {
      const warning = document.createElement("p");
      warning.className = "note";
      warning.textContent = "These files are the synthetic fixtures, not a camera capture. The numbers describe that toy set.";
      report.append(warning);
    }
    const gestures = body.unit === "gesture";
    const summary = document.createElement("p");
    summary.textContent = gestures
      ? `${body.trainRows} training gestures, ${body.testRows} test gestures. ${body.holdout}.`
      : `${body.trainRows} training frames, ${body.testRows} test frames. ${body.holdout}.`;
    const rate = document.createElement("p");
    rate.className = "metric";
    const percent = Math.round(body.holdRate * 1000) / 10;
    rate.textContent = `${percent}%`;
    const caption = document.createElement("p");
    caption.className = "rec-meta";
    caption.textContent = body.timing === "shot"
      ? `of ${body.holdRuns} marked shot${body.holdRuns === 1 ? "" : "s"} recognized`
      : gestures
        ? `of ${body.holdRuns} test web gesture${body.holdRuns === 1 ? "" : "s"} recognized`
        : `of ${body.holdRuns} true web run${body.holdRuns === 1 ? "" : "s"} held for 8 frames`;
    report.append(summary, rate, caption);
    if (body.unmarked) {
      const missing = document.createElement("p");
      missing.className = "note";
      missing.textContent = `${body.unmarked} web gesture${body.unmarked === 1 ? "" : "s"} had no shot mark and ${body.unmarked === 1 ? "was" : "were"} left out.`;
      report.append(missing);
    }
    report.append(scoreTable(body.labels, gestures), confusionTable(body.confusion));
    const files = document.createElement("p");
    files.className = "rec-meta";
    files.textContent = `Train: ${body.trainFiles.join(", ") || "none"}. Test: ${body.testFiles.join(", ") || "none"}.`;
    report.append(files);
  }

  async function load() {
    try {
      const response = await fetch("/api/training");
      if (!response.ok) throw new Error(await readError(response));
      showStatus(await response.json());
    } catch (error) {
      note.textContent = `Training status failed: ${error.message}. Run web/start.bat again.`;
    }
  }

  evaluateButton.addEventListener("click", async () => {
    busy(true);
    setStatus("Evaluating the hold-out takes...");
    try {
      const response = await fetch("/api/training/evaluate", { method: "POST" });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json();
      showReport(body);
      synthetic = Boolean(body.synthetic);
      setStatus("Evaluation updated.");
    } catch (error) {
      setStatus(error.message);
    } finally {
      busy(false);
    }
  });

  activateButton.addEventListener("click", async () => {
    try {
      const current = await fetch("/api/training");
      if (current.ok) synthetic = Boolean((await current.json()).synthetic);
    } catch {
      /* The activate request reports a stale synthetic flag itself. */
    }
    if (synthetic && !window.confirm("These are synthetic fixtures, not a camera capture. Use them as the live model anyway?")) {
      return;
    }
    busy(true);
    setStatus("Fitting the live model...");
    try {
      const response = await fetch("/api/training/model", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowSynthetic: synthetic }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = await response.json();
      onModel(body.model);
      const skipped = body.unmarked ? ` ${body.unmarked} web gestures had no shot mark and were left out.` : "";
      note.textContent = `Live decider: movement classifier, fit on ${body.trainRows} gestures. It watches the last ${body.model.windowMs} ms and fires at the marked moment.${skipped}`;
      setStatus("The page is using the trained model.");
    } catch (error) {
      setStatus(error.message);
    } finally {
      busy(false);
    }
  });

  deactivateButton.addEventListener("click", async () => {
    busy(true);
    try {
      const response = await fetch("/api/training/model", { method: "DELETE" });
      if (!response.ok) throw new Error(await readError(response));
      onModel(null);
      note.textContent = "Live decider: geometric rule.";
      setStatus("Back to the geometric rule.");
    } catch (error) {
      setStatus(error.message);
    } finally {
      busy(false);
    }
  });

  return { load };
}

function scoreTable(labels, gestures) {
  const table = document.createElement("table");
  const head = document.createElement("tr");
  for (const name of ["Label", "Precision", "Recall", gestures ? "Gestures" : "Frames"]) {
    const cell = document.createElement("th");
    cell.textContent = name;
    head.append(cell);
  }
  table.append(head);
  for (const row of labels) {
    const line = document.createElement("tr");
    for (const value of [row.label, row.precision.toFixed(3), row.recall.toFixed(3), String(row.support)]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      line.append(cell);
    }
    table.append(line);
  }
  return table;
}

function confusionTable(confusion) {
  const table = document.createElement("table");
  const head = document.createElement("tr");
  const corner = document.createElement("th");
  corner.textContent = "True \\ predicted";
  head.append(corner);
  for (const label of confusion.labels) {
    const cell = document.createElement("th");
    cell.textContent = label;
    head.append(cell);
  }
  table.append(head);
  confusion.rows.forEach((counts, index) => {
    const line = document.createElement("tr");
    const name = document.createElement("td");
    name.textContent = confusion.labels[index];
    line.append(name);
    for (const count of counts) {
      const cell = document.createElement("td");
      cell.textContent = String(count);
      line.append(cell);
    }
    table.append(line);
  });
  return table;
}

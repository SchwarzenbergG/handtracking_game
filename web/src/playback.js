// Replay timing for a stored recording. Frames with no usable timestamps
// play at 30 fps. frameIndex is the newest frame whose time has been reached.

export function timedRows(rows) {
  if (!rows.length) return [];
  const first = Number(rows[0].t);
  const last = Number(rows[rows.length - 1].t);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last - first < 1) {
    return rows.map((row, index) => ({ ...row, t: index * 33 }));
  }
  return rows;
}

export function frameIndex(rows, elapsedMs) {
  let index = 0;
  const origin = Number(rows[0].t) || 0;
  while (index < rows.length - 1 && Number(rows[index + 1].t) - origin <= elapsedMs) {
    index += 1;
  }
  return index;
}

export function suggestName(label, names) {
  const used = new Set(names);
  const first = `${label}_a.jsonl`;
  const second = `${label}_b.jsonl`;
  if (!used.has(first)) return first;
  if (!used.has(second)) return second;
  let number = 2;
  let name = `${label}_${number}.jsonl`;
  while (used.has(name)) {
    number += 1;
    name = `${label}_${number}.jsonl`;
  }
  return name;
}

export function holdoutName(name, holdout) {
  const stem = name.endsWith("_b.jsonl") ? name.slice(0, -"_b.jsonl".length) : name.slice(0, -".jsonl".length);
  return holdout ? `${stem}_b.jsonl` : `${stem}.jsonl`;
}

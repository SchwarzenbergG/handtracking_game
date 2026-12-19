export function createCapture() {
  const rows = [];
  let nextSeq = 1;
  let current = null;

  return {
    start(label) {
      current = { seq: nextSeq, label };
      nextSeq += 1;
    },
    stop() {
      current = null;
    },
    add(sample) {
      if (!current) return;
      rows.push({
        label: current.label,
        seq: current.seq,
        handedness: sample.handedness,
        landmarks: sample.landmarks,
        worldLandmarks: sample.worldLandmarks,
        t: Date.now(),
        shot: 0,
      });
    },
    shots() {
      return rows.filter((row) => row.shot === 1).length;
    },
    setShot(seq, t) {
      let best = null;
      let bestDist = Infinity;
      for (const row of rows) {
        if (row.seq !== seq) continue;
        row.shot = 0;
        const dist = Math.abs(Number(row.t) - Number(t));
        if (dist < bestDist) {
          best = row;
          bestDist = dist;
        }
      }
      if (best) best.shot = 1;
      return best;
    },
    clearShot(seq) {
      for (const row of rows) {
        if (row.seq === seq) row.shot = 0;
      }
    },
    markLatest() {
      if (!rows.length) return null;
      const seq = current ? current.seq : rows[rows.length - 1].seq;
      const last = rows.filter((row) => row.seq === seq).pop();
      if (!last) return null;
      return this.setShot(seq, last.t);
    },
    count() {
      return rows.length;
    },
    gestures() {
      return new Set(rows.map((row) => row.seq)).size;
    },
    rows() {
      return rows.map((row) => ({ ...row }));
    },
    clear() {
      rows.length = 0;
      if (current) {
        current = { seq: nextSeq, label: current.label };
        nextSeq += 1;
      } else {
        nextSeq = 1;
      }
    },
  };
}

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
      });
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

export function createCapture() {
  const rows = [];
  return {
    add(sample, label) {
      rows.push({
        label,
        handedness: sample.handedness,
        landmarks: sample.landmarks,
        worldLandmarks: sample.worldLandmarks,
        t: Date.now(),
      });
    },
    count() {
      return rows.length;
    },
    rows() {
      return rows.map((row) => ({ ...row }));
    },
    clear() {
      rows.length = 0;
    },
  };
}

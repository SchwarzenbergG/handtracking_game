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
    download() {
      const body = rows.map((row) => JSON.stringify(row)).join("\n");
      const blob = new Blob([body ? `${body}\n` : ""], { type: "application/x-ndjson" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "capture.jsonl";
      link.click();
      URL.revokeObjectURL(link.href);
    },
  };
}

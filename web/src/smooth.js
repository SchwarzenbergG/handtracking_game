// Light exponential smoothing for the room hand. tau is seconds.
// A missing hand clears the history so the next one does not slide in from the old pose.

export function createSmoother(tauSeconds = 0.07) {
  let previous = null;
  return {
    reset() {
      previous = null;
    },
    apply(points, dt) {
      if (!points) {
        previous = null;
        return null;
      }
      const alpha = 1 - Math.exp(-Math.max(dt, 0) / tauSeconds);
      if (!previous || previous.length !== points.length) {
        previous = points.map((point) => ({ x: point.x, y: point.y, z: point.z }));
        return previous;
      }
      previous = points.map((point, index) => ({
        x: previous[index].x + (point.x - previous[index].x) * alpha,
        y: previous[index].y + (point.y - previous[index].y) * alpha,
        z: previous[index].z + (point.z - previous[index].z) * alpha,
      }));
      return previous;
    },
  };
}

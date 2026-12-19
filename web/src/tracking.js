import {
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs";

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

async function openLandmarker(vision, delegate) {
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "models/hand_landmarker.task",
      delegate,
    },
    runningMode: "VIDEO",
    numHands: 1,
  });
}

export async function createTracker(video, overlay) {
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm",
  );
  let delegate = "GPU";
  let landmarker;
  try {
    landmarker = await openLandmarker(vision, "GPU");
  } catch {
    delegate = "CPU";
    landmarker = await openLandmarker(vision, "CPU");
  }

  const context = overlay.getContext("2d");

  function draw(sample) {
    const width = overlay.width;
    const height = overlay.height;
    context.clearRect(0, 0, width, height);
    if (!sample) return;
    const points = sample.landmarks.map((landmark) => ({
      x: landmark.x * width,
      y: landmark.y * height,
    }));
    context.lineWidth = 2;
    context.strokeStyle = "rgba(242, 239, 230, 0.9)";
    context.beginPath();
    for (const [start, end] of CONNECTIONS) {
      context.moveTo(points[start].x, points[start].y);
      context.lineTo(points[end].x, points[end].y);
    }
    context.stroke();
    context.fillStyle = "#f2efe6";
    for (const point of points) {
      context.beginPath();
      context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
      context.fill();
    }
    context.font = "14px Segoe UI, sans-serif";
    context.fillText(sample.handedness, points[0].x, Math.max(16, points[0].y - 10));
  }

  function detect() {
    if (video.readyState < 2) return null;
    const result = landmarker.detectForVideo(video, performance.now());
    if (!result.landmarks?.length) {
      draw(null);
      return null;
    }
    const sample = {
      handedness: result.handedness?.[0]?.[0]?.categoryName || "Right",
      landmarks: result.landmarks[0].map((landmark) => ({
        x: landmark.x,
        y: landmark.y,
        z: landmark.z,
      })),
      worldLandmarks: result.worldLandmarks[0].map((landmark) => ({
        x: landmark.x,
        y: landmark.y,
        z: landmark.z,
      })),
    };
    draw(sample);
    return sample;
  }

  return { detect, delegate };
}

export async function openCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

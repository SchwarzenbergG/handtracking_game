"""Run the Colab HandLandmarker path on one image and print the 21 points.

Usage, from the repo root: python -m trainer.redetect path/to/frame.jpg
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "web" / "models" / "hand_landmarker.task"


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -m trainer.redetect path/to/frame.jpg")
    import mediapipe as mp
    from mediapipe.tasks import python
    from mediapipe.tasks.python import vision

    image = mp.Image.create_from_file(sys.argv[1])
    options = vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(MODEL)),
        num_hands=2,
    )
    detector = vision.HandLandmarker.create_from_options(options)
    result = detector.detect(image)
    hands = []
    for landmarks, handedness in zip(result.hand_landmarks, result.handedness):
        hands.append({
            "handedness": handedness[0].category_name,
            "landmarks": [{"x": point.x, "y": point.y, "z": point.z} for point in landmarks],
        })
    print(json.dumps(hands, indent=2))


if __name__ == "__main__":
    main()

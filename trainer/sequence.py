"""One recorded gesture. Same math as web/src/sequence.js.

World landmarks sit on the wrist, so motion uses image landmarks.
Shape uses feature_vector.
"""

import math

from trainer.features import FEATURE_NAMES, feature_vector

MOTION_NAMES = [
    "duration",
    "wrist_path",
    "wrist_dx",
    "wrist_dy",
    "index_path",
    "index_dx",
    "index_dy",
]


def sequence_names():
    return (
        MOTION_NAMES
        + [f"{name}_delta" for name in FEATURE_NAMES]
        + [f"{name}_mean" for name in FEATURE_NAMES]
    )


def _path(frames, index):
    total = 0.0
    for before, after in zip(frames, frames[1:]):
        start = before["landmarks"][index]
        end = after["landmarks"][index]
        total += math.hypot(end["x"] - start["x"], end["y"] - start["y"])
    return total


def sequence_vector(frames):
    first = frames[0]
    last = frames[-1]
    duration = max(0.0, (float(last["t"]) - float(first["t"])) / 1000.0)
    start = feature_vector(first)
    end = feature_vector(last)
    totals = [0.0] * len(start)
    for frame in frames:
        for index, value in enumerate(feature_vector(frame)):
            totals[index] += value
    count = float(len(frames))
    wrist_end = last["landmarks"][0]
    wrist_start = first["landmarks"][0]
    index_end = last["landmarks"][8]
    index_start = first["landmarks"][8]
    return [
        duration,
        _path(frames, 0),
        wrist_end["x"] - wrist_start["x"],
        wrist_end["y"] - wrist_start["y"],
        _path(frames, 8),
        index_end["x"] - index_start["x"],
        index_end["y"] - index_start["y"],
        *[value - start[index] for index, value in enumerate(end)],
        *[value / count for value in totals],
    ]


def window_ms(sequences):
    """Live window from the recorded web gestures, clamped to 0.4–2.5 s.

    A still pose has no duration, so the window stays one second.
    """
    web = [frames for frames in sequences if frames and frames[0].get("label") == "web"]
    chosen = web or list(sequences)
    durations = []
    for frames in chosen:
        if len(frames) < 2:
            continue
        span = max(0.0, float(frames[-1]["t"]) - float(frames[0]["t"]))
        durations.append(span)
    if not durations:
        return 1000
    durations.sort()
    count = len(durations)
    if count % 2:
        median = durations[count // 2]
    else:
        median = (durations[count // 2 - 1] + durations[count // 2]) / 2.0
    if median <= 0:
        return 1000
    return int(max(400, min(2500, round(median))))

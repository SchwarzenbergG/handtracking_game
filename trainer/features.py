"""Landmark features. Same math as web/src/features.js."""

import math

FEATURE_NAMES = [
    "thumb_ext", "thumb_curl",
    "index_ext", "index_curl",
    "middle_ext", "middle_curl",
    "ring_ext", "ring_curl",
    "pinky_ext", "pinky_curl",
]

# mcp, joint, adjacent point, tip
FINGERS = [
    (2, 3, 4, 4),
    (5, 6, 7, 8),
    (9, 10, 11, 12),
    (13, 14, 15, 16),
    (17, 18, 19, 20),
]


def _sub(a, b):
    return {"x": a["x"] - b["x"], "y": a["y"] - b["y"], "z": a["z"] - b["z"]}


def _len(vector):
    return math.hypot(vector["x"], vector["y"], vector["z"])


def _angle_at(a, b, c):
    left = _sub(a, b)
    right = _sub(c, b)
    left_len = _len(left)
    right_len = _len(right)
    if left_len < 1e-8 or right_len < 1e-8:
        return 0.0
    cos = (left["x"] * right["x"] + left["y"] * right["y"] + left["z"] * right["z"]) / (left_len * right_len)
    cos = max(-1.0, min(1.0, cos))
    return math.acos(cos)


def normalize_world(sample):
    world = sample["worldLandmarks"]
    wrist = world[0]
    shifted = [_sub(point, wrist) for point in world]
    palm = _len(shifted[9]) or 1.0
    scaled = [
        {"x": point["x"] / palm, "y": point["y"] / palm, "z": point["z"] / palm}
        for point in shifted
    ]
    if sample["handedness"] == "Left":
        return [{"x": -point["x"], "y": point["y"], "z": point["z"]} for point in scaled]
    return scaled


def feature_vector(sample):
    points = normalize_world(sample)
    wrist = points[0]
    values = []
    for mcp_i, joint_i, adj_i, tip_i in FINGERS:
        mcp = points[mcp_i]
        tip = points[tip_i]
        mcp_len = _len(_sub(mcp, wrist))
        extension = 0.0 if mcp_len < 1e-8 else _len(_sub(tip, wrist)) / mcp_len
        curl = _angle_at(points[mcp_i], points[joint_i], points[adj_i])
        values.extend((extension, curl))
    return values


def feature_map(sample):
    values = feature_vector(sample)
    return dict(zip(FEATURE_NAMES, values))

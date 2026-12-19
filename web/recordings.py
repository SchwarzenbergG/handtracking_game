"""Recordings stored as JSONL for the trainer.

Files live in trainer/data and stay out of git. Each line is one frame:
label, seq, shot, handedness, landmarks, worldLandmarks, and t.
seq is the gesture take. shot is 1 on the frame where the strand should fire.
Older files omit both and count as one gesture with no shot.
"""

import json
import math
import re
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "trainer" / "data"
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,60}\.jsonl")
MAX_FRAMES = 20000
LOCK = threading.Lock()


class RecordingError(ValueError):
    pass


class RecordingExists(FileExistsError):
    pass


class RecordingMissing(FileNotFoundError):
    pass


def safe_path(data_dir, name):
    if not isinstance(name, str) or NAME.fullmatch(name) is None:
        return None
    root = Path(data_dir).resolve()
    path = (root / name).resolve()
    if path.parent != root:
        return None
    return path


def _points(value, label):
    if not isinstance(value, list) or len(value) != 21:
        raise RecordingError(f"{label} must be 21 points")
    points = []
    for point in value:
        if not isinstance(point, dict):
            raise RecordingError(f"{label} has a point that is not an object")
        try:
            coords = (float(point["x"]), float(point["y"]), float(point["z"]))
        except (KeyError, TypeError, ValueError) as error:
            raise RecordingError(f"{label} has a point without x, y, z") from error
        if not all(coord == coord and abs(coord) < 1e6 for coord in coords):
            raise RecordingError(f"{label} has a non-finite point")
        points.append({"x": coords[0], "y": coords[1], "z": coords[2]})
    return points


def clean_rows(rows):
    if not isinstance(rows, list) or not rows:
        raise RecordingError("Recording has no frames")
    if len(rows) > MAX_FRAMES:
        raise RecordingError(f"Recording has more than {MAX_FRAMES} frames")
    cleaned = []
    for row in rows:
        if not isinstance(row, dict):
            raise RecordingError("A frame is not an object")
        label = row.get("label")
        if label not in ("web", "none"):
            raise RecordingError("Label must be web or none")
        handedness = row.get("handedness")
        if handedness not in ("Left", "Right"):
            handedness = "Right"
        try:
            stamp = int(row.get("t") or 0)
        except (TypeError, ValueError) as error:
            raise RecordingError("Frame time is not a number") from error
        try:
            seq = int(row.get("seq") or 0)
        except (TypeError, ValueError) as error:
            raise RecordingError("Gesture number is not a number") from error
        if seq < 0 or seq > 1000000:
            raise RecordingError("Gesture number is out of range")
        try:
            shot = int(row.get("shot") or 0)
        except (TypeError, ValueError) as error:
            raise RecordingError("Shot mark is not a number") from error
        if shot not in (0, 1):
            raise RecordingError("Shot mark must be 0 or 1")
        cleaned.append({
            "label": label,
            "seq": seq,
            "shot": shot,
            "handedness": handedness,
            "landmarks": _points(row.get("landmarks"), "landmarks"),
            "worldLandmarks": _points(row.get("worldLandmarks"), "worldLandmarks"),
            "t": stamp,
        })
    return cleaned


def _summary(path):
    labels = set()
    frames = 0
    seqs = set()
    shots = 0
    error = None
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            frames += 1
            row = json.loads(line)
            label = row.get("label")
            if isinstance(label, str):
                labels.add(label)
            try:
                seqs.add(int(row.get("seq") or 0))
            except (TypeError, ValueError):
                seqs.add(0)
            try:
                if int(row.get("shot") or 0) == 1:
                    shots += 1
            except (TypeError, ValueError):
                pass
    except (OSError, json.JSONDecodeError) as exc:
        error = str(exc)
    stat = path.stat()
    item = {
        "name": path.name,
        "frames": frames,
        "gestures": len(seqs) if frames else 0,
        "shots": shots,
        "labels": sorted(labels),
        "bytes": stat.st_size,
        "modified": int(stat.st_mtime),
        "holdout": path.name.endswith("_b.jsonl"),
    }
    if error:
        item["error"] = error
    return item


def list_recordings(data_dir=None):
    root = Path(data_dir or DATA)
    with LOCK:
        if not root.is_dir():
            return []
        items = [_summary(path) for path in root.glob("*.jsonl") if path.is_file()]
    items.sort(key=lambda item: item["modified"], reverse=True)
    return items


def read_recording(name, data_dir=None):
    root = Path(data_dir or DATA)
    with LOCK:
        path = safe_path(root, name)
        if path is None:
            raise RecordingError("Use a name like web_a.jsonl")
        if not path.is_file():
            raise RecordingMissing(name)
        rows = []
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rows.append(json.loads(line))
    return {"name": path.name, "rows": rows}


def save_recording(name, rows, overwrite=False, data_dir=None):
    root = Path(data_dir or DATA)
    cleaned = clean_rows(rows)
    path = safe_path(root, name)
    if path is None:
        raise RecordingError("Use a name like web_a.jsonl")
    text = "".join(json.dumps(row, separators=(",", ":")) + "\n" for row in cleaned)
    with LOCK:
        root.mkdir(parents=True, exist_ok=True)
        if path.exists() and not overwrite:
            raise RecordingExists(name)
        temporary = path.with_suffix(".jsonl.tmp")
        temporary.write_text(text, encoding="utf-8")
        temporary.replace(path)
        return _summary(path)


def _seq(row):
    try:
        return int(row.get("seq") or 0)
    except (TypeError, ValueError):
        return 0


def set_shots(name, shots, data_dir=None):
    """Replace the shot marks. One time per gesture. Omitted gestures are cleared."""
    if not isinstance(shots, list):
        raise RecordingError("Shots must be a list")
    wanted = {}
    for item in shots:
        if not isinstance(item, dict):
            raise RecordingError("A shot is not an object")
        try:
            seq = int(item.get("seq") or 0)
            stamp = float(item["t"])
        except (KeyError, TypeError, ValueError) as error:
            raise RecordingError("A shot needs a gesture and a time") from error
        if seq < 0 or not math.isfinite(stamp):
            raise RecordingError("A shot needs a gesture and a time")
        wanted[seq] = stamp
    root = Path(data_dir or DATA)
    with LOCK:
        path = safe_path(root, name)
        if path is None:
            raise RecordingError("Use a name like web_a.jsonl")
        if not path.is_file():
            raise RecordingMissing(name)
        rows = []
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rows.append(json.loads(line))
    present = {_seq(row) for row in rows}
    missing = [seq for seq in wanted if seq not in present]
    if missing:
        raise RecordingError("That gesture is not in the recording")
    for row in rows:
        row["shot"] = 0
    for seq, stamp in wanted.items():
        best = None
        best_dist = None
        for row in rows:
            if _seq(row) != seq:
                continue
            try:
                dist = abs(float(row.get("t") or 0) - stamp)
            except (TypeError, ValueError):
                continue
            if best is None or dist < best_dist:
                best = row
                best_dist = dist
        if best is not None:
            best["shot"] = 1
    return save_recording(name, rows, overwrite=True, data_dir=root)


def delete_recording(name, data_dir=None):
    root = Path(data_dir or DATA)
    with LOCK:
        path = safe_path(root, name)
        if path is None:
            raise RecordingError("Use a name like web_a.jsonl")
        if not path.is_file():
            raise RecordingMissing(name)
        path.unlink()


def rename_recording(name, new_name, data_dir=None):
    root = Path(data_dir or DATA)
    with LOCK:
        source = safe_path(root, name)
        target = safe_path(root, new_name)
        if source is None or target is None:
            raise RecordingError("Use a name like web_a.jsonl")
        if not source.is_file():
            raise RecordingMissing(name)
        if target.exists():
            raise RecordingExists(new_name)
        source.replace(target)
        return _summary(target)

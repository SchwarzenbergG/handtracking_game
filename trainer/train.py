"""Fit a logistic regression on recorded gestures and write web/models/gesture.json.

A gesture is the run of frames that share one seq number inside a file.
Frames saved before seq existed are one gesture for the whole file.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

from trainer.sequence import sequence_names, sequence_vector, shot_index, window_ms

ROOT = Path(__file__).resolve().parents[1]


def load_rows(data_dir):
    rows = []
    for path in sorted(data_dir.glob("*.jsonl")):
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            row["_file"] = path.name
            rows.append(row)
    return rows


def group_sequences(rows):
    """Keep file order. A new (file, seq) starts a new gesture and does not split the previous one."""
    groups = []
    current = None
    key = None
    for row in rows:
        try:
            seq = int(row.get("seq") or 0)
        except (TypeError, ValueError):
            seq = 0
        stamp = (row.get("_file", ""), seq)
        if stamp != key:
            current = []
            groups.append(current)
            key = stamp
        current.append(row)
    return groups


def release_examples(sequences, lookback=None):
    """One example per gesture. A web example is the motion ending at the shot mark.

    Web gestures with no mark are counted and left out. Other labels use the whole take.
    """
    window = window_ms(sequences) if lookback is None else int(lookback)
    examples = []
    unmarked = 0
    for frames in sequences:
        label = frames[0].get("label")
        if label == "web":
            index = shot_index(frames)
            if index is None:
                unmarked += 1
                continue
            end = float(frames[index]["t"])
            start = end - window
            chosen = [row for row in frames[: index + 1] if float(row["t"]) >= start]
            examples.append((chosen or [frames[index]], "web"))
        else:
            examples.append((frames, label or "none"))
    return examples, unmarked, window


def design(examples):
    matrix = np.array([sequence_vector(frames) for frames, _label in examples], dtype=float)
    labels = np.array([label for _frames, label in examples])
    return matrix, labels


def export_model(classifier, mean, scale, lookback):
    labels = [str(label) for label in classifier.classes_]
    coefficients = classifier.coef_
    intercept = classifier.intercept_
    if coefficients.shape[0] == 1 and len(labels) == 2:
        positive = coefficients[0]
        bias = float(intercept[0])
        # classes_[1] is the positive class for binary coef_.
        order = [labels[0], labels[1]]
        table = np.vstack([-positive, positive])
        intercepts = [-bias, bias]
    else:
        order = labels
        table = coefficients
        intercepts = [float(value) for value in intercept]
    return {
        "kind": "sequence",
        "timing": "shot",
        "windowMs": int(lookback),
        "featureNames": sequence_names(),
        "mean": mean.tolist(),
        "scale": scale.tolist(),
        "labels": order,
        "coefficients": table.tolist(),
        "intercept": intercepts,
    }


def fit(sequences):
    examples, _unmarked, lookback = release_examples(sequences)
    if not any(label == "web" for _frames, label in examples):
        raise ValueError("Mark the shot on the web recordings. The timeline sets when the strand fires.")
    if len(examples) < 4:
        raise ValueError("Need at least 4 training gestures")
    matrix, labels = design(examples)
    mean = matrix.mean(axis=0)
    scale = matrix.std(axis=0)
    scale[scale < 1e-8] = 1.0
    scaled = (matrix - mean) / scale
    classifier = LogisticRegression(max_iter=500)
    classifier.fit(scaled, labels)
    return export_model(classifier, mean, scale, lookback)


def write_model(sequences, out):
    if len(sequences) < 4:
        raise ValueError("Need at least 4 training gestures")
    try:
        model = fit(sequences)
    except ValueError as error:
        text = str(error)
        if text.startswith("Mark the shot") or text.startswith("Need at least"):
            raise ValueError(text) from error
        raise ValueError(f"Could not fit the model: {error}") from error
    path = Path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(model, indent=2), encoding="utf-8")
    return model


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default=str(ROOT / "trainer" / "data"))
    parser.add_argument("--out", default=str(ROOT / "web" / "models" / "gesture.json"))
    args = parser.parse_args()
    sequences = group_sequences(load_rows(Path(args.data)))
    try:
        write_model(sequences, Path(args.out))
    except ValueError as error:
        raise SystemExit(error)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()

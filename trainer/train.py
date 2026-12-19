"""Fit a logistic regression on capture JSONL and write web/models/gesture.json."""

import argparse
import json
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

from trainer.features import FEATURE_NAMES, feature_vector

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


def design(rows):
    matrix = np.array([feature_vector(row) for row in rows], dtype=float)
    labels = np.array([row["label"] for row in rows])
    return matrix, labels


def export_model(classifier, mean, scale):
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
        "featureNames": FEATURE_NAMES,
        "mean": mean.tolist(),
        "scale": scale.tolist(),
        "labels": order,
        "coefficients": table.tolist(),
        "intercept": intercepts,
    }


def fit(rows):
    matrix, labels = design(rows)
    mean = matrix.mean(axis=0)
    scale = matrix.std(axis=0)
    scale[scale < 1e-8] = 1.0
    scaled = (matrix - mean) / scale
    classifier = LogisticRegression(max_iter=500)
    classifier.fit(scaled, labels)
    return export_model(classifier, mean, scale)


def write_model(rows, out):
    if len(rows) < 4:
        raise ValueError("Need at least 4 training frames")
    try:
        model = fit(rows)
    except ValueError as error:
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
    rows = load_rows(Path(args.data))
    try:
        write_model(rows, Path(args.out))
    except ValueError as error:
        raise SystemExit(error)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()

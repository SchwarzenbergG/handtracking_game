"""Hold out capture files and write trainer/reports/latest.md.

Files whose name ends in _b.jsonl are the test set when any exist.
Otherwise the last 30% of each file, in order, is held out.
"""

import math
import json
from collections import defaultdict
from pathlib import Path

from trainer.features import feature_vector
from trainer.train import fit, load_rows

ROOT = Path(__file__).resolve().parents[1]


def predict(model, sample):
    values = feature_vector(sample)
    scaled = [
        (value - model["mean"][index]) / (model["scale"][index] or 1.0)
        for index, value in enumerate(values)
    ]
    scores = []
    for class_index, _label in enumerate(model["labels"]):
        score = model["intercept"][class_index]
        weights = model["coefficients"][class_index]
        score += sum(item * weight for item, weight in zip(scaled, weights))
        scores.append(score)
    peak = max(scores)
    exps = [math.exp(score - peak) for score in scores]
    total = sum(exps) or 1.0
    best = max(range(len(scores)), key=lambda index: exps[index])
    return model["labels"][best]


def split_rows(rows):
    by_file = defaultdict(list)
    for row in rows:
        by_file[row["_file"]].append(row)
    holdout = [name for name in by_file if name.endswith("_b.jsonl")]
    if holdout:
        train = [row for row in rows if not row["_file"].endswith("_b.jsonl")]
        test = [row for row in rows if row["_file"].endswith("_b.jsonl")]
        return train, test, "files ending in _b.jsonl"
    train, test = [], []
    for name in sorted(by_file):
        group = by_file[name]
        cut = max(1, int(len(group) * 0.7))
        if cut >= len(group):
            cut = len(group) - 1
        train.extend(group[:cut])
        test.extend(group[cut:])
    return train, test, "last 30% of each file, in order"


def scores(labels, pairs):
    names = sorted(set(labels) | {got for _, got in pairs} | {want for want, _ in pairs})
    matrix = {label: {other: 0 for other in names} for label in names}
    for want, got in pairs:
        matrix[want][got] += 1
    lines = []
    for label in names:
        support = sum(matrix[label].values())
        hit = matrix[label][label]
        predicted = sum(matrix[other][label] for other in names)
        recall = hit / support if support else 0.0
        precision = hit / predicted if predicted else 0.0
        lines.append((label, precision, recall, support))
    return names, matrix, lines


def hold_rate(test_rows, predictions, label="web", need=8):
    runs = []
    current = []
    for row, guess in zip(test_rows, predictions):
        if row["label"] == label:
            current.append(guess)
        elif current:
            runs.append(current)
            current = []
    if current:
        runs.append(current)
    long_runs = [run for run in runs if len(run) >= need]
    if not long_runs:
        return 0.0, 0
    kept = 0
    for run in long_runs:
        streak = 0
        ok = False
        for guess in run:
            streak = streak + 1 if guess == label else 0
            if streak >= need:
                ok = True
                break
        if ok:
            kept += 1
    return kept / len(long_runs), len(long_runs)


class ReportError(ValueError):
    pass


def evaluate_rows(rows):
    if len(rows) < 4:
        raise ReportError("Need at least 4 frames in trainer/data")
    train_rows, test_rows, how = split_rows(rows)
    if len(train_rows) < 4 or not test_rows:
        raise ReportError("Keep a training take, and a hold-out take ending in _b, with frames in both")
    try:
        model = fit(train_rows)
    except ValueError as error:
        raise ReportError(f"Could not fit the model: {error}") from error
    predictions = [predict(model, row) for row in test_rows]
    pairs = list(zip((row["label"] for row in test_rows), predictions))
    names, matrix, table = scores([row["label"] for row in train_rows], pairs)
    rate, run_count = hold_rate(test_rows, predictions)
    files = sorted({row["_file"] for row in rows})
    synthetic = set(files) <= {"web_a.jsonl", "web_b.jsonl", "none_a.jsonl", "none_b.jsonl"}
    header = "| label | precision | recall | support |\n| --- | --- | --- | --- |\n"
    body = "\n".join(
        f"| {label} | {precision:.3f} | {recall:.3f} | {support} |"
        for label, precision, recall, support in table
    )
    confusion = " ".join(names) + "\n" + "\n".join(
        name + " " + " ".join(str(matrix[name][other]) for other in names)
        for name in names
    )
    source = (
        "Source: `python -m trainer.make_synthetic`. These rows are jittered fixtures, not a camera capture. "
        "The live page keeps the geometric rule until a real capture is trained into `web/models/gesture.json`.\n\n"
        if synthetic else ""
    )
    markdown = (
        "# Gesture evaluation\n\n"
        f"{source}"
        f"Hold-out: {how}.\n\n"
        f"Train rows: {len(train_rows)}. Test rows: {len(test_rows)}.\n\n"
        f"{header}{body}\n\n"
        "Confusion, rows are the true label:\n\n"
        f"```\n{confusion}\n```\n\n"
        f"Share of true `web` runs of at least 8 frames that stay `web` for 8 frames: "
        f"{rate:.3f} ({run_count} run{'s' if run_count != 1 else ''}).\n"
    )
    return {
        "holdout": how,
        "trainRows": len(train_rows),
        "testRows": len(test_rows),
        "trainFiles": sorted({row["_file"] for row in train_rows}),
        "testFiles": sorted({row["_file"] for row in test_rows}),
        "synthetic": synthetic,
        "labels": [
            {"label": label, "precision": precision, "recall": recall, "support": support}
            for label, precision, recall, support in table
        ],
        "confusion": {
            "labels": names,
            "rows": [[matrix[name][other] for other in names] for name in names],
        },
        "holdRate": rate,
        "holdRuns": run_count,
        "markdown": markdown,
    }


def write_evaluation(data_dir, report_path):
    result = evaluate_rows(load_rows(Path(data_dir)))
    path = Path(report_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(result["markdown"], encoding="utf-8")
    return result


def main():
    out = ROOT / "trainer" / "reports" / "latest.md"
    try:
        result = write_evaluation(ROOT / "trainer" / "data", out)
    except ReportError as error:
        raise SystemExit(error)
    print(result["markdown"])
    print(f"wrote {out}")


if __name__ == "__main__":
    main()

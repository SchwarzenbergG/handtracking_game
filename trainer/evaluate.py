"""Hold out recorded gestures and write trainer/reports/latest.md.

Files whose name ends in _b.jsonl are the test set when any exist.
Otherwise the last 30% of gestures, in order, is held out.
Each gesture is one sequence, not one frame.
"""

import math
from pathlib import Path

from trainer.sequence import sequence_vector
from trainer.train import fit, group_sequences, load_rows, release_examples

ROOT = Path(__file__).resolve().parents[1]


def predict_sequence(model, frames):
    values = sequence_vector(frames)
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


def split_sequences(rows):
    sequences = group_sequences(rows)
    holdout = any(frames[0].get("_file", "").endswith("_b.jsonl") for frames in sequences)
    if holdout:
        train = [frames for frames in sequences if not frames[0].get("_file", "").endswith("_b.jsonl")]
        test = [frames for frames in sequences if frames[0].get("_file", "").endswith("_b.jsonl")]
        return train, test, "files ending in _b.jsonl"
    cut = max(1, int(len(sequences) * 0.7))
    if cut >= len(sequences):
        cut = max(0, len(sequences) - 1)
    return sequences[:cut], sequences[cut:], "last 30% of gestures, in order"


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


def gesture_rate(pairs, label="web"):
    wanted = [guess for want, guess in pairs if want == label]
    if not wanted:
        return 0.0, 0
    kept = sum(1 for guess in wanted if guess == label)
    return kept / len(wanted), len(wanted)


class ReportError(ValueError):
    pass


def evaluate_rows(rows):
    sequences = group_sequences(rows)
    if len(sequences) < 4:
        raise ReportError("Need at least 4 gestures in trainer/data")
    train, test, how = split_sequences(rows)
    if len(train) < 4 or not test:
        raise ReportError("Keep a training take, and a hold-out take ending in _b, with gestures in both")
    try:
        model = fit(train)
    except ValueError as error:
        text = str(error)
        if text.startswith("Mark the shot") or text.startswith("Need at least"):
            raise ReportError(text) from error
        raise ReportError(f"Could not fit the model: {error}") from error
    train_examples, train_unmarked, _lookback = release_examples(train, model["windowMs"])
    test_examples, test_unmarked, _ignored = release_examples(test, model["windowMs"])
    if not test_examples:
        raise ReportError("Mark the shot on a hold-out web recording so the release can be scored")
    predictions = [predict_sequence(model, frames) for frames, _label in test_examples]
    pairs = list(zip((label for _frames, label in test_examples), predictions))
    names, matrix, table = scores([label for _frames, label in train_examples], pairs)
    rate, run_count = gesture_rate(pairs)
    unmarked = train_unmarked + test_unmarked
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
        "Source: `python -m trainer.make_synthetic`. These gestures are jittered fixtures, not a camera capture. "
        "The live page keeps the geometric rule until a real movement capture is trained into `web/models/gesture.json`.\n\n"
        if synthetic else ""
    )
    missing = (
        f"Web gestures without a shot mark were left out: {unmarked}.\n\n"
        if unmarked else ""
    )
    markdown = (
        "# Gesture evaluation\n\n"
        f"{source}"
        f"Hold-out: {how}.\n\n"
        f"Train gestures: {len(train_examples)}. Test gestures: {len(test_examples)}.\n\n"
        f"{missing}"
        f"{header}{body}\n\n"
        "Confusion, rows are the true label:\n\n"
        f"```\n{confusion}\n```\n\n"
        f"Share of marked shots recognized: "
        f"{rate:.3f} ({run_count} shot{'s' if run_count != 1 else ''}).\n"
    )
    return {
        "unit": "gesture",
        "timing": "shot",
        "unmarked": unmarked,
        "holdout": how,
        "trainRows": len(train_examples),
        "testRows": len(test_examples),
        "trainFiles": sorted({frames[0]["_file"] for frames in train}),
        "testFiles": sorted({frames[0]["_file"] for frames in test}),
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

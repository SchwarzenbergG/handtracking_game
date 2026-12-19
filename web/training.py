"""Training and evaluation for the live page.

Evaluate scores the hold-out takes and writes trainer/reports/latest.md.
The live model is fit only on the training takes, then stored as
web/models/gesture.json. Deleting that file returns the page to the rule.
"""

import json
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from trainer.evaluate import ReportError, evaluate_rows, split_sequences
from trainer.train import load_rows, write_model

DATA = ROOT / "trainer" / "data"
REPORT_MD = ROOT / "trainer" / "reports" / "latest.md"
REPORT_JSON = ROOT / "trainer" / "reports" / "latest.json"
MODEL = ROOT / "web" / "models" / "gesture.json"
SYNTHETIC = {"web_a.jsonl", "web_b.jsonl", "none_a.jsonl", "none_b.jsonl"}
LOCK = threading.Lock()


class TrainingError(ValueError):
    pass


def _read_report(report_json, report_md):
    if report_json.is_file():
        try:
            return json.loads(report_json.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    if report_md.is_file():
        return {"markdown": report_md.read_text(encoding="utf-8")}
    return None


def model_kind(model_path):
    path = Path(model_path)
    if not path.is_file():
        return None
    try:
        body = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(body, dict):
        return None
    return body.get("kind") or "frame"


def status(data_dir=None, model_path=None, report_json=None, report_md=None):
    model = Path(model_path or MODEL)
    report = _read_report(Path(report_json or REPORT_JSON), Path(report_md or REPORT_MD))
    rows = load_rows(Path(data_dir or DATA))
    files = sorted({row["_file"] for row in rows})
    return {
        "active": model.is_file(),
        "kind": model_kind(model),
        "frames": len(rows),
        "files": files,
        "synthetic": bool(files) and set(files) <= SYNTHETIC,
        "report": report,
    }


def evaluate(data_dir=None, report_json=None, report_md=None):
    data = Path(data_dir or DATA)
    markdown_path = Path(report_md or REPORT_MD)
    json_path = Path(report_json or REPORT_JSON)
    with LOCK:
        try:
            result = evaluate_rows(load_rows(data))
        except ReportError as error:
            raise TrainingError(str(error)) from error
        markdown_path.parent.mkdir(parents=True, exist_ok=True)
        markdown_path.write_text(result["markdown"], encoding="utf-8")
        stored = {key: value for key, value in result.items() if key != "markdown"}
        json_path.write_text(json.dumps(stored), encoding="utf-8")
    return stored


def activate(allow_synthetic=False, data_dir=None, model_path=None):
    data = Path(data_dir or DATA)
    destination = Path(model_path or MODEL)
    with LOCK:
        rows = load_rows(data)
        files = {row["_file"] for row in rows}
        if files and files <= SYNTHETIC and not allow_synthetic:
            raise TrainingError(
                "These recordings are the synthetic fixtures. Confirm on the page to use them as the live model."
            )
        train_seqs, test_seqs, how = split_sequences(rows)
        if len(train_seqs) < 4:
            raise TrainingError("Need at least 4 training gestures. Hold-out files are not used for the live model.")
        try:
            model = write_model(train_seqs, destination)
        except ValueError as error:
            raise TrainingError(str(error)) from error
    return {
        "active": True,
        "trainRows": len(train_seqs),
        "testRows": len(test_seqs),
        "holdout": how,
        "labels": model["labels"],
        "model": model,
    }


def deactivate(model_path=None):
    path = Path(model_path or MODEL)
    with LOCK:
        if path.is_file():
            path.unlink()
    return {"active": False}

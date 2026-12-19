"""Checks for evaluate and the live model. Run: python web/test_training.py"""

import json
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

import training
from http.server import ThreadingHTTPServer
from serve import Handler

ROOT = Path(__file__).resolve().parents[1]


def write_capture(directory, name, pose, label, sequences, frames=4, mark=True):
    sample = json.loads((ROOT / "fixtures" / "samples.json").read_text(encoding="utf-8"))[pose]
    lines = []
    stamp = 0
    for seq in range(1, sequences + 1):
        for frame_index in range(frames):
            row = {
                "label": label,
                "seq": seq,
                "shot": 1 if mark and label == "web" and frame_index == frames - 1 else 0,
                "handedness": sample["handedness"],
                "landmarks": sample["landmarks"],
                "worldLandmarks": sample["worldLandmarks"],
                "t": stamp,
            }
            stamp += 40
            lines.append(json.dumps(row))
    (directory / name).write_text("\n".join(lines) + "\n", encoding="utf-8")


def request(port, method, path, payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {} if data is None else {"Content-Type": "application/json"}
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as response:
            return response.status, json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read().decode("utf-8"))


def main():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        data = root / "data"
        data.mkdir()
        report_md = root / "latest.md"
        report_json = root / "latest.json"
        model = root / "gesture.json"
        for name, pose, label, sequences in (
            ("web_a.jsonl", "web_pose", "web", 4),
            ("none_a.jsonl", "open_palm", "none", 4),
            ("web_b.jsonl", "web_pose", "web", 2),
            ("none_b.jsonl", "open_palm", "none", 2),
        ):
            write_capture(data, name, pose, label, sequences)

        report = training.evaluate(data, report_json, report_md)
        assert report["synthetic"] is True
        assert report["unit"] == "gesture"
        assert report["trainRows"] == 8
        assert report["testRows"] == 4
        assert report["holdRate"] == 1
        assert report["holdRuns"] == 2
        assert all(item["precision"] == 1 for item in report["labels"])
        text = report_md.read_text(encoding="utf-8")
        assert "Hold-out: files ending in _b.jsonl" in text
        assert "marked shots" in text
        assert report["timing"] == "shot"
        assert report["unmarked"] == 0
        try:
            training.activate(data_dir=data, model_path=model)
            raise SystemExit("synthetic model was accepted")
        except training.TrainingError:
            pass
        used = training.activate(allow_synthetic=True, data_dir=data, model_path=model)
        assert used["active"] is True and used["trainRows"] == 8
        assert used["model"]["kind"] == "sequence"
        assert used["model"]["timing"] == "shot"
        assert used["model"]["windowMs"] == 400
        assert model.is_file()
        state = training.status(data, model, report_json, report_md)
        assert state["active"] is True and state["report"]["holdRate"] == 1
        assert training.deactivate(model)["active"] is False
        assert not model.is_file()

        bare = root / "unmarked"
        bare.mkdir()
        for name, pose, label, sequences in (
            ("web_a.jsonl", "web_pose", "web", 4),
            ("none_a.jsonl", "open_palm", "none", 4),
            ("web_b.jsonl", "web_pose", "web", 2),
            ("none_b.jsonl", "open_palm", "none", 2),
        ):
            write_capture(bare, name, pose, label, sequences, mark=False)
        try:
            training.evaluate(bare, root / "unmarked.md", root / "unmarked.json")
            raise SystemExit("unmarked shots were accepted")
        except training.TrainingError as error:
            assert "shot" in str(error).lower()

        training.DATA = data
        training.REPORT_MD = report_md
        training.REPORT_JSON = report_json
        training.MODEL = model
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        port = server.server_address[1]
        try:
            status, body = request(port, "POST", "/api/training/evaluate")
            assert status == 200 and body["testFiles"] == ["none_b.jsonl", "web_b.jsonl"], body
            status, body = request(port, "POST", "/api/training/model", {})
            assert status == 400, body
            status, body = request(port, "POST", "/api/training/model", {"allowSynthetic": True})
            assert status == 200 and body["model"]["kind"] == "sequence" and body["model"]["timing"] == "shot"
            status, body = request(port, "GET", "/api/training")
            assert status == 200 and body["active"] is True
            status, body = request(port, "DELETE", "/api/training/model")
            assert status == 200 and body["active"] is False
        finally:
            server.shutdown()
            server.server_close()
    print("training checks passed")


if __name__ == "__main__":
    main()

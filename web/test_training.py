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


def write_capture(directory, name, pose, label, count):
    sample = json.loads((ROOT / "fixtures" / "samples.json").read_text(encoding="utf-8"))[pose]
    lines = []
    for index in range(count):
        row = {
            "label": label,
            "handedness": sample["handedness"],
            "landmarks": sample["landmarks"],
            "worldLandmarks": sample["worldLandmarks"],
            "t": index * 40,
        }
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
        for name, pose, label, count in (
            ("web_a.jsonl", "web_pose", "web", 8),
            ("none_a.jsonl", "open_palm", "none", 8),
            ("web_b.jsonl", "web_pose", "web", 10),
            ("none_b.jsonl", "open_palm", "none", 4),
        ):
            write_capture(data, name, pose, label, count)

        report = training.evaluate(data, report_json, report_md)
        assert report["synthetic"] is True
        assert report["testRows"] == 14
        assert report["holdRate"] == 1
        assert all(item["precision"] == 1 for item in report["labels"])
        assert "Hold-out: files ending in _b.jsonl" in report_md.read_text(encoding="utf-8")
        try:
            training.activate(data_dir=data, model_path=model)
            raise SystemExit("synthetic model was accepted")
        except training.TrainingError:
            pass
        used = training.activate(allow_synthetic=True, data_dir=data, model_path=model)
        assert used["active"] is True and used["trainRows"] == 16
        assert model.is_file()
        state = training.status(data, model, report_json, report_md)
        assert state["active"] is True and state["report"]["holdRate"] == 1
        assert training.deactivate(model)["active"] is False
        assert not model.is_file()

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
            assert status == 200 and body["model"]["labels"]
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

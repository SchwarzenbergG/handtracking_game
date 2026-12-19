"""Checks for recording storage. Run: python web/test_recordings.py"""

import json
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

import recordings
from serve import Handler
from http.server import ThreadingHTTPServer


def frame(label="web", stamp=0):
    point = {"x": 0.1, "y": 0.2, "z": 0.3}
    return {
        "label": label,
        "handedness": "Right",
        "landmarks": [dict(point) for _ in range(21)],
        "worldLandmarks": [dict(point) for _ in range(21)],
        "t": stamp,
    }


def request(port, method, path, payload=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req) as response:
            return response.status, json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8")
        return error.code, json.loads(body) if body else {}


def main():
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        saved = recordings.save_recording("web_a.jsonl", [frame(), frame(stamp=30)], data_dir=root)
        assert saved["frames"] == 2
        assert saved["gestures"] == 1
        assert saved["shots"] == 0
        assert saved["holdout"] is False
        listed = recordings.list_recordings(root)
        assert [item["name"] for item in listed] == ["web_a.jsonl"]
        loaded = recordings.read_recording("web_a.jsonl", root)
        assert loaded["rows"][1]["t"] == 30
        assert loaded["rows"][0]["seq"] == 0
        assert loaded["rows"][0]["shot"] == 0
        marked = recordings.set_shots("web_a.jsonl", [{"seq": 0, "t": 30}], root)
        assert marked["shots"] == 1
        assert recordings.read_recording("web_a.jsonl", root)["rows"][1]["shot"] == 1
        recordings.set_shots("web_a.jsonl", [], root)
        assert recordings.read_recording("web_a.jsonl", root)["rows"][1]["shot"] == 0
        kept = recordings.clean_rows([frame(), {**frame(stamp=10), "seq": 4}])
        assert kept[0]["seq"] == 0 and kept[1]["seq"] == 4
        try:
            recordings.clean_rows([{**frame(), "seq": "no"}])
            raise SystemExit("bad gesture number was allowed")
        except recordings.RecordingError:
            pass
        try:
            recordings.save_recording("web_a.jsonl", [frame()], data_dir=root)
            raise SystemExit("overwrite was allowed")
        except recordings.RecordingExists:
            pass
        recordings.save_recording("web_a.jsonl", [frame(label="none")], overwrite=True, data_dir=root)
        assert recordings.read_recording("web_a.jsonl", root)["rows"][0]["label"] == "none"
        held = recordings.rename_recording("web_a.jsonl", "web_a_b.jsonl", root)
        assert held["holdout"] is True
        try:
            recordings.save_recording("../secret.jsonl", [frame()], data_dir=root)
            raise SystemExit("path escape was allowed")
        except recordings.RecordingError:
            pass
        try:
            recordings.clean_rows([])
            raise SystemExit("empty recording was allowed")
        except recordings.RecordingError:
            pass
        recordings.delete_recording("web_a_b.jsonl", root)
        assert recordings.list_recordings(root) == []

        recordings.DATA = root
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        port = server.server_address[1]
        try:
            status, created = request(port, "POST", "/api/recordings", {
                "name": "none_a.jsonl",
                "rows": [frame(label="none", stamp=5)],
            })
            assert status == 200 and created["frames"] == 1, created
            status, again = request(port, "POST", "/api/recordings", {
                "name": "none_a.jsonl",
                "rows": [frame(label="none")],
            })
            assert status == 409, again
            status, body = request(port, "GET", "/api/recordings")
            assert status == 200 and body[0]["name"] == "none_a.jsonl"
            status, body = request(port, "GET", "/api/recordings/none_a.jsonl")
            assert status == 200 and body["rows"][0]["label"] == "none"
            status, marked = request(port, "POST", "/api/recordings/none_a.jsonl/shots", {
                "shots": [{"seq": 0, "t": 5}],
            })
            assert status == 200 and marked["shots"] == 1, marked
            status, body = request(port, "GET", "/api/recordings/none_a.jsonl")
            assert status == 200 and body["rows"][0]["shot"] == 1
            status, renamed = request(port, "POST", "/api/recordings/none_a.jsonl/rename", {
                "name": "none_b.jsonl",
            })
            assert status == 200 and renamed["holdout"] is True, renamed
            status, missing = request(port, "DELETE", "/api/recordings/none_b.jsonl")
            assert status == 200 and missing["deleted"] == "none_b.jsonl"
            status, missing = request(port, "GET", "/api/recordings/none_b.jsonl")
            assert status == 404
        finally:
            server.shutdown()
            server.server_close()
    print("recording checks passed")


if __name__ == "__main__":
    main()

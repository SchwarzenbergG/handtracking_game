"""Local server for the demo and its recordings.

Python's http.server on Windows sometimes labels .js as text/plain, and the
browser then refuses to run the module. This server forces the script types.
It also stores recordings under /api/recordings.
"""

import json
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

import recordings
import training

ROOT = Path(__file__).resolve().parents[1]
HOST = "127.0.0.1"
PORT = 8765
MAX_BODY = 32 * 1024 * 1024

EXTRA_TYPES = {
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
    ".wasm": "application/wasm",
    ".task": "application/octet-stream",
}


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **getattr(SimpleHTTPRequestHandler, "extensions_map", {}),
        **EXTRA_TYPES,
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} {fmt % args}", flush=True)

    def route(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/recordings":
            return "collection", None
        prefix = "/api/recordings/"
        if not path.startswith(prefix):
            return None, None
        rest = path[len(prefix):]
        if rest.endswith("/rename"):
            return "rename", rest[: -len("/rename")]
        if rest.endswith("/shots"):
            return "shots", rest[: -len("/shots")]
        return "item", rest

    def training_route(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/training":
            return "status"
        if path == "/api/training/evaluate":
            return "evaluate"
        if path == "/api/training/model":
            return "model"
        return None

    def respond(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise recordings.RecordingError("Content-Length is not a number") from error
        if length <= 0:
            raise recordings.RecordingError("Missing body")
        if length > MAX_BODY:
            raise recordings.RecordingError("Recording is too large")
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise recordings.RecordingError("Body is not JSON") from error

    def call(self, action):
        try:
            self.respond(200, action())
        except recordings.RecordingMissing as error:
            self.respond(404, {"error": f"No such recording: {error}"})
        except recordings.RecordingExists as error:
            self.respond(409, {"error": f"{error} already exists"})
        except recordings.RecordingError as error:
            self.respond(400, {"error": str(error)})
        except training.TrainingError as error:
            self.respond(400, {"error": str(error)})
        except json.JSONDecodeError:
            self.respond(400, {"error": "Recording file is not valid JSONL"})

    def do_GET(self):
        kind, name = self.route()
        if kind == "collection":
            self.call(recordings.list_recordings)
            return
        if kind == "item":
            self.call(lambda: recordings.read_recording(name))
            return
        if self.training_route() == "status":
            self.call(training.status)
            return
        super().do_GET()

    def do_POST(self):
        kind, name = self.route()
        if kind == "collection":
            def save():
                payload = self.read_json()
                if not isinstance(payload, dict):
                    raise recordings.RecordingError("Body must be an object")
                return recordings.save_recording(
                    payload.get("name"),
                    payload.get("rows"),
                    overwrite=bool(payload.get("overwrite")),
                )
            self.call(save)
            return
        if kind == "shots":
            def marks():
                payload = self.read_json()
                if not isinstance(payload, dict):
                    raise recordings.RecordingError("Body must be an object")
                return recordings.set_shots(name, payload.get("shots"))
            self.call(marks)
            return
        if kind == "rename":
            def rename():
                payload = self.read_json()
                if not isinstance(payload, dict):
                    raise recordings.RecordingError("Body must be an object")
                return recordings.rename_recording(name, payload.get("name"))
            self.call(rename)
            return
        action = self.training_route()
        if action == "evaluate":
            def run():
                length = int(self.headers.get("Content-Length", "0") or 0)
                if length:
                    self.rfile.read(min(length, MAX_BODY))
                return training.evaluate()
            self.call(run)
            return
        if action == "model":
            def use_model():
                length = int(self.headers.get("Content-Length", "0") or 0)
                payload = self.read_json() if length else {}
                if not isinstance(payload, dict):
                    raise training.TrainingError("Body must be an object")
                return training.activate(allow_synthetic=bool(payload.get("allowSynthetic")))
            self.call(use_model)
            return
        self.respond(404, {"error": "Unknown recording request"})

    def do_DELETE(self):
        if self.training_route() == "model":
            self.call(training.deactivate)
            return
        kind, name = self.route()
        if kind != "item":
            self.respond(404, {"error": "Unknown recording request"})
            return
        def remove():
            recordings.delete_recording(name)
            return {"deleted": name}
        self.call(remove)


def main():
    handler = partial(Handler, directory=str(ROOT))
    try:
        server = ThreadingHTTPServer((HOST, PORT), handler)
    except OSError as error:
        print(f"Could not listen on {HOST}:{PORT}: {error}", file=sys.stderr)
        print("Close the other window that is serving this demo, then run start.bat again.", file=sys.stderr)
        return 1
    print(f"Open http://{HOST}:{PORT}/web/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.", flush=True)
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

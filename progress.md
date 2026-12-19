# Progress

Running log for handtracking_game. Each completed step is recorded here, then committed and pushed.

## 2026-12-19

- Created the project folder at `C:\Users\gschw\Code\handtracking_game`.
- Initialized a Git repository on branch `main`.
- Set the local HTTPS credential helper to GitHub CLI, matching the other repositories on this machine.
- Started this progress log.
- Created the public GitHub repository [SchwarzenbergG/handtracking_game](https://github.com/SchwarzenbergG/handtracking_game) and pushed `main`.
- Added the browser demo in `web/`. `web/start.bat` serves it at http://127.0.0.1:8765/web/ . The webcam preview is mirrored; the 3D room uses the camera image.
- Downloaded `hand_landmarker.task` (the model from the MediaPipe Hand Landmarker notebook) into `web/models/`.
- Tracking uses MediaPipe Hand Landmarker in `VIDEO` mode and draws the 21 points on the preview.
- The Three.js room shows the hand, a target, and a web strand. A web pose held for 8 frames fires from the index fingertip. Replay hit and Replay miss run with no camera. Open http://127.0.0.1:8765/web/?shot=1 to fire the aimed fixture on load.
- The live decider is the geometric rule until `web/models/gesture.json` exists. Record writes a JSONL file for the trainer.
- Fixture checks pass in `node web/test/check.mjs` and on the page (Checks reads `passed`).
- The trainer is in `trainer/`. `features.py` matches the JavaScript features. `python -m trainer.make_synthetic`, `python -m trainer.train`, and `python -m trainer.evaluate` are the capture, fit, and report commands. `trainer/reports/latest.md` is from jittered fixtures, not a camera recording, so the page stays on the rule.
- Fixed the dead page on port 8765. The old `python -m http.server` process accepted connections and closed them with no response. `web/start.bat` now stops a stuck listener and runs `web/serve.py`. The page shows a script-load error in the status line instead of staying on "Starting...".
- Turned the live hand upright and aimed it into the room. A real hand was upside down and pointed at the viewer, so MediaPipe world +y is up and world +z points toward the camera. The sign change is only in `worldOffsetToRoom`. Fixture checks still pass.
- Added a "How to play and record" panel on the page: the web gesture, how to save labeled JSONL takes, and the evaluate and train commands.
- Moved the camera back from the front of the room. Arrow keys orbit, W and S dolly, and R resets. The laptop webcam still drew the hand upside down, so world y is negated by default and F switches it. A short smoother damps the 3D hand.
- Mirrored room x so the 3D hand matches the preview. Image right and world +x now land on the screen left. The sign change is in `imageWristToRoom` and `worldOffsetToRoom`.
- Recordings are stored by `web/serve.py` under `/api/recordings` as JSONL in `trainer/data`. The page lists them and can save, replay, rename, hold out, download, and delete.
- The page evaluates the hold-out takes and can switch the live decider. Use model fits only the training takes into `web/models/gesture.json`. Use the rule deletes that file. Synthetic fixtures are refused unless the page confirms.
- Clear webs, and the C key, remove the drawn threads. The score stays.
- Record to Stop is one gesture movement. The trainer fits and evaluates whole gestures. A movement model watches that motion; the hand-shape rule and an older still-frame model stay in use until Use model.
- Each recording has a timeline. Shot here, or G, marks the frame where the strand should fire. One mark per gesture. Training and evaluation use that moment, and web takes without a mark are left out.

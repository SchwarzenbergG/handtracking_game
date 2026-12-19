"""Write jittered capture files from fixtures/samples.json.

web_a / web_b are the web pose. none_a / none_b mix the open palm and the fist.
Files ending in _b are the evaluation hold-out.
"""

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def jitter(sample, rng, amount=0.004):
    world = []
    for point in sample["worldLandmarks"]:
        world.append({
            "x": point["x"] + rng.uniform(-amount, amount),
            "y": point["y"] + rng.uniform(-amount, amount),
            "z": point["z"] + rng.uniform(-amount, amount),
        })
    return {
        "label": sample["label"],
        "handedness": sample["handedness"],
        "landmarks": sample["landmarks"],
        "worldLandmarks": world,
        "t": 0,
    }


def write_rows(path, rows):
    path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")


def main():
    samples = json.loads((ROOT / "fixtures" / "samples.json").read_text(encoding="utf-8"))
    rng = random.Random(15)
    out = ROOT / "trainer" / "data"
    out.mkdir(parents=True, exist_ok=True)
    web = dict(samples["web_pose"], label="web")
    open_palm = dict(samples["open_palm"], label="none")
    fist = dict(samples["fist"], label="none")
    write_rows(out / "web_a.jsonl", [jitter(web, rng) for _ in range(40)])
    write_rows(out / "web_b.jsonl", [jitter(web, rng) for _ in range(24)])
    none_a = []
    none_b = []
    for _ in range(20):
        none_a.append(jitter(open_palm, rng))
        none_a.append(jitter(fist, rng))
        none_b.append(jitter(open_palm, rng))
        none_b.append(jitter(fist, rng))
    write_rows(out / "none_a.jsonl", none_a)
    write_rows(out / "none_b.jsonl", none_b[:24])
    print("wrote trainer/data/*.jsonl")


if __name__ == "__main__":
    main()

"""Compare trainer/features.py with fixtures/features.json from the JS checks."""

import json
import sys
from pathlib import Path

from trainer.features import FEATURE_NAMES, feature_vector
from trainer.sequence import sequence_names, sequence_vector

ROOT = Path(__file__).resolve().parents[1]


def main():
    samples = json.loads((ROOT / "fixtures" / "samples.json").read_text(encoding="utf-8"))
    expected = json.loads((ROOT / "fixtures" / "features.json").read_text(encoding="utf-8"))
    failures = []
    for name, sample in samples.items():
        got = feature_vector(sample)
        want = [expected[name][key] for key in FEATURE_NAMES]
        for index, (left, right) in enumerate(zip(got, want)):
            if abs(left - right) > 1e-5:
                failures.append(f"{name} feature {index}: {left} != {right}")
    sequence_path = ROOT / "fixtures" / "sequence.json"
    if not sequence_path.is_file():
        failures.append("fixtures/sequence.json is missing; run node web/test/check.mjs")
    else:
        payload = json.loads(sequence_path.read_text(encoding="utf-8"))
        if payload["names"] != sequence_names():
            failures.append("sequence names differ")
        got = sequence_vector(payload["frames"])
        for index, (left, right) in enumerate(zip(got, payload["values"])):
            if abs(left - right) > 1e-5:
                failures.append(f"sequence {index}: {left} != {right}")
        if len(got) != len(payload["values"]):
            failures.append(f"sequence length {len(got)} != {len(payload['values'])}")
    if failures:
        print("\n".join(failures))
        return 1
    print(f"parity passed ({len(samples)} poses)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

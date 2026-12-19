"""Compare trainer/features.py with fixtures/features.json from the JS checks."""

import json
import sys
from pathlib import Path

from trainer.features import FEATURE_NAMES, feature_vector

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
    if failures:
        print("\n".join(failures))
        return 1
    print(f"parity passed ({len(samples)} poses)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

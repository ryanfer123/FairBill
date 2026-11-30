#!/usr/bin/env python3
"""Fit and evaluate two on-device rankers using labelled fictional decisions."""

import argparse
import json
import math

# A pair contains the preferred action and the lower-priority action. Rankings
# can only order what the app's evidence checks have already allowed.
FINDINGS = (
    ((1, 0, 0, 1), (0, 1, 0, 1)),
    ((1, 0, 0, 1), (0, 0, 1, 2)),
    ((0, 1, 0, 1), (0, 0, 1, 2)),
    ((1, 0, 0, 3), (1, 0, 0, 1)),
    ((1, 0, 0, 2), (1, 0, 0, 1)),
)
# Features: insurer deduction, service question, cited rows, saved preference.
DOCUMENTS = (
    ((1, 0, 2, 1), (0, 1, 2, 0)),
    ((0, 1, 2, 1), (1, 0, 2, 0)),
    ((1, 0, 2, 0), (0, 1, 1, 0)),
    ((0, 1, 3, 0), (1, 0, 1, 0)),
    ((0, 1, 1, 1), (0, 1, 1, 0)),
    ((1, 0, 3, 0), (1, 0, 1, 0)),
)
HOLDOUT = {
    "findings": (
        ((1, 0, 0, 3), (0, 0, 1, 2)),
        ((1, 0, 0, 3), (0, 1, 0, 1)),
        ((1, 0, 0, 2), (0, 1, 0, 1)),
        ((1, 0, 0, 3), (1, 0, 0, 2)),
    ),
    "documents": (
        ((1, 0, 1, 1), (0, 1, 1, 0)),
        ((0, 1, 3, 1), (1, 0, 3, 0)),
        ((1, 0, 3, 0), (0, 1, 2, 0)),
        ((0, 1, 2, 0), (1, 0, 1, 0)),
    ),
}


def score(weights, features):
    return sum(weight * value for weight, value in zip(weights, features, strict=True))


def fit(pairs):
    weights = [0.0] * 4
    for _ in range(450):
        gradient = [0.08 * weight for weight in weights]
        for preferred, other in pairs:
            difference = [left - right for left, right in zip(preferred, other, strict=True)]
            confidence = 1 + math.exp(score(weights, difference))
            for index, value in enumerate(difference):
                gradient[index] -= value / confidence
        weights = [weight - 0.03 * step for weight, step in zip(weights, gradient, strict=True)]
    return [round(weight, 6) for weight in weights]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluate", action="store_true")
    args = parser.parse_args()
    model = {"findings": fit(FINDINGS), "documents": fit(DOCUMENTS)}
    if not args.evaluate:
        print(json.dumps(model, indent=2))
        return
    for name, pairs in HOLDOUT.items():
        weights = model[name]
        correct = sum(score(weights, preferred) > score(weights, other) for preferred, other in pairs)
        print(f"{name}: {correct}/{len(pairs)} held-out fictional rankings")
        if correct != len(pairs):
            raise SystemExit(1)


if __name__ == "__main__":
    main()

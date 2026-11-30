#!/usr/bin/env python3
"""Fit a small pairwise ranker using fictional review decisions only."""

import json
import math
from pathlib import Path

# Features: current finding, line arithmetic, repeated entry, evidence count.
# Each pair is (the better first action, the other available action).
PAIRS = (
    ((1, 0, 0, 1), (0, 1, 0, 1)),
    ((1, 0, 0, 1), (0, 0, 1, 2)),
    ((0, 1, 0, 1), (0, 0, 1, 2)),
    ((1, 0, 0, 3), (1, 0, 0, 1)),
    ((1, 0, 0, 2), (1, 0, 0, 1)),
)

weights = [0.0] * 4
for _ in range(450):
    gradient = [0.08 * weight for weight in weights]
    for preferred, other in PAIRS:
        diff = [left - right for left, right in zip(preferred, other)]
        score = sum(weight * value for weight, value in zip(weights, diff))
        for index, value in enumerate(diff):
            gradient[index] -= value / (1 + math.exp(score))
    weights = [weight - 0.03 * step for weight, step in zip(weights, gradient)]

print(json.dumps({"weights": [round(weight, 6) for weight in weights]}, indent=2))

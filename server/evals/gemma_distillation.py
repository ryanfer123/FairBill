"""Build matched fictional E2B training sets with and without E4B teacher labels."""

from argparse import ArgumentParser
from collections import Counter
from itertools import product
import json
from pathlib import Path
from random import Random

from .gemma_training_data import build_examples, heldout_prompts, synthetic_snapshot, training_prompt
from .investigation_holdout import heldout
from .investigation_policy import CHECKS, menu_at, rows_at, rules
from .local_policy_models import Gemma
from .measure_gemma_adapter import compare

E4B_SHA256 = "ae7c1bd7867d2037c3d5b281c151319380a00f9f9f8de2cc8b507aef5d6a31b9"


def evaluation_cases():
    # The original holdout and the six cases from the E4B transfer check.
    shapes = (
        ("more_repeats_and_quantities", (4, 4, 0, 0, False, False), ("duplicates", "quantities")),
        ("ordered_repeats_and_invoice_mismatch", (5, 0, 0, 2, True, False),
         ("duplicates", "invoice_arithmetic")),
        ("quantities_and_deductions", (0, 5, 4, 0, False, False), ("quantities", "settlement")),
        ("line_mismatch_and_deductions", (0, 0, 5, 1, False, False), ("line_arithmetic", "settlement")),
        ("repeats_line_mismatch_and_report", (6, 0, 0, 1, False, True),
         ("duplicates", "line_arithmetic", "patient_report")),
        ("records_deductions_total_and_report", (0, 6, 6, 2, False, True),
         ("quantities", "settlement", "invoice_arithmetic", "patient_report")),
    )
    cases = heldout()
    for name, shape, checks in shapes:
        withdrawn = ("duplicates",) if shape[4] else ()
        active = tuple(check for check in checks if check not in withdrawn)
        cases.append((name, synthetic_snapshot(*shape), checks, checks, checks, active, withdrawn))
    return cases


def teacher_menus():
    used = heldout_prompts(evaluation_cases()) | {
        row["messages"][0]["content"] for rows in build_examples().values() for row in rows
    }
    shapes = list(product(range(4), range(4), range(3), range(3), (False, True), (False, True)))
    Random(61).shuffle(shapes)
    for shape in shapes:
        snapshot = synthetic_snapshot(*shape)
        menu = menu_at(snapshot, rows_at(snapshot), [], [])
        prompt = training_prompt(menu)
        if menu.ambiguous and prompt not in used:
            used.add(prompt)
            yield menu


def write_jsonl(path, rows):
    with path.open("x", encoding="utf-8") as file:
        for row in rows:
            file.write(json.dumps(row) + "\n")


def label_data(directory, teacher):
    original = build_examples()
    # Both arms get the same replay examples, prompts and validation examples.
    replay = original["train"][:12]
    labels = {key: list(replay) for key in ("rules", "teacher")}
    audit = Counter()
    for menu in teacher_menus():
        audit["attempts"] += 1
        target = teacher(menu)
        if target is None or target.revision != menu.revision or target.action not in CHECKS or target.action not in menu.actions:
            audit["rejected"] += 1
        else:
            baseline = rules(menu).action
            audit["accepted"] += 1
            audit["differs_from_rules"] += target.action != baseline
            for key, action in (("rules", baseline), ("teacher", target.action)):
                labels[key].append({"messages": [
                    {"role": "user", "content": training_prompt(menu)},
                    {"role": "assistant", "content": json.dumps({"action": action}, separators=(",", ":"))},
                ]})
        if audit["attempts"] == 32 or audit["accepted"] == 16:
            break
    for key, rows in labels.items():
        destination = directory / key
        destination.mkdir(parents=True)
        write_jsonl(destination / "train.jsonl", rows)
        write_jsonl(destination / "valid.jsonl", original["valid"])
    print(dict(audit), flush=True)
    (directory / "teacher-audit.json").write_text(json.dumps(audit, indent=2) + "\n")
    if audit["accepted"] < 8 or audit["differs_from_rules"] == 0:
        raise RuntimeError("Teacher did not provide enough usable variation for a controlled comparison")


def main():
    parser = ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    label = subparsers.add_parser("label")
    label.add_argument("--llama-server", type=Path, required=True)
    label.add_argument("--teacher-checkpoint", type=Path, required=True)
    label.add_argument("--output", type=Path, required=True)
    score = subparsers.add_parser("score")
    score.add_argument("--mlx-python", type=Path, required=True)
    score.add_argument("--model", type=Path, required=True)
    score.add_argument("--incumbent", type=Path, required=True)
    score.add_argument("--rules-control", type=Path, required=True)
    score.add_argument("--distilled", type=Path, required=True)
    score.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "label":
        teacher = Gemma(args.llama_server, args.teacher_checkpoint, E4B_SHA256, backend="metal", request_timeout=30)
        try:
            label_data(args.output, teacher)
        finally:
            teacher.close()
    else:
        cases = evaluation_cases()
        results = {}
        for tag, adapter in (("incumbent", args.incumbent), ("rules_control", args.rules_control),
                             ("distilled", args.distilled)):
            trial = compare(args.mlx_python.absolute(), args.model, adapter, cases)
            results[tag] = trial
            print(tag, {key: val for key, val in trial.items() if key != "case_results"}, flush=True)
        args.output.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()

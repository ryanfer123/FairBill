"""Generate synthetic LoRA examples from verified investigation transitions."""

from argparse import ArgumentParser
from collections import Counter
from itertools import permutations, product
import json
from pathlib import Path
from random import Random

from .investigation_holdout import case, document, heldout
from .investigation_policy import CHECKS, MAX_STEPS, Decision, rules, run
from .local_policy_models import action_prompt

TRAIN_EXAMPLES = 80
VALID_EXAMPLES = 20


def training_prompt(menu):
    return action_prompt(menu) + "\nReturn one compact JSON object with only the action key."


def heldout_prompts(fixtures=None):
    prompts = set()
    for _, snapshot, *_ in (heldout() if fixtures is None else fixtures):
        for steps in range(MAX_STEPS):
            for choice_order in permutations(CHECKS, steps):
                choices = iter(choice_order)

                def select(menu):
                    if menu.ambiguous:
                        prompts.add(training_prompt(menu))
                    planned = next(choices, None)
                    return Decision(menu.revision, planned) if planned in menu.actions else rules(menu)

                run(snapshot, snapshot["revision"], enabled=True, primary=select)
    return prompts


def synthetic_snapshot(repeats, documented, deductions, discrepancy, ordered, reported):
    charges = ["CHARGE | room | Fictional room | ROOM | 2026-10-20 | 1 | 100 | 100"]
    records = []
    amount = 100
    for group in range(repeats):
        for occurrence in range(2):
            charges.append(f"CHARGE | r{group}-{occurrence} | Fictional scan {group} | "
                           f"R{group} | 2026-10-20 | 1 | 100 | 100")
            amount += 100
            if ordered:
                records.append(f"ORDER | r{group}-{occurrence} | Fictional scan {group} | "
                               f"R{group} | 2026-10-20 | 1 | O{group}-{occurrence}")
    for group in range(documented):
        charges.append(f"CHARGE | q{group} | Fictional supplies {group} | Q{group} | 2026-10-20 | 3 | 50 | 150")
        records.append(f"QUANTITY | q{group} | Fictional supplies {group} | Q{group} | 2026-10-20 | 1 | Q{group}")
        amount += 150
    if discrepancy == 1:
        charges.append("CHARGE | total-line | Fictional imaging | IMG | 2026-10-20 | 2 | 200 | 350")
        amount += 350
    charges.append(f"TOTAL | total | Printed total | {amount + 80 * (discrepancy == 2)}")
    invoice = document("train-invoice", "invoice", "\n".join(charges))
    if reported:
        invoice["rows"][0]["received"] = False
    docs = [invoice]
    if records:
        docs.append(document("train-record", "service_record", "\n".join(records)))
    if deductions:
        docs.append(document("train-settlement", "settlement", "\n".join(
            f"DEDUCTION | i{index} | Fictional deduction {index} | 240" for index in range(deductions)
        )))
    return case(*docs)


def build_examples():
    used = heldout_prompts()
    shapes = list(product(range(4), range(4), range(3), range(3), (False, True), (False, True)))
    Random(47).shuffle(shapes)
    batches = {"train": [], "valid": []}
    split = "train"
    for shape in shapes:
        # Routes derived from one fictional case stay in the same split.
        if split == "train" and len(batches[split]) >= TRAIN_EXAMPLES:
            split = "valid"
        if split == "valid" and len(batches[split]) >= VALID_EXAMPLES:
            break

        def record(menu):
            selection = rules(menu)
            prompt = training_prompt(menu)
            if menu.ambiguous and prompt not in used:
                used.add(prompt)
                batches[split].append({"messages": [
                    {"role": "user", "content": prompt},
                    {"role": "assistant", "content": json.dumps({"action": selection.action}, separators=(",", ":"))},
                ]})
            return selection

        run(synthetic_snapshot(*shape), 1, enabled=True, primary=record)
    return {"train": batches["train"][:TRAIN_EXAMPLES], "valid": batches["valid"][:VALID_EXAMPLES]}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    directory = parser.parse_args().directory
    batches = build_examples()
    if any(len(batches[split]) != count for split, count in (("train", TRAIN_EXAMPLES), ("valid", VALID_EXAMPLES))):
        raise RuntimeError("Insufficient distinct synthetic examples")
    directory.mkdir(parents=True, exist_ok=True)
    for split, examples in batches.items():
        file = directory / f"{split}.jsonl"
        with file.open("x", encoding="utf-8") as output:
            for example in examples:
                output.write(json.dumps(example) + "\n")
        print(split, len(examples), dict(Counter(
            json.loads(example["messages"][1]["content"])["action"] for example in examples
        )))


if __name__ == "__main__":
    main()

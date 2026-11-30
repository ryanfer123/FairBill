"""Fine-tune and score E2B on bounded billing source choices, with legacy replay."""

from argparse import ArgumentParser
from itertools import permutations
import json
from pathlib import Path
from random import Random
from time import perf_counter

from .gemma_training_data import build_examples
from .local_policy_models import JsonWorker

TOOLS = {
    "source_tariff": "Review a supported hospital tariff, then ask the patient to confirm campus, category and date",
    "source_insurance": "Check a settlement and obtain or verify the applicable insurance policy",
    "source_schemes": "Show official coverage routes for the selected city and ask the patient to verify eligibility",
}
FACTS = {
    "source_tariff": "A supported tariff code and date appear on a possible matching hospital invoice.",
    "source_insurance": "The current reviewed case has an open insurance deduction question.",
    "source_schemes": "A city coverage guide is available and no urgent deduction or matched tariff takes priority.",
}


def prompt(priority, menu):
    options = "\n".join(f"- {tool}: {TOOLS[tool]}" for tool in menu)
    return ("Choose the next useful tool from this billing workflow.\n"
            f"Case direction: {FACTS[priority]}\n"
            f"Available tools (each has passed its prerequisites):\n{options}\n"
            "Return only one compact JSON object with the action key.\n")


def examples():
    sets = {"train": [], "valid": [], "test": []}
    for target in TOOLS:
        menus = [menu for size in (2, 3) for menu in permutations(TOOLS, size) if target in menu]
        Random(87).shuffle(menus)
        for index, menu in enumerate(menus):
            split = "train" if index < 6 else "valid" if index < 8 else "test"
            sets[split].append((target, menu, prompt(target, menu)))
    return sets


def prepare(directory):
    splits = examples()
    legacy = build_examples()
    directory.mkdir(parents=True, exist_ok=True)
    for name, rows in splits.items():
        messages = [{"messages": [
            {"role": "user", "content": text},
            {"role": "assistant", "content": json.dumps({"action": target}, separators=(",", ":"))},
        ]} for target, _, text in rows]
        if name == "train":
            messages = messages * 3 + legacy[name][:36]
        elif name == "valid":
            messages += legacy[name][:6]
        Random(71).shuffle(messages)
        with (directory / f"{name}.jsonl").open("x") as stream:
            for example in messages:
                stream.write(json.dumps(example) + "\n")
        print(name, len(messages), flush=True)


def score(python, model, adapters, output):
    # Use the same worker and decoding as the legacy investigation comparison.
    from .gemma_distillation import evaluation_cases
    from .measure_gemma_adapter import compare

    worker_file = Path(__file__).with_name("measure_gemma_adapter.py")
    results = {}
    for label, adapter in adapters:
        worker = JsonWorker([str(python), str(worker_file), "--worker", str(model), str(adapter)], startup=90, stderr=None)
        try:
            traces = []
            for target, menu, text in examples()["test"]:
                start = perf_counter()
                answer = worker.exchange({"prompt": text}, 30)
                traces.append({"expected": target, "choices": menu, "selected": answer["action"],
                               "ms": round((perf_counter() - start) * 1_000), **answer})
        finally:
            worker.close()
        legacy = compare(python, model, adapter, evaluation_cases())
        correct = sum(item["selected"] == item["expected"] for item in traces)
        valid = sum(item["selected"] in item["choices"] for item in traces)
        results[label] = {"source_correct": correct, "source_valid": valid, "source_trials": traces, "legacy": legacy}
        print(label, correct, valid, len(traces), legacy["model_first_actions"], flush=True)
    output.write_text(json.dumps(results, indent=2) + "\n")


def main():
    parser = ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    data = modes.add_parser("prepare")
    data.add_argument("directory", type=Path)
    report = modes.add_parser("score")
    for flag in ("mlx-python", "model", "incumbent", "candidate", "output"):
        report.add_argument(f"--{flag}", type=Path, required=True)
    args = parser.parse_args()
    if args.mode == "prepare":
        prepare(args.directory)
    else:
        score(args.mlx_python, args.model, (("incumbent", args.incumbent), ("candidate", args.candidate)), args.output)


if __name__ == "__main__":
    main()

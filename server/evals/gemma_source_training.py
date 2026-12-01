"""Fine-tune and score E2B on bounded billing source choices, with legacy replay."""

from argparse import ArgumentParser
from itertools import combinations, permutations
import json
import re
from pathlib import Path
from random import Random
from time import perf_counter
from statistics import median

from .local_policy_models import Gemma, JsonWorker

TOOLS = {
    "source_tariff": "Review a supported hospital tariff, then ask the patient to confirm campus, category and date",
    "source_insurance": "Check a settlement and obtain or verify the applicable insurance policy",
    "source_schemes": "Show official coverage routes for the selected city and ask the patient to verify eligibility",
    "source_hospital": "Show the assistance desk and official source for the confirmed treatment hospital",
}
FACTS = {
    "source_tariff": "A supported tariff code and date appear on a possible matching hospital invoice.",
    "source_insurance": "The current reviewed case has an open insurance deduction question.",
    "source_schemes": "A city coverage guide is available and no urgent deduction or matched tariff takes priority.",
    "source_hospital": "The patient confirmed a treatment hospital with an official assistance source and no higher-priority billing question.",
}


def prompt(priority, menu):
    options = "\n".join(f"- {tool}: {TOOLS[tool]}" for tool in menu)
    return ("Choose the next useful tool from this billing workflow.\n"
            f"Case direction: {FACTS[priority]}\n"
            f"Available tools (each has passed its prerequisites):\n{options}\n"
            "Return only one compact JSON object with the action key.\n")


def hospital_examples():
    # Hold out entire tool combinations, including the four-tool menu.
    test_menus = {
        frozenset(("source_hospital", "source_insurance")),
        frozenset(("source_tariff", "source_schemes")),
        frozenset(TOOLS),
    }
    validation_menu = frozenset(("source_hospital", "source_insurance", "source_schemes"))
    sets = {"train": [], "valid": [], "test": []}
    for size in (2, 3, 4):
        for menu in combinations(TOOLS, size):
            unordered = frozenset(menu)
            split = "test" if unordered in test_menus else "valid" if unordered == validation_menu else "train"
            for target in menu:
                for order in (menu, menu[::-1]):
                    sets[split].append((target, order, prompt(target, order)))
    return sets


def examples(hospital=False):
    if hospital:
        return hospital_examples()
    original_tools = tuple(tool for tool in TOOLS if tool != "source_hospital")
    sets = {"train": [], "valid": [], "test": []}
    for target in original_tools:
        menus = [menu for size in (2, 3) for menu in permutations(original_tools, size) if target in menu]
        Random(87).shuffle(menus)
        for index, menu in enumerate(menus):
            split = "train" if index < 6 else "valid" if index < 8 else "test"
            sets[split].append((target, menu, prompt(target, menu)))
    return sets


def prepare(directory, hospital=False):
    from .gemma_training_data import build_examples

    splits = examples(hospital)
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


def score(python, model, adapters, output, hospital=False):
    # Use the same worker and decoding as the legacy investigation comparison.
    from .gemma_distillation import evaluation_cases
    from .measure_gemma_adapter import compare

    worker_file = Path(__file__).with_name("measure_gemma_adapter.py")
    results = {}
    for label, adapter in adapters:
        worker = JsonWorker([str(python), str(worker_file), "--worker", str(model), str(adapter)], startup=90, stderr=None)
        try:
            traces = []
            for target, menu, text in examples(hospital)["test"]:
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


def score_source_runtime(runtime):
    try:
        trials = []
        for target, menu, text in hospital_examples()["test"]:
            start = perf_counter()
            choice = runtime.select_action(text, menu)
            trials.append({"expected": target, "choices": menu, "selected": choice,
                           "ms": round((perf_counter() - start) * 1_000)})
    finally:
        runtime.close()
    return {
        "correct": sum(trial["selected"] == trial["expected"] for trial in trials),
        "valid": sum(trial["selected"] in trial["choices"] for trial in trials),
        "median_ms": median(trial["ms"] for trial in trials),
        "max_ms": max(trial["ms"] for trial in trials),
        "startup_ms": runtime.startup_ms, "peak_rss_mib": runtime.rss, "trials": trials,
    }


def score_gguf(binary, model, sha256, adapters, output, backend):
    results = {}
    for label, adapter in adapters:
        runtime = Gemma(binary, model, sha256, adapter=adapter, backend=backend, request_timeout=30)
        results[label] = score_source_runtime(runtime)
        print(label, {key: value for key, value in results[label].items() if key != "trials"}, flush=True)
    output.write_text(json.dumps(results, indent=2) + "\n")


def export_adapter(source, base, output):
    import numpy as np
    from gguf import GGUFReader, GGUFWriter
    from safetensors.numpy import load_file

    shapes = {tensor.name: tuple(tensor.shape) for tensor in GGUFReader(base).tensors}
    config = json.loads((source / "adapter_config.json").read_text())["lora_parameters"]
    rank, scale = config["rank"], config["scale"]
    weights = load_file(source / "adapters.safetensors")
    if rank != 4 or len(weights) != 16:
        raise ValueError("Expected the four-layer rank-four Q/O adapter")
    writer = GGUFWriter(output, "gemma4")
    writer.add_type("adapter")
    writer.add_string("adapter.type", "lora")
    writer.add_float32("adapter.lora.alpha", rank * scale)
    for key, array in sorted(weights.items()):
        match = re.fullmatch(r"language_model\.model\.layers\.(3[1-4])\.self_attn\.([qo])_proj\.lora_([ab])", key)
        if not match:
            raise ValueError(f"Unexpected adapter tensor: {key}")
        layer, projection, slot = match.groups()
        name = f"blk.{layer}.attn_{'q' if projection == 'q' else 'output'}.weight"
        base_in, base_out = shapes[name]
        expected = (base_in, rank) if slot == "a" else (rank, base_out)
        if array.shape != expected or not np.isfinite(array).all():
            raise ValueError(f"Invalid adapter tensor: {key}")
        writer.add_tensor(f"{name}.lora_{slot}", np.ascontiguousarray(array.T.astype(np.float32)))
    writer.write_header_to_file()
    writer.write_kv_data_to_file()
    writer.write_tensors_to_file()
    writer.close()


def main():
    parser = ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    data = modes.add_parser("prepare")
    data.add_argument("directory", type=Path)
    data.add_argument("--hospital", action="store_true")
    report = modes.add_parser("score")
    report.add_argument("--hospital", action="store_true")
    for flag in ("mlx-python", "model", "incumbent", "candidate", "output"):
        report.add_argument(f"--{flag}", type=Path, required=True)
    gguf = modes.add_parser("score-gguf")
    for flag in ("llama-server", "model", "incumbent", "candidate", "output"):
        gguf.add_argument(f"--{flag}", type=Path, required=True)
    gguf.add_argument("--sha256", required=True)
    gguf.add_argument("--backend", choices=("cpu", "metal"), default="cpu")
    teacher = modes.add_parser("score-teacher")
    for flag in ("llama-server", "model", "output"):
        teacher.add_argument(f"--{flag}", type=Path, required=True)
    teacher.add_argument("--backend", choices=("cpu", "metal"), default="metal")
    export = modes.add_parser("export-adapter")
    for flag in ("adapter", "model", "output"):
        export.add_argument(f"--{flag}", type=Path, required=True)
    args = parser.parse_args()
    if args.mode == "prepare":
        prepare(args.directory, args.hospital)
    elif args.mode == "export-adapter":
        export_adapter(args.adapter, args.model, args.output)
    elif args.mode == "score-teacher":
        from .gemma_distillation import E4B_SHA256

        score_gguf(args.llama_server, args.model, E4B_SHA256, (("e4b", None),), args.output, args.backend)
    else:
        adapters = (("incumbent", args.incumbent), ("candidate", args.candidate))
        if args.mode == "score":
            score(args.mlx_python, args.model, adapters, args.output, args.hospital)
        else:
            score_gguf(args.llama_server, args.model, args.sha256, adapters, args.output, args.backend)


if __name__ == "__main__":
    main()

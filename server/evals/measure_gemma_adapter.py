"""Compare a local E2B base and its LoRA adapter on the untouched fictional evaluation."""

from argparse import ArgumentParser
from collections import Counter
from contextlib import redirect_stdout
import json
from pathlib import Path
import sys
from time import perf_counter


def worker(model_path, adapter_path):
    with redirect_stdout(sys.stderr):
        import mlx.core as mx
        from mlx_lm import load, stream_generate
        from mlx_lm.sample_utils import make_sampler

        model, tokenizer = load(model_path, adapter_path=adapter_path,
                                tokenizer_config={"trust_remote_code": False})
    sampler = make_sampler(temp=0.0)
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        question = json.loads(line)
        prompt = tokenizer.apply_chat_template(
            [{"role": "user", "content": question["prompt"]}],
            tokenize=False, add_generation_prompt=True, enable_thinking=False,
        )
        with redirect_stdout(sys.stderr):
            chunks = list(stream_generate(model, tokenizer, prompt, sampler=sampler, max_tokens=32))
        output = "".join(chunk.text for chunk in chunks).strip()
        try:
            result = json.loads(output)
            action = result["action"] if isinstance(result, dict) and set(result) == {"action"} else None
        except (ValueError, TypeError):
            action = None
        print(json.dumps({"action": action, "tokens": chunks[-1].generation_tokens if chunks else 0,
                          "peak_allocated_mib": round(mx.get_peak_memory() / 1024**2, 1)}), flush=True)


def model_decision_metrics(result, fixtures):
    """Count first choices attributable to Gemma separately from workflow success."""
    first_actions = Counter(eligible=0, accepted=0, acceptable=0, unacceptable=0, fell_back=0)
    fallback_reasons = Counter()
    for ident, _, acceptable_first, *_ in fixtures:
        steps = result["case_results"][ident]["steps"]
        for step in steps:
            if step["source"] == "rules" and step["decision"] != "routine":
                fallback_reasons[step["decision"]] += 1
        if not steps or steps[0]["decision"] == "routine":
            continue
        first_actions["eligible"] += 1
        first = steps[0]
        if first["source"] != "gemma":
            first_actions["fell_back"] += 1
            continue
        first_actions["accepted"] += 1
        first_actions["acceptable" if first["action"] in acceptable_first else "unacceptable"] += 1
    return {
        "model_first_actions": dict(first_actions),
        "model_fallback_reasons": dict(fallback_reasons),
    }


def compare(python, model, adapter, fixtures):
    from .gemma_training_data import training_prompt
    from .investigation_policy import Decision
    from .local_policy_models import JsonWorker
    from .run_investigation_policy import measure

    class LocalMLX:
        def __init__(self):
            command = [python, __file__, "--worker", model]
            if adapter is not None:
                command.append(adapter)
            start = perf_counter()
            self.worker = JsonWorker(command, startup=90, stderr=None)
            self.startup_ms = round((perf_counter() - start) * 1000, 1)
            self.calls = 0
            self.rss = None
            self.allocated = 0
            self.tokens = 0

        def __call__(self, menu):
            if self.worker.proc.poll() is not None:
                raise RuntimeError("Local MLX worker unavailable")
            self.calls += 1
            result = self.worker.exchange({"prompt": training_prompt(menu)}, 30)
            self.allocated = max(self.allocated, result["peak_allocated_mib"])
            self.tokens += result["tokens"]
            action = result["action"]
            return Decision(menu.revision, action) if isinstance(action, str) else None

    selector = LocalMLX()
    try:
        result = measure("gemma", fixtures, primary=selector, ambiguous_only=True, gemma=selector)
        result.update(mlx_peak_allocated_mib=selector.allocated, generated_tokens=selector.tokens)
        result.update(model_decision_metrics(result, fixtures))
        return result
    finally:
        selector.worker.close()


def main():
    from .investigation_holdout import heldout

    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--mlx-python", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--adapter", type=Path)
    parser.add_argument("--adapter-first", action="store_true", help="Run the LoRA arm before the base arm")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.adapter_first and args.adapter is None:
        parser.error("--adapter-first requires --adapter")
    fixtures = heldout()
    variants = [("mlx_base", None)]
    if args.adapter is not None:
        variants.append(("mlx_lora", args.adapter))
    if args.adapter_first:
        variants.reverse()
    results = {tag: compare(args.mlx_python.absolute(), args.model, adapter, fixtures)
               for tag, adapter in variants}
    args.output.write_text(json.dumps(results, indent=2) + "\n")
    print(json.dumps({tag: {key: value for key, value in result.items() if key != "case_results"}
                      for tag, result in results.items()}, indent=2))


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--worker":
        worker(sys.argv[2], sys.argv[3] if len(sys.argv) == 4 else None)
    else:
        main()

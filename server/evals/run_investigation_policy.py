"""Compare next investigation actions on fixed fictional cases."""

from argparse import ArgumentParser
from collections import Counter
from contextlib import ExitStack
import json
from math import ceil
from pathlib import Path
from statistics import median
from time import perf_counter

from .investigation_holdout import heldout
from .investigation_policy import CHECKS, Decision, run, rules
from .local_policy_models import Decide, Gemma, JsonWorker

HERE = Path(__file__).parent


def measure(name, fixtures, *, enabled=True, **options):
    scores = Counter(good_first=0, missed_checks=0, clean_false_flags=0, redundant_checks=0,
                     missed_findings=0, unexpected_findings=0, missed_withdrawals=0)
    sources, reasons, case_times, decision_times, per_case = Counter(), Counter(), [], [], {}
    for ident, case, first, important, useful, active, withdrawn in fixtures:
        start = perf_counter()
        result = run(case, case["revision"], enabled=enabled,
                     primary_name="gliner" if name == "hybrid" else name, **options)
        case_times.append(round((perf_counter() - start) * 1000, 3))
        steps = result["steps"]
        calculated = result if enabled else result["case"]
        outcome = [f["check"] for f in calculated["findings"] if f["status"] == "active"]
        cleared = [f["check"] for f in calculated["findings"] if f["status"] == "withdrawn"]
        actions = [step["action"] for step in steps]
        checks = [action for action in actions if action in CHECKS]
        scores["good_first"] += bool(actions and actions[0] in first)
        scores["missed_checks"] += len(set(important) - set(checks))
        scores["redundant_checks"] += sum(action not in useful for action in checks) + len(checks) - len(set(checks))
        scores["clean_false_flags"] += len(outcome) if ident.startswith("clean_") else 0
        scores["missed_findings"] += len(set(active) - set(outcome))
        scores["unexpected_findings"] += sum(action not in active for action in outcome)
        scores["missed_withdrawals"] += len(set(withdrawn) - set(cleared))
        sources.update(step["source"] for step in steps)
        reasons.update(step["decision"] for step in steps)
        decision_times.extend(step["decision_ms"] for step in steps)
        per_case[ident] = {"steps": steps, "stop": result["stop"],
                           "unchecked": result.get("unchecked", []), "active_checks": outcome,
                           "withdrawn_checks": cleared, "scenario": {
                               key: value for key, value in (calculated["scenario"] or {}).items()
                               if key in ("billed", "conditional", "adjustments", "reconciled", "unresolved_deduction")
                           } or None}
    if not enabled:
        for metric in ("good_first", "missed_checks", "redundant_checks"):
            scores[metric] = None
    return {"cases": len(fixtures), "important_checks": sum(len(row[3]) for row in fixtures),
            **scores, "sources": dict(sources), "decisions": dict(reasons),
            "case_p50_ms": median(case_times), "case_p95_ms": sorted(case_times)[ceil(len(case_times) * 0.95) - 1],
            "decision_p50_ms": median(decision_times) if decision_times else None, "case_results": per_case}


def run_mode(mode, args, fixtures, parser):
    with ExitStack() as resources:
        options = {}
        unavailable = []

        def start(name, factory):
            try:
                model = factory()
            except (OSError, TimeoutError, ValueError, RuntimeError) as error:
                unavailable.append({"model": name, "error": type(error).__name__})
                return None
            resources.callback(model.close)
            return model

        if mode == "rules":
            options["primary"] = rules
        if mode == "bundled":
            worker = JsonWorker(["node", HERE / "bundled_ranker.cjs"], startup=10, stderr=None)
            resources.callback(worker.close)

            def bundled(menu, snapshot):
                # The JS runner gets the same already parsed fictional snapshot as the app.
                clean = {**snapshot, "documents": [
                    {key: doc[key] for key in ("id", "kind", "sha256", "confirmed", "rows")}
                    for doc in snapshot["documents"]
                ]}
                action = worker.exchange({"snapshot": clean, "actions": menu.actions}, 5).get("action")
                return Decision(menu.revision, action) if action is not None else None
            options["bundled"] = bundled
        if mode in ("gliner", "gliner-q4", "hybrid"):
            if not args.gliner_python or not args.gliner_dir:
                parser.error("GLiNER requires --gliner-python and --gliner-dir")
            if mode == "gliner-q4" and not args.gliner_onnx_dir:
                parser.error("Quantized Decide requires --gliner-onnx-dir")
            onnx = args.gliner_onnx_dir.resolve() if args.gliner_onnx_dir and mode != "gliner" else None
            decide = start("gliner", lambda: Decide(
                args.gliner_python.absolute(), args.gliner_dir.resolve(), onnx=onnx, stderr=None,
            ))
            options["primary"] = decide
        if mode in ("gemma", "hybrid"):
            if not args.gemma_binary or not args.gemma_weights:
                parser.error("Gemma requires --gemma-binary and --gemma-weights")
            gemma = start("gemma", lambda: Gemma(
                args.gemma_binary.resolve(), args.gemma_weights.resolve(), stderr=None,
            ))
            options["optional" if mode == "hybrid" else "primary"] = gemma
        result = measure(mode, fixtures, **options)
        if mode in ("gliner", "gliner-q4", "hybrid") and decide is not None:
            result.update(gliner_startup_ms=decide.startup_ms, gliner_peak_rss_mib=decide.rss,
                          gliner_format="q4f16 ONNX" if onnx else "F32 safetensors")
        if mode in ("gemma", "hybrid") and gemma is not None:
            result.update(gemma_startup_ms=gemma.startup_ms, gemma_sampled_rss_mib=gemma.rss)
        if unavailable:
            result["model_start_failures"] = unavailable
        return result


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--enable-local-policy", action="store_true")
    parser.add_argument("--mode", choices=("rules", "bundled", "gliner", "gliner-q4", "gemma", "hybrid"), action="append")
    parser.add_argument("--gliner-python", type=Path)
    parser.add_argument("--gliner-dir", type=Path)
    parser.add_argument("--gliner-onnx-dir", type=Path)
    parser.add_argument("--gemma-binary", type=Path)
    parser.add_argument("--gemma-weights", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    fixtures = heldout()  # No option to load patient or arbitrary records.
    modes = args.mode or ["rules", "bundled"]
    results = ({mode: run_mode(mode, args, fixtures, parser) for mode in modes} if args.enable_local_policy
               else {"existing_review": measure("rules", fixtures, enabled=False)})
    if args.output:
        args.output.write_text(json.dumps(results, indent=2) + "\n")
    print(json.dumps({mode: {key: value for key, value in result.items() if key != "case_results"}
                      for mode, result in results.items()}, indent=2))


if __name__ == "__main__":
    main()

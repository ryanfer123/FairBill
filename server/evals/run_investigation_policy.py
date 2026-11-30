"""Compare next investigation actions on fixed fictional cases."""

from argparse import ArgumentParser
from collections import Counter
from contextlib import ExitStack
import json
from math import ceil
from pathlib import Path
import re
from statistics import median
from time import perf_counter

from .investigation_holdout import heldout
from .investigation_policy import CHECKS, Decision, run, rules
from .local_policy_models import Gemma, JsonWorker

HERE = Path(__file__).parent


def measure(name, fixtures, *, enabled=True, gemma=None, **options):
    scores = Counter(good_first=0, missed_checks=0, clean_false_flags=0, redundant_checks=0,
                     missed_findings=0, unexpected_findings=0, missed_withdrawals=0)
    sources, reasons, case_times, decision_times, per_case = Counter(), Counter(), [], [], {}
    model_case_times = []
    for ident, case, first, important, useful, active, withdrawn in fixtures:
        previous_calls = gemma.calls if gemma else 0
        start = perf_counter()
        result = run(case, case["revision"], enabled=enabled, primary_name=name, **options)
        elapsed = round((perf_counter() - start) * 1000, 3)
        case_times.append(elapsed)
        model_called = gemma is not None and gemma.calls > previous_calls
        if model_called:
            model_case_times.append(elapsed)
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
                           "case_ms": elapsed, "gemma_called": model_called,
                           "withdrawn_checks": cleared, "scenario": {
                               key: value for key, value in (calculated["scenario"] or {}).items()
                               if key in ("billed", "conditional", "adjustments", "reconciled", "unresolved_deduction")
                           } or None}
    if not enabled:
        for metric in ("good_first", "missed_checks", "redundant_checks"):
            scores[metric] = None
    result = {"cases": len(fixtures), "important_checks": sum(len(row[3]) for row in fixtures),
              **scores, "sources": dict(sources), "decisions": dict(reasons),
              "case_p50_ms": median(case_times), "case_p95_ms": percentile_95(case_times),
              "decision_p50_ms": median(decision_times) if decision_times else None, "case_results": per_case}
    if gemma is not None:
        warm = model_case_times[1:]
        result.update(gemma_calls=gemma.calls, gemma_cases=len(model_case_times),
                      gemma_startup_ms=gemma.startup_ms, gemma_peak_sampled_rss_mib=gemma.rss,
                      gemma_cold_first_case_ms=(round(gemma.startup_ms + model_case_times[0], 3)
                                                if model_case_times else None),
                      gemma_warm_cases=len(warm), gemma_warm_case_p50_ms=median(warm) if warm else None,
                      gemma_warm_case_p95_ms=percentile_95(warm) if warm else None)
    return result


def percentile_95(values):
    return sorted(values)[ceil(len(values) * 0.95) - 1]


def run_mode(mode, args, fixtures, checkpoint=None):
    with ExitStack() as resources:
        options = {}
        gemma = None
        unavailable = None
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
        if mode == "gemma":
            variant, weights, digest = checkpoint
            options["ambiguous_only"] = True
            try:
                gemma = Gemma(args.gemma_binary, weights, digest,
                              request_timeout=args.gemma_request_timeout, backend=args.gemma_backend, stderr=None)
            except (OSError, ValueError, RuntimeError) as error:
                unavailable = {"model": variant, "error": type(error).__name__}
            else:
                resources.callback(gemma.close)
                options["primary"] = gemma
        result = measure(mode, fixtures, gemma=gemma, **options)
        if checkpoint:
            status = "model_unavailable" if gemma is None else (
                "benchmark_run" if result["sources"].get("gemma") else "no_valid_model_decisions"
            )
            result.update(gemma_variant=variant, gemma_checkpoint=weights.name, gemma_sha256=digest,
                          gemma_backend=args.gemma_backend, gemma_request_timeout_s=args.gemma_request_timeout, status=status)
        if unavailable:
            result["model_start_failure"] = unavailable
        return result


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--enable-local-policy", action="store_true")
    parser.add_argument("--mode", choices=("rules", "bundled", "gemma"), action="append")
    parser.add_argument("--gemma-binary", type=Path)
    parser.add_argument("--gemma-backend", choices=("cpu", "metal"), default="cpu")
    parser.add_argument("--gemma-request-timeout", type=float, default=8,
                        help="Per-decision deadline for the local experiment, in seconds (default: 8)")
    parser.add_argument("--gemma-checkpoint", action="append", nargs=3,
                        metavar=("VARIANT", "WEIGHTS", "SHA256"), default=[])
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    fixtures = heldout()  # No option to load patient or arbitrary records.
    modes = args.mode or ["rules", "bundled"]
    if not args.enable_local_policy:
        results = {"existing_review": measure("rules", fixtures, enabled=False)}
    else:
        checkpoints = {}
        if "gemma" in modes:
            if not 0 < args.gemma_request_timeout <= 60:
                parser.error("Gemma request timeout must be between 0 and 60 seconds")
            if not args.gemma_binary or not args.gemma_checkpoint:
                parser.error("Gemma requires --gemma-binary and at least one --gemma-checkpoint")
            for variant, weights, digest in args.gemma_checkpoint:
                if variant not in ("E4B", "E2B") or variant in checkpoints or not re.fullmatch(r"[a-f0-9]{64}", digest):
                    parser.error("Specify each E4B or E2B checkpoint once with a lowercase SHA-256")
                checkpoints[variant] = (variant, Path(weights).resolve(), digest)
            args.gemma_binary = args.gemma_binary.resolve()
        results = {mode: run_mode(mode, args, fixtures) for mode in modes if mode != "gemma"}
        if "gemma" in modes:
            for variant in ("E4B", "E2B"):
                if variant in checkpoints:
                    results[f"gemma_{variant.lower()}"] = run_mode("gemma", args, fixtures, checkpoints[variant])
    if args.output:
        args.output.write_text(json.dumps(results, indent=2) + "\n")
    print(json.dumps({mode: {key: value for key, value in result.items() if key != "case_results"}
                      for mode, result in results.items()}, indent=2))


if __name__ == "__main__":
    main()

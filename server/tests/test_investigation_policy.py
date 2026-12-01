from copy import deepcopy

import pytest

from evals import investigation_policy
from evals.investigation_holdout import added_order, heldout, lab
from evals.investigation_policy import Decision, MAX_STEPS, run, rules
from fairbill import investigation, rules as production_rules


def test_flag_off_uses_existing_review(monkeypatch):
    monkeypatch.setattr(production_rules, "now", lambda: "same-clock")
    monkeypatch.setattr(investigation, "now", lambda: "same-clock")
    case = lab()
    expected = deepcopy(case)
    production_rules.run_rules(expected, allow_model=False, allow_fictional=False)

    def reject_model(_):
        pytest.fail("The disabled experiment called a model")
    result = run(case, 1, primary=reject_model)
    assert result["case"] == expected
    assert case["findings"] == []
    assert result["steps"] == []


def test_rerun_with_second_lab_order_keeps_quantity_and_exact_paise():
    menus = []

    def observe(menu):
        menus.append(menu)
        return rules(menu)
    result = run(added_order(), 2, enabled=True, primary=observe)
    assert [step["action"] for step in result["steps"]] == ["duplicates", "quantities", "stop"]
    assert "duplicates" not in menus[1].actions
    assert "Active questions by check: quantities" in menus[2].facts
    assert {item["check"]: item["status"] for item in result["findings"]} == {
        "duplicates": "withdrawn", "quantities": "active",
    }
    assert result["scenario"]["billed"] == 120_000
    assert result["scenario"]["conditional"] == 110_000
    assert any(ref["document_id"] == "service-b" for ref in result["steps"][0]["evidence"])
    assert not any("Blood count" in fact or "service-a" in fact for menu in menus for fact in menu.facts)


def test_stale_and_unconfirmed_snapshots_are_rejected():
    with pytest.raises(ValueError, match="Stale"):
        run(lab(), 2, enabled=True)
    case = lab()
    case["documents"][0]["confirmed"] = False
    with pytest.raises(ValueError, match="confirmed"):
        run(case, 1, enabled=True)


def test_revision_changed_while_selecting_does_not_run_tool(monkeypatch):
    current = [1]

    def model(menu):
        current[0] = 2
        return rules(menu)

    def unexpected(*_):
        pytest.fail("An action ran on a stale revision")
    monkeypatch.setitem(production_rules.RULES, "duplicates", unexpected)
    result = run(lab(), 1, enabled=True, primary=model, live_revision=lambda: current[0])
    assert result["stop"] == "stale_case"
    assert result["steps"] == []
    assert result["scenario"] is None


@pytest.mark.parametrize(("bad", "reason"), [
    ({"action": "duplicates", "revision": 1}, "invalid"),
    (Decision(1, "send_email"), "invalid"),
    (Decision(9, "duplicates"), "stale_decision"),
    (None, "abstained"),
])
def test_malformed_stale_and_abstaining_decisions_fall_back(bad, reason):
    result = run(lab(), 1, enabled=True, primary=lambda _: bad)
    assert result["steps"][0]["decision"] == reason
    assert result["steps"][0]["source"] == "rules"
    assert result["steps"][0]["action"] == "duplicates"


def test_gemma_stays_off_the_fast_path_and_timed_out_steps_use_rules():
    menus = []

    def timeout(menu):
        menus.append(menu)
        raise TimeoutError

    result = run(lab(), 1, enabled=True, primary=timeout, primary_name="gemma", ambiguous_only=True)
    assert [step["source"] for step in result["steps"]] == ["rules", "rules", "rules"]
    assert [step["decision"] for step in result["steps"]] == ["timeout", "routine", "routine"]
    assert len(menus) == 1 and menus[0].ambiguous


def test_repeat_attempt_is_rejected_and_budget_is_hard():
    _, case, *_ = next(row for row in heldout() if row[0] == "independent_document_types")
    result = run(case, 1, enabled=True, primary=lambda menu: Decision(menu.revision, "duplicates"))
    assert len(result["steps"]) == MAX_STEPS
    assert len({step["action"] for step in result["steps"]}) == MAX_STEPS
    assert result["steps"][1]["decision"] == "invalid"
    assert result["stop"] == "budget"


def test_missing_and_conflicting_evidence_remain_questions():
    cases = {row[0]: row[1] for row in heldout()}
    for key in ("missing_quantity_match", "conflicting_quantity"):
        result = run(cases[key], 1, enabled=True, primary=rules)
        assert result["stop"] == "ask_service_record"
        assert not any(f["check"] == "quantities" and f["status"] == "active" for f in result["findings"])


def test_unverified_tool_result_is_rejected(monkeypatch):
    real = production_rules.RULES["duplicates"]

    def bad(rows, loaded):
        results = real(rows, loaded)
        results[0]["evidence"][0]["line"] = 999
        return results
    monkeypatch.setitem(production_rules.RULES, "duplicates", bad)
    with pytest.raises(ValueError, match="does not match"):
        run(lab(), 1, enabled=True, primary=rules)


def test_worker_timeout_kills_the_process_before_reusing_it():
    import sys
    from evals.local_policy_models import JsonWorker

    worker = JsonWorker([sys.executable, "-c", "import time; input(); time.sleep(10)"])
    try:
        with pytest.raises(TimeoutError):
            worker.exchange({"fictional": True}, 0.1)
        assert worker.proc.poll() is not None
    finally:
        worker.close()


def test_stop_waits_for_available_checks():
    result = run(lab(), 1, enabled=True, primary=lambda menu: Decision(menu.revision, "stop"))
    assert [(step["action"], step["decision"]) for step in result["steps"]] == [
        ("duplicates", "checks_pending"), ("quantities", "checks_pending"), ("stop", "selected"),
    ]
    assert result["unchecked"] == []
    assert result["scenario"]["conditional"] == 60_000


def test_evidence_request_waits_for_other_checks():
    from evals.gemma_training_data import synthetic_snapshot

    case = synthetic_snapshot(6, 0, 0, 1, False, True)

    def premature_request(menu):
        action = "ask_service_record" if "ask_service_record" in menu.actions else "duplicates"
        return Decision(menu.revision, action)

    result = run(case, 1, enabled=True, primary=premature_request)
    assert [(step["action"], step["decision"]) for step in result["steps"]] == [
        ("duplicates", "selected"), ("line_arithmetic", "checks_pending"),
        ("patient_report", "checks_pending"), ("ask_service_record", "selected"),
    ]
    assert result["unchecked"] == []
    assert {f["check"] for f in result["findings"]} == {"duplicates", "line_arithmetic", "patient_report"}


def test_exhausted_budget_hides_incomplete_scenario(monkeypatch):
    monkeypatch.setattr(investigation_policy, "MAX_STEPS", 1)
    result = run(lab(), 1, enabled=True, primary=rules)
    assert result["stop"] == "budget"
    assert result["unchecked"] == ["quantities"]
    assert result["scenario"] is None


def test_gemma_selects_one_ambiguous_check_and_rules_finish_the_revision():
    called = []

    def model(menu):
        called.append(menu.actions)
        return Decision(menu.revision, "quantities")

    result = run(lab(), 1, enabled=True, primary=model, primary_name="gemma", ambiguous_only=True)
    assert called == [("duplicates", "quantities", "stop")]
    assert [(step["action"], step["source"]) for step in result["steps"]] == [
        ("quantities", "gemma"), ("duplicates", "rules"), ("stop", "rules"),
    ]
    assert result["scenario"]["conditional"] == 60_000


def test_adapter_benchmark_separates_model_accuracy_from_rules_fallback():
    from evals.measure_gemma_adapter import model_decision_metrics
    from evals.run_investigation_policy import measure

    fixtures = [row for row in heldout() if row[0] in ("first_lab_order", "clean_invoice")]
    accepted = measure("gemma", fixtures, primary=rules, ambiguous_only=True)
    abstained = measure("gemma", fixtures, primary=lambda _: None, ambiguous_only=True)

    assert accepted["good_first"] == abstained["good_first"] == 2
    assert model_decision_metrics(accepted, fixtures) == {
        "model_first_actions": dict(eligible=1, accepted=1, acceptable=1, unacceptable=0, fell_back=0),
        "model_fallback_reasons": {},
    }
    assert model_decision_metrics(abstained, fixtures) == {
        "model_first_actions": dict(eligible=1, accepted=0, acceptable=0, unacceptable=0, fell_back=1),
        "model_fallback_reasons": {"abstained": 1},
    }


def test_gemma_rejects_the_wrong_checkpoint_before_starting(tmp_path):
    from evals.local_policy_models import Gemma

    checkpoint = tmp_path / "candidate.gguf"
    checkpoint.write_bytes(b"fictional placeholder for the checksum test")
    with pytest.raises(ValueError, match="Checksum mismatch"):
        Gemma(tmp_path / "never-started", checkpoint, "0" * 64)


def test_synthetic_adapter_examples_exclude_every_reachable_heldout_prompt():
    import json

    from evals.gemma_training_data import TRAIN_EXAMPLES, VALID_EXAMPLES, build_examples, heldout_prompts

    batches = build_examples()
    assert [len(batches["train"]), len(batches["valid"])] == [TRAIN_EXAMPLES, VALID_EXAMPLES]
    seen = heldout_prompts()
    for examples in batches.values():
        for example in examples:
            request, answer = example["messages"]
            prompt = request["content"]
            assert prompt not in seen
            seen.add(prompt)
            action = json.loads(answer["content"])["action"]
            assert f"\n{action}: " in prompt


def test_teacher_data_uses_verified_labels_and_a_matched_control(tmp_path):
    import json

    from evals.gemma_distillation import evaluation_cases, label_data, teacher_menus
    from evals.gemma_training_data import heldout_prompts, training_prompt
    from evals.investigation_policy import CHECKS

    seen = []
    # Alternate a deliberately unusable answer with a valid different ranking.
    def teacher(menu):
        seen.append(menu)
        choices = [action for action in menu.actions if action in CHECKS]
        if len(seen) % 2 and len(choices) > 1:
            return Decision(menu.revision, choices[1])
        return Decision(menu.revision, "stop")

    assert training_prompt(next(teacher_menus())) not in heldout_prompts(evaluation_cases())
    label_data(tmp_path / "trial", teacher)
    directory = tmp_path / "trial"
    control, distilled = (
        [json.loads(line)["messages"] for line in (directory / label / "train.jsonl").read_text().splitlines()]
        for label in ("rules", "teacher")
    )
    assert [sample[0] for sample in control] == [sample[0] for sample in distilled]
    assert (directory / "rules/valid.jsonl").read_bytes() == (directory / "teacher/valid.jsonl").read_bytes()
    audit = json.loads((directory / "teacher-audit.json").read_text())
    assert audit["rejected"] > 0
    assert sum(a[1] != b[1] for a, b in zip(control, distilled, strict=True)) == audit["differs_from_rules"] > 0


def test_hospital_source_training_holds_out_complete_tool_combinations():
    from evals.gemma_source_training import hospital_examples

    splits = hospital_examples()
    combinations = {
        name: {frozenset(menu) for _, menu, _ in examples}
        for name, examples in splits.items()
    }
    assert not combinations["test"] & (combinations["train"] | combinations["valid"])
    assert not combinations["train"] & combinations["valid"]
    assert len(splits["test"]) == 16
    assert any(len(menu) == 4 and target == "source_hospital" for target, menu, _ in splits["test"])

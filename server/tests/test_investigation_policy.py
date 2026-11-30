from copy import deepcopy

import pytest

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
    result = run(case, 1, primary=reject_model, optional=reject_model)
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


def test_timed_out_primary_falls_back_only_in_ambiguous_states():
    invoked = []

    def timeout(_):
        raise TimeoutError

    def gemma(menu):
        invoked.append(menu.actions)
        return Decision(menu.revision, "quantities")
    result = run(lab(), 1, enabled=True, primary=timeout, optional=gemma)
    assert [step["source"] for step in result["steps"]] == ["gemma", "rules", "rules"]
    assert result["steps"][0]["decision"] == "timeout/selected"
    assert len(invoked) == 1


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


def test_early_stop_reports_incomplete_and_hides_totals():
    result = run(lab(), 1, enabled=True, primary=lambda menu: Decision(menu.revision, "stop"))
    assert result["stop"] == "stop"
    assert result["unchecked"] == ["duplicates", "quantities"]
    assert result["scenario"] is None
    assert result["findings"] == []

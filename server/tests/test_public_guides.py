from fastapi.testclient import TestClient

from fairbill.hosted_app import app


def test_privacy_notice_uses_configured_contact_and_links_to_data_controls(monkeypatch):
    monkeypatch.setenv("FAIRBILL_PROFILE", "hosted")
    monkeypatch.setenv("FAIRBILL_PRIVACY_CONTACT", "privacy+fairbill@example.invalid")

    with TestClient(app) as client:
        response = client.get("/privacy")
        assert response.status_code == 200
        assert 'href="mailto:privacy+fairbill@example.invalid"' in response.text
        assert 'href="/delete-account"' in response.text
        assert 'href="/help-contacts"' in response.text
        assert "30 days from case creation" in response.text
        assert response.headers["cache-control"] == "no-store"

        monkeypatch.setenv("FAIRBILL_PRIVACY_CONTACT", 'privacy@example.invalid" onclick="alert(1)')
        rejected = client.get("/privacy")
        assert rejected.status_code == 503
        assert "onclick" not in rejected.text


def test_contacts_are_public_and_use_official_destinations(monkeypatch):
    monkeypatch.setenv("FAIRBILL_PROFILE", "hosted")

    with TestClient(app) as client:
        response = client.get("/help-contacts")
        assert response.status_code == 200
        for target in (
            "tel:155255", "https://bimabharosa.irdai.gov.in/Home/CallCenter",
            "tel:14555", "https://cgrms.pmjay.gov.in/",
            "tel:1915", "https://consumerhelpline.gov.in/public/",
            "/privacy#privacy-contact",
        ):
            assert f'href="{target}"' in response.text
        assert "<script" not in response.text and "<form" not in response.text
        assert response.headers["referrer-policy"] == "no-referrer"
        assert "default-src 'none'" in response.headers["content-security-policy"]

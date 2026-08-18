from __future__ import annotations

from src.providers.ai.factory import get_ai_provider
from src.providers.ai.fixture_ai_provider import FixtureAIProvider


class _Cfg:
    ai_provider = "fixture"


def test_factory_returns_fixture_provider_for_ai_provider_fixture():
    provider = get_ai_provider(_Cfg())
    assert isinstance(provider, FixtureAIProvider)


def test_default_fixture_returns_one_relevant_candidate_event():
    provider = FixtureAIProvider()
    result = provider.classify_and_extract("v1", "some ocr text", {})

    assert result["isAcademicallyRelevant"] is True
    assert len(result["events"]) == 1
    assert result["events"][0]["eventType"] == "EXAM"
    assert result["model"] == "fixture"
    assert result["promptVersion"] == "v1"


def test_custom_fixture_result_is_returned_verbatim():
    custom = {"isAcademicallyRelevant": False, "events": []}
    provider = FixtureAIProvider(result=custom)
    result = provider.classify_and_extract("v1", "", {})
    assert result["isAcademicallyRelevant"] is False
    assert result["events"] == []

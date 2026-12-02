"""Generators (D10): reply parsing, program validation, retries against an OpenAI-compatible endpoint."""

from __future__ import annotations

import json

import httpx
import pytest

from era_runner.engine.generators import (
    GenerationError,
    LLMConfig,
    OpenAICompatibleGenerator,
    ScriptedGenerator,
    build_generator,
    parse_reply,
    validate_program,
)
from era_runner.engine.interfaces import GenerationContext
from era_runner.vendor.era import futs as era_futs
from helpers import INITIAL_PROGRAM, prog

CONTEXT = GenerationContext(
    editable="solution.py", entry_point="train_and_predict", primary_metric="rmse", direction="min"
)
PROBLEM = era_futs.Problem("tiny")
PARENT = era_futs.Solution(INITIAL_PROGRAM)

GOOD_PROGRAM = "def train_and_predict(train_path, test_path):\n    return 1\n"
JSON_REPLY = json.dumps({"hypothesis": "use a better model", "changes": ["swap the model"], "program": GOOD_PROGRAM})


def _reply(content: str, status: int = 200) -> httpx.Response:
    return httpx.Response(
        status,
        json={
            "choices": [{"message": {"content": content}}],
            "usage": {"prompt_tokens": 11, "completion_tokens": 7},
        },
    )


def _generator(responses: list[httpx.Response]):
    requests: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append({"headers": dict(request.headers), "body": json.loads(request.content)})
        return responses.pop(0)

    config = LLMConfig(
        base_url="https://llm.invalid/v1", api_key="secret-key", model="test-model", retries=2, backoff_sec=0
    )
    return OpenAICompatibleGenerator(config, transport=httpx.MockTransport(handler)), requests


# ---- parsing ------------------------------------------------------------------------------------


def test_json_reply_is_parsed():
    hypothesis, changes, program = parse_reply(JSON_REPLY)
    assert (hypothesis, changes, program) == ("use a better model", ["swap the model"], GOOD_PROGRAM)


def test_json_reply_inside_a_fence_is_parsed():
    assert parse_reply(f"```json\n{JSON_REPLY}\n```")[2] == GOOD_PROGRAM


def test_a_bare_python_block_becomes_the_program_and_the_heading_the_hypothesis():
    reply = "## Idea\nUse ridge regression.\n```python\n" + GOOD_PROGRAM + "```\nGood luck."
    hypothesis, changes, program = parse_reply(reply)
    assert program == GOOD_PROGRAM and "Use ridge regression." in hypothesis and changes == []


def test_a_reply_without_a_program_is_rejected():
    assert parse_reply("Sorry, I cannot help with that.") is None


# ---- validation ---------------------------------------------------------------------------------


def test_validate_program_accepts_a_definition_of_the_entry_point():
    assert validate_program(GOOD_PROGRAM, "train_and_predict") is None
    assert validate_program("class Trainer:\n    pass\n", "Trainer") is None
    assert validate_program("VALUE = 3\n", "VALUE") is None


def test_validate_program_rejects_broken_programs():
    assert "syntax error" in validate_program("def train_and_predict(:\n", "train_and_predict")
    assert "does not define" in validate_program("def other(): pass\n", "train_and_predict")


# ---- the endpoint -------------------------------------------------------------------------------


def test_draw_sends_the_prompt_and_returns_the_draft():
    generator, requests = _generator([_reply(JSON_REPLY)])
    draft = generator.draw(PROBLEM, PARENT, -0.7, CONTEXT)
    assert draft.program == GOOD_PROGRAM and draft.hypothesis == "use a better model"
    assert draft.model == "test-model" and draft.usage == {"prompt_tokens": 11, "completion_tokens": 7}
    (request,) = requests
    assert request["headers"]["authorization"] == "Bearer secret-key"
    assert request["body"]["model"] == "test-model"
    assert request["body"]["messages"][0]["role"] == "system"
    user = request["body"]["messages"][1]["content"]
    assert "train_and_predict" in user and "MedHouseVal" not in user


def test_an_invalid_reply_is_reasked_with_feedback():
    invalid = json.dumps({"hypothesis": "x", "changes": [], "program": "def other(): pass\n"})
    generator, requests = _generator([_reply(invalid), _reply(JSON_REPLY)])
    draft = generator.draw(PROBLEM, PARENT, -0.7, CONTEXT)
    assert draft.program == GOOD_PROGRAM
    assert len(requests) == 2
    feedback = requests[1]["body"]["messages"]
    assert feedback[2]["role"] == "assistant" and feedback[3]["role"] == "user"
    assert "rejected" in feedback[3]["content"] and "does not define" in feedback[3]["content"]


def test_the_error_log_of_the_parent_is_in_the_prompt():
    context = GenerationContext(**{**CONTEXT.__dict__, "last_error_log": "Traceback: boom"})
    generator, requests = _generator([_reply(JSON_REPLY)])
    generator.draw(PROBLEM, PARENT, -1000.0, context)
    assert "Traceback: boom" in requests[0]["body"]["messages"][1]["content"]


def test_a_server_error_is_retried():
    generator, requests = _generator([_reply("upstream busy", status=503), _reply(JSON_REPLY)])
    assert generator.draw(PROBLEM, PARENT, -0.7, CONTEXT).program == GOOD_PROGRAM
    assert len(requests) == 2


def test_a_permanent_server_error_is_a_generation_error():
    generator, requests = _generator([_reply("down", status=500)] * 3)
    with pytest.raises(GenerationError, match="endpoint failed after 3 attempts"):
        generator.draw(PROBLEM, PARENT, -0.7, CONTEXT)
    assert len(requests) == 3


def test_replies_that_never_validate_are_a_generation_error():
    generator, requests = _generator([_reply("no program here")] * 3)
    with pytest.raises(GenerationError, match="no valid program after 3 attempts"):
        generator.draw(PROBLEM, PARENT, -0.7, CONTEXT)


# ---- configuration -----------------------------------------------------------------------------


def test_llm_config_reads_the_environment_and_never_defaults_a_key():
    assert LLMConfig.from_env({}) is None
    config = LLMConfig.from_env(
        {
            "ERA_LLM_BASE_URL": "https://relay.example/v1/",
            "ERA_LLM_MODEL": "some-model",
            "ERA_LLM_API_KEY_ENV": "RELAY_KEY",
            "RELAY_KEY": "abc",
        }
    )
    assert config is not None
    assert (config.base_url, config.model, config.api_key) == ("https://relay.example/v1", "some-model", "abc")


def test_build_generator(monkeypatch):
    monkeypatch.delenv("ERA_LLM_API_KEY", raising=False)
    monkeypatch.delenv("ERA_LLM_MODEL", raising=False)
    with pytest.raises(GenerationError, match="not configured"):
        build_generator("openai", env={})
    scripted = build_generator("scripted", scripted=[prog("P1")])
    assert scripted.draw(PROBLEM, PARENT, -1.0, CONTEXT).program == prog("P1")
    with pytest.raises(GenerationError, match="exhausted"):
        scripted.draw(PROBLEM, PARENT, -1.0, CONTEXT)
    with pytest.raises(ValueError):
        build_generator("nope")


def test_scripted_generator_reads_program_files(tmp_path):
    (tmp_path / "a.py").write_text(prog("A"), encoding="utf-8")
    draft = ScriptedGenerator([tmp_path / "a.py"]).draw(PROBLEM, PARENT, -1.0, CONTEXT)
    assert draft.program == prog("A") and draft.hypothesis == "A" and draft.model == "scripted"

"""Generators (D10): the seam that turns a parent program into a child program.

- ``OpenAICompatibleGenerator``: any OpenAI-compatible chat endpoint (DeepSeek, Z.ai, OpenAI,
  a local vLLM, a relay). Configured through environment variables; the key is never stored.
- ``ScriptedGenerator``: a fixed list of programs, for tests and for running the whole pipeline
  without a model.

The paper's real runs fed the model the problem, the parent code and its results, plus the last
execution error; ``engine/prompts.py`` follows that.
"""

from __future__ import annotations

import ast
import json
import os
import random
import re
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

import httpx

from era_runner.engine.interfaces import CandidateDraft, GenerationContext, Generator
from era_runner.engine.prompts import build_messages, feedback_messages
from era_runner.vendor.era import futs as era_futs

_FENCED_JSON = re.compile(r"^```(?:json)?\s*\n(.*?)\n```\s*$", re.DOTALL)
_CODE_FENCE = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.DOTALL)


class GenerationError(Exception):
    """No valid program could be obtained after the configured retries."""


@dataclass(frozen=True)
class LLMConfig:
    base_url: str
    api_key: str
    model: str
    temperature: float = 0.7
    max_tokens: int = 8192
    timeout_sec: float = 180.0
    retries: int = 4
    backoff_sec: float = 2.0

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> LLMConfig | None:
        """Reads the configuration from the environment; None when the model or key is not set.

        ERA_LLM_BASE_URL      API root, e.g. https://api.deepseek.com/v1
        ERA_LLM_MODEL         model id
        ERA_LLM_API_KEY_ENV   name of the variable holding the key (default ERA_LLM_API_KEY)
        ERA_LLM_TEMPERATURE, ERA_LLM_MAX_TOKENS   optional
        """
        env = os.environ if env is None else env
        key_name = env.get("ERA_LLM_API_KEY_ENV", "ERA_LLM_API_KEY")
        api_key = env.get(key_name, "")
        model = env.get("ERA_LLM_MODEL", "")
        if not api_key or not model:
            return None
        return cls(
            base_url=env.get("ERA_LLM_BASE_URL", "https://api.deepseek.com/v1").rstrip("/"),
            api_key=api_key,
            model=model,
            temperature=float(env.get("ERA_LLM_TEMPERATURE", "0.7")),
            max_tokens=int(env.get("ERA_LLM_MAX_TOKENS", "8192")),
        )


def parse_reply(text: str) -> tuple[str, list[str], str] | None:
    """(hypothesis, changes, program) from a reply, or None when it contains no program."""
    text = text.strip()
    fenced = _FENCED_JSON.match(text)
    candidate = fenced.group(1) if fenced else text
    try:
        obj = json.loads(candidate)
    except ValueError:
        obj = None
    if isinstance(obj, dict) and isinstance(obj.get("program"), str) and obj["program"].strip():
        hypothesis = obj.get("hypothesis", "")
        changes = obj.get("changes", [])
        return (
            hypothesis if isinstance(hypothesis, str) else "",
            [c for c in changes if isinstance(c, str)] if isinstance(changes, list) else [],
            obj["program"],
        )

    block = _CODE_FENCE.search(text)
    if block is None:
        return None
    head = text[: block.start()].strip()
    head = re.sub(r"^#+\s*", "", head, flags=re.MULTILINE).strip()
    return head[:500], [], block.group(1)


def validate_program(program: str, entry_point: str) -> str | None:
    """Why the program cannot run (None when it can): a syntax error or a missing entry point."""
    try:
        tree = ast.parse(program)
    except SyntaxError as error:
        return f"syntax error: {error}"
    names = {node.name for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}
    for node in tree.body:
        if isinstance(node, ast.Assign):
            names.update(target.id for target in node.targets if isinstance(target, ast.Name))
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            names.add(node.target.id)
    if entry_point not in names:
        return f"the program does not define `{entry_point}` at the top level"
    return None


class OpenAICompatibleGenerator:
    """Draws child programs from a chat model through the OpenAI-compatible `chat/completions` API."""

    def __init__(
        self,
        config: LLMConfig,
        *,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.config = config
        self._client = httpx.Client(timeout=config.timeout_sec, transport=transport)
        self._sleep = sleep
        self._last_usage: dict[str, int] = {}

    def draw(
        self, problem: era_futs.Problem, parent: era_futs.Solution, parent_score: float, context: GenerationContext
    ) -> CandidateDraft:
        messages = build_messages(
            problem_description=problem.description, parent_program=parent.program, context=context
        )
        usage: dict[str, int] = {}
        rejection: str | None = None
        for _ in range(self.config.retries + 1):
            text = self._chat(messages)
            usage = self._add(usage, self._last_usage)
            parsed = parse_reply(text)
            if parsed is None:
                rejection = "the reply contained no program"
            else:
                hypothesis, changes, program = parsed
                rejection = validate_program(program, context.entry_point)
                if rejection is None:
                    return CandidateDraft(
                        program=program,
                        hypothesis=hypothesis.strip(),
                        changes=list(changes),
                        model=self.config.model,
                        usage=usage,
                    )
            messages = [*messages, *feedback_messages(text, rejection)]
        raise GenerationError(f"no valid program after {self.config.retries + 1} attempts: {rejection}")

    def _chat(self, messages: list[dict[str, str]]) -> str:
        last: Exception | None = None
        for attempt in range(self.config.retries + 1):
            try:
                response = self._client.post(
                    f"{self.config.base_url}/chat/completions",
                    headers={"authorization": f"Bearer {self.config.api_key}"},
                    json={
                        "model": self.config.model,
                        "messages": messages,
                        "temperature": self.config.temperature,
                        "max_tokens": self.config.max_tokens,
                    },
                )
                if response.status_code in (429,) or response.status_code >= 500:
                    raise httpx.HTTPStatusError(
                        f"HTTP {response.status_code}", request=response.request, response=response
                    )
                response.raise_for_status()
                payload = response.json()
                self._last_usage = {
                    key: int(value) for key, value in (payload.get("usage") or {}).items() if isinstance(value, int)
                }
                return payload["choices"][0]["message"]["content"]
            except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
                last = error
                if attempt < self.config.retries:
                    self._sleep(self.config.backoff_sec * (2**attempt) + random.uniform(0, 0.5))
        raise GenerationError(f"the model endpoint failed after {self.config.retries + 1} attempts: {last}")

    @staticmethod
    def _add(total: dict[str, int], more: dict[str, int]) -> dict[str, int]:
        for key, value in more.items():
            total[key] = total.get(key, 0) + value
        return total


class ScriptedGenerator:
    """Hands out a fixed list of programs in order; for tests and model-free pipeline runs."""

    def __init__(self, programs: Sequence[str | Path]) -> None:
        self._programs = [Path(p).read_text(encoding="utf-8") if isinstance(p, Path) else p for p in programs]
        self._index = 0

    def draw(
        self, problem: era_futs.Problem, parent: era_futs.Solution, parent_score: float, context: GenerationContext
    ) -> CandidateDraft:
        if self._index < len(self._programs):
            program = self._programs[self._index]
            first_line = next((line.strip() for line in program.splitlines() if line.strip()), "")
            hypothesis = first_line.lstrip("# ").strip() or f"scripted program #{self._index + 1}"
            self._index += 1
            return CandidateDraft(program=program, hypothesis=hypothesis, changes=[], model="scripted")
        # Exhausted: the engine records it as a generation failure for that round.
        raise GenerationError(f"scripted generator exhausted: no program left after {self._index} programs")


def _expand_scripted(items: Sequence[str | Path]) -> list[str | Path]:
    """Program text (contains a newline) stays as it is; an existing file is kept; a folder
    expands to its ``*.py`` files in name order. A path-looking item that does not exist is an
    error — silently treating it as program text would surface later as a bogus syntax error."""
    programs: list[str | Path] = []
    for item in items:
        path = Path(item)
        if path.is_dir():
            programs.extend(sorted(path.glob("*.py")))
        elif path.is_file():
            programs.append(path)
        elif isinstance(item, str) and "\n" in item:
            programs.append(item)
        else:
            raise GenerationError(f"scripted program does not exist: {item}")
    return programs


def build_generator(kind: str, *, scripted: Sequence[str | Path] = (), env: dict[str, str] | None = None) -> Generator:
    """``openai`` from the environment, ``scripted`` from the given programs."""
    if kind == "scripted":
        return ScriptedGenerator(_expand_scripted(scripted))
    if kind == "openai":
        config = LLMConfig.from_env(env)
        if config is None:
            raise GenerationError(
                "the OpenAI-compatible generator is not configured: set ERA_LLM_MODEL and the API key"
                " variable named by ERA_LLM_API_KEY_ENV (default ERA_LLM_API_KEY), plus ERA_LLM_BASE_URL"
            )
        return OpenAICompatibleGenerator(config)
    raise ValueError(f"unknown generator: {kind}")


def generator_kind_from_env(env: dict[str, str] | None = None) -> str:
    """The generator a service or CLI uses by default: ``ERA_GENERATOR`` (openai | scripted)."""
    env = os.environ if env is None else env
    kind = env.get("ERA_GENERATOR", "openai")
    if kind not in ("openai", "scripted"):
        raise ValueError(f"unknown ERA_GENERATOR: {kind}")
    return kind


def scripted_programs_from_env(env: dict[str, str] | None = None) -> list[Path]:
    """``ERA_SCRIPTED_PROGRAMS``: files and/or folders separated by the platform path separator."""
    env = os.environ if env is None else env
    items = [item for item in env.get("ERA_SCRIPTED_PROGRAMS", "").split(os.pathsep) if item]
    return _expand_scripted(items)


def generator_problem(
    kind: str, *, scripted: Sequence[str | Path] = (), env: dict[str, str] | None = None
) -> str | None:
    """Why the generator cannot run (None when it can); checked before a worker is started."""
    try:
        if kind == "scripted" and not _expand_scripted(scripted):
            return "the scripted generator has no programs: set ERA_SCRIPTED_PROGRAMS"
        build_generator(kind, scripted=scripted, env=env)
    except (GenerationError, ValueError) as error:
        return str(error)
    return None

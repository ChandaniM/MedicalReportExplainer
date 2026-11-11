import json
from contextlib import contextmanager
from uuid import uuid4

import pytest

from worker.ai import InvalidAIOutputError, call_validated
from worker.providers.base import AIResult
from worker.schemas import ExplanationOut

VALID = {"title": "t", "body": "b", "tips": [], "doctor_questions": ["q"]}


class FakePool:
    def __init__(self):
        self.rows = []

    @contextmanager
    def connection(self):
        pool = self

        class Conn:
            def execute(self, _sql, params):
                pool.rows.append(params)

        yield Conn()


def result(data):
    return AIResult(json.dumps(data) if isinstance(data, dict) else data, "fake", "fake-model", 10, 5)


def test_repairs_once_with_the_validation_errors():
    pool, hints = FakePool(), []
    outputs = iter([result({"title": "t"}), result(VALID)])

    def call(hint):
        hints.append(hint)
        return next(outputs)

    out = call_validated(pool, uuid4(), "explain", "v1", ExplanationOut, call, "fake", "fake-model")
    assert out.title == "t"
    assert hints[0] is None and "body" in hints[1]
    assert len(pool.rows) == 2  # both calls logged


def test_gives_up_after_the_repair_attempt():
    pool = FakePool()
    with pytest.raises(InvalidAIOutputError):
        call_validated(pool, uuid4(), "explain", "v1", ExplanationOut, lambda _h: result("not json"), "fake", "m")
    assert len(pool.rows) == 2


def test_failed_calls_are_logged_as_not_ok():
    pool = FakePool()

    def boom(_hint):
        raise RuntimeError("network")

    with pytest.raises(RuntimeError):
        call_validated(pool, uuid4(), "extract", "v1", ExplanationOut, boom, "fake", "m")
    assert pool.rows[0][-1] is False

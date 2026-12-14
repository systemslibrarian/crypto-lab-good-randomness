from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from oracle import (  # noqa: E402
    BATCH_LIMIT, OUTPUT_BYTES, PIN_BYTES, PIN_SPACE, Oracle, chacha20_block, derive_pin,
)


def _load_solution():
    path = ROOT / "solutions" / "exhaustive_search.py"
    spec = importlib.util.spec_from_file_location("good_randomness_solution", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class GoodRandomnessKitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fixture = json.loads((ROOT / "fixtures" / "capture.json").read_text())
        cls.solution = _load_solution()

    def test_contract_constants(self) -> None:
        self.assertEqual((PIN_BYTES, PIN_SPACE, BATCH_LIMIT, OUTPUT_BYTES), (4, 10_000, 256, 32))

    def test_fixture_is_independent_of_search(self) -> None:
        fixture = self.fixture
        pin = fixture["pin"].encode("ascii")
        nonce = bytes.fromhex(fixture["nonce_hex"])
        key = sha256(pin).digest()
        self.assertEqual(key.hex(), fixture["sha256_key_hex"])
        self.assertEqual(chacha20_block(key, nonce)[:32].hex(), fixture["observed_key_hex"])
        self.assertEqual(derive_pin(pin, nonce).hex(), fixture["observed_key_hex"])

    def test_known_solution_recovers_fixture_and_fresh_games(self) -> None:
        for oracle in [Oracle.from_fixture(self.fixture), Oracle(), Oracle()]:
            result = oracle.judge(self.solution.recover(oracle))
            self.assertTrue(result.won)
            self.assertTrue(result.exact)
            self.assertTrue(result.output_matches)
            self.assertLessEqual(result.candidates_derived, PIN_SPACE)

    def test_wrong_types_shapes_repeats_and_budget_fail_closed(self) -> None:
        oracle = Oracle.from_fixture(self.fixture)
        with self.assertRaisesRegex(TypeError, "list"):
            oracle.derive(b"0000")  # type: ignore[arg-type]
        with self.assertRaisesRegex(ValueError, "ASCII decimal"):
            Oracle.from_fixture(self.fixture).derive([b"00x0"])
        repeated = Oracle.from_fixture(self.fixture)
        repeated.derive([b"0000"])
        with self.assertRaisesRegex(RuntimeError, "already submitted"):
            repeated.derive([b"0000"])

        over = Oracle.from_fixture(self.fixture)
        candidates = [f"{number:04d}".encode() for number in range(PIN_SPACE)]
        for start in range(0, PIN_SPACE, BATCH_LIMIT):
            over.derive(candidates[start:start + BATCH_LIMIT])
        with self.assertRaisesRegex(RuntimeError, "at most 10000"):
            over.derive([b"0000"])

        with self.assertRaisesRegex(TypeError, "must return bytes"):
            Oracle.from_fixture(self.fixture).judge("0427")
        with self.assertRaisesRegex(ValueError, "four ASCII"):
            Oracle.from_fixture(self.fixture).judge(b"427")

    def test_fixed_control_is_rejected(self) -> None:
        result = Oracle.from_fixture(self.fixture).judge(b"0000")
        self.assertFalse(result.won)
        self.assertFalse(result.exact)
        self.assertFalse(result.output_matches)


if __name__ == "__main__":
    unittest.main()

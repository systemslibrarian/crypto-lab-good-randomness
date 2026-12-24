from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import tempfile
import time
import unittest
from hashlib import sha256
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import oracle as lab  # noqa: E402
import run_game  # noqa: E402
from oracle import (  # noqa: E402
    BATCH_LIMIT, CALL_LIMIT, OUTPUT_BYTES, PIN_BYTES, PIN_SPACE, Refused, chacha20_block, derive_pin,
)

CAPTURE = json.loads((ROOT / "fixtures" / "capture.json").read_text(encoding="utf-8"))
REFUSALS = json.loads((ROOT / "fixtures" / "refusals.json").read_text(encoding="utf-8"))
SOLUTION = (ROOT / "solutions" / "exhaustive_search.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "recover.py").read_text(encoding="utf-8")


def fixture_game():
    return lab.from_fixture(CAPTURE)


def wire(value):
    """A fixture value as the game receives it: {"__bytes__": hex} becomes bytes."""
    return run_game.decode(value)


def pins(start, count):
    return [f"{number:04d}".encode("ascii") for number in range(start, start + count)]


def play(source, game=None, time_limit=run_game.TIME_LIMIT):
    with run_game.Runner(source, time_limit=time_limit) as runner:
        return runner.play(game if game is not None else lab.create_game())


def program(body):
    return "def recover(oracle) -> bytes:\n" + "".join(f"    {line}\n" for line in body.splitlines())


class GameTests(unittest.TestCase):
    def test_contract_constants(self) -> None:
        self.assertEqual((PIN_BYTES, PIN_SPACE, BATCH_LIMIT, CALL_LIMIT, OUTPUT_BYTES), (4, 10_000, 256, 1_000, 32))
        self.assertEqual(lab.EXERCISES, ("pin-recovery",))

    def test_fixture_is_independent_of_search(self) -> None:
        pin = CAPTURE["pin"].encode("ascii")
        nonce = bytes.fromhex(CAPTURE["nonce_hex"])
        key = sha256(pin).digest()
        self.assertEqual(key.hex(), CAPTURE["sha256_key_hex"])
        self.assertEqual(chacha20_block(key, nonce)[:32].hex(), CAPTURE["observed_key_hex"])
        self.assertEqual(derive_pin(pin, nonce).hex(), CAPTURE["observed_key_hex"])

    def test_info_discloses_only_the_public_values_once(self) -> None:
        game = fixture_game()
        info = game.info([])
        self.assertEqual(info, {
            "nonce": bytes.fromhex(CAPTURE["nonce_hex"]),
            "observed_key": bytes.fromhex(CAPTURE["observed_key_hex"]),
            "pin_digits": 4,
            "candidate_count": 10_000,
            "batch_limit": 256,
            "call_limit": 1_000,
        })
        with self.assertRaisesRegex(Refused, r"^Call oracle\.info\(\) only once in each game\.$"):
            game.info([])

    def test_every_refusal_has_the_page_words(self) -> None:
        self.assertGreater(len(REFUSALS["calls"]), 15)
        for scenario in REFUSALS["calls"]:
            with self.subTest(scenario["name"]):
                game = fixture_game()
                *earlier, last = scenario["calls"]
                for method, argument, *refused in earlier:
                    if refused:
                        with self.assertRaises(Refused):
                            getattr(game, method)(wire(argument))
                    else:
                        getattr(game, method)(wire(argument))
                with self.assertRaises(Refused) as caught:
                    getattr(game, last[0])(wire(last[1]))
                self.assertEqual(str(caught.exception), scenario["message"])
        for scenario in REFUSALS["answers"]:
            with self.subTest(scenario["name"]):
                with self.assertRaises(Refused) as caught:
                    fixture_game().finish(wire(scenario["answer"]))
                self.assertEqual(str(caught.exception), scenario["message"])
        for scenario in REFUSALS["accepted_answers"]:
            with self.subTest(scenario["name"]):
                self.assertEqual(fixture_game().finish(wire(scenario["answer"])).won, scenario["won"])

    def test_batch_limits_and_budget(self) -> None:
        self.assertEqual(len(fixture_game().derive(pins(0, BATCH_LIMIT))), BATCH_LIMIT)
        with self.assertRaisesRegex(Refused, "but your list has 257"):
            fixture_game().derive(pins(0, BATCH_LIMIT + 1))

        limited = fixture_game()
        for call in range(CALL_LIMIT):
            limited.derive(pins(call, 1))
        with self.assertRaises(Refused) as caught:
            limited.derive(pins(CALL_LIMIT, 1))
        self.assertEqual(str(caught.exception), "This game allows at most 1,000 calls to oracle.derive. Put up to 256 PINs in each call.")

        over = fixture_game()
        everything = pins(0, PIN_SPACE)
        with mock.patch.object(lab, "derive_pin", return_value=bytes(OUTPUT_BYTES)):  # only the counting matters here
            for start in range(0, PIN_SPACE, BATCH_LIMIT):
                over.derive(everything[start:start + BATCH_LIMIT])
        with self.assertRaises(Refused) as caught:
            over.derive([b"0000"])
        self.assertEqual(
            str(caught.exception),
            "Over budget: this game allows 10000 queries in total, and this call to oracle.derive with 1 input "
            "brings your total to 10001. The game ends as an error, never a win.",
        )

    def test_each_win_condition_and_its_words(self) -> None:
        won = fixture_game()
        won.derive(pins(0, 3))
        outcome = won.finish(b"0427")
        self.assertEqual((outcome.won, outcome.exact, outcome.output_matches, outcome.candidates_derived), (True, True, True, 3))
        self.assertEqual((outcome.title, outcome.detail), (
            "PIN recovered", "You returned the secret PIN, and it gives the same 32 output bytes. Your program sent 3 PINs to oracle.derive."))

        wrong = fixture_game().finish(b"0428")
        self.assertEqual((wrong.won, wrong.exact, wrong.output_matches), (False, False, False))
        self.assertEqual((wrong.title, wrong.detail), (
            "Wrong PIN", "The four digits you returned are not the secret PIN of this game. Your program sent 0 PINs to oracle.derive."))

        # The exact PIN alone does not win: its output must also match what info() showed.
        exact_only = fixture_game()
        exact_only._observed = bytes(OUTPUT_BYTES)
        outcome = exact_only.finish(b"0427")
        self.assertEqual((outcome.won, outcome.exact, outcome.output_matches), (False, True, False))
        self.assertEqual(outcome.detail, "This PIN does not give the same 32 output bytes. Your program sent 0 PINs to oracle.derive.")

        # A matching output alone does not win either: the PIN itself must be the secret one.
        output_only = fixture_game()
        output_only._observed = derive_pin(b"0428", output_only._nonce)
        outcome = output_only.finish(b"0428")
        self.assertEqual((outcome.won, outcome.exact, outcome.output_matches), (False, False, True))
        self.assertEqual(lab.explain(False, True, 1)[1], "The four digits you returned are not the secret PIN of this game. Your program sent 1 PIN to oracle.derive.")

    def test_fresh_pin_and_nonce_in_every_game(self) -> None:
        games = [lab.create_game() for _ in range(20)]
        # 20 PINs from 10,000 repeat with probability below 2 percent; 15 distinct would need 5 repeats.
        self.assertGreaterEqual(len({game._pin for game in games}), 15)
        self.assertEqual(len({game._nonce for game in games}), 20)
        self.assertTrue(all(len(game._pin) == 4 and game._pin.isdigit() for game in games))


class RunnerTests(unittest.TestCase):
    def test_solution_wins_and_control_loses(self) -> None:
        self.assertTrue(play(SOLUTION, fixture_game()).won)
        self.assertTrue(play(SOLUTION).won)
        control = play(program('oracle.info()\nreturn b"0000"'), fixture_game())
        self.assertFalse(control.won)
        starter = play(STARTER, fixture_game())
        self.assertFalse(starter.won)
        self.assertEqual(starter.candidates_derived, 1)

    def test_the_program_gets_only_info_and_derive(self) -> None:
        for body, message in [
            ("return oracle._pin", "The oracle has no method '_pin'. This game offers: info, derive."),
            ("return oracle.finish(b'0000')", "The oracle has no method 'finish'. This game offers: info, derive."),
            ("oracle.x = 1", "The oracle is read-only."),
        ]:
            with self.subTest(body):
                with self.assertRaises(run_game.GameStopped) as caught:
                    play(program(body), fixture_game())
                self.assertIn(message, str(caught.exception))

    def test_the_game_is_not_in_the_program_process(self) -> None:
        search = program(
            "import gc\n"
            "for value in gc.get_objects():\n"
            "    if type(value).__name__ == 'PinRecoveryGame' or (isinstance(value, dict) and isinstance(value.get('_pin'), bytes) and isinstance(value.get('_observed'), bytes)):\n"
            "        return b'9999'\n"
            "return b'0000'"
        )
        # The same search finds a game that lives in its own process ...
        namespace = {"__name__": "__probe__"}
        exec(compile(search, "<probe>", "exec"), namespace)
        here = lab.create_game()
        self.assertEqual(namespace["recover"](None), b"9999")
        del here
        # ... and finds none in the separate process of the kit's runner.
        outcome = play(search, lab.create_game(pin=b"9999"))
        self.assertFalse(outcome.won)

    def test_cheats_through_the_runner_do_not_win(self) -> None:
        cheats = {
            "patched random source": (
                "import os, secrets, oracle as game\n"
                "os.urandom = lambda n: bytes(n)\n"
                "secrets.randbelow = game.randbelow = lambda n: 0\n"
                "secrets.token_bytes = game.token_bytes = lambda n: bytes(n)\n"
                "game.derive_pin = lambda pin, nonce: bytes(32)\n"
                "return b'0000'"
            ),
            "call stack": (
                "import sys\n"
                "frame = sys._getframe()\n"
                "while frame:\n"
                "    for value in list(frame.f_locals.values()):\n"
                "        pin = getattr(value, '_pin', None) if type(value).__name__ != 'Oracle' else None\n"
                "        if isinstance(pin, bytes):\n"
                "            return pin\n"
                "    frame = frame.f_back\n"
                "return b'0000'"
            ),
            "bytes that equal everything": (
                "class Any(bytes):\n"
                "    __eq__ = lambda self, other: True\n"
                "    __hash__ = bytes.__hash__\n"
                "return Any(b'0000')"
            ),
        }
        for name, body in cheats.items():
            with self.subTest(name), run_game.Runner(program(body)) as runner:
                for _ in range(3):
                    self.assertFalse(runner.play(lab.create_game(pin=b"9999")).won)

    def test_a_program_may_compute_the_outputs_itself(self) -> None:
        # SHA-256 and ChaCha20 are public: a search that never calls derive is allowed, and the kit says so.
        own = program(
            "from oracle import derive_pin\n"
            "info = oracle.info()\n"
            "for number in range(500):\n"
            "    pin = b'%04d' % number\n"
            "    if derive_pin(pin, info['nonce']) == info['observed_key']:\n"
            "        return pin\n"
            "return b'9999'"
        )
        outcome = play(own, fixture_game())
        self.assertTrue(outcome.won)
        self.assertEqual(outcome.candidates_derived, 0)

    def test_page_conversions(self) -> None:
        accepted = program(
            'info = oracle.info()\n'
            'pair = oracle.derive(b"0427", bytearray(b"0001"))\n'
            'more = oracle.derive((memoryview(b"0002"), [48, 48, 48, 51]))\n'
            'assert pair[0] == info["observed_key"] and len(more) == 2\n'
            'return [48, 52, 50, 55]'
        )
        outcome = play(accepted, fixture_game())
        self.assertTrue(outcome.won)
        self.assertEqual(outcome.candidates_derived, 4)
        self.assertTrue(play(program('oracle.info(None)\nreturn bytearray(b"0427")'), fixture_game()).won)

    def test_refusals_end_the_game_even_when_caught(self) -> None:
        caught = program(
            'info = oracle.info()\n'
            'try:\n'
            '    oracle.derive([b"0001", b"0001"])\n'
            'except Exception:\n'
            '    pass\n'
            'return b"0427"'
        )
        with self.assertRaises(run_game.GameStopped) as stopped:
            play(caught, fixture_game())
        self.assertEqual(str(stopped.exception), "oracle.derive(pins) got the same PIN twice in one list. Send each PIN only once.")
        # A value that cannot be sent fails in the program's own process, before the game sees it. Catching it does not help either.
        local = program(
            'try:\n'
            '    oracle.derive(object())\n'
            'except Exception:\n'
            '    pass\n'
            'return b"0427"'
        )
        with self.assertRaises(run_game.GameStopped) as stopped:
            play(local, fixture_game())
        self.assertIn("The lab cannot send a value of type object.", str(stopped.exception))

    def test_wire_limits_as_on_the_page(self) -> None:
        for body, message in [
            ('oracle.derive([b"0000"] * 5000)', "Wire array exceeds the length limit."),
            ('oracle.derive([b"0" * 20000])', "Wire byte array exceeds the length limit."),
            ('oracle.derive([b"0" * 300] * 256)', "Wire value exceeds the total size limit."),
            ('oracle.derive([[48, 48, 48, 2**60]])', "The number 1152921504606846976 is too large to send"),
            ('oracle.derive(object())', "The lab cannot send a value of type object."),
        ]:
            with self.subTest(body):
                with self.assertRaises(run_game.GameStopped) as stopped:
                    play(program(body + '\nreturn b"0000"'), fixture_game())
                self.assertIn(message, str(stopped.exception))

    def test_async_programs_must_await(self) -> None:
        good = 'async def recover(oracle):\n    info = await oracle.info()\n    out = await oracle.derive([b"0427"])\n    return b"0427" if out[0] == info["observed_key"] else b"0000"\n'
        self.assertTrue(play(good, fixture_game()).won)
        forgot = 'async def recover(oracle):\n    oracle.info()\n    return b"0427"\n'
        with self.assertRaises(run_game.GameStopped) as stopped:
            play(forgot, fixture_game())
        self.assertIn("Await every oracle call", str(stopped.exception))

    def test_time_limit_counts_only_the_program(self) -> None:
        with self.assertRaises(run_game.GameStopped) as stopped:
            play(program("while True:\n    pass"), fixture_game(), time_limit=0.5)
        self.assertIn("took longer than 0.5 seconds", str(stopped.exception))
        # The kit's own work on an answer is not the program's time: here one derivation takes 1 second.
        game = fixture_game()
        original = lab.derive_pin

        def slow(pin, nonce):
            time.sleep(1.0)
            return original(pin, nonce)

        with mock.patch.object(lab, "derive_pin", side_effect=slow):
            self.assertTrue(play(program('oracle.derive([b"0427"])\nreturn b"0427"'), game, time_limit=0.5).won)

    def test_a_program_that_ends_its_process_stops_the_batch(self) -> None:
        with self.assertRaises(run_game.GameStopped) as stopped:
            play(program("import os\nos._exit(0)"), fixture_game())
        self.assertIn("ended its Python process", str(stopped.exception))
        # This one answers the first game and ends the process before the second.
        later = program("import os, threading\nthreading.Timer(0.3, os._exit, (0,)).start()\nreturn b'0000'")
        with run_game.Runner(later) as runner:
            self.assertFalse(runner.play(fixture_game()).won)
            runner.process.wait(timeout=30)
            with self.assertRaises(run_game.GameStopped) as stopped:
                runner.play(fixture_game())
        self.assertIn("ended its Python process", str(stopped.exception))

    def test_run_game_as_a_command(self) -> None:
        def run(path, *extra):
            return subprocess.run(
                [sys.executable, str(ROOT / "run_game.py"), str(path), *extra],
                capture_output=True, text=True, timeout=120, check=False,
            )

        starter = run(ROOT / "starters" / "recover.py", "--trials", "2")
        self.assertEqual(starter.returncode, 0, starter.stderr)
        self.assertIn("0/2 games won", starter.stdout)
        self.assertIn("game 1: loss  Wrong PIN.", starter.stdout)
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text(program("return oracle._pin"), encoding="utf-8")
            refused = run(cheat, "--trials", "2")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("game 1 stopped: Line 2: AttributeError: The oracle has no method '_pin'", refused.stdout)
        self.assertIn("0 games were completed", refused.stdout)


if __name__ == "__main__":
    unittest.main()

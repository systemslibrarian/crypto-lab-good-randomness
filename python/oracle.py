"""The Good Randomness Challenge game, for your own computer.

This file is the game: it draws the secret PIN, answers oracle.info() and
oracle.derive(pins), and decides each game. Your program never sees this file's
objects: run_game.py runs your program in a separate Python process and passes
only the values the page would pass.

The rules, limits and words are the page's own. The page's game is
src/challenge/pin-recovery.ts; python/fixtures/refusals.json holds every
refusal, and the tests of both check them word for word.

The construction is a deliberately weak classroom generator: the 32-byte ChaCha20
key is the SHA-256 of a four-digit PIN. Do not use it for anything real.
"""

from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from secrets import randbelow, token_bytes

EXERCISES = ("pin-recovery",)

PIN_BYTES = 4
PIN_SPACE = 10_000
BATCH_LIMIT = 256
CALL_LIMIT = 1_000
OUTPUT_BYTES = 32
NONCE_BYTES = 12

INFO_TWICE = "Call oracle.info() only once in each game."
INFO_ARGUMENT = "Call oracle.info() with no argument."
NOT_LIST = 'oracle.derive(pins) needs a list of PINs, such as oracle.derive([b"0000", b"0001"]).'
CALL_LIMIT_REACHED = f"This game allows at most {CALL_LIMIT:,} calls to oracle.derive. Put up to {BATCH_LIMIT} PINs in each call."
SAME_LIST = "oracle.derive(pins) got the same PIN twice in one list. Send each PIN only once."
GAME_ENDED = "This game has ended. Start a fresh game."


def _rotl(value: int, shift: int) -> int:
    return ((value << shift) | (value >> (32 - shift))) & 0xFFFFFFFF


def _quarter(state: list[int], a: int, b: int, c: int, d: int) -> None:
    state[a] = (state[a] + state[b]) & 0xFFFFFFFF
    state[d] = _rotl(state[d] ^ state[a], 16)
    state[c] = (state[c] + state[d]) & 0xFFFFFFFF
    state[b] = _rotl(state[b] ^ state[c], 12)
    state[a] = (state[a] + state[b]) & 0xFFFFFFFF
    state[d] = _rotl(state[d] ^ state[a], 8)
    state[c] = (state[c] + state[d]) & 0xFFFFFFFF
    state[b] = _rotl(state[b] ^ state[c], 7)


def chacha20_block(key: bytes, nonce: bytes, counter: int = 0) -> bytes:
    """One 64-byte ChaCha20 block (RFC 8439, section 2.3)."""
    if len(key) != 32:
        raise ValueError("ChaCha20 needs exactly 32 key bytes")
    if len(nonce) != NONCE_BYTES:
        raise ValueError("ChaCha20 needs exactly 12 nonce bytes")
    constants = b"expand 32-byte k"
    initial = [
        *[int.from_bytes(constants[i:i + 4], "little") for i in range(0, 16, 4)],
        *[int.from_bytes(key[i:i + 4], "little") for i in range(0, 32, 4)],
        counter,
        *[int.from_bytes(nonce[i:i + 4], "little") for i in range(0, 12, 4)],
    ]
    state = initial.copy()
    for _ in range(10):
        _quarter(state, 0, 4, 8, 12)
        _quarter(state, 1, 5, 9, 13)
        _quarter(state, 2, 6, 10, 14)
        _quarter(state, 3, 7, 11, 15)
        _quarter(state, 0, 5, 10, 15)
        _quarter(state, 1, 6, 11, 12)
        _quarter(state, 2, 7, 8, 13)
        _quarter(state, 3, 4, 9, 14)
    return b"".join(
        ((value + initial[index]) & 0xFFFFFFFF).to_bytes(4, "little")
        for index, value in enumerate(state)
    )


def derive_pin(pin: bytes, nonce: bytes) -> bytes:
    """The generator: key = SHA-256(PIN), then the first 32 ChaCha20 bytes under the nonce."""
    if not isinstance(pin, bytes):
        raise TypeError("PIN candidate must be bytes")
    if len(pin) != PIN_BYTES or not all(48 <= value <= 57 for value in pin):
        raise ValueError("PIN candidate must be exactly four ASCII decimal bytes")
    return chacha20_block(sha256(pin).digest(), nonce)[:OUTPUT_BYTES]


class Refused(Exception):
    """A broken rule. On the page and here, it ends the game as an error, never as a loss or a win."""


def _describe(value: object) -> str:
    """What a value that is not bytes was, in the page's words."""
    if value is None:
        return "None"
    if isinstance(value, str):
        return "text (a str)"
    if isinstance(value, bool):
        return "True or False"
    if isinstance(value, (int, float)):
        return "a number"
    return "a dict"


def _pin_text(value: object, where: str) -> str:
    """The page's check of one PIN: bytes or a list of numbers 0-255, exactly four ASCII digits."""
    if isinstance(value, bytes):
        data = value
    elif isinstance(value, list):
        out = []
        for index, item in enumerate(value):
            whole = isinstance(item, int) or (isinstance(item, float) and item.is_integer())
            if isinstance(item, bool) or not whole or not 0 <= item <= 255:
                raise Refused(f"{where}: byte {index} is not a whole number from 0 to 255.")
            out.append(int(item))
        data = bytes(out)
    else:
        raise Refused(f'{where} must be bytes, such as b"0042", but it is {_describe(value)}.')
    if len(data) != PIN_BYTES:
        raise Refused(f"Wrong length: {where} must be exactly {PIN_BYTES} bytes, but you sent {len(data)}.")
    if not all(48 <= byte <= 57 for byte in data):
        raise Refused(f'{where} must be four ASCII digits from 0 to 9, such as b"0042".')
    return data.decode("ascii")


@dataclass(frozen=True)
class Outcome:
    won: bool
    title: str
    detail: str
    exact: bool
    output_matches: bool
    candidates_derived: int


def explain(exact: bool, output_matches: bool, candidates_derived: int) -> tuple[str, str]:
    """The page's title and sentence for a finished game."""
    sent = f"Your program sent {candidates_derived:,} {'PIN' if candidates_derived == 1 else 'PINs'} to oracle.derive."
    if exact and output_matches:
        return "PIN recovered", f"You returned the secret PIN, and it gives the same {OUTPUT_BYTES} output bytes. {sent}"
    if not exact:
        return "Wrong PIN", f"The four digits you returned are not the secret PIN of this game. {sent}"
    return "Wrong PIN", f"This PIN does not give the same {OUTPUT_BYTES} output bytes. {sent}"


class PinRecoveryGame:
    """One game. Its public methods are the oracle: info and derive."""

    def __init__(self, *, pin: bytes | None = None, nonce: bytes | None = None) -> None:
        self._pin = pin if pin is not None else f"{randbelow(PIN_SPACE):04d}".encode("ascii")
        self._nonce = nonce if nonce is not None else token_bytes(NONCE_BYTES)
        if len(self._nonce) != NONCE_BYTES:
            raise ValueError("nonce must be exactly 12 bytes")
        self._observed = derive_pin(self._pin, self._nonce)
        self._info_calls = 0
        self._derive_calls = 0
        self._counted = 0
        self._derived = 0
        self._seen: set[str] = set()
        self._over = False

    def _open(self) -> None:
        if self._over:
            raise Refused(GAME_ENDED)

    def _refuse(self, message: str) -> Refused:
        self._over = True
        return Refused(message)

    def info(self, argument: object = None) -> dict:
        """The public values. The page sends oracle.info() as an empty list."""
        self._open()
        self._info_calls += 1
        if self._info_calls > 1:
            raise self._refuse(INFO_TWICE)
        if not (argument is None or argument == []):
            raise self._refuse(INFO_ARGUMENT)
        return {
            "nonce": self._nonce,
            "observed_key": self._observed,
            "pin_digits": PIN_BYTES,
            "candidate_count": PIN_SPACE,
            "batch_limit": BATCH_LIMIT,
            "call_limit": CALL_LIMIT,
        }

    def derive(self, argument: object) -> list[bytes]:
        """32 output bytes for each PIN in the list, in the page's order of checks."""
        self._open()
        cost = max(1, len(argument)) if isinstance(argument, list) else 1
        self._counted += cost
        if self._counted > PIN_SPACE:
            raise self._refuse(
                f"Over budget: this game allows {PIN_SPACE} queries in total, and this call to oracle.derive "
                f"with {cost} {'input' if cost == 1 else 'inputs'} brings your total to {self._counted}. "
                "The game ends as an error, never a win."
            )
        self._derive_calls += 1
        if self._derive_calls > CALL_LIMIT:
            raise self._refuse(CALL_LIMIT_REACHED)
        if not isinstance(argument, list):
            raise self._refuse(NOT_LIST)
        if not 1 <= len(argument) <= BATCH_LIMIT:
            raise self._refuse(f"oracle.derive(pins) needs a list of 1 to {BATCH_LIMIT} PINs, but your list has {len(argument)}.")
        try:
            pins = [_pin_text(value, f"oracle.derive(pins) item {index + 1}") for index, value in enumerate(argument)]
        except Refused as refusal:
            raise self._refuse(str(refusal)) from None
        if len(set(pins)) != len(pins):
            raise self._refuse(SAME_LIST)
        for pin in pins:
            if pin in self._seen:
                raise self._refuse(f"The PIN {pin} was already sent in an earlier call. Send each PIN only once.")
            self._seen.add(pin)
        self._derived += len(pins)
        return [derive_pin(pin.encode("ascii"), self._nonce) for pin in pins]

    def finish(self, answer: object) -> Outcome:
        """Check the returned PIN and end the game."""
        self._open()
        try:
            text = _pin_text(answer, "recover(oracle) result")
        except Refused as refusal:
            raise self._refuse(str(refusal)) from None
        self._over = True
        returned = text.encode("ascii")
        exact = returned == self._pin
        output_matches = derive_pin(returned, self._nonce) == self._observed
        title, detail = explain(exact, output_matches, self._derived)
        return Outcome(
            won=exact and output_matches,
            title=title,
            detail=detail,
            exact=exact,
            output_matches=output_matches,
            candidates_derived=self._derived,
        )


def create_game(exercise: str = EXERCISES[0], **fixed) -> PinRecoveryGame:
    """A fresh game with a new random PIN and nonce (tests may fix them)."""
    if exercise not in EXERCISES:
        raise ValueError(f"unknown exercise {exercise!r}; this kit has {', '.join(EXERCISES)}")
    return PinRecoveryGame(**fixed)


def from_fixture(fixture: dict) -> PinRecoveryGame:
    return PinRecoveryGame(pin=fixture["pin"].encode("ascii"), nonce=bytes.fromhex(fixture["nonce_hex"]))

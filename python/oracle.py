"""Dependency-free home-practice model of the Good Randomness Challenge."""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from secrets import randbelow, token_bytes

PIN_BYTES = 4
PIN_SPACE = 10_000
BATCH_LIMIT = 256
OUTPUT_BYTES = 32
NONCE_BYTES = 12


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
    if not isinstance(pin, bytes):
        raise TypeError("PIN candidate must be bytes")
    if len(pin) != PIN_BYTES or not all(48 <= value <= 57 for value in pin):
        raise ValueError("PIN candidate must be exactly four ASCII decimal bytes")
    return chacha20_block(sha256(pin).digest(), nonce)[:OUTPUT_BYTES]


@dataclass(frozen=True)
class TrialResult:
    won: bool
    exact: bool
    output_matches: bool
    candidates_derived: int


class Oracle:
    def __init__(self, *, pin: bytes | None = None, nonce: bytes | None = None) -> None:
        self._pin = pin if pin is not None else f"{randbelow(PIN_SPACE):04d}".encode("ascii")
        self._nonce = nonce if nonce is not None else token_bytes(NONCE_BYTES)
        if len(self._nonce) != NONCE_BYTES:
            raise ValueError("nonce must be exactly 12 bytes")
        # Validate the private PIN through the same strict path used by candidates.
        self._observed = derive_pin(self._pin, self._nonce)
        self._info_calls = 0
        self._candidates = 0
        self._seen: set[bytes] = set()

    @classmethod
    def from_fixture(cls, fixture: dict) -> "Oracle":
        return cls(pin=fixture["pin"].encode("ascii"), nonce=bytes.fromhex(fixture["nonce_hex"]))

    def info(self) -> dict:
        self._info_calls += 1
        if self._info_calls > 1:
            raise RuntimeError("call oracle.info() at most once")
        return {
            "nonce": self._nonce,
            "observed_key": self._observed,
            "pin_digits": PIN_BYTES,
            "candidate_count": PIN_SPACE,
            "batch_limit": BATCH_LIMIT,
        }

    def derive(self, pins: list[bytes]) -> list[bytes]:
        if not isinstance(pins, list):
            raise TypeError("oracle.derive(pins) needs a list")
        if not 1 <= len(pins) <= BATCH_LIMIT:
            raise ValueError(f"oracle.derive(pins) needs 1 through {BATCH_LIMIT} candidates")
        self._candidates += len(pins)
        if self._candidates > PIN_SPACE:
            raise RuntimeError(f"this game allows at most {PIN_SPACE} candidate derivations")
        outputs = []
        for pin in pins:
            if pin in self._seen:
                raise RuntimeError(f"PIN candidate {pin!r} was already submitted")
            self._seen.add(pin)
            outputs.append(derive_pin(pin, self._nonce))
        return outputs

    def judge(self, returned: object) -> TrialResult:
        if not isinstance(returned, bytes):
            raise TypeError("recover(oracle) must return bytes")
        if len(returned) != PIN_BYTES or not all(48 <= value <= 57 for value in returned):
            raise ValueError("recover(oracle) must return exactly four ASCII decimal bytes")
        exact = returned == self._pin
        output_matches = derive_pin(returned, self._nonce) == self._observed
        return TrialResult(
            won=exact and output_matches,
            exact=exact,
            output_matches=output_matches,
            candidates_derived=self._candidates,
        )

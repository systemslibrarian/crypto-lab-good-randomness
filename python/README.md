# Good Randomness: Python kit

The same game as the Challenge on the page, on your own computer. It needs only
Python 3.10 or newer, with no other packages.

## Start here

Write your program in `starters/recover.py`, then run it:

```sh
python3 run_game.py starters/recover.py
python3 run_game.py starters/recover.py --trials 20
```

Each run plays fresh games (10 unless you say `--trials`) and prints the result
of each game, the number of wins and a 95% interval for your success rate.

## The game

A generator made a secret key from a four-digit PIN: the key is the SHA-256 of
the PIN's four ASCII digits, and ChaCha20 (RFC 8439, block counter starting at
0) turns the key into output bytes. This is Source B from Step 2 of the page.
ChaCha20 also takes a nonce. In Step 2 it is always zero; here it is 12 public
bytes, new in every game.

Each game draws a new secret PIN from 0000 to 9999, every PIN equally likely,
and a new nonce. Your program is

```python
def recover(oracle) -> bytes:
```

and it gets an `oracle` with two methods:

- `oracle.info()` returns a dict: `nonce` (12 bytes), `observed_key` (the first
  32 output bytes for the secret PIN), `pin_digits` (4), `candidate_count`
  (10000), `batch_limit` (256) and `call_limit` (1000). Call it once in each game.
- `oracle.derive(pins)` takes a list of 1 to 256 PINs and returns a list with
  the 32 output bytes of each PIN, under this game's nonce. A PIN is four ASCII
  digit bytes, such as `b"0042"`. Call it at most 1,000 times in one game, and
  send each PIN only once in a game, so at most 10,000 PINs in all.

SHA-256 and ChaCha20 are public, so your program may also compute the output
bytes of a PIN itself, without `oracle.derive`. It still has to find the right
PIN among the same 10,000. Its own computing counts against the time limit below.

Return the PIN as four ASCII digit bytes. Keep the leading zeros: the PIN 42 is
`b"0042"`, which is `bytes([48, 48, 52, 50])`, not the number 42.

## How to win

You win a game if the PIN you return is the secret PIN and it gives the same
32 output bytes. A program that always returns the same PIN wins with
probability 1/10,000.

A broken rule, a wrong return type, an error in your program, or more than
4 seconds of your program's own time in one game stops the run. That game
counts as an error, never as a win, even when your program catches the error.
The time this kit spends computing `oracle.derive` answers is not counted: its
pure-Python ChaCha20 is much slower than the page's.

## What is in the kit

- `starters/recover.py`: the starter. It shows how to call both methods and
  tries one PIN. It wins only by luck.
- `solutions/exhaustive_search.py`: a worked solution. Try your own first.
- `run_game.py`: runs your program in a separate Python process, as the page
  does. Your program gets only `info` and `derive`; the secret PIN stays in the
  game's process.
- `oracle.py`: the game itself, with the same rules, limits and messages as the
  page.
- `labkit/helpers.py`: the helpers `hex`, `xor`, `blocks`, `concat`, `equal`,
  `complement` and `fill`, the same file the page uses.
- `fixtures/`: `capture.json` (one game with known values, checked with an
  independent ChaCha20) and `refusals.json` (every refusal, word for word).
- `tests/`: `python3 -m unittest discover -s tests` checks the kit.

This is a deliberately weak classroom generator. Do not use it to make real keys.

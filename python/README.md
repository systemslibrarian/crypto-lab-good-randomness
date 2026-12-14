# Good Randomness Python kit

Implement `def recover(oracle) -> bytes:` in `starters/recover.py`, then run:

```sh
python3 run_game.py starters/recover.py --trials 3
```

`oracle.info()` returns a fresh 12-byte public ChaCha20 nonce, the 32 observed
output bytes, the 10,000-candidate search-space size and the 256-candidate batch
limit. `oracle.derive(pins)` accepts a list of distinct four-byte ASCII decimal
PINs and returns one 32-byte result for each. Each candidate costs one query.
Return the exact four PIN bytes, preserving leading zeros.

The included solution enumerates `0000` through `9999` in bounded batches. The
runner checks both exact equality and an independent derivation of all 32 bytes.
Every trial samples a fresh uniform PIN and fresh public nonce. The kit has no
dependencies and mirrors the browser's SHA-256-to-ChaCha20 construction and
game budget. This is a deliberately weak teaching construction, not production
key generation.

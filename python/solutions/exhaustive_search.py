def recover(oracle) -> bytes:
    info = oracle.info()
    observed = info["observed_key"]
    batch = info["batch_limit"]      # 256 PINs per call
    count = info["candidate_count"]  # 10,000 PINs: 0000 to 9999

    # The key is SHA-256 of the PIN, so there are only 10,000 possible keys,
    # however random each one looks. Try them all, 256 at a time (40 calls).
    for start in range(0, count, batch):
        # :04d keeps the leading zeros: 42 becomes "0042".
        pins = [f"{number:04d}".encode("ascii")
                for number in range(start, min(start + batch, count))]
        outputs = oracle.derive(pins)
        for pin, output in zip(pins, outputs):
            # The right PIN gives exactly the 32 bytes we saw. A wrong PIN gives
            # other bytes, except with a chance far too small to matter.
            if output == observed:
                return pin
    raise RuntimeError("no PIN gave the observed bytes")

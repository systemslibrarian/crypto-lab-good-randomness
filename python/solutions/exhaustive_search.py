def recover(oracle) -> bytes:
    info = oracle.info()
    target = info["observed_key"]
    batch_limit = info["batch_limit"]

    for start in range(0, info["candidate_count"], batch_limit):
        candidates = [
            f"{number:04d}".encode("ascii")
            for number in range(start, min(start + batch_limit, info["candidate_count"]))
        ]
        outputs = oracle.derive(candidates)
        for candidate, output in zip(candidates, outputs):
            if output == target:
                return candidate
    raise RuntimeError("no candidate matched the observed output")

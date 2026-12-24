def recover(oracle) -> bytes:
    info = oracle.info()            # call info() only once in each game
    nonce = info["nonce"]           # 12 public bytes, new in every game
    observed = info["observed_key"] # the 32 bytes the generator gave out
    print("nonce:", nonce.hex(), " observed:", observed.hex())

    # A PIN is four ASCII digit bytes. Keep the leading zeros:
    # the PIN 42 is b"0042", which is bytes([48, 48, 52, 50]).
    guess = b"0000"

    # derive() takes a LIST of up to 256 PINs and returns 32 bytes for each one.
    outputs = oracle.derive([guess])
    if outputs[0] == observed:
        return guess

    # TODO: 0000 is almost never the secret PIN.
    # Find the PIN whose output is `observed`.
    return guess

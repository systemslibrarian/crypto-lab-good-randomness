import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { keystream } from '../crypto/chacha20.js';
import {
  BATCH_LIMIT,
  OUTPUT_BYTES,
  PIN_BYTES,
  PIN_SPACE,
  createPinRecoveryChallenge,
  derivePinOutput,
  evaluatePinRecovery,
} from './pin-recovery.js';

const contractOwner = 'pins the 10,000-candidate budget and exact four-byte decimal answer schema';
const recoveryOwner = 'accepts exhaustive recovery and rejects a fixed control';
const schemaOwner = 'enforces strict batched calls, uniqueness and budget';
const evidenceOwner = 'requires exact PIN equality and an independent 32-byte rederivation';

const fromHex = (value: string): Uint8Array => Uint8Array.from(
  value.match(/../g) ?? [],
  (pair) => Number.parseInt(pair, 16),
);
const pinBytes = (pin: string): Uint8Array => new TextEncoder().encode(pin);

async function exhaustiveRecover(game: Awaited<ReturnType<typeof createPinRecoveryChallenge>>): Promise<Uint8Array> {
  const info = await game.oracles.info(null) as unknown as { observed_key: Uint8Array; batch_limit: number };
  for (let start = 0; start < PIN_SPACE; start += info.batch_limit) {
    const candidates = Array.from(
      { length: Math.min(info.batch_limit, PIN_SPACE - start) },
      (_, offset) => pinBytes(String(start + offset).padStart(PIN_BYTES, '0')),
    );
    const outputs = await game.oracles.derive(candidates) as readonly Uint8Array[];
    const found = outputs.findIndex((output) => output.every((byte, index) => byte === info.observed_key[index]));
    if (found >= 0) return candidates[found]!;
  }
  throw new Error('fixture PIN was not in the declared search space');
}

describe('Good Randomness PIN recovery Challenge', () => {
  it(contractOwner, () => {
    expect(PIN_BYTES).toBe(4);
    expect(PIN_SPACE).toBe(10_000);
    expect(BATCH_LIMIT).toBe(256);
    expect(OUTPUT_BYTES).toBe(32);
  });

  it('independently reproduces the shared browser/Python ChaCha fixture', async () => {
    const fixture = JSON.parse(
      readFileSync(new URL('../../python/fixtures/capture.json', import.meta.url), 'utf8'),
    ) as { pin: string; nonce_hex: string; sha256_key_hex: string; observed_key_hex: string };
    const key = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fixture.pin)),
    );
    expect(Buffer.from(key).toString('hex')).toBe(fixture.sha256_key_hex);
    expect(Buffer.from(keystream(key, fromHex(fixture.nonce_hex), 32)).toString('hex')).toBe(fixture.observed_key_hex);
    expect(Buffer.from(await derivePinOutput(fixture.pin, fromHex(fixture.nonce_hex))).toString('hex')).toBe(fixture.observed_key_hex);
  });

  it(recoveryOwner, async () => {
    const nonce = fromHex('000102030405060708090a0b');
    const game = await createPinRecoveryChallenge({ pin: '0427', nonce });
    const answer = await exhaustiveRecover(game);
    expect(new TextDecoder().decode(answer)).toBe('0427');
    await expect(game.finish(game.parseResult(answer))).resolves.toMatchObject({
      won: true,
      record: {
        exact_pin: true,
        all_observed_bytes_matching: true,
        candidate_budget: 10_000,
      },
    });

    const control = await createPinRecoveryChallenge({ pin: '0427', nonce });
    await control.oracles.info(null);
    await expect(control.finish(control.parseResult(pinBytes('0000')))).resolves.toMatchObject({ won: false });
  }, 30_000);

  it(schemaOwner, async () => {
    const badInfo = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(badInfo.oracles.info('argument')).rejects.toThrow('with no argument');

    const malformed = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(malformed.oracles.derive([pinBytes('12x4')])).rejects.toThrow('ASCII decimal');

    const duplicate = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(duplicate.oracles.derive([pinBytes('0001'), pinBytes('0001')])).rejects.toThrow('distinct');

    const repeated = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await repeated.oracles.derive([pinBytes('0001')]);
    await expect(repeated.oracles.derive([pinBytes('0001')])).rejects.toThrow('already submitted');

    const over = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    for (let start = 0; start < PIN_SPACE; start += BATCH_LIMIT) {
      const candidates = Array.from(
        { length: Math.min(BATCH_LIMIT, PIN_SPACE - start) },
        (_, offset) => pinBytes(String(start + offset).padStart(4, '0')),
      );
      await over.oracles.derive(candidates);
    }
    await expect(over.oracles.derive([pinBytes('0000')])).rejects.toThrow('Over budget');
  }, 30_000);

  it(contractOwner, async () => {
    const game = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    expect(() => game.parseResult(pinBytes('000'))).toThrow('exactly 4 bytes');
    expect(() => game.parseResult(pinBytes('00x0'))).toThrow('ASCII decimal');
    expect(() => game.parseResult('0000')).toThrow('byte array');
  });

  it(evidenceOwner, async () => {
    const nonce = fromHex('000102030405060708090a0b');
    const exact = await createPinRecoveryChallenge({ pin: '0427', nonce });
    await expect(exact.finish(exact.parseResult(pinBytes('0427')))).resolves.toMatchObject({
      won: true,
      record: { exact_pin: true, all_observed_bytes_matching: true },
    });
    const wrong = await createPinRecoveryChallenge({ pin: '0427', nonce });
    await expect(wrong.finish(wrong.parseResult(pinBytes('0428')))).resolves.toMatchObject({
      won: false,
      record: { exact_pin: false, all_observed_bytes_matching: false },
    });

    const exactButWrongOutput = await evaluatePinRecovery(
      pinBytes('0427'),
      '0427',
      nonce,
      new Uint8Array(OUTPUT_BYTES),
      [],
    );
    expect(exactButWrongOutput).toMatchObject({ exact: true, outputMatches: false, won: false });

    const wrongButMatchingOutput = await evaluatePinRecovery(
      pinBytes('0428'),
      '0427',
      nonce,
      await derivePinOutput('0428', nonce),
      [],
    );
    expect(wrongButMatchingOutput).toMatchObject({ exact: false, outputMatches: true, won: false });
  });
});

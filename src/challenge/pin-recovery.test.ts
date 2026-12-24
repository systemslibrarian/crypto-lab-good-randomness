import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { keystream } from '../crypto/chacha20.js';
import {
  BATCH_LIMIT,
  CALL_LIMIT,
  MESSAGES,
  OUTPUT_BYTES,
  PIN_BYTES,
  PIN_SPACE,
  createPinRecoveryChallenge,
  derivePinOutput,
  evaluatePinRecovery,
  explainPinRecovery,
} from './pin-recovery.js';

const contractOwner = 'pins the 10,000-candidate budget and exact four-byte decimal answer schema';
const recoveryOwner = 'accepts exhaustive recovery and rejects a fixed control';
const schemaOwner = 'enforces strict batched calls, uniqueness and budget';
const evidenceOwner = 'requires exact PIN equality and an independent 32-byte rederivation';
const infoOwner = 'info() discloses only the public values, once per game';
const callLimitOwner = 'allows at most 1,000 derive calls in one game';
const freshOwner = 'draws a fresh uniform PIN and a fresh nonce for every game';
const explainOwner = 'explains each result in plain words';
const refusalsOwner = 'refuses every misuse in the shared fixture with the same words as the kit';

const fromHex = (value: string): Uint8Array => Uint8Array.from(
  value.match(/../g) ?? [],
  (pair) => Number.parseInt(pair, 16),
);
const pinBytes = (pin: string): Uint8Array => new TextEncoder().encode(pin);
const pinRange = (start: number, count: number): Uint8Array[] => Array.from(
  { length: count },
  (_, offset) => pinBytes(String(start + offset).padStart(PIN_BYTES, '0')),
);

interface Capture { pin: string; nonce_hex: string; sha256_key_hex: string; observed_key_hex: string }
type Wire = null | boolean | number | string | Wire[] | { [key: string]: Wire };
interface Refusals {
  calls: { name: string; calls: [string, Wire, 'refused'?][]; message: string }[];
  answers: { name: string; answer: Wire; message: string }[];
  accepted_answers: { name: string; answer: Wire; won: boolean }[];
}
const readFixture = <T>(name: string): T => JSON.parse(
  readFileSync(new URL(`../../python/fixtures/${name}`, import.meta.url), 'utf8'),
) as T;
const capture = readFixture<Capture>('capture.json');
const refusals = readFixture<Refusals>('refusals.json');

/** A fixture value as the page receives it from Python: {"__bytes__": hex} becomes a Uint8Array. */
function decode(value: Wire): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === '__bytes__') return fromHex(value.__bytes__ as string);
    return Object.fromEntries(keys.map((key) => [key, decode(value[key]!)]));
  }
  return value;
}

const fixtureGame = () => createPinRecoveryChallenge({ pin: capture.pin, nonce: fromHex(capture.nonce_hex) });

async function exhaustiveRecover(game: Awaited<ReturnType<typeof createPinRecoveryChallenge>>): Promise<Uint8Array> {
  const info = await game.oracles.info(null) as unknown as { observed_key: Uint8Array; batch_limit: number };
  for (let start = 0; start < PIN_SPACE; start += info.batch_limit) {
    const candidates = pinRange(start, Math.min(info.batch_limit, PIN_SPACE - start));
    const outputs = await game.oracles.derive(candidates) as readonly Uint8Array[];
    const found = outputs.findIndex((output) => output.every((byte, index) => byte === info.observed_key[index]));
    if (found >= 0) return candidates[found]!;
  }
  throw new Error('fixture PIN was not in the declared search space');
}

afterEach(() => { vi.restoreAllMocks(); });

describe('Good Randomness PIN recovery Challenge', () => {
  it(contractOwner, () => {
    expect(PIN_BYTES).toBe(4);
    expect(PIN_SPACE).toBe(10_000);
    expect(BATCH_LIMIT).toBe(256);
    expect(CALL_LIMIT).toBe(1_000);
    expect(OUTPUT_BYTES).toBe(32);
    // The solution's batches of 256 need 40 calls, well inside the call limit.
    expect(Math.ceil(PIN_SPACE / BATCH_LIMIT)).toBeLessThan(CALL_LIMIT);
  });

  it('independently reproduces the shared browser/Python ChaCha fixture', async () => {
    const key = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(capture.pin)),
    );
    expect(Buffer.from(key).toString('hex')).toBe(capture.sha256_key_hex);
    expect(Buffer.from(keystream(key, fromHex(capture.nonce_hex), 32)).toString('hex')).toBe(capture.observed_key_hex);
    expect(Buffer.from(await derivePinOutput(capture.pin, fromHex(capture.nonce_hex))).toString('hex')).toBe(capture.observed_key_hex);
  });

  it(recoveryOwner, async () => {
    const game = await fixtureGame();
    const answer = await exhaustiveRecover(game);
    expect(new TextDecoder().decode(answer)).toBe('0427');
    await expect(game.finish(game.parseResult(answer))).resolves.toMatchObject({
      won: true,
      record: {
        exact_pin: true,
        all_observed_bytes_matching: true,
        candidates_derived: 512,
        candidate_budget: 10_000,
      },
    });

    const control = await fixtureGame();
    await control.oracles.info(null);
    await expect(control.finish(control.parseResult(pinBytes('0000')))).resolves.toMatchObject({ won: false });
  }, 30_000);

  it(schemaOwner, async () => {
    const badInfo = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(badInfo.oracles.info('argument')).rejects.toThrow('with no argument');

    const malformed = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(malformed.oracles.derive([pinBytes('12x4')])).rejects.toThrow('four ASCII digits');

    const duplicate = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(duplicate.oracles.derive([pinBytes('0001'), pinBytes('0001')])).rejects.toThrow('same PIN twice');

    const repeated = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await repeated.oracles.derive([pinBytes('0001')]);
    await expect(repeated.oracles.derive([pinBytes('0001')])).rejects.toThrow('already sent');

    const full = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(full.oracles.derive(pinRange(0, BATCH_LIMIT))).resolves.toHaveLength(BATCH_LIMIT);
    const tooMany = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    await expect(tooMany.oracles.derive(pinRange(0, BATCH_LIMIT + 1))).rejects.toThrow(MESSAGES.batchSize(BATCH_LIMIT + 1));

    const over = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    for (let start = 0; start < PIN_SPACE; start += BATCH_LIMIT) {
      await over.oracles.derive(pinRange(start, Math.min(BATCH_LIMIT, PIN_SPACE - start)));
    }
    await expect(over.oracles.derive([pinBytes('0000')])).rejects.toThrow(
      'Over budget: this game allows 10000 queries in total, and this call to oracle.derive with 1 input brings your total to 10001. The game ends as an error, never a win.',
    );
  }, 30_000);

  it(contractOwner, async () => {
    const game = await createPinRecoveryChallenge({ pin: '0000', nonce: new Uint8Array(12) });
    expect(() => game.parseResult(pinBytes('000'))).toThrow('exactly 4 bytes');
    expect(() => game.parseResult(pinBytes('00x0'))).toThrow('four ASCII digits');
    expect(() => game.parseResult('0000')).toThrow('must be bytes, such as b"0042", but it is text (a str).');
    expect(game.parseResult([48, 48, 52, 50])).toEqual(pinBytes('0042'));
  });

  it(evidenceOwner, async () => {
    const nonce = fromHex(capture.nonce_hex);
    const exact = await fixtureGame();
    await expect(exact.finish(exact.parseResult(pinBytes('0427')))).resolves.toMatchObject({
      won: true,
      record: { exact_pin: true, all_observed_bytes_matching: true },
    });
    const wrong = await fixtureGame();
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

  it(infoOwner, async () => {
    const game = await fixtureGame();
    const info = await game.oracles.info([]) as unknown as Record<string, unknown>;
    expect(Object.keys(info).sort()).toEqual(
      ['batch_limit', 'call_limit', 'candidate_count', 'nonce', 'observed_key', 'pin_digits'],
    );
    expect(Buffer.from(info.nonce as Uint8Array).toString('hex')).toBe(capture.nonce_hex);
    expect(Buffer.from(info.observed_key as Uint8Array).toString('hex')).toBe(capture.observed_key_hex);
    expect(info).toMatchObject({ pin_digits: 4, candidate_count: 10_000, batch_limit: 256, call_limit: 1_000 });
    // A second call is refused with the game's own words, not the shared limit's.
    await expect(game.oracles.info([])).rejects.toThrow(MESSAGES.infoTwice);
  });

  it(callLimitOwner, async () => {
    const game = await createPinRecoveryChallenge({ pin: '9999', nonce: new Uint8Array(12) });
    for (let call = 0; call < CALL_LIMIT; call += 1) await game.oracles.derive(pinRange(call, 1));
    await expect(game.oracles.derive(pinRange(CALL_LIMIT, 1))).rejects.toThrow(MESSAGES.callLimit);
    expect(MESSAGES.callLimit).toBe('This game allows at most 1,000 calls to oracle.derive. Put up to 256 PINs in each call.');
  });

  it(freshOwner, async () => {
    // A fixed nonce, so that a different output can only come from a different PIN.
    const nonce = new Uint8Array(12);
    const outputs = new Set<string>();
    const nonces = new Set<string>();
    for (let index = 0; index < 20; index += 1) {
      const sameNonce = await createPinRecoveryChallenge({ nonce });
      outputs.add(Buffer.from((await sameNonce.oracles.info(null) as unknown as { observed_key: Uint8Array }).observed_key).toString('hex'));
      const fresh = await createPinRecoveryChallenge({ pin: '0427' });
      nonces.add(Buffer.from((await fresh.oracles.info(null) as unknown as { nonce: Uint8Array }).nonce).toString('hex'));
    }
    // 20 PINs from 10,000 repeat with probability below 2 percent; 15 distinct would need 5 repeats.
    expect(outputs.size).toBeGreaterThanOrEqual(15);
    expect(nonces.size).toBe(20);

    // The two random bytes 0x60 0xea make 60,000, which must be drawn again (60,000 to 65,535 would
    // make PINs 0000 to 5535 more likely); 0x2a 0x00 then makes 42, so the PIN is 0042.
    const draws = [Uint8Array.of(0x60, 0xea), Uint8Array.of(0x2a, 0x00)];
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      (array as unknown as Uint8Array).set(draws.shift()!);
      return array;
    });
    const resampled = await createPinRecoveryChallenge({ nonce });
    const observed = (await resampled.oracles.info(null) as unknown as { observed_key: Uint8Array }).observed_key;
    expect(Buffer.from(observed).toString('hex')).toBe(Buffer.from(await derivePinOutput('0042', nonce)).toString('hex'));
  });

  it(explainOwner, () => {
    expect(explainPinRecovery({ exact: true, outputMatches: true, candidatesDerived: 7168, won: true })).toEqual({
      title: 'PIN recovered',
      detail: 'You returned the secret PIN, and it gives the same 32 output bytes. Your program sent 7,168 PINs to oracle.derive.',
    });
    expect(explainPinRecovery({ exact: false, outputMatches: false, candidatesDerived: 1, won: false })).toEqual({
      title: 'Wrong PIN',
      detail: 'The four digits you returned are not the secret PIN of this game. Your program sent 1 PIN to oracle.derive.',
    });
    expect(explainPinRecovery({ exact: true, outputMatches: false, candidatesDerived: 0, won: false })).toEqual({
      title: 'Wrong PIN',
      detail: 'This PIN does not give the same 32 output bytes. Your program sent 0 PINs to oracle.derive.',
    });
  });

  it(refusalsOwner, async () => {
    expect(refusals.calls.length).toBeGreaterThan(15);
    for (const scenario of refusals.calls) {
      const game = await fixtureGame();
      const steps = scenario.calls;
      for (const [method, argument, refused] of steps.slice(0, -1)) {
        const call = game.oracles[method]!(decode(argument));
        if (refused) await expect(call, scenario.name).rejects.toThrow();
        else await call;
      }
      const [method, argument] = steps.at(-1)!;
      await expect(game.oracles[method]!(decode(argument)), scenario.name).rejects.toThrow(scenario.message);
    }
    for (const scenario of refusals.answers) {
      const game = await fixtureGame();
      expect(() => game.parseResult(decode(scenario.answer)), scenario.name).toThrow(scenario.message);
    }
    for (const scenario of refusals.accepted_answers) {
      const game = await fixtureGame();
      const outcome = await game.finish(game.parseResult(decode(scenario.answer)));
      expect(outcome.won, scenario.name).toBe(scenario.won);
    }
  });

  it('ships the shared Python helpers unchanged in the kit', () => {
    const shared = new URL('../../node_modules/crypto-lab-hidden-bit/python/labkit/helpers.py', import.meta.url);
    const kit = new URL('../../python/labkit/helpers.py', import.meta.url);
    expect(readFileSync(kit, 'utf8')).toBe(readFileSync(shared, 'utf8'));
  });
});

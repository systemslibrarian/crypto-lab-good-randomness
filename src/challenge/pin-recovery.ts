import {
  createBudgetedGame,
  readBytes,
  type KitJudgement,
  type KitLogEntry,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { keystream, NONCE_BYTES } from '../crypto/chacha20.js';
import { realBytes } from '../crypto/real.js';

export const PIN_BYTES = 4;
export const PIN_SPACE = 10_000;
export const BATCH_LIMIT = 256;
export const OUTPUT_BYTES = 32;

export interface PinRecoveryInfo {
  readonly nonce: Uint8Array;
  readonly observed_key: Uint8Array;
  readonly pin_digits: number;
  readonly candidate_count: number;
  readonly batch_limit: number;
}

export interface PinRecoveryOptions {
  readonly pin?: string;
  readonly nonce?: Uint8Array;
}

const keyCache = new Map<string, Promise<Uint8Array>>();

function noArgument(argument: unknown): boolean {
  return argument === null
    || argument === undefined
    || (Array.isArray(argument) && argument.length === 0);
}

function validatePinText(pin: string, where: string): string {
  if (!/^\d{4}$/.test(pin)) {
    throw new TypeError(`${where} needs exactly four ASCII decimal bytes, including leading zeros.`);
  }
  return pin;
}

function pinText(value: unknown, where: string): string {
  const bytes = readBytes(value, where, { exact: PIN_BYTES });
  const text = String.fromCharCode(...bytes);
  return validatePinText(text, where);
}

function pinKey(pin: string): Promise<Uint8Array> {
  let pending = keyCache.get(pin);
  if (pending === undefined) {
    pending = crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin))
      .then((digest) => new Uint8Array(digest));
    keyCache.set(pin, pending);
  }
  return pending.then((key) => key.slice());
}

async function freshPinKey(pin: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin)));
}

export async function derivePinOutput(pin: string, nonce: Uint8Array): Promise<Uint8Array> {
  validatePinText(pin, 'PIN');
  if (nonce.length !== NONCE_BYTES) throw new TypeError(`Nonce must be exactly ${NONCE_BYTES} bytes.`);
  return keystream(await pinKey(pin), nonce, OUTPUT_BYTES);
}

async function independentlyDerivePinOutput(pin: string, nonce: Uint8Array): Promise<Uint8Array> {
  return keystream(await freshPinKey(pin), nonce, OUTPUT_BYTES);
}

function samplePin(): string {
  // Rejection sampling keeps every one of the 10,000 PINs equally likely.
  for (;;) {
    const sample = realBytes(2);
    const value = sample[0]! | (sample[1]! << 8);
    if (value < 60_000) return String(value % PIN_SPACE).padStart(PIN_BYTES, '0');
  }
}

function parseBatch(argument: unknown): string[] {
  if (!Array.isArray(argument)) {
    throw new TypeError('oracle.derive(pins) needs a list of one to 256 four-byte PIN candidates.');
  }
  if (argument.length < 1 || argument.length > BATCH_LIMIT) {
    throw new TypeError(`oracle.derive(pins) needs from 1 through ${BATCH_LIMIT} candidates.`);
  }
  const pins = argument.map((candidate, index) => pinText(candidate, `oracle.derive(pins) candidate ${index + 1}`));
  if (new Set(pins).size !== pins.length) {
    throw new Error('oracle.derive(pins) candidates must be distinct.');
  }
  return pins;
}

export interface PinRecoveryEvaluation {
  readonly exact: boolean;
  readonly outputMatches: boolean;
  readonly candidatesDerived: number;
  readonly won: boolean;
}

export async function evaluatePinRecovery(
  answer: Uint8Array,
  secretPin: string,
  nonce: Uint8Array,
  observed: Uint8Array,
  log: readonly KitLogEntry[],
): Promise<PinRecoveryEvaluation> {
  const answerText = String.fromCharCode(...answer);
  const exact = answerText === secretPin;
  const independentlyDerived = await independentlyDerivePinOutput(answerText, nonce);
  const outputMatches = independentlyDerived.length === observed.length
    && independentlyDerived.every((byte, index) => byte === observed[index]);
  const candidatesDerived = log
    .filter((entry) => entry.method === 'derive' && Array.isArray(entry.input))
    .reduce((total, entry) => total + (entry.input as readonly unknown[]).length, 0);
  return { exact, outputMatches, candidatesDerived, won: exact && outputMatches };
}

export async function createPinRecoveryChallenge(
  options: PinRecoveryOptions = {},
): Promise<StudentGame<Uint8Array>> {
  const secretPin = validatePinText(options.pin ?? samplePin(), 'Secret PIN');
  const nonce = options.nonce?.slice() ?? realBytes(NONCE_BYTES);
  if (nonce.length !== NONCE_BYTES) throw new TypeError(`Nonce must be exactly ${NONCE_BYTES} bytes.`);
  const observed = await derivePinOutput(secretPin, nonce);
  const seen = new Set<string>();
  let infoCalls = 0;
  const info: PinRecoveryInfo = {
    nonce: nonce.slice(),
    observed_key: observed.slice(),
    pin_digits: PIN_BYTES,
    candidate_count: PIN_SPACE,
    batch_limit: BATCH_LIMIT,
  };

  return createBudgetedGame<Uint8Array>({
    budget: PIN_SPACE,
    publicLimit: 1,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          infoCalls += 1;
          if (infoCalls > 1) throw new Error('Call oracle.info() at most once.');
          if (!noArgument(argument)) throw new TypeError('Call oracle.info() with no argument.');
          return info as unknown as WireValue;
        },
      },
      derive: {
        counted: true,
        cost: (argument: unknown) => Array.isArray(argument) ? Math.max(1, argument.length) : 1,
        async run(argument: unknown): Promise<WireValue> {
          const pins = parseBatch(argument);
          for (const pin of pins) {
            if (seen.has(pin)) throw new Error(`PIN candidate ${pin} was already submitted in this game.`);
            seen.add(pin);
          }
          return Promise.all(pins.map((pin) => derivePinOutput(pin, nonce)));
        },
      },
    },
    parseResult(raw: unknown): Uint8Array {
      const answer = readBytes(raw, 'recover(oracle) result', { exact: PIN_BYTES });
      pinText(answer, 'recover(oracle) result');
      return answer;
    },
    async judge(answer: Uint8Array, log: readonly KitLogEntry[]): Promise<KitJudgement> {
      const result = await evaluatePinRecovery(answer, secretPin, nonce, observed, log);
      return {
        won: result.won,
        title: result.won ? 'Four-digit seed recovered' : 'Recovery rejected',
        detail: result.won
          ? `The exact PIN independently reproduced all ${OUTPUT_BYTES} observed bytes after ${result.candidatesDerived.toLocaleString('en-US')} candidate derivations.`
          : !result.exact
            ? 'Return the exact four ASCII decimal bytes, preserving any leading zero.'
            : `The returned PIN did not independently reproduce all ${OUTPUT_BYTES} observed bytes.`,
        record: {
          exact_pin: result.exact,
          all_observed_bytes_matching: result.outputMatches,
          candidates_derived: result.candidatesDerived,
          candidate_budget: PIN_SPACE,
        },
      };
    },
  });
}

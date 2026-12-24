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
import { seedToCipherKey } from '../crypto/seeded.js';

export const PIN_BYTES = 4;
export const PIN_SPACE = 10_000;
export const BATCH_LIMIT = 256;
/** Below the 1,024 requests per game that the shared Python runner accepts, so this rule speaks first. */
export const CALL_LIMIT = 1_000;
export const OUTPUT_BYTES = 32;

export interface PinRecoveryInfo {
  readonly nonce: Uint8Array;
  readonly observed_key: Uint8Array;
  readonly pin_digits: number;
  readonly candidate_count: number;
  readonly batch_limit: number;
  readonly call_limit: number;
}

export interface PinRecoveryOptions {
  readonly pin?: string;
  readonly nonce?: Uint8Array;
}

/** The words every refusal uses, so that the Python kit can repeat them exactly. */
export const MESSAGES = {
  infoTwice: 'Call oracle.info() only once in each game.',
  infoArgument: 'Call oracle.info() with no argument.',
  notList: 'oracle.derive(pins) needs a list of PINs, such as oracle.derive([b"0000", b"0001"]).',
  batchSize: (count: number) => `oracle.derive(pins) needs a list of 1 to ${BATCH_LIMIT} PINs, but your list has ${count}.`,
  callLimit: `This game allows at most ${CALL_LIMIT.toLocaleString('en-US')} calls to oracle.derive. Put up to ${BATCH_LIMIT} PINs in each call.`,
  sameList: 'oracle.derive(pins) got the same PIN twice in one list. Send each PIN only once.',
  sentBefore: (pin: string) => `The PIN ${pin} was already sent in an earlier call. Send each PIN only once.`,
  notBytes: (where: string, kind: string) => `${where} must be bytes, such as b"0042", but it is ${kind}.`,
  notDigits: (where: string) => `${where} must be four ASCII digits from 0 to 9, such as b"0042".`,
} as const;

const keyCache = new Map<string, Promise<Uint8Array>>();

function noArgument(argument: unknown): boolean {
  return argument === null
    || argument === undefined
    || (Array.isArray(argument) && argument.length === 0);
}

/** What a value that is not bytes was, in Python's words. */
function describe(value: unknown): string {
  if (value === null || value === undefined) return 'None';
  if (typeof value === 'string') return 'text (a str)';
  if (typeof value === 'boolean') return 'True or False';
  if (typeof value === 'number') return 'a number';
  return 'a dict';
}

function validatePinText(pin: string, where: string): string {
  if (!/^\d{4}$/.test(pin)) throw new TypeError(MESSAGES.notDigits(where));
  return pin;
}

function pinText(value: unknown, where: string): string {
  if (!(value instanceof Uint8Array) && !Array.isArray(value)) {
    throw new TypeError(MESSAGES.notBytes(where, describe(value)));
  }
  const bytes = readBytes(value, where, { exact: PIN_BYTES });
  return validatePinText(String.fromCharCode(...bytes), where);
}

/** The lab's own seed-to-key step (one SHA-256 of the PIN text), remembered for speed. */
function pinKey(pin: string): Promise<Uint8Array> {
  let pending = keyCache.get(pin);
  if (pending === undefined) {
    pending = seedToCipherKey(pin);
    keyCache.set(pin, pending);
  }
  return pending.then((key) => key.slice());
}

/** 32 bytes of the lab's ChaCha20 stream, keyed by the PIN, under this game's nonce. */
export async function derivePinOutput(pin: string, nonce: Uint8Array): Promise<Uint8Array> {
  validatePinText(pin, 'PIN');
  if (nonce.length !== NONCE_BYTES) throw new TypeError(`Nonce must be exactly ${NONCE_BYTES} bytes.`);
  return keystream(await pinKey(pin), nonce, OUTPUT_BYTES);
}

/** The same derivation again, without the remembered keys, for the final check. */
async function independentlyDerivePinOutput(pin: string, nonce: Uint8Array): Promise<Uint8Array> {
  return keystream(await seedToCipherKey(pin), nonce, OUTPUT_BYTES);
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
  if (!Array.isArray(argument)) throw new TypeError(MESSAGES.notList);
  if (argument.length < 1 || argument.length > BATCH_LIMIT) {
    throw new TypeError(MESSAGES.batchSize(argument.length));
  }
  const pins = argument.map((candidate, index) => pinText(candidate, `oracle.derive(pins) item ${index + 1}`));
  if (new Set(pins).size !== pins.length) throw new Error(MESSAGES.sameList);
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

/** The result's title and sentence, from the first condition that failed. */
export function explainPinRecovery(result: PinRecoveryEvaluation): { readonly title: string; readonly detail: string } {
  const sent = `Your program sent ${result.candidatesDerived.toLocaleString('en-US')} ${result.candidatesDerived === 1 ? 'PIN' : 'PINs'} to oracle.derive.`;
  if (result.won) {
    return { title: 'PIN recovered', detail: `You returned the secret PIN, and it gives the same ${OUTPUT_BYTES} output bytes. ${sent}` };
  }
  if (!result.exact) {
    return { title: 'Wrong PIN', detail: `The four digits you returned are not the secret PIN of this game. ${sent}` };
  }
  return { title: 'Wrong PIN', detail: `This PIN does not give the same ${OUTPUT_BYTES} output bytes. ${sent}` };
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
  let deriveCalls = 0;
  const info: PinRecoveryInfo = {
    nonce: nonce.slice(),
    observed_key: observed.slice(),
    pin_digits: PIN_BYTES,
    candidate_count: PIN_SPACE,
    batch_limit: BATCH_LIMIT,
    call_limit: CALL_LIMIT,
  };

  return createBudgetedGame<Uint8Array>({
    budget: PIN_SPACE,
    // The game's own rule (info once) speaks first: the shared limit sits one call above it.
    publicLimit: 2,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          infoCalls += 1;
          if (infoCalls > 1) throw new Error(MESSAGES.infoTwice);
          if (!noArgument(argument)) throw new TypeError(MESSAGES.infoArgument);
          return { ...info, nonce: info.nonce.slice(), observed_key: info.observed_key.slice() } as unknown as WireValue;
        },
      },
      derive: {
        counted: true,
        cost: (argument: unknown) => Array.isArray(argument) ? Math.max(1, argument.length) : 1,
        async run(argument: unknown): Promise<WireValue> {
          deriveCalls += 1;
          if (deriveCalls > CALL_LIMIT) throw new Error(MESSAGES.callLimit);
          const pins = parseBatch(argument);
          for (const pin of pins) {
            if (seen.has(pin)) throw new Error(MESSAGES.sentBefore(pin));
            seen.add(pin);
          }
          return Promise.all(pins.map((pin) => derivePinOutput(pin, nonce)));
        },
      },
    },
    parseResult(raw: unknown): Uint8Array {
      return new TextEncoder().encode(pinText(raw, 'recover(oracle) result'));
    },
    async judge(answer: Uint8Array, log: readonly KitLogEntry[]): Promise<KitJudgement> {
      const result = await evaluatePinRecovery(answer, secretPin, nonce, observed, log);
      return {
        won: result.won,
        ...explainPinRecovery(result),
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

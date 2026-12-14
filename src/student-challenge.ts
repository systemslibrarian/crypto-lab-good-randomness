import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import starter from '../python/starters/recover.py?raw';
import solution from '../python/solutions/exhaustive_search.py?raw';
import {
  BATCH_LIMIT,
  OUTPUT_BYTES,
  PIN_SPACE,
  createPinRecoveryChallenge,
} from './challenge/pin-recovery.js';
import { withReading } from './reading.js';

export const PYTHON_STARTER = starter;
export const PYTHON_EXHAUSTIVE_SEARCH = solution;

const exercise: StudentExercise<Uint8Array> = {
  id: 'good-randomness-pin-recovery',
  label: 'Recover a four-digit ChaCha20 seed',
  description:
    'Enumerate the complete PIN space against a fresh public nonce and recover the seed that generated the observed bytes.',
  inputHint:
    'Return exactly four ASCII decimal bytes. Preserve leading zeros: the answer 0042 is bytes([48, 48, 52, 50]), not the integer 42.',
  apiHint:
    `def recover(oracle) calls info() once and derive(pins) in batches of at most ${BATCH_LIMIT}. Each distinct candidate costs one of the ${PIN_SPACE.toLocaleString('en-US')} allowed derivations.`,
  metric: {
    kind: 'recovery',
    explanation:
      'Recovery success is the fraction of fresh uniformly sampled four-digit PINs and fresh public nonces for which the exact four bytes also independently reproduce all 32 observed bytes. A blind PIN succeeds with probability 1/10,000.',
  },
  card: withReading('challenge', {
    construction:
      'The authoritative ChaCha20 implementation derives its 256-bit cipher key by hashing a uniformly sampled four-digit PIN, then emits 32 bytes under a fresh public 96-bit nonce.',
    game:
      'Recover the exact four PIN bytes from the nonce and observed output. The PIN, derived key and unused candidate results remain private until scoring.',
    budget:
      `One free info call and ${PIN_SPACE.toLocaleString('en-US')} distinct candidate derivations, submitted in batches of at most ${BATCH_LIMIT}. Invalid or repeated candidates fail closed.`,
    predict:
      'Complete enumeration should recover every PIN; a fixed PIN succeeds on about one trial in ten thousand.',
  }),
  starter: 'async function attack(_oracle) { return new Uint8Array([48, 48, 48, 48]); }',
  python: {
    starter,
    apiHint:
      'def recover(oracle) -> bytes returns four ASCII decimal bytes. info() returns nonce and observed_key as bytes; derive() accepts a list of bytes and returns one 32-byte output per candidate.',
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array([48, 48, 48, 48]); }',
    pythonSource: solution,
    title: 'Enumerate the small seed space',
    prediction: 'Exact recovery for every fresh PIN and nonce.',
    explanation:
      `The solution generates every four-digit candidate including leading zeros, submits at most ${BATCH_LIMIT} at a time, and compares all ${OUTPUT_BYTES} returned bytes with the observation. The checker independently derives the returned PIN again. Hashing expands the PIN but does not create more than ${PIN_SPACE.toLocaleString('en-US')} possible secrets.`,
  },
  createGame: () => createPinRecoveryChallenge(),
};

export function mountGoodRandomnessChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [exercise],
    kind: 'Recover',
    level: 'Beginner',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Recover the four-digit seed behind a fresh ChaCha20 output.',
    intro:
      'The guided exhibit runs the search for you. Here your own Python program receives one generated value and the public nonce, then decides how to test the complete set of possible starting points.',
    rules:
      `Every trial samples a fresh PIN and a fresh public nonce. Call info() once, derive no more than ${PIN_SPACE.toLocaleString('en-US')} distinct candidates in batches of at most ${BATCH_LIMIT}, and return exactly four ASCII decimal bytes. The checker requires both the exact PIN and an independent match of all ${OUTPUT_BYTES} observed bytes; malformed calls, repeats, wrong return types, exceptions and timeouts fail closed.`,
    runtimeHint:
      'Every trial receives a fresh Python namespace, PIN and nonce. Python runs in an isolated worker with an external deadline; a timeout terminates it and a later Run starts clean.',
    traceHint:
      'The transcript summarizes large batches and public outputs. It never prints the secret PIN or its derived key before scoring.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Read the fresh public nonce and observed generator output.',
        'Generate all four-digit candidates, including those beginning with zero.',
        'Submit bounded batches and compare every observed byte.',
        'Explain why SHA-256 changes the length but not the number of possible PIN-derived keys.',
      ],
      handIn:
        'Submit your Python program, completed run identifier and success interval, plus one sentence distinguishing output appearance from seed guessability.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: {
      href: 'good-randomness-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'good-randomness-pin-recovery.json',
  });
}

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
  CALL_LIMIT,
  OUTPUT_BYTES,
  PIN_SPACE,
  createPinRecoveryChallenge,
} from './challenge/pin-recovery.js';
import { HINTS } from './challenge-hints.js';
import { withReading } from './reading.js';

export const PYTHON_STARTER = starter;
export const PYTHON_EXHAUSTIVE_SEARCH = solution;

const PINS = PIN_SPACE.toLocaleString('en-US');
const CALLS = CALL_LIMIT.toLocaleString('en-US');

/** The shared quick reference describes every kind of exercise; these lines say what this one needs. */
export const QUICK_REFERENCE = {
  entry: 'Write <code>def recover(oracle) -&gt; bytes:</code> at the top level of your program. It returns the PIN as four ASCII digit bytes, such as <code>b"0042"</code>.',
  calls: `Call the oracle directly, without <code>await</code>: <code>info = oracle.info()</code> once, then <code>outputs = oracle.derive([b"0000", b"0001"])</code> with up to ${BATCH_LIMIT} PINs in one list.`,
} as const;

const exercise: StudentExercise<Uint8Array> = {
  id: 'good-randomness-pin-recovery',
  label: 'Recover the four-digit PIN',
  description:
    `A generator made a ChaCha20 key from a secret four-digit PIN and gave out ${OUTPUT_BYTES} bytes. Find the PIN.`,
  inputHint:
    'Return the PIN as four ASCII digit bytes. Keep the leading zeros: the PIN 42 is b"0042", which is bytes([48, 48, 52, 50]), not the number 42.',
  apiHint:
    `recover(oracle) calls oracle.info() once and oracle.derive(pins) with lists of up to ${BATCH_LIMIT} PINs, and returns the PIN as four ASCII digit bytes.`,
  metric: {
    kind: 'recovery',
    explanation:
      `Success rate: the share of games in which your program returned the secret PIN. Each game draws a new PIN from all ${PINS}, so a program that always returns the same PIN wins with probability 1/${PINS}.`,
  },
  card: withReading('challenge', {
    construction:
      'Source B from Step 2: SHA-256 turns a four-digit PIN into a 256-bit ChaCha20 key, and ChaCha20 (block counter starting at 0) turns the key into output bytes. ChaCha20 also takes a nonce. In Step 2 it is always zero; here it is 12 public bytes, new in every game.',
    game:
      `Each game draws a new secret PIN from 0000 to 9999. oracle.info() gives you the nonce and the first ${OUTPUT_BYTES} output bytes. oracle.derive(pins) gives you the ${OUTPUT_BYTES} output bytes for PINs that you choose. You win if you return the secret PIN.`,
    budget:
      `oracle.info() once. oracle.derive(pins) at most ${CALLS} times, with 1 to ${BATCH_LIMIT} PINs in each list and each PIN only once in a game, so at most ${PINS} PINs in all. A full search fits inside these limits. A broken rule ends the game as an error.`,
    predict:
      `How many PINs must your program try in the worst case? What success rate do you expect if it tries them all, and what if it always returns b"0000"?`,
  }),
  starter: 'async function attack(_oracle) { return new Uint8Array([48, 48, 48, 48]); }',
  python: {
    starter,
    apiHint:
      `def recover(oracle) -> bytes: returns the PIN, such as b"0042". oracle.info() gives the nonce and the ${OUTPUT_BYTES} observed bytes. oracle.derive(pins) takes a list of up to ${BATCH_LIMIT} PINs and gives back ${OUTPUT_BYTES} output bytes for each one.`,
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array([48, 48, 48, 48]); }',
    pythonSource: solution,
    title: 'Try every PIN',
    prediction: `It wins every game: the secret PIN is always one of the ${PINS} PINs it tries.`,
    explanation:
      `The program makes all ${PINS} PINs from 0000 to 9999, with the leading zeros, and sends them ${BATCH_LIMIT} at a time (40 calls). A program that computes SHA-256 and ChaCha20 itself does the same search without the game's help. The PIN whose ${OUTPUT_BYTES} output bytes are the observed bytes is the secret PIN. SHA-256 makes each key 256 bits long, but there are still only ${PINS} possible keys, one for each PIN. With Source A, the browser's random source, the key is 256 random bits, so there is no short list of starting points to try.`,
  },
  hints: HINTS['good-randomness-pin-recovery'],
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
    goal: 'Write a Python program that finds the four-digit PIN a generator started from.',
    intro:
      `In Step 3 the page tried all ${PINS} PINs for you. Here you write that search yourself. Your program sees the generator's output and can ask the game for the output of any PIN it chooses. It must return the secret PIN.`,
    rules:
      `Every game uses a new secret PIN and a new nonce. Call oracle.info() once. Call oracle.derive(pins) at most ${CALLS} times, with 1 to ${BATCH_LIMIT} PINs in each list, and send each PIN only once. SHA-256 and ChaCha20 are public, so your program may also compute the output of a PIN itself, without oracle.derive; it still has to find the right PIN among the same ${PINS}. Return the PIN as four ASCII digit bytes. You win if it is the secret PIN and it gives the same ${OUTPUT_BYTES} bytes. A broken rule, a wrong return type, an error in your program or more than 4 seconds in one game stops the run; that game counts as an error, never as a win. The weakness is the small number of PINs, not ChaCha20 or SHA-256.`,
    runtimeHint:
      'Every game starts your program again with a new PIN and a new nonce. Your Python runs apart from the game, so it cannot see the secret PIN. If one game takes more than 4 seconds, it is stopped, and the next Run starts fresh.',
    traceHint:
      'The transcript of the last game shows each call in short form: a long list shows only its first and last items, and bytes appear as hex, so the PIN b"0042" appears as 30303432. It shows only what your program sent and received, and does not mark which PIN is the secret one.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Press Step one to run the starter in one game, and read what it prints: the nonce and the 32 observed bytes.',
        'Write down how many four-digit PINs there are, counting the ones that begin with 0.',
        'Change the program so that it tries every PIN, up to 256 in each call to oracle.derive.',
        'Run 10 games. Compare the success rate with your prediction.',
        'Explain why SHA-256 makes the key longer but does not make it harder to guess.',
      ],
      handIn:
        'Hand in your Python program, the exported experiment JSON, and two sentences: why the output looks random, and why the key is still easy to guess.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: {
      href: 'good-randomness-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'good-randomness-pin-recovery.json',
    onMount: (mounted) => {
      // The starter prints what arrived. The printed-text box and its section share one name, which
      // axe reports as two landmarks with the same name; the box gets a name of its own.
      const printed = mounted.querySelector('#student-output');
      printed?.removeAttribute('aria-labelledby');
      printed?.setAttribute('aria-label', 'Printed text of the last game');
      // The shared quick reference speaks of every kind of exercise; say what this one needs.
      for (const item of Array.from(mounted.querySelectorAll('#student-python-reference li'))) {
        const text = item.textContent ?? '';
        if (text.startsWith("Follow the starter's entry point")) item.innerHTML = QUICK_REFERENCE.entry;
        else if (text.startsWith('Synchronous functions')) item.innerHTML = QUICK_REFERENCE.calls;
        else if (text.startsWith('Return shapes')) item.remove();
      }
    },
  });
}

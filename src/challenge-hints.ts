import type { StudentHints } from 'crypto-lab-hidden-bit/experiments';

/**
 * Three hints per Challenge exercise, by exercise id. The shared panel opens them
 * one at a time, above the worked solution, and only when the student asks.
 * `look` only points at something, `idea` names the property, and `outline` gives
 * the method in words. No hint is code.
 */
export const HINTS = {
  'good-randomness-pin-recovery': {
    look: 'Suppose one of the PINs you send to oracle.derive is the secret one. How would you see that in the answers?',
    idea: 'The same PIN and the same nonce always give the same 32 bytes. There are only 10,000 PINs, and the budget lets you test all of them.',
    outline: 'Make every PIN from 0000 to 9999 as four ASCII digits, and keep the zeros at the front. Send them to oracle.derive in lists of up to 256. Compare each answer with the observed bytes, and return the PIN that matches.',
  },
} as const satisfies Readonly<Record<string, StudentHints>>;

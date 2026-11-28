/*
 * Request cryptographically strong bytes from Web Crypto. Browsers commonly
 * draw on operating-system entropy. The API does not expose the entropy source.
 * Tests check the requested buffer and returned bytes, including a deliberately
 * repeated result supplied by a test double.
 */

import type { Bytes } from './types';

/** The size of every key in this lab: 32 bytes, which is 256 bits. */
export const KEY_BYTES = 32;

/**
 * `length` unguessable bytes.
 *
 * Throws rather than falling back if WebCrypto is absent. A silent fallback to
 * `Math.random()` is the exact defect this lab is about, and a lab that shipped
 * one while teaching against it would be worth nothing.
 */
export function realBytes(length: number): Bytes {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('this browser has no crypto.getRandomValues, so there is no real source here');
  }
  return crypto.getRandomValues(new Uint8Array(length)) as Bytes;
}

/** A 32-byte key from the real source. */
export const realKey = (): Bytes => realBytes(KEY_BYTES);

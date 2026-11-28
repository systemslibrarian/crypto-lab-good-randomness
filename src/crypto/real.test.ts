import { describe, expect, it, vi } from 'vitest';
import { KEY_BYTES, realBytes, realKey } from './real';

describe('the real source', () => {
  it('is crypto.getRandomValues, and is not reimplemented here', () => {
    // The assertion that matters most in this file. A build that quietly fell back
    // to Math.random() would pass every other test in this repository and would be
    // the exact defect the lab exists to warn about, so the call is observed rather
    // than inferred.
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const bytes = realKey();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBeInstanceOf(Uint8Array);
    expect((spy.mock.calls[0]![0] as Uint8Array).length).toBe(KEY_BYTES);
    expect(bytes.length).toBe(KEY_BYTES);
    spy.mockRestore();
  });

  it('returns the length asked for', () => {
    expect(realBytes(1).length).toBe(1);
    expect(realBytes(12).length).toBe(12);
    expect(realKey().length).toBe(32);
  });

  it('returns repeated provider output unchanged', () => {
    const repeat = new Uint8Array(KEY_BYTES).fill(37);
    const provider = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((view) => {
      if (!(view instanceof Uint8Array)) throw new TypeError('Expected a byte buffer');
      view.set(repeat);
      return view;
    });
    try {
      expect(realKey()).toEqual(repeat);
      expect(realKey()).toEqual(repeat);
      expect(provider).toHaveBeenCalledTimes(2);
    } finally {
      provider.mockRestore();
    }
  });
});

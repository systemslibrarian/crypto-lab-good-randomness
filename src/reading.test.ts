import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { READING_DATA, readingSectionMarkup, withReading } from './reading.js';

const EXPECTED = [
  '10.46586/tosc.v2017.i1.506-544',
  '10.46586/tosc.v2020.i3.175-196',
  '10.46586/tosc.v2017.i3.151-168',
  '10.17487/RFC8439',
  'https://www.w3.org/TR/WebCryptoAPI/',
] as const;

describe('Good Randomness Further reading data', () => {
  it('pins exactly the reviewed five-source set and registry check date', () => {
    const entries = Object.values(READING_DATA.papers);
    expect(entries.map((paper) => 'doi' in paper ? paper.doi : paper.url)).toEqual(EXPECTED);
    expect(entries.map((paper) => paper.library)).toEqual([
      'CL002', 'CL003', 'CL001', 'CL18605', 'W3C-WEBCRYPTO',
    ]);
    expect(entries.every((paper) => paper.checkedUtc === '2026-12-14')).toBe(true);
  });

  it('maps only to real exhibits and keeps card-note prose free of decimal fractions', () => {
    const sources = [
      readFileSync(new URL('../index.html', import.meta.url), 'utf8'),
      readFileSync(new URL('./student-challenge.ts', import.meta.url), 'utf8'),
    ].join('\n');
    for (const [id, notes] of Object.entries(READING_DATA.exhibits)) {
      expect(sources).toContain(id);
      for (const note of notes) expect(note.why).not.toMatch(/\b\d+\.\d+\b/);
    }
  });

  it('renders visible DOI text from the shared renderer in first-use order', () => {
    const markup = readingSectionMarkup();
    expect(markup).toContain('Further reading');
    const order = [EXPECTED[4], EXPECTED[0], EXPECTED[2], EXPECTED[1], EXPECTED[3]];
    let previous = -1;
    for (const value of order) {
      const visible = value.startsWith('http') ? 'Official source (no DOI)' : `doi:${value}`;
      const index = markup.indexOf(visible);
      expect(index).toBeGreaterThan(previous);
      previous = index;
    }
  });

  it('derives Challenge notes and links from the same module', () => {
    const card = withReading('challenge', {
      construction: 'construction', game: 'game', budget: 'budget', predict: 'predict',
    });
    expect(card.notes).toHaveLength(2);
    expect(card.links?.map((link) => link.href)).toEqual([
      'https://doi.org/10.46586/tosc.v2020.i3.175-196',
      'https://doi.org/10.17487/RFC8439',
    ]);
  });
});

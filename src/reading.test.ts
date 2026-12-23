import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { EXHIBIT_NOTES, READING_LIST, withReading } from './reading.js';

const EXPECTED = [
  'https://www.w3.org/TR/WebCryptoAPI/',
  '10.1137/0213053',
  '10.46586/tosc.v2017.i1.506-544',
  '10.1007/3-540-69710-1_12',
  '10.46586/tosc.v2020.i3.175-196',
  '10.17487/RFC8439',
  '10.1145/1644893.1644896',
] as const;

describe('Good Randomness Further reading data', () => {
  it('pins exactly the reviewed seven-source set and each registry check date', () => {
    expect(READING_LIST.map((paper) => paper.doi ?? paper.officialSource)).toEqual(EXPECTED);
    expect(READING_LIST.map((paper) => paper.catalogId)).toEqual([
      'CL18994', 'CL31212', 'CL002', 'CL13335', 'CL003', 'CL18605', 'CL21380',
    ]);
    expect(READING_LIST.map((paper) => paper.checkedUtc)).toEqual([
      '2026-12-14', '2026-12-23', '2026-12-14', '2026-12-23', '2026-12-23', '2026-12-14', '2026-12-23',
    ]);
  });

  it('maps only to real exhibits and keeps note prose free of decimal fractions', () => {
    const sources = [
      readFileSync(new URL('../index.html', import.meta.url), 'utf8'),
      readFileSync(new URL('./student-challenge.ts', import.meta.url), 'utf8'),
    ].join('\n');
    for (const [id, notes] of Object.entries(EXHIBIT_NOTES)) {
      expect(sources).toContain(id);
      for (const note of notes) expect(note.why).not.toMatch(/\b\d+\.\d+\b/);
    }
    for (const paper of READING_LIST) {
      expect(paper.note).not.toMatch(/\b\d+\.\d+\b/);
      // Every label names a step the page really has, the recap, the self-check or the Challenge.
      for (const part of paper.label.split(', ')) {
        const step = /^Step (\d)\b/.exec(part);
        if (step) expect(sources).toContain(`<span class="step-n">Step ${step[1]}</span>`);
        else expect(['Challenge', 'Published-vector self-check', 'Recap — where this has really happened']).toContain(part);
      }
    }
  });

  it('writes visible DOI text into the page and the README in reading order', () => {
    for (const file of ['../index.html', '../README.md']) {
      const text = readFileSync(new URL(file, import.meta.url), 'utf8');
      const start = text.indexOf('<!-- BEGIN GENERATED FURTHER READING -->');
      const block = text.slice(start, text.indexOf('<!-- END GENERATED FURTHER READING -->'));
      expect(start).toBeGreaterThan(-1);
      if (file.endsWith('.html')) expect(block).toContain('Further reading');
      let previous = -1;
      for (const value of EXPECTED) {
        const visible = value.startsWith('http') ? 'Official source (no DOI)' : `doi:${value}`;
        const index = block.indexOf(visible);
        expect(index).toBeGreaterThan(previous);
        previous = index;
      }
    }
  });

  it('derives Challenge notes and links from the same data module', () => {
    const card = withReading('challenge', {
      construction: 'construction', game: 'game', budget: 'budget', predict: 'predict',
    });
    expect(card.notes).toHaveLength(2);
    expect(card.notes?.[0]).toContain('Practical Seed-Recovery for the PCG Pseudo-Random Number Generator');
    expect(card.links?.map((link) => link.href)).toEqual([
      'https://doi.org/10.46586/tosc.v2020.i3.175-196',
      'https://doi.org/10.17487/RFC8439',
    ]);
    // The card's sentences are the "Challenge:" parts of the same entries' notes on the page.
    for (const { paper, why } of EXHIBIT_NOTES.challenge) {
      const record = READING_LIST.find((entry) => entry.doi === paper);
      expect(record?.note).toContain(`Challenge: ${why}`);
    }
  });
});

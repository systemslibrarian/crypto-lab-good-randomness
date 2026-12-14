import {
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';

/** Exactly five primary sources were reviewed under the rollout source cap.
 * Crossref metadata and the W3C official record were rechecked 14 December 2026. */
export const READING_DATA = {
  papers: {
    ruhault: {
      doi: '10.46586/tosc.v2017.i1.506-544',
      cite: 'Sylvain Ruhault, “SoK: Security Models for Pseudo-Random Number Generators,” IACR Transactions on Symmetric Cryptology 2017(1), pp. 506–544',
      short: 'Ruhault (2017)',
      library: 'CL002',
      checkedUtc: '2026-12-14',
    },
    bouillaguet: {
      doi: '10.46586/tosc.v2020.i3.175-196',
      cite: 'Charles Bouillaguet, Clément Martinez and Julia Sauvage, “Practical Seed-Recovery for the PCG Pseudo-Random Number Generator,” IACR Transactions on Symmetric Cryptology 2020(3), pp. 175–196',
      short: 'Bouillaguet, Martinez and Sauvage (2020)',
      library: 'CL003',
      checkedUtc: '2026-12-14',
    },
    zhu: {
      doi: '10.46586/tosc.v2017.i3.151-168',
      cite: 'Bo Zhu, Hongbo Ma, Xiaolei Chen, Li Lin and Jingwei Jing, “Analysis and Improvement of the Iterative Random Number Generator Based on Rabbit Stream Cipher,” IACR Transactions on Symmetric Cryptology 2017(3), pp. 151–168',
      short: 'Zhu et al. (2017)',
      library: 'CL001',
      checkedUtc: '2026-12-14',
    },
    rfc8439: {
      doi: '10.17487/RFC8439',
      cite: 'Y. Nir and A. Langley, “ChaCha20 and Poly1305 for IETF Protocols,” RFC 8439, 2018',
      short: 'Nir and Langley (2018)',
      library: 'CL18605',
      checkedUtc: '2026-12-14',
    },
    webcrypto: {
      url: 'https://www.w3.org/TR/WebCryptoAPI/',
      cite: 'Daniel Huigens (editor), “Web Cryptography Level 2,” W3C First Public Working Draft, 22 April 2025',
      short: 'W3C Web Cryptography Level 2; official specification, no DOI',
      library: 'W3C-WEBCRYPTO',
      checkedUtc: '2026-12-14',
    },
  },
  exhibits: {
    'panel-1': [
      { paper: 'webcrypto', why: 'The specification defines getRandomValues as the browser API used by this exhibit and states its request-size and cryptographic-strength requirements without promising an entropy floor.' },
    ],
    'panel-2': [
      { paper: 'ruhault', why: 'The survey separates generator security from the assumptions and state on which a generator depends.' },
      { paper: 'zhu', why: 'The analysis is a concrete reminder that a stream-cipher-based generator still needs its construction and state assumptions examined.' },
    ],
    'panel-3': [
      { paper: 'bouillaguet', why: 'The seed-recovery paper supplies the direct analogue for treating a generator output as evidence over a finite seed space.' },
      { paper: 'rfc8439', why: 'The RFC defines the ChaCha20 block and stream construction exercised by the lab and its pinned vectors.' },
    ],
    challenge: [
      { paper: 'bouillaguet', why: 'The Challenge makes the seed space explicit and measures complete recovery instead of mistaking output appearance for seed strength.' },
      { paper: 'rfc8439', why: 'Every candidate is evaluated with the same ChaCha20 construction defined by the governing RFC.' },
    ],
    'pinned-section': [
      { paper: 'rfc8439', why: 'The self-check section compares the implementation with published ChaCha20 known-answer vectors from the RFC.' },
    ],
  },
  labels: {
    'panel-1': 'Step 1 — browser randomness',
    'panel-2': 'Step 2 — outputs that look alike',
    'panel-3': 'Step 3 — seed recovery',
    challenge: 'Challenge',
    'pinned-section': 'Published-vector self-check',
  },
} as const satisfies ReadingData;

export function withReading(id: string, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(READING_DATA, id, card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA, {
    exhibitOrder: ['panel-1', 'panel-2', 'panel-3', 'challenge', 'pinned-section'],
  });
}

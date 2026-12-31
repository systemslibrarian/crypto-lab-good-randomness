/** Tier-A mutations for every PIN-recovery acceptance condition. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'good-randomness-challenge-mutations-'));
const sourceFile = 'src/challenge/pin-recovery.ts';
const testFile = 'src/challenge/pin-recovery.test.ts';
const original = readFileSync(join(root, sourceFile), 'utf8');

const contractOwner = 'pins the 10,000-candidate budget and exact four-byte decimal answer schema';
const recoveryOwner = 'accepts exhaustive recovery and rejects a fixed control';
const schemaOwner = 'enforces strict batched calls, uniqueness and budget';
const evidenceOwner = 'requires exact PIN equality and an independent 32-byte rederivation';
const infoOwner = 'info() discloses only the public values, once per game';
const callLimitOwner = 'allows at most 1,000 derive calls in one game';
const freshOwner = 'draws a fresh uniform PIN and a fresh nonce for every game';
const explainOwner = 'explains each result in plain words';
const refusalsOwner = 'refuses every misuse in the shared fixture with the same words as the kit';

const mutations = [
  ['candidate space reduced', 'export const PIN_SPACE = 10_000;', 'export const PIN_SPACE = 9_999;', contractOwner],
  ['PIN width reduced', 'export const PIN_BYTES = 4;', 'export const PIN_BYTES = 3;', contractOwner],
  ['batch limit reduced', 'export const BATCH_LIMIT = 256;', 'export const BATCH_LIMIT = 255;', contractOwner],
  ['observed output shortened', 'export const OUTPUT_BYTES = 32;', 'export const OUTPUT_BYTES = 31;', contractOwner],
  [
    'non-decimal four-byte PIN accepted',
    "if (!/^\\d{4}$/.test(pin)) throw",
    "if (!/^\\d{4}$/.test(pin) && pin.length !== PIN_BYTES) throw",
    schemaOwner,
  ],
  [
    'duplicate candidate condition inverted',
    'if (new Set(pins).size !== pins.length) throw',
    'if (new Set(pins).size === pins.length) throw',
    recoveryOwner,
  ],
  [
    'candidate reuse accepted across calls',
    'if (seen.has(pin)) throw new Error(MESSAGES.sentBefore(pin));',
    'if (false && seen.has(pin)) throw new Error(MESSAGES.sentBefore(pin));',
    schemaOwner,
  ],
  [
    'candidate budget reduced',
    'return createBudgetedGame<Uint8Array>({\n    budget: PIN_SPACE,',
    'return createBudgetedGame<Uint8Array>({\n    budget: PIN_SPACE - 1,',
    schemaOwner,
  ],
  [
    'batched candidates charged as one query',
    'cost: (argument: unknown) => Array.isArray(argument) ? Math.max(1, argument.length) : 1,',
    'cost: (_argument: unknown) => 1,',
    schemaOwner,
  ],
  [
    'answer decimal validation removed',
    "return new TextEncoder().encode(pinText(raw, 'recover(oracle) result'));",
    "return readBytes(raw, 'recover(oracle) result', { exact: PIN_BYTES });",
    contractOwner,
  ],
  [
    'exact PIN comparison inverted',
    'const exact = answerText === secretPin;',
    'const exact = answerText !== secretPin;',
    evidenceOwner,
  ],
  [
    'independent output byte comparison inverted',
    'independentlyDerived.every((byte, index) => byte === observed[index]);',
    'independentlyDerived.every((byte, index) => byte !== observed[index]);',
    evidenceOwner,
  ],
  [
    'independent output condition removed from win',
    'won: exact && outputMatches',
    'won: exact',
    evidenceOwner,
  ],
  [
    'exact PIN condition removed from win',
    'won: exact && outputMatches',
    'won: outputMatches',
    evidenceOwner,
  ],
  ['call limit raised', 'export const CALL_LIMIT = 1_000;', 'export const CALL_LIMIT = 1_001;', contractOwner],
  [
    'call limit not enforced',
    'if (deriveCalls > CALL_LIMIT) throw',
    'if (false && deriveCalls > CALL_LIMIT) throw',
    callLimitOwner,
  ],
  [
    'batch of 257 accepted',
    'argument.length > BATCH_LIMIT) {',
    'argument.length > BATCH_LIMIT + 1) {',
    schemaOwner,
  ],
  ['empty batch accepted', 'if (argument.length < 1 || argument', 'if (argument.length < 0 || argument', refusalsOwner],
  ['info allowed twice', 'if (infoCalls > 1) throw', 'if (infoCalls > 2) throw', infoOwner],
  ['shared public limit speaks first', 'publicLimit: 2,', 'publicLimit: 1,', infoOwner],
  [
    'info argument accepted',
    'if (!noArgument(argument)) throw',
    'if (false && !noArgument(argument)) throw',
    schemaOwner,
  ],
  ['info discloses a wrong nonce', 'nonce: nonce.slice(),\n    observed_key', 'nonce: new Uint8Array(NONCE_BYTES),\n    observed_key', infoOwner],
  ['info discloses a wrong observation', 'observed_key: observed.slice(),\n    pin_digits', 'observed_key: new Uint8Array(OUTPUT_BYTES),\n    pin_digits', infoOwner],
  ['info call limit misreported', 'call_limit: CALL_LIMIT,\n  };', 'call_limit: BATCH_LIMIT,\n  };', infoOwner],
  ['fixed secret PIN', 'options.pin ?? samplePin()', "options.pin ?? (samplePin() && '0427')", freshOwner],
  ['fixed nonce', 'options.nonce?.slice() ?? realBytes(NONCE_BYTES)', 'options.nonce?.slice() ?? new Uint8Array(NONCE_BYTES)', freshOwner],
  ['biased PIN sampling', 'if (value < 60_000) return', 'if (value < 65_536) return', freshOwner],
  ['wrong PIN explained as a mismatch', 'if (!result.exact) {', 'if (result.exact) {', explainOwner],
  ['PIN count dropped from a wrong PIN', 'secret PIN of this game. ${sent}`', 'secret PIN of this game.`', explainOwner],
  [
    'Python type message replaced by the shared one',
    'if (!(value instanceof Uint8Array) && !Array.isArray(value)) {',
    'if (false) {',
    refusalsOwner,
  ],
  ['repeat message names the wrong PIN', 'throw new Error(MESSAGES.sentBefore(pin));', "throw new Error(MESSAGES.sentBefore('0000'));", refusalsOwner],
];

function run(command, args) {
  return spawnSync(command, args, {
    cwd: temporary,
    encoding: 'utf8',
    timeout: 600_000,
    maxBuffer: 32 * 1024 * 1024,
  });
}

function requirePass(command, args, label) {
  const result = run(command, args);
  if (result.error || result.status !== 0) {
    throw new Error(`${label}\n${result.stdout}\n${result.stderr}`);
  }
  return result;
}

function artifactHash() {
  const dist = join(temporary, 'dist');
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory).sort()) {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(dist);
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(dist, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

const build = () => {
  requirePass('npm', ['run', 'build'], 'production build failed');
  return artifactHash();
};
const test = () => run('npx', ['vitest', 'run', testFile, '--testTimeout=30000']);
const restore = () => writeFileSync(join(temporary, sourceFile), original);
const skipped = new Set([
  '.git', 'node_modules', 'dist', 'coverage', 'test-results', 'playwright-report',
  'mutation-logs', '__pycache__',
]);
const evidence = {
  recordedAt: new Date().toISOString(),
  source: sourceFile,
  expectedMutationCount: mutations.length,
  baselinePassed: false,
  baselineArtifactSha256: '',
  sourceSha256: createHash('sha256').update(original).digest('hex'),
  mutations: [],
  restored: false,
  restoredArtifactSha256: '',
  allKilled: false,
};

try {
  cpSync(root, temporary, {
    recursive: true,
    filter: (path) => !relative(root, path).split(/[\\/]/).some((part) => skipped.has(part)),
  });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');

  const baselineTest = test();
  if (baselineTest.status !== 0) {
    throw new Error(`baseline focused test failed\n${baselineTest.stdout}\n${baselineTest.stderr}`);
  }
  evidence.baselinePassed = true;
  evidence.baselineArtifactSha256 = build();

  for (const [name, before, after, owner] of mutations) {
    restore();
    const current = readFileSync(join(temporary, sourceFile), 'utf8');
    if (current.split(before).length !== 2) throw new Error(`${name}: mutation anchor must occur exactly once`);
    writeFileSync(join(temporary, sourceFile), current.replace(before, after));
    const mutantArtifactSha256 = build();
    if (mutantArtifactSha256 === evidence.baselineArtifactSha256) {
      throw new Error(`${name}: production artifact did not change`);
    }
    const result = test();
    const output = (result.stdout + result.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    if (result.status === 0 || !output.includes(owner) || !/AssertionError|expected|Error:/.test(output)) {
      throw new Error(`${name}: named owner did not kill the mutant\n${output}`);
    }
    evidence.mutations.push({ name, owner, mutantArtifactSha256, killed: true });
    console.log(`KILLED: ${name} (${owner}).`);
  }

  restore();
  const restoredTest = test();
  evidence.restoredArtifactSha256 = build();
  evidence.restored = restoredTest.status === 0
    && evidence.restoredArtifactSha256 === evidence.baselineArtifactSha256
    && readFileSync(join(temporary, sourceFile), 'utf8') === original
    && readFileSync(join(root, sourceFile), 'utf8') === original;
  if (!evidence.restored) throw new Error('restoration did not return the exact source, artifact and passing test');
  evidence.allKilled = evidence.mutations.length === mutations.length;
  writeFileSync(join(root, 'mutation-evidence-challenge.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`All ${mutations.length} Challenge mutations were killed; exact artifact and focused tests restored.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

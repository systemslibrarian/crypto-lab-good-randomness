# Good Randomness

A key is only a secret because nobody can guess it. This lab draws one 32-byte key from the
browser's own CSPRNG (**`crypto.getRandomValues`**) and another from a real **ChaCha20** stream
started at a four-digit PIN, applies four checks to each sample,
and then recovers the second key by trying all 10,000 possible PINs. Its **Challenge** lets
students write that recovery in Python, run it against fresh games, and measure the result.

**Live demo:** <https://systemslibrarian.github.io/crypto-lab-good-randomness/>

---

## What It Is

A beginner's on-ramp to the thing every later lab assumes you already accept: that the step where
a key is generated is not a formality.

The exact primitives are **ChaCha20** (RFC 8439 §2.3, 20 rounds, 256-bit key, 96-bit nonce,
32-bit counter) hand-rolled in `src/crypto/chacha20.ts`; **`crypto.getRandomValues`** (Web
Cryptography API) as the real source; **SHA-256** and **AES-256-GCM** through the browser's own
`crypto.subtle`. The cipher is hand-rolled rather than imported because it is the teaching
subject, and a reader has to be able to open the file and see that nothing is pretending.

**The problem it addresses.** A generator that starts from a guessable seed produces guessable
keys, and nothing about the output looks wrong. Both examples can pass the four checks shown here. A fresh browser sample can also trigger a check by chance.
These checks describe the displayed bytes; they don't tell you how the seed was chosen. The
PIN-seeded example is still predictable.

**The security model.** Everything is per-session and in memory. No backend, no network calls, no
storage — the only thing this page writes to `localStorage` is the theme pin. Reloading destroys
both keys and the PIN behind one of them.

**Not production crypto — a teaching demo.** Two things here are deliberately not what a working
system would do, and the page says both in its own words rather than only here:

- the predictable generator's seed is a **four-digit PIN**, so the recovery finishes in under a
  second in front of you;
- its **ChaCha20 nonce is fixed at zero** so a given PIN always reproduces the example.
  Changing a public nonce changes the mapping from PINs to outputs. Each known nonce still
  leaves only 10,000 possible PINs. AES-GCM has its own fresh public nonce.

The remedy it does name is the real one: get the starting point from the operating system.

### What it does NOT prove

The lab declares one **negative claim**, and demonstrates it rather than disclaiming it:

> Passing those four checks establishes nothing about whether a generator can be predicted.
> ChaCha20's output looks like this whether its key came from the operating system or from a
> four-digit PIN, and this page has just rebuilt one of the two from a number a stranger can
> count to.

It is scoped to the construction on the page — these four checks, this generator — and not to the
field. "No test of output can detect a weak seed" would be a stronger claim than this page
demonstrates.

Step 3 shows that **Source B can pass all four checks and still have a guessable key**.
Source A's sample has its own four measured results. The reference-vector panel separately
reports whether this build agrees with the published ChaCha20 examples.

Three more things the lab is explicit about in-page:

- **A 256-bit key is not 256 bits of security.** Length is a ceiling on how many values are
  possible; it says nothing about how many the process could actually produce. Here: ten
  thousand.
- **Hashing a PIN adds no choices.** SHA-256 of the PIN supplies the ChaCha20 key.
  The first 32 bytes of the resulting stream form Source B's AES key. At a known nonce,
  10,000 PINs give at most 10,000 possible keys.
- **The checks are real and they do work.** A separate panel runs the same four over a counter
  and watches two of them catch it — which is what makes their silence beside Source B
  informative rather than merely unhelpful. It also shows that an obviously broken generator
  still *passed* two of the four.

## Exhibits

1. **Step 1 — Dice, then a computer.** Five dice from `crypto.getRandomValues`, with the byte
   accounting printed beside them: how many bytes were drawn and how many were discarded to keep
   every face equally likely. (`byte % 6` is biased — 256 is not a multiple of 6 — so bytes at or
   above 252 are thrown away and the page says so.) Then the same five dice from a *recipe*: type
   a word, press the button twice, get the identical roll. No definition of "seed" anywhere; the
   repeat is the definition.
2. **Step 2 — Two keys, and no way to tell them apart.** Both 32 bytes, side by side in identical
   unmarked boxes, with four plain-language checks run over each: not all the same, not just
   counting, no value more than three times in a row, not lopsided. Every row prints what it
   *measured*, not just a verdict. Both columns can pass all four. **The panel carries no colour at
   all** until Step 3 resolves it.
3. **Step 2a — Do those checks do anything?** The same four, run over a counter. Two of them
   catch it and name the pattern.
4. **Step 2b — Which one is guessable?** The headings disclose the sources. Either answer leads
   back to what the four sample measurements can establish.
5. **Step 3 — Your guess first.** The seeded generator started at one of four candidate PINs,
   shown on the page. Pick one. A hit rebuilds the key and opens the message; a miss is painted
   *neutral*, because ruling out one number establishes nothing.
6. **Step 3a — Now stop guessing.** All ten thousand PINs, counted out loud against a live
   progress bar. It reports both the try it hit on *and* the cost of the whole space, because a
   PIN of 0000 would otherwise be found on try 1 and the headline would undersell the point by
   four orders of magnitude.
7. **Step 3b — The same search against the real key.** Identical code, identical ten thousand
   candidates, identical work — and nothing found, because Source A did not come from that small
   list of starting points. The page also checks that the message still opens under the key that
   sealed it, so the failure is demonstrably the search's and not the cipher's, and it says
   plainly that *this* attack found nothing rather than that none could.
8. **The repair, as a comparison.** Finishing both halves draws a five-row table: same cipher,
   same key length, the actual check totals for each sample, the starting point, and the
   observed result. Keep the encryption, change the starting point. It is not drawn until both
   experiments have actually run.
9. **The repaint.** The moment a recovery succeeds, Step 2 re-renders and marks the column it
   recovered. The thing you could not read becomes readable only after something else told you
   the answer. That is the page's central mechanism, and it cannot be undone without a reload.
   **Each column reports only its own experiment**: the one that has not been searched says
   `Not searched yet`, in words and a hueless mark, and the panel is truthful in whichever order
   the two searches are run.
10. **The recap.** Four observations about a generator, each with what it establishes and what it
    does not, plus four applied questions — the last of which exists to say that determinism is
    not the defect.
11. **The pinned cases.** Ten known-answer checks run in your browser on arrival — see Build &
    Verify.
12. **Challenge — write the recovery in Python.** Each game draws a new secret four-digit PIN
    and a new public 12-byte nonce. As in Source B, SHA-256 of the PIN is the ChaCha20 key.
    The student's `def recover(oracle) -> bytes:` gets `oracle.info()` once (the nonce, the
    first 32 output bytes and the limits) and `oracle.derive(pins)`, which returns the 32
    output bytes for up to 256 PINs per call, at most 1,000 calls, each PIN once (so at most
    all 10,000). It returns the PIN as four ASCII digit bytes, such as `b"0042"`. A game is won
    when the returned PIN is the secret one and gives the same 32 bytes. Predicted results:
    the worked search wins every game; a program that always returns `b"0000"` (the
    control) wins with probability 1/10,000, and the starter, which tries one PIN, the same.
    `oracle.derive` is a convenience, not a barrier: SHA-256 and ChaCha20 are public, so a
    program may compute the outputs itself. It still searches the same 10,000 PINs, and that
    small number is the weakness the Challenge is about.

The panel offers a `python/` kit with no dependencies: the same game (`oracle.py`, with the
page's rules, limits and messages), a runner that plays it in a separate Python process as the
page does, the starter, the worked solution, two fixtures and its tests.

## When to Use It

- Use it as the first thing someone meets about key generation, because it answers "why does the
  seed matter" by letting them take a key rather than by asserting it.
- Use it to settle the 256-bit confusion, because the lab makes "length is not strength" a
  measurement rather than a slogan.
- Use it to question "but our RNG passes its statistical tests", because both examples can pass the
  four checks shown here — checks that describe the displayed bytes, not how the seed was chosen —
  and the PIN-seeded key still took ten thousand tries. The page shows that for these four checks;
  it does not claim to have run any other test.
- Use it before **Entropy Collapse**, which is the same failure at the scale of real machines.
- **Do NOT use it** as a guide to building anything. The fixed nonce and the four-digit seed are
  there to make a lesson visible in one second, and a system built that way is broken.

## Live Demo

<https://systemslibrarian.github.io/crypto-lab-good-randomness/>

Roll five dice, then roll five more from a word you type — twice, and get the same five. Make two
keys and try to tell them apart from the bytes; you cannot, and neither can the four checks. Pick
one of four PINs and see whether you get lucky. Then let the page try all ten thousand, watch the
counter run, and read the message that comes out. Run the same search against the other key and
watch it find nothing. Everything runs in your browser; nothing is sent anywhere.

## What Can Go Wrong

- **Seeding from the clock.** The failure this lab models most directly. If an attacker can
  narrow the seed to a 24-hour window at millisecond resolution, there are 86,400,000 possible timestamps. A 256-bit output still comes from that same set of possible starting values.
- **Seeding from a PID, a counter, or a serial number.** Same shape, usually a smaller space.
- **Hashing the seed and calling it fixed.** Addressed in-page, because it is the most common
  objection: a hash spreads a value out, it does not create choices that were never there.
- **Falling back to `Math.random()` when WebCrypto is unavailable.** The exact defect this lab
  warns about, so `src/crypto/real.ts` throws rather than falling back, and the page reports the
  environment as unavailable instead of quietly carrying on.
- **Trusting a statistical test battery as evidence of a good seed.** It is evidence about
  output. A guessable seed is a property of the process.
- **A result that outlived its inputs.** Not a cryptographic failure, but the quiet way a demo
  starts lying: every verdict here records what it was computed from and is replaced by a
  retirement notice when that changes. One door the comparison cannot watch is a search still
  running while the keys are remade — a basis captured *after* the inputs moved is
  indistinguishable from one that never moved — so Step 2's button is held inert for the
  duration rather than the comparison being made cleverer.
- **A result reported for an experiment that never ran.** This page shipped with exactly that,
  and it is worth recording rather than quietly fixing. Recovering Source B set one flag, Step 2
  read that flag for *both* columns, and Source A was immediately stamped "ten thousand guesses
  found nothing here" with no Source A search having happened. A claims test even required that
  label — a test pinning the bug, which is the failure §4.1b names. Each column now carries its
  own result, a column with no result says `Not searched yet`, and `M8` restores the defect to
  keep the fix honest. In a lab whose whole argument is that a check which has not looked must
  not read like a check that looked and found nothing, it was the worst defect available.
- **Two machines with the same starting state.** Out of scope here and the subject of **Entropy
  Collapse**; this lab is the one that establishes why it matters.

## Real-World Usage

ChaCha20 supplies the stream cipher in ChaCha20-Poly1305, an authenticated-encryption option in TLS 1.3 and the construction used in WireGuard. This lab requests cryptographically strong random bytes through the browser’s `crypto.getRandomValues` API. The browser and operating system manage the underlying randomness source.

Real TLS and SSH hosts have shipped duplicate and guessable keys, with no flaw in the
cryptography and nothing visibly wrong in the keys themselves — the generators simply had too
little to start from. The page states that once, in the recap, and hands off to
[Entropy Collapse](https://systemslibrarian.github.io/crypto-lab-entropy-collapse/) rather than
claiming to demonstrate it here.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-good-randomness.git
cd crypto-lab-good-randomness
npm install
npm run dev
```

No environment variables are required. `npm run build` re-derives the pinned vectors with an independent
implementation, typechecks, and builds — in that order, so a bad vector cannot reach a bundle;
`npm test` runs the 86 TypeScript assertions, the Python kit, and the 31 Challenge-condition
mutations. `npm run test:a11y` and `npm run test:claims` run the browser suites against the
production build, including the Python Challenge.

## Build & Verify

The suite includes **86 TypeScript assertions**, **19 Python-kit tests plus live runner
trials**, browser claims and Challenge tests, accessibility checks, **10 pinned vectors
re-derived by an independent implementation on every build**, **10 existing exhibit
mutations**, and **31 Tier-A Challenge-condition mutations**.

**The Challenge gate** (`e2e/challenge.spec.ts`, 10 tests) proves fresh exhaustive recoveries and
a fixed-PIN control in the real Pyodide Worker. It also covers the shared release and control
order, lazy self-hosted runtime, legacy anchors, result retirement and no-op preservation,
fresh run identifiers, duplicate active-run suppression, exceptions, wrong types, external
timeout and recovery, runtime-load failure, oversized sharing, non-executing imported fragments,
this game's quick reference, its info-once, batch-size and repeat refusals, Further reading
visibility and the lab-theme axe scan. Browser JavaScript and the dependency-free Python kit
independently reproduce `python/fixtures/capture.json`, whose expected ChaCha20 bytes were
derived with Node/OpenSSL rather than copied from either implementation, and both play every
case of `python/fixtures/refusals.json`, so the page and the kit refuse the same inputs with
the same words.

**Correctness, in three independent layers.**

- `src/crypto/chacha20.test.ts` runs the **published RFC 8439 vectors** — §2.3.2, §2.4.2 and the
  five Appendix A.1 block vectors — plus three cases this lab derives itself, each taking the
  §2.3.2 case and changing exactly one input so the answer *must* change. That half has the
  teeth: an implementation ignoring its nonce reproduces four of the five Appendix A.1 vectors,
  because their nonces are all zero.
- `src/crypto/recover.test.ts` is the one the build brief calls the real test. From the sealed
  message alone — no key, no seed, no plaintext — it recovers the seed, rebuilds the key, opens
  the message, and then runs **the same search against a `crypto.getRandomValues` key in the same
  test** and gets nothing. A build where the search was broken fails the first half; a build
  where the cipher opened anything fails the second.
- `src/crypto/real.test.ts` asserts the real source **structurally and never statistically** — 32
  bytes, drawn from `crypto.getRandomValues` (observed with a spy, so a silent fall-back to
  `Math.random()` fails). A controlled provider returns the same bytes twice to verify that the wrapper preserves the result. Repeated values are possible from a random source. [Web Cryptography API](https://www.w3.org/TR/webcrypto-1/#Crypto-method-getRandomValues)

**On the pinned vectors, and a transcription that was wrong.** The RFC 8439 cases in
`src/crypto/vectors.json` were transcribed by hand, and **one of them was wrong** — the tail of
Appendix A.1 vector 4, from offset 44 onward. A unit test comparing this lab's cipher against a
bad vector reports a failure and cannot say which side is at fault. So `scripts/check-vectors.mjs`
re-derives every committed value with **Node's OpenSSL ChaCha20**, an implementation sharing not
one line with this repository. It is the first thing `npm run build` does, so every build and
every browser suite runs it, and CI *also* runs it as its own named step before the typecheck —
which is not redundant: as a named step it fails saying `Pinned vectors` rather than failing
inside a step called `Build`. A failure there means the *data* is wrong; a failure in the unit
suite means the *lab* is, and that split is what caught the bad transcription.
The script pins its own oracle first: OpenSSL's `chacha20` takes a 16-byte IV (a little-endian
counter followed by the nonce) where the RFC states a separate counter word, so it checks the
§2.3.2 case and exits with a distinct code if its own packing is wrong, rather than reporting ten
transcription errors.

**The claims suite** (`e2e/claims.spec.ts`, 41 tests) checks what the page *says*. The strongest
is an independent re-derivation: with the PIN, the nonce and the ciphertext all on screen, the
test rebuilds the key with **OpenSSL's ChaCha20** and opens the message with **OpenSSL's
AES-256-GCM**, through `node:crypto`. A build whose hand-rolled cipher was wrong in a
self-consistent way would pass every other test here and fails that one. It also asserts what the
brief rules *out*: the page carries no entropy figure, no min-entropy, no test-battery name.

**The accessibility gate.** `@axe-core/playwright` scans the production build for zero WCAG 2.1
A/AA violations at **1280, 390 and 320 px**, and the Pages deploy is blocked if it fails. The
oracle engines in `e2e/contrast.ts` and `e2e/nontext.ts` are the reference implementation the
build standard names, carried across code-identical — including its per-side `paintedSides`
border measurement — with every passage that describes a page rewritten for this one.

**One inherited claim was checked rather than copied, and it was false here.** The reference
`contrast.ts` opens by saying axe cannot resolve a `color-mix()` backdrop, so a violations-only
gate measures almost nothing. Driven to the state carrying the most `color-mix()` surfaces on this
page, `axe.incomplete` came back **empty** — no ids, no nodes — and a degraded `--held-text` was
then reported by axe as a `color-contrast` *violation*, eleven nodes, not as an undecided one.
axe-core 4.12 resolves these fills. The arithmetic walk is kept as a second independent
implementation, which is worth having for its own reasons — two oracles agreeing beats one, and
axe's willingness to resolve a backdrop is a property of an axe version a bump can change — and
`contrast.ts`, `gate.ts` and `nontext-baseline.ts` now say that instead of the inherited sentence.

**The gate found one real defect**, fixed in `src/style.css` with the measurement beside it: an
operable control on a **tinted** surface. The copy button inside each key column sits on
`--surface-2` until Step 3 marks the columns, at which point the background becomes a
`color-mix()` of a tone and that surface. At the `--control-border` the reference stylesheet
carries, `#626d7a` — which clears the plain surface by three hundredths, 3.03:1 — that tint took
it under, and the gate named `button.btn.btn-quiet.copy-btn` at 2.62:1 and 2.57:1 at all three
widths. The token is now `#727e8c`: 3.27:1 against the worse of those backdrops, 3.85:1 against
the plain surface. Raising the token was the right fix rather than reducing the tint, because the
tint is what Step 3 uses to say which column it recovered.

Both oracles were then **proved live** rather than inferred from a green run, because an empty
finding set is also what an oracle that never ran produces — which is the whole reason the build
standard requires this step:

| Oracle | Degradation | Build | CSS hash | Reported |
|---|---|---|---|---|
| `nontext.ts` | `--control-border` → `#2b3440` | succeeded | `fa261d50de5e6` → `3bda675adfd69` | `textarea#recipe` and `button#check-broken.btn` at 1.37:1, eight `button.check-opt` at 1.27:1, against a required 3:1 |
| `contrast.ts` | `--held-text` → `#4a6c8f` | succeeded | `fa261d50de5e6` → `e4461fc5eb8f1` | `2.65:1 (needs 4.5:1) span.verdict-headline — fg rgb(74, 108, 143) on rgb(32, 42, 54)`, where that backdrop is the composited `color-mix()` result |

Both returned to `fa261d50de5e6` on restore, which is the hash `md5 dist/assets/*.css` prints on
`main` today — so the record is checkable rather than merely recorded. Both proofs are re-run
whenever the stylesheet changes; a record pointing at a hash nobody can reproduce would be worse
than no record.

**The mutation ledger — proof the tests bite.** A green suite is not evidence until you have
watched it fail. `mutations/mutations.json` records each mutation as a **concrete patch** — a
file, an anchor that must occur exactly once, and its replacement — and `npm run mutations`
applies them one at a time, enforcing all four kill rules: the owning test **passed unmutated in
the same run**; the patch **changed the file**; the run **served the mutated code** (the bundle
hash moved, *and* the red run is not a build or server failure); and a patch that does not compile
is **DOES NOT BUILD** and is never a kill.

`mutations/LEDGER.md` and `LEDGER.json` are written by the runner. **Every `observed` line in them
was written by the run that produced it, never typed.**

| Mutation | Verdict | Outcome |
|---|---|---|
| the recovery claims success without decrypting | `recovered` | KILLED |
| the recovery claims failure after a real decryption | `recovered` | KILLED |
| a look-random check is hard-wired to pass | `visible-pattern` | KILLED |
| the seeded generator is quietly swapped for the CSPRNG | `recovered` | KILLED |
| the negative-claim text is deleted | `recovered` | KILLED |
| a check inside the negative-claim fixture is broken | `recovered` | KILLED |
| the real-key panel searches the seeded ciphertext | `no-seed` | KILLED |
| Source A borrows Source B's result | `look-random` | KILLED |
| the comparison is drawn before both halves exist | `no-seed` | KILLED |
| a rejected guess discloses the wrong key | `guess` | KILLED |

The first four are the ones the build brief names. The next two are what §4.1d requires of any
negative claim: delete the claim text and the assertion that it is on screen must fail; break a
check inside the fixture and the assertion that everything is green must fail. A negative-claim
test that survives both is decorative.

The seventh is the one wiring defect on this page that would be genuinely dangerous: the real-key
panel pointed at the wrong ciphertext, so the page reports that a key from
`crypto.getRandomValues` fell to a four-digit PIN — the exact opposite of what the lab teaches, in
the lab's own voice. No unit test can see it, because nothing cryptographic is wrong.

**One verdict has no mutation of its own, and the ledger says why rather than leaving the gap
unexplained.** Step 1's determinism verdict is the first claim the lab makes, so it was the
obvious eighth entry. It was tried: replacing the comparison with `const identical = true` built
cleanly and the owning test **passed**, because on a correct build the two rolls really are
identical and the page renders exactly what it renders now. That is §4.1c's "the branch may be
unreachable" case — evidence about the source rather than about the tests. The build in which
that verdict could lie is one whose generator is not deterministic, and M4 is that build: driven
under it, Step 1 renders `THE DICE CHANGED` in the alarm tone, confirmed by running it. The
verdict is covered by the mutation that can actually reach it, and an eighth entry that could
only ever be recorded as SURVIVED would make the kill count worse evidence, not better.

The ledger is **enforced, not archived**. Each claims test records the (test, marker) pair it
actually asserted, and an `afterAll` in that spec fails any full claims run in which a recorded
kill's own test ran without asserting the marker the record names — so a kill can only stay
recorded while the assertion that produced it still exists. That enforcement was itself proved by
corrupting one record's marker and re-running: the suite failed naming
`M3-look-random-check-hardwired-to-pass` **while every test passed**, which is the right
subject for a false record. Restored, the suite is green again.

The Challenge has a separate machine-written `mutation-evidence-challenge.json`. Its 31 mutants
cover the PIN space and width, output width, batch and call limits, decimal schema, duplicate and
reused candidates, candidate accounting and budget, answer validation, the nonce, output and call
limit that `info()` gives out and its once-per-game rule, fresh and uniform PINs and fresh nonces, the result
sentences, the refusal words shared with the kit, exact equality, independent all-byte
equality, and both conjuncts of the final win decision. Every mutant changed the
production artifact, failed its named focused assertion, and restored to the exact baseline hash.

## Further Reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Step 1 — browser randomness.** Daniel Huigens (editor), “Web Cryptography Level 2,” W3C First Public Working Draft, 22 April 2025. [Official source (no DOI)](https://www.w3.org/TR/WebCryptoAPI/). Step 1 — browser randomness: The specification defines getRandomValues as the browser API used by this exhibit and states its request-size and cryptographic-strength requirements without promising an entropy floor.
- **Step 2 — outputs that look alike.** Manuel Blum and Silvio Micali, “How to Generate Cryptographically Strong Sequences of Pseudorandom Bits,” SIAM Journal on Computing 13(4), 1984, pp. 850–864. [doi:10.1137/0213053](https://doi.org/10.1137/0213053). Step 2 — outputs that look alike: The 1984 paper that judges a generator by whether its next bit can be predicted: for its generator, predicting better than a coin toss is as hard as computing discrete logarithms. It stretches a short secret random input into a long sequence; Source B stretches a four-digit PIN instead, which a stranger can count through.
- **Step 2 — outputs that look alike.** Sylvain Ruhault, “SoK: Security Models for Pseudo-Random Number Generators,” IACR Transactions on Symmetric Cryptology 2017(1), pp. 506–544. [doi:10.46586/tosc.v2017.i1.506-544](https://doi.org/10.46586/tosc.v2017.i1.506-544). Step 2 — outputs that look alike: The survey separates generator security from the assumptions and state on which a generator depends.
- **Step 3 — seed recovery.** John Kelsey, Bruce Schneier, David Wagner and Chris Hall, “Cryptanalytic Attacks on Pseudorandom Number Generators,” Lecture Notes in Computer Science (FSE 1998), 1998, pp. 168–188. [doi:10.1007/3-540-69710-1_12](https://doi.org/10.1007/3-540-69710-1_12). Step 3 — seed recovery: Cryptanalysis aimed at the pseudorandom number generators behind keys and nonces rather than at the ciphers that use them, the route Step 3 takes while ChaCha20 and AES-GCM stay unbroken.
- **Step 3 — seed recovery, Challenge.** Charles Bouillaguet, Florette Martinez and Julia Sauvage, “Practical Seed-Recovery for the PCG Pseudo-Random Number Generator,” IACR Transactions on Symmetric Cryptology 2020(3), pp. 175–196. [doi:10.46586/tosc.v2020.i3.175-196](https://doi.org/10.46586/tosc.v2020.i3.175-196). Step 3 — seed recovery: The seed-recovery paper supplies the direct analogue for treating a generator output as evidence over a finite seed space. Challenge: The Challenge makes the seed space explicit and measures complete recovery instead of mistaking output appearance for seed strength.
- **Step 3 — seed recovery, Challenge, Published-vector self-check.** Y. Nir and A. Langley, “ChaCha20 and Poly1305 for IETF Protocols,” RFC 8439, 2018. [doi:10.17487/RFC8439](https://doi.org/10.17487/RFC8439). Step 3 — seed recovery: The RFC defines the ChaCha20 block and stream construction exercised by the lab and its pinned vectors. Challenge: Every candidate is evaluated with the same ChaCha20 construction defined by the governing RFC. Published-vector self-check: The self-check section compares the implementation with published ChaCha20 known-answer vectors from the RFC.
- **Recap — where this has really happened.** Scott Yilek, Eric Rescorla, Hovav Shacham, Brandon Enright and Stefan Savage, “When Private Keys are Public: Results from the 2008 Debian OpenSSL Vulnerability,” Proceedings of the ACM Internet Measurement Conference (IMC 2009), 2009, pp. 15–27. [doi:10.1145/1644893.1644896](https://doi.org/10.1145/1644893.1644896). Recap — where this has really happened: A flaw in Debian's OpenSSL made affected systems generate predictable random numbers, key pairs among them; the paper scans TLS web servers for the resulting weak keys and finds them still in service, and still being certified, months later.

<!-- END GENERATED FURTHER READING -->

The list lives in `src/reading.json` and is written here and into the page by
`npm run reading:write`; `npm run reading:check` (run by `npm run build`) fails when
either copy differs from the data. `docs/doi-verification.json` holds one bibliographic
record per DOI.

## Performance

The whole ten-thousand-candidate search is 10,000 SHA-256 digests, 10,000 ChaCha20 blocks and
10,000 AES-GCM attempts. **The page prints the figure it measured, on the machine it ran on, and
that is the only number to trust** — the spread is wide. Headless Chromium on the development
machine reports around a quarter of a second; a reviewer running it elsewhere measured 13.2
seconds for the same sweep. Both are honest, neither is a promise, and the lesson survives either
way — arguably landing harder at thirteen seconds, because that is still the whole space.

## Pending central assignment

Three values ship as marked placeholders because the catalog pins them centrally, and `brief.md`
defers all three:

- **`--accent`** is the fallback the build standard documents, `#35d6bb`, set in `src/style.css`
  and commented as a placeholder. The shared top bar reads it.
- **The favicon emoji** is a die, in `index.html`.
- **The category** is not set anywhere in this repository; it belongs on the catalog card.

Also owed to the catalog, and not done from here: the card itself, the
`tools/playwright-ports.json` pin for port **4213**, and the `tools/dispatch-census.json` row —
`dispatch-sync check` reports this lab as `UNPINNED-LAB` until that row exists.

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Entropy Collapse](https://systemslibrarian.github.io/crypto-lab-entropy-collapse/)
- [Corrupted Oracle](https://systemslibrarian.github.io/crypto-lab-corrupted-oracle/)
- [DRBG Arena](https://systemslibrarian.github.io/crypto-lab-drbg-arena/)
- [Noise to Numbers](https://systemslibrarian.github.io/crypto-lab-noise-to-numbers/)
- [Locks and Keys](https://systemslibrarian.github.io/crypto-lab-locks-and-keys/)

<!-- END GENERATED RELATED DEMOS -->

### How the related labs connect to this one

- **Entropy Collapse** — the same
  failure on real machines: restore one DRBG state onto two and watch both emit identical secrets.
- **Corrupted Oracle** — a
  generator sabotaged on purpose, beside two honest ones.
- **DRBG Arena** — how the approved
  generators are actually built, seed through reseed.
- **Noise to Numbers** — where the
  first unguessable bits come from, and how a physical source is assessed.
- **Locks and Keys** — what the keys
  are then used for.

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

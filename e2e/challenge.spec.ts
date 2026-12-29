import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { HINTS } from '../src/challenge-hints';

const SOLUTION = readFileSync(
  new URL('../python/solutions/exhaustive_search.py', import.meta.url),
  'utf8',
);
const FIXED = 'def recover(oracle) -> bytes:\n    oracle.info()\n    return b"0000"\n';

async function runBatch(page: Page, source: string, trials: number): Promise<number> {
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', {
    timeout: 300_000,
  });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

async function runForError(page: Page, source: string): Promise<void> {
  const previousId = await page.locator('#student-state').getAttribute('data-run-id');
  await page.locator('#student-code').fill(source);
  await page.locator('#student-run').click();
  if (previousId) {
    await expect(page.locator('#student-state')).not.toHaveAttribute('data-run-id', previousId, {
      timeout: 300_000,
    });
  }
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', {
    timeout: 300_000,
  });
}

test.describe('Python Good Randomness PIN-recovery Challenge', () => {
  test('uses the shared panel, exact callout, strict order and lazy runtime', async ({ page }) => {
    const pyodideRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) pyodideRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await expect(page.locator('main #challenge')).toHaveCount(0);
    await expect(page.locator('#further-reading')).toBeVisible();
    await expect(page.locator('main #further-reading')).toHaveCount(0);
    await expect(page.locator('#further-reading h2')).toHaveText('Further reading');
    await expect(page.locator('#further-reading li')).toHaveCount(7);
    await page.locator('.challenge-callout a').click();
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await expect(page.locator('.challenge-kind')).toHaveText('Recover');
    await expect(page.locator('.challenge-level')).toHaveText('Beginner');
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.29.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    await expect(page.locator('#student-code')).toHaveValue(/^def recover\(oracle\) -> bytes:/);
    await expect(page.locator('#student-python-kit a')).toHaveAttribute(
      'href',
      'good-randomness-python-kit.zip',
    );
    expect(await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.challengePart),
    )).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);
    expect(pyodideRequests).toEqual([]);
  });

  for (const legacy of ['student-adversary', 'attack-challenge']) {
    test(`redirects the legacy #${legacy} link to the Challenge`, async ({ page }) => {
      await page.goto(`./#${legacy}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#challenge')).toBeInViewport();
    });
  }

  test('recovers fresh PINs and rejects a fixed-PIN control', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./#challenge');
    expect(await runBatch(page, SOLUTION, 10)).toBe(10);
    const firstId = await page.locator('#student-state').getAttribute('data-run-id');
    await expect(page.locator('#student-stat-explanation')).toContainText('1/10,000');

    expect(await runBatch(page, FIXED, 10)).toBeLessThanOrEqual(1);
    expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(firstId);
    // A wrong PIN is explained as a wrong PIN, not as a format problem.
    await expect(page.locator('#student-trial')).toContainText(
      /Wrong PIN|PIN recovered/,
    );
    if ((await page.locator('#student-trial').innerText()).includes('Wrong PIN')) {
      await expect(page.locator('#student-trial')).toContainText(
        'The four digits you returned are not the secret PIN of this game. Your program sent 0 PINs to oracle.derive.',
      );
    }
  });

  test('tells the student this game\'s own rules and refuses misuse in its own words', async ({ page }) => {
    await page.goto('./#challenge');
    const reference = page.locator('#student-python-reference');
    await expect(reference).toContainText('Write def recover(oracle) -> bytes: at the top level of your program.');
    await expect(reference).toContainText('oracle.derive([b"0000", b"0001"]) with up to 256 PINs in one list');
    await expect(reference).not.toContainText('oracle.encrypt');
    await expect(reference).not.toContainText('return m, t');
    await expect(page.locator('#challenge')).toContainText('at most 1,000 times');

    await runForError(page, 'def recover(oracle) -> bytes:\n    oracle.info()\n    oracle.info()\n    return b"0000"\n');
    await expect(page.locator('#student-state')).toContainText('Call oracle.info() only once in each game.');

    await runForError(page, 'def recover(oracle) -> bytes:\n    oracle.derive([b"%04d" % n for n in range(300)])\n    return b"0000"\n');
    await expect(page.locator('#student-state')).toContainText(
      'oracle.derive(pins) needs a list of 1 to 256 PINs, but your list has 300.',
    );

    // As in the kit, a list of numbers is bytes, and caught refusals still end the game.
    expect(await runBatch(page, SOLUTION.replace('return pin', 'return list(pin)'), 10)).toBe(10);
    await runForError(page, 'def recover(oracle) -> bytes:\n    try:\n        oracle.derive([b"0001", b"0001"])\n    except Exception:\n        pass\n    return b"0000"\n');
    await expect(page.locator('#student-state')).toContainText('got the same PIN twice in one list');
  });

  test('preserves a fresh result on no-op events, retires edits and reruns freshly', async ({ page }) => {
    await page.goto('./#challenge');
    expect(await runBatch(page, SOLUTION, 10)).toBe(10);
    const first = await page.locator('#student-state').getAttribute('data-run-id');
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', first!);

    await page.locator('#student-code').fill(`${SOLUTION}\n# actual edit\n`);
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
    await expect(page.locator('#student-state')).toContainText('Run again');

    await page.locator('#student-run').click();
    const second = await page.locator('#student-state').getAttribute('data-run-id');
    expect(second).not.toBe(first);
    await page.locator('#student-run').dispatchEvent('click');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', second!);
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 300_000 });
  });

  test('names student exceptions, wrong types and timeouts, then recovers cleanly', async ({ page }) => {
    await page.goto('./#challenge');
    await runForError(page, 'def recover(oracle) -> bytes:\n    raise RuntimeError("student marker")\n');
    await expect(page.locator('#student-state')).toContainText('student marker');

    await runForError(page, 'def recover(oracle) -> bytes:\n    return "not bytes"\n');
    await expect(page.locator('#student-state')).toContainText(
      'recover(oracle) result must be bytes, such as b"0042", but it is text (a str).',
    );

    await runForError(page, 'def recover(oracle) -> bytes:\n    while True:\n        pass\n');
    await expect(page.locator('#student-state')).toContainText(/time limit|timed out/i);
    expect(await runBatch(page, SOLUTION, 10)).toBe(10);
  });

  test('fails closed when the runtime cannot load and still offers the kit', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.abort());
    await page.goto('./#challenge');
    await page.locator('#student-code').fill(FIXED);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 120_000 });
    await expect(page.locator('#student-state')).toContainText(/load|runtime|Python/i);
    await expect(page.locator('#student-python-kit a')).toBeVisible();
  });

  test('refuses oversized share code and never executes imported fragments', async ({ page, context }) => {
    await page.goto('./#challenge');
    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${FIXED}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
    await expect(page.locator('#student-share-link')).toBeHidden();

    const second = await context.newPage();
    const requested: string[] = [];
    second.on('request', (request) => requested.push(request.url()));
    await second.goto(`${page.url().split('#')[0]}#share=not-really-base64!!`);
    await expect(second.locator('#student-share-status')).toContainText('damaged');
    await expect(second.locator('#student-completed')).toHaveText('0');
    expect(requested.some((request) => request.includes('/pyodide/'))).toBe(false);
  });

  test('has no Challenge or reading axe violations in the lab theme', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('./#challenge');
    const results = await new AxeBuilder({ page })
      .include('#challenge')
      .include('#further-reading')
      .analyze();
    expect(results.violations).toEqual([]);
  });
});

test('every exercise has its own three hints, opened one at a time above the solution', async ({ page }) => {
  await page.goto('./#challenge');
  const exercise = page.locator('#student-exercise');
  await expect(exercise).toBeVisible();
  const items = page.locator('#student-hint-list > li');
  const next = page.locator('#student-hint-next');
  const ids = await exercise.locator('option').evaluateAll((all) => all.map((option) => (option as HTMLOptionElement).value));
  expect([...ids].sort()).toEqual(Object.keys(HINTS).sort());
  for (const [id, hints] of Object.entries(HINTS)) {
    await exercise.selectOption(id);
    await expect(items).toHaveCount(0);
    for (const [index, text] of [hints.look, hints.idea, hints.outline].entries()) {
      await next.click();
      await expect(items).toHaveCount(index + 1);
      await expect(items.last().locator('p')).toHaveText(text);
    }
    await expect(next).toBeHidden();
  }
  expect(await page.locator('#student-hints').evaluate((hints) => hints.nextElementSibling?.id)).toBe('student-worked');
});

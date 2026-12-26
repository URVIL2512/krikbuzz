import { expect, type Page, test } from '@playwright/test';

const PASSWORD = 'StrongPassword123!';
let userNumber = 0;

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 0) < 1024;
const feed = (page: Page) => page.getByRole('tabpanel', { name: 'Commentary' });

async function openMatch(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Match scoreboard' })).toBeVisible();
}

async function signUp(page: Page): Promise<string> {
  userNumber += 1;
  const email = `e2e-${Date.now()}-${test.info().workerIndex}-${userNumber}@example.com`;
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create an account' }).click();
  await dialog.getByLabel('Name').fill('Priya Shah');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await dialog.getByLabel('Confirm password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Your account' })).toBeVisible();
  return email;
}

async function openSection(page: Page, mobileLink: string, desktopTab: string): Promise<void> {
  if (isMobile(page)) {
    await page.getByRole('navigation', { name: 'Match sections' }).getByRole('link', { name: mobileLink }).click();
  } else {
    await page.getByRole('tab', { name: desktopTab }).click();
  }
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('a guest sees live deliveries without logging in or refreshing', async ({ page }) => {
  await openMatch(page);
  const rows = feed(page).getByRole('listitem');
  await expect(rows.first()).toBeVisible();
  const before = await feed(page).getByRole('listitem').count();
  await expect.poll(() => rows.count()).toBeGreaterThan(before + 2);
  await expect(page.getByText('Live', { exact: true }).first()).toBeVisible();
});

test('a fan signs up, logs out, logs in and stays logged in after a refresh', async ({ page }) => {
  await openMatch(page);
  const email = await signUp(page);
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('button', { name: 'Log in', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Password', { exact: true }).fill('WrongPassword1');
  await dialog.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Incorrect email or password');
  await dialog.getByRole('button', { name: 'Show password' }).click();
  await expect(dialog.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Your account' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Your account' })).toBeVisible();
});

test('a prediction is saved, scored and shown on the leaderboard', async ({ page }) => {
  await openMatch(page);
  await signUp(page);
  await expect(async () => {
    await page.getByRole('radio', { name: /6-10/ }).click({ timeout: 2000 });
    await page.getByRole('button', { name: 'Predict 6-10 runs' }).click({ timeout: 2000 });
    await expect(page.getByText('Your prediction is in: 6-10 runs')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText(/^(You called it|So close|Not this time)$/)).toBeVisible({ timeout: 30_000 });

  await page.goto('/leaderboard');
  await expect(page.getByText('Priya Shah').first()).toBeVisible();
  await expect(page.getByText(/1 prediction correct/).first()).toBeVisible();
});

test('chat posts messages, blocks abuse and limits speed', async ({ page }) => {
  await openMatch(page);
  await signUp(page);
  await openSection(page, 'Chat', 'Fan chat');
  const input = page.getByLabel('Message', { exact: true });
  const messages = page.getByRole('log', { name: 'Fan chat messages' });
  const text = `What a shot ${Date.now()}`;
  await input.fill(text);
  await input.press('Enter');
  await expect(messages.getByText(text)).toHaveCount(1);
  await expect(input).toHaveValue('');

  await input.fill('you absolute idiot');
  await input.press('Enter');
  await expect(page.getByText('This message was blocked because it breaks the chat rules')).toBeVisible();
  await expect(messages.getByText('you absolute idiot')).toHaveCount(0);

  for (const message of ['one', 'two', 'three']) {
    await input.fill(`${message} ${text}`);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  await input.fill('too fast');
  await input.press('Enter');
  await expect(page.getByText(/Too many requests/)).toBeVisible();
});

test('the assistant answers from match data and refuses other topics', async ({ page }) => {
  await openMatch(page);
  await openSection(page, 'Ask AI', 'Ask AI');
  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  await expect(page.getByText(/top scorers? with|has scored a run/)).toBeVisible();
  await page.getByLabel('Your question').fill('What is the weather tomorrow?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('I can only answer questions supported by the available match data.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear conversation' }).click();
  await expect(page.getByRole('button', { name: 'Who is the top scorer?' })).toBeVisible();
});

test('the scorecard shows batting and bowling and the theme can change', async ({ page }) => {
  await openMatch(page);
  await page.getByRole('link', { name: 'Scorecard' }).first().click();
  await expect(page.getByRole('heading', { name: 'Batting' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bowling' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fall of wickets' })).toBeVisible();
  await page.getByRole('button', { name: 'Use light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('the saved scorecard opens offline and catches up after reconnecting', async ({ page, context }) => {
  await openMatch(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const saved = await new Promise((resolve) => {
          const request = indexedDB.open('krikbuzz');
          request.onsuccess = () => {
            const matches = request.result.transaction('matches').objectStore('matches').count();
            matches.onsuccess = () => {
              request.result.close();
              resolve(matches.result > 0);
            };
          };
        });
        const cache = await caches.open('krikbuzz-shell-v1');
        const files = await cache.keys();
        return saved && files.some((file) => file.url.endsWith('.css'));
      }),
    )
    .toBe(true);

  await context.setOffline(true);
  await page.goto('/scorecard');
  await expect(page.getByText(/You are offline\. This is the last known score/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Batting' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText(/You are offline/)).toBeHidden();
  await page.goto('/');
  const rows = feed(page).getByRole('listitem');
  const before = await rows.count();
  await expect.poll(() => rows.count()).toBeGreaterThan(before + 1);
});

test('the page never scrolls sideways', async ({ page }) => {
  for (const path of ['/', '/scorecard', '/leaderboard', '/predict', '/chat', '/ask']) {
    await page.goto(path);
    await expect(page.getByRole('main')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('small, rotated and large screens keep every section reachable', async ({ page }) => {
  const sizes = [[280, 653], [320, 568], [667, 375], [844, 390], [768, 1024], [2560, 1440]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await openMatch(page);
    await expect(page.getByRole('link', { name: 'Leaderboard' }).first()).toBeInViewport();
    await openSection(page, 'Ask AI', 'Ask AI');
    const size = `${width}x${height}`;
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, size).toBeLessThanOrEqual(0);
    if (!isMobile(page)) continue;
    const input = await page.getByLabel('Your question').boundingBox();
    const navigation = await page.getByRole('navigation', { name: 'Match sections' }).boundingBox();
    expect(input!.y + input!.height, size).toBeLessThanOrEqual(navigation!.y);
  }
});

test('a spoken question is sent and its answer can be heard and stopped', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    class FakeRecognition {
      onresult: ((event: object) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: 'Who is the top scorer?' }]] });
          this.onend?.();
        }, 500);
      }
      stop() {}
      abort() {}
    }
    const synthesis = {
      speaking: false,
      getVoices: () => [],
      resume: () => {},
      cancel: () => {
        synthesis.speaking = false;
      },
      speak: (utterance: SpeechSynthesisUtterance) => {
        synthesis.speaking = true;
        spoken.push(utterance.text);
        utterance.onstart?.(new Event('start') as SpeechSynthesisEvent);
      },
    };
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition });
    Object.defineProperty(window, 'SpeechRecognition', { value: FakeRecognition });
    Object.defineProperty(window, 'speechSynthesis', { value: synthesis });
    Object.assign(window, { spoken });
  });
  const spokenCount = () =>
    page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.length);

  await openMatch(page);
  await openSection(page, 'Ask AI', 'Ask AI');
  await page.getByRole('button', { name: 'Ask with your voice' }).click();
  await expect(page.getByText('Your question is sent when you stop speaking.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(page.getByLabel('Your question')).toHaveValue('');
  expect(await spokenCount()).toBe(1);

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await expect.poll(spokenCount).toBe(2);
  await page.getByRole('button', { name: 'Read aloud' }).click();
  await expect.poll(spokenCount).toBe(3);
});

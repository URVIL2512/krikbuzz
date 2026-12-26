import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const baseUrl = process.argv[2] ?? 'http://localhost:5100';
const output = process.argv[3] ?? 'test-results/screenshots';
mkdirSync(output, { recursive: true });

const SIZES = [
  [320, 640],
  [360, 800],
  [390, 844],
  [768, 1024],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];
const FANS = ['Priya Shah', 'Rahul Verma', 'Ananya Iyer', 'Sameer Khan', 'Meera Joshi', 'Tom Baker'];
const CHAT = [
  'What a start to this innings!',
  'Kumar looks in great touch today 🔥',
  'Need two big overs now',
  'That bowling change was perfect 👏',
  'Who is predicting 11+ for the next over?',
  'Come on, one more wicket!',
];
const BUCKETS = ['0-5', '6-10', '11+'];
const browser = await chromium.launch();
const problems: string[] = [];

async function post(path: string, body: object, token = ''): Promise<{ token: string }> {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return (await response.json()) as { token: string };
}

async function addTestFans(): Promise<string> {
  const run = Date.now();
  const tokens = await Promise.all(
    FANS.map(async (name, index) => {
      const email = `shot-${run}-${index}@example.com`;
      return (await post('/auth/signup', { name, email, password: 'StrongPassword123!' })).token;
    }),
  );
  for (const [index, text] of CHAT.entries()) {
    await post('/matches/demo/chat', { text }, tokens[index]);
  }
  for (let round = 0; round < 3; round += 1) {
    const response = await fetch(`${baseUrl}/api/matches`);
    const { matches } = (await response.json()) as { matches: { predictionTarget: object }[] };
    await Promise.all(
      tokens.map((token, index) =>
        post(
          '/matches/demo/predictions',
          { ...matches[0].predictionTarget, bucket: BUCKETS[(index + round) % 3] },
          token,
        ),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 4500));
  }
  return `shot-${run}-0@example.com`;
}

async function checkOverflow(page: Page, name: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 0) problems.push(`${name} overflows by ${overflow}px`);
}

async function capture(width: number, height: number, theme: 'dark' | 'light'): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript((value) => localStorage.setItem('krikbuzz-theme', value), theme);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`${width} console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`${width} error: ${error.message}`));
  await context.request.post(`${baseUrl}/api/auth/login`, {
    data: { email, password: 'StrongPassword123!' },
  });
  for (const path of ['/', '/scorecard', '/leaderboard', '/predict', '/chat', '/ask']) {
    await page.goto(baseUrl + path);
    await page.getByText(/ov$/).first().waitFor();
    await page.waitForTimeout(700);
    const name = `${width}-${theme}${path === '/' ? '-live' : path.replace('/', '-')}`;
    await page.screenshot({ path: `${output}/${name}.png` });
    await checkOverflow(page, name);
  }
  await context.close();
}

const email = await addTestFans();
await Promise.all(SIZES.map(([width, height]) => capture(width, height, 'dark')));
await Promise.all([capture(390, 844, 'light'), capture(1440, 900, 'light')]);
await browser.close();
console.log(problems.length === 0 ? 'No overflow or console errors' : problems.join('\n'));

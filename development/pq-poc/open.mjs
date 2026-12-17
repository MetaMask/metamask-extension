// EXPERIMENTAL. `pq-poc.sh open`: opens Playwright's Chromium with MetaMask from extension/, unlocks the wallet and
// leaves the browser open. The wallet already exists in a new profile, from the install's random SRP, on PQ Devnet
// with funded accounts, and has the Base PQ and Monad PQ devnets and Hegota devnet-0 too. If Chromium is already open, it opens MetaMask in a new tab instead.
//
// Env: CDP_PORT, RPC_PORT, EXPLORER_PORT, BASE_RPC_PORT, BASE_EXPLORER_PORT, MONAD_RPC_PORT, MONAD_EXPLORER_PORT,
// CHROMIUM_FLAGS (more Chromium flags, space separated)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const CDP = `http://127.0.0.1:${process.env.CDP_PORT}`;
const EXTENSION = path.resolve('extension');
const PID_FILE = 'chrome.pid';
const PROFILE = path.resolve('chrome-profile');
const WORKER = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8')).background.service_worker;
const { password, srp } = JSON.parse(fs.readFileSync('wallet.json', 'utf8'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tick = (message) => console.log(`✓ ${message}`);

try {
  await open();
  process.exit(0);
} catch (error) {
  console.log(`✗ ${error.message}`);
  process.exit(1);
}

async function open() {
  if (isRunning()) {
    tick('Chromium already open');
  } else {
    const isNewProfile = !fs.existsSync(PROFILE);
    launch();
    tick(`Chromium started${isNewProfile ? ' with a new profile' : ''}`);
  }

  const extensionId = new URL((await findWorker()).url).host;
  tick('MetaMask loaded');

  const browser = await chromium.connectOverCDP(CDP);
  const [context] = browser.contexts();
  const home = `chrome-extension://${extensionId}/home.html`;
  // MetaMask opens its own tab when it starts, which takes a moment.
  let page;
  for (let attempt = 0; attempt < 5 && !page; attempt++) {
    page = context.pages().find((p) => p.url().startsWith(home));
    if (!page) await sleep(1000);
  }
  if (!page) {
    page = await context.newPage();
    await page.goto(home);
  }
  const unlock = page.getByTestId('unlock-password');
  const homeScreen = page.getByTestId('account-menu-icon');
  await unlock.or(homeScreen).first().waitFor({ timeout: 60_000 });
  if (await unlock.isVisible()) {
    await unlock.fill(password);
    await page.getByTestId('unlock-submit').click();
    await homeScreen.waitFor({ timeout: 60_000 });
    tick('Wallet unlocked');
  } else {
    tick('Wallet already unlocked');
  }
  for (const other of context.pages()) {
    // Blank tabs, and other MetaMask tabs from the last session or MetaMask's start.
    if (other !== page && (/^(about:blank|chrome:\/\/new-tab-page)/u.test(other.url()) || other.url().startsWith(home))) {
      await other.close();
    }
  }
  await page.bringToFront();

  console.log(`
Ready to test
  MetaMask:  on PQ Devnet (Frame PQ), with Base PQ Devnet and Monad PQ Devnet (5 accounts funded on each), and Hegota devnet-0
  Password:  ${password}
  SRP:       ${srp} (random, this install only)
  Frame PQ:  RPC http://127.0.0.1:${process.env.RPC_PORT} (chain ID 1337), explorer http://127.0.0.1:${process.env.EXPLORER_PORT}
  Base PQ:   RPC http://127.0.0.1:${process.env.BASE_RPC_PORT} (chain ID 84531337), explorer http://127.0.0.1:${process.env.BASE_EXPLORER_PORT}
  Monad PQ:  RPC http://127.0.0.1:${process.env.MONAD_RPC_PORT} (chain ID 20143), explorer http://127.0.0.1:${process.env.MONAD_EXPLORER_PORT}
  Hegota:    public devnet-0, RPC https://rpc.hegota-devnet-0.ethpandaops.io (chain ID 705632405), explorer https://dora.hegota-devnet-0.ethpandaops.io; not funded, leanSPHINCS only`);
}

function launch() {
  const chrome = spawn(
    chromium.executablePath(),
    [
      `--remote-debugging-port=${process.env.CDP_PORT}`,
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      // No macOS keychain or other OS password store prompts.
      '--password-store=basic',
      '--use-mock-keychain',
      `--load-extension=${EXTENSION}`,
      `--disable-extensions-except=${EXTENSION}`,
      ...(process.env.CHROMIUM_FLAGS?.split(' ').filter(Boolean) ?? []),
    ],
    { detached: true, stdio: 'ignore' },
  );
  chrome.unref();
  fs.writeFileSync(PID_FILE, String(chrome.pid));
}

function isRunning() {
  try {
    process.kill(Number(fs.readFileSync(PID_FILE, 'utf8')), 0);
    return true;
  } catch {
    return false;
  }
}

async function findWorker() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const targets = await (await fetch(`${CDP}/json/list`)).json();
      const worker = targets.find((t) => t.type === 'service_worker' && t.url.endsWith(`/${WORKER}`));
      if (worker) return worker;
    } catch {
      // Chromium is starting.
    }
    await sleep(1000);
  }
  throw new Error(`MetaMask did not start in Chromium (DevTools port ${process.env.CDP_PORT})`);
}

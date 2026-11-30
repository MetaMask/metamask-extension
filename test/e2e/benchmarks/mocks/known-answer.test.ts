import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  beginAbSession,
  getMarkerKey,
  getMarkerValue,
  resetAbPilot,
} from '../utils/ab-pilot';
import { getKnownAnswerDelayMs, withKnownAnswerDelay } from './known-answer';

const NAME = 'BENCHMARK_KNOWN_ANSWER_TEST_DELAY_MS';

describe('known-answer', () => {
  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    log.mockRestore();
    delete process.env[NAME];
    jest.useRealTimers();
  });

  describe('getKnownAnswerDelayMs', () => {
    it('is 0 when the variable is unset or empty', () => {
      expect(getKnownAnswerDelayMs(NAME)).toBe(0);
      process.env[NAME] = '';
      expect(getKnownAnswerDelayMs(NAME)).toBe(0);
    });

    it('reads a non-negative integer', () => {
      process.env[NAME] = '300';
      expect(getKnownAnswerDelayMs(NAME)).toBe(300);
    });

    it('rejects anything but a non-negative integer', () => {
      for (const raw of ['-1', '1.5', 'abc']) {
        process.env[NAME] = raw;
        expect(() => getKnownAnswerDelayMs(NAME)).toThrow(
          `${NAME} must be a non-negative integer, got "${raw}"`,
        );
      }
    });
  });

  describe('under the A/B pilot', () => {
    const originalEnv = { ...process.env };
    const originalCwd = process.cwd();
    let workDir: string;

    beforeEach(() => {
      workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'known-answer-'));
      process.chdir(workDir);
      for (const build of ['A', 'B'] as const) {
        const dir = path.join(workDir, 'dist', `chrome-${build.toLowerCase()}`);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
          path.join(dir, 'manifest.json'),
          JSON.stringify({ [getMarkerKey('chrome')]: getMarkerValue(build) }),
        );
      }
      process.env.BENCHMARK_AB_PILOT = '1';
      process.env.SELENIUM_BROWSER = 'chrome';
      process.env.BENCHMARK_AB_SEQUENCE = 'ABBA';
      delete process.env.BENCHMARK_AB_FLIP;
      resetAbPilot();
      process.env[NAME] = '300';
    });

    afterEach(() => {
      process.chdir(originalCwd);
      process.env = { ...originalEnv };
      resetAbPilot();
      fs.rmSync(workDir, { recursive: true, force: true });
    });

    it('delays the head build (B) and not the base build (A)', () => {
      const delays = [0, 1, 2, 3].map((index) => {
        beginAbSession(index);
        return getKnownAnswerDelayMs(NAME);
      });

      expect(delays).toStrictEqual([0, 300, 300, 0]);
    });

    it('follows the head build when the order is flipped', () => {
      process.env.BENCHMARK_AB_FLIP = '1';
      const delays = [0, 1].map((index) => {
        beginAbSession(index);
        return getKnownAnswerDelayMs(NAME);
      });

      expect(delays).toStrictEqual([300, 0]);
    });

    it('delays nothing before the first session begins', () => {
      expect(getKnownAnswerDelayMs(NAME)).toBe(0);
    });

    it('still rejects a bad value in a base iteration', () => {
      beginAbSession(0);
      process.env[NAME] = '-1';

      expect(() => getKnownAnswerDelayMs(NAME)).toThrow(
        `${NAME} must be a non-negative integer, got "-1"`,
      );
    });

    it('registers a delayed mock in head iterations only', async () => {
      jest.useFakeTimers();
      beginAbSession(0);
      const base = withKnownAnswerDelay(NAME, () => 'base');
      beginAbSession(1);
      const head = withKnownAnswerDelay(NAME, () => 'head');

      expect(await base(undefined)).toBe('base');
      let reply: string | undefined;
      const pending = head(undefined).then((value) => {
        reply = value;
      });
      await jest.advanceTimersByTimeAsync(299);
      expect(reply).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1);
      await pending;
      expect(reply).toBe('head');
      expect(log.mock.calls).toStrictEqual([
        [`[benchmark] ${NAME}: response delayed 300 ms`],
      ]);
    });
  });

  describe('withKnownAnswerDelay', () => {
    it('responds only after the delay', async () => {
      jest.useFakeTimers();
      process.env[NAME] = '300';
      const handler = jest.fn(async (request: string) => `reply to ${request}`);
      let reply: string | undefined;

      const delayed = withKnownAnswerDelay(NAME, handler);
      const pending = delayed('quote').then((value) => {
        reply = value;
      });
      await jest.advanceTimersByTimeAsync(299);
      expect(handler).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      await pending;

      expect(handler).toHaveBeenCalledWith('quote');
      expect(reply).toBe('reply to quote');
    });

    it('responds at once when the variable is unset', async () => {
      jest.useFakeTimers();
      const handler = jest.fn(() => 'reply');

      const reply = await withKnownAnswerDelay(NAME, handler)(undefined);

      expect(reply).toBe('reply');
      expect(jest.getTimerCount()).toBe(0);
    });

    it('reads the variable when the mock is registered, not per response', async () => {
      process.env[NAME] = '0';
      const delayed = withKnownAnswerDelay(NAME, () => 'reply');
      process.env[NAME] = '60000';
      jest.useFakeTimers();

      expect(await delayed(undefined)).toBe('reply');
    });
  });
});

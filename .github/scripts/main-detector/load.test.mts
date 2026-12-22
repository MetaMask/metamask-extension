import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadBatch, readJob } from './load.mts';

const sessions = Array.from({ length: 10 }, (_, index) => ({
  index,
  build: index % 2 === 0 ? 'A' : 'B',
  success: true,
  pageLoads: 1,
}));
const samples = { uiStartup: Array(10).fill(1000), load: Array(10).fill(1000) };

describe('detector artifacts', () => {
  let root: string;

  const writeJob = (
    folder: string,
    content: string,
    name = 'benchmark-x.json',
  ) => {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    fs.writeFileSync(path.join(root, folder, name), content);
  };
  const goodJob = JSON.stringify({
    startupStandardHome: { abPilot: { sessions }, samples },
  });

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'detector-load-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reads the sessions and samples of a job', () => {
    writeJob('job', goodJob);
    expect(readJob(path.join(root, 'job'))).toStrictEqual({
      sessions,
      samples,
    });
  });

  const unusable = { sessions: [], samples: {} };

  it('treats a missing folder or file as an unusable job', () => {
    expect(readJob(path.join(root, 'job'))).toStrictEqual(unusable);
    writeJob('job', goodJob, 'other.json');
    expect(readJob(path.join(root, 'job'))).toStrictEqual(unusable);
  });

  it('treats a truncated, empty or null file as an unusable job', () => {
    for (const content of [
      '{"startupStandardHome": {',
      '{"startupStandardHome": {}}',
      'null',
    ]) {
      writeJob('job', content);
      expect(readJob(path.join(root, 'job'))).toStrictEqual(unusable);
    }
  });

  it('counts a shard whose artifact is missing as an unusable job', () => {
    for (const preset of ['startupStandardHome', 'startupPowerUserHome']) {
      for (const browser of ['chrome', 'firefox']) {
        writeJob(`detector-b1-${preset}-${browser}-s1`, goodJob);
      }
    }
    const scores = loadBatch(root, 1, 2);
    for (const preset of ['startupStandardHome', 'startupPowerUserHome']) {
      expect(scores?.[preset as 'startupStandardHome'].chrome).toMatchObject({
        jobsTotal: 2,
        jobsUsable: 1,
      });
      expect(scores?.[preset as 'startupStandardHome'].firefox).toMatchObject({
        jobsTotal: 2,
        jobsUsable: 1,
      });
    }
  });

  it('reads each preset from its own folders', () => {
    for (const browser of ['chrome', 'firefox']) {
      writeJob(`detector-b1-startupPowerUserHome-${browser}-s1`, goodJob);
    }
    const scores = loadBatch(root, 1, 1);
    expect(scores?.startupPowerUserHome.chrome.jobsUsable).toBe(1);
    expect(scores?.startupPowerUserHome.firefox.jobsUsable).toBe(1);
    expect(scores?.startupStandardHome.chrome.jobsUsable).toBe(0);
    expect(scores?.startupStandardHome.firefox.jobsUsable).toBe(0);
  });

  it('reads a Useful Screen Ready preset from the series of its screen', () => {
    const screenJob = JSON.stringify({
      startupUsefulScreenReadyHome: {
        abPilot: { sessions },
        samples: { usefulScreenReadyHome: Array(10).fill(800) },
      },
    });
    for (const browser of ['chrome', 'firefox']) {
      writeJob(
        `detector-b1-startupUsefulScreenReadyHome-${browser}-s1`,
        screenJob,
      );
      // The page-load series alone cannot score this preset.
      writeJob(
        `detector-b1-startupUsefulScreenReadyUnlock-${browser}-s1`,
        goodJob,
      );
    }
    const scores = loadBatch(root, 1, 1);
    expect(scores?.startupUsefulScreenReadyHome.chrome.jobsUsable).toBe(1);
    expect(scores?.startupUsefulScreenReadyHome.firefox.jobsUsable).toBe(1);
    expect(scores?.startupUsefulScreenReadyUnlock.chrome.jobsUsable).toBe(0);
    expect(scores?.startupUsefulScreenReadyConfirmation.chrome.jobsUsable).toBe(
      0,
    );
    expect(scores?.startupStandardHome.chrome.jobsUsable).toBe(0);
  });

  it('does not read a folder without a preset in its name', () => {
    writeJob('detector-b1-chrome-s1', goodJob);
    expect(loadBatch(root, 1, 1)?.startupStandardHome.chrome.jobsUsable).toBe(
      0,
    );
  });

  it('loads only the presets a dispatch chose', () => {
    for (const browser of ['chrome', 'firefox']) {
      writeJob(`detector-b1-startupPowerUserHome-${browser}-s1`, goodJob);
    }
    const scores = loadBatch(root, 1, 1, false, ['startupPowerUserHome']);
    expect(Object.keys(scores ?? {})).toStrictEqual(['startupPowerUserHome']);
    expect(scores?.startupPowerUserHome.chrome.jobsUsable).toBe(1);
  });

  it('returns nothing for an optional batch that was not run', () => {
    writeJob('detector-b1-startupStandardHome-chrome-s1', goodJob);
    expect(loadBatch(root, 2, 2, true)).toBeUndefined();
    expect(loadBatch(root, 1, 2, true)).toBeDefined();
  });
});

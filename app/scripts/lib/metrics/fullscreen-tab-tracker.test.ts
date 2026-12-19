import { createFullscreenTabTracker } from './fullscreen-tab-tracker';

describe('createFullscreenTabTracker', () => {
  it('marks the tab as open when a port connects and closed when it closes', () => {
    const openTabs: Record<number, true> = {};
    const tracker = createFullscreenTabTracker(openTabs);

    const onClose = tracker.trackPort(1);
    expect(openTabs).toStrictEqual({ 1: true });

    onClose();
    expect(openTabs).toStrictEqual({});
  });

  it('keeps the tab open when an old port closes after a new port for the same tab connected', () => {
    const openTabs: Record<number, true> = {};
    const tracker = createFullscreenTabTracker(openTabs);

    const closeOldPort = tracker.trackPort(1);
    const closeNewPort = tracker.trackPort(1);

    closeOldPort();
    expect(openTabs).toStrictEqual({ 1: true });

    closeNewPort();
    expect(openTabs).toStrictEqual({});
  });

  it('does not affect other tabs when a port closes', () => {
    const openTabs: Record<number, true> = {};
    const tracker = createFullscreenTabTracker(openTabs);

    const closeTabOne = tracker.trackPort(1);
    tracker.trackPort(2);

    closeTabOne();
    expect(openTabs).toStrictEqual({ 2: true });
  });

  it('ignores a second close call for the same port', () => {
    const openTabs: Record<number, true> = {};
    const tracker = createFullscreenTabTracker(openTabs);

    const closeFirstPort = tracker.trackPort(1);
    tracker.trackPort(1);

    closeFirstPort();
    closeFirstPort();
    expect(openTabs).toStrictEqual({ 1: true });
  });
});

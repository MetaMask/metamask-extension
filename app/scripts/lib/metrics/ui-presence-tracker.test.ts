import {
  ENVIRONMENT_TYPE_FULLSCREEN,
  ENVIRONMENT_TYPE_NOTIFICATION,
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
} from '../../../../shared/constants/app';
import type { PortSession } from '../startup/port-sessions';
import { createUiPresenceTracker } from './ui-presence-tracker';

describe('createUiPresenceTracker', () => {
  it('ignores pending sessions and fullscreen connections without a tab', () => {
    const tracker = createUiPresenceTracker([
      {},
      { ui: { environment: ENVIRONMENT_TYPE_FULLSCREEN } },
    ]);

    expect(tracker.isClientOpen()).toBe(false);
  });

  it('derives the counts from attached sessions', () => {
    const tracker = createUiPresenceTracker([
      { ui: { environment: ENVIRONMENT_TYPE_POPUP } },
      { ui: { environment: ENVIRONMENT_TYPE_POPUP } },
      { ui: { environment: ENVIRONMENT_TYPE_SIDEPANEL } },
      { ui: { environment: ENVIRONMENT_TYPE_NOTIFICATION } },
      { ui: { environment: ENVIRONMENT_TYPE_FULLSCREEN, tabId: 9 } },
    ]);

    expect(tracker.getOpenUiCounts()).toStrictEqual({
      popupCount: 2,
      notificationIsOpen: true,
      fullscreenCount: 1,
      sidePanelCount: 1,
    });
  });

  it('keeps a fullscreen tab open when a superseded connection closes', () => {
    const first = {
      ui: { environment: ENVIRONMENT_TYPE_FULLSCREEN, tabId: 9 },
    } satisfies Pick<PortSession, 'ui'>;
    const replacement = { ui: { ...first.ui } };
    const sessions = new Set([first, replacement]);
    const tracker = createUiPresenceTracker(sessions);

    expect(tracker.getOpenUiCounts().fullscreenCount).toBe(1);
    sessions.delete(first);
    expect(tracker.getOpenMetamaskTabsIds()).toStrictEqual({ 9: true });
  });
});

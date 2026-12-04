import {
  ENVIRONMENT_TYPE_FULLSCREEN,
  ENVIRONMENT_TYPE_NOTIFICATION,
  ENVIRONMENT_TYPE_POPUP,
  ENVIRONMENT_TYPE_SIDEPANEL,
  type EnvironmentType,
} from '../../../../shared/constants/app';
import type { PortSession } from '../startup/port-sessions';

/**
 * Derives UI presence from attached port sessions.
 *
 * @param sessions - The background's live sessions.
 * @returns UI presence selectors.
 */
export function createUiPresenceTracker(
  sessions: Iterable<Pick<PortSession, 'ui'>>,
) {
  function has(environment?: EnvironmentType): boolean {
    for (const { ui } of sessions) {
      if (
        ui &&
        (environment === undefined || ui.environment === environment) &&
        (ui.environment !== ENVIRONMENT_TYPE_FULLSCREEN ||
          ui.tabId !== undefined)
      ) {
        return true;
      }
    }
    return false;
  }

  function getOpenMetamaskTabsIds(): Record<number, true> {
    const tabs: Record<number, true> = {};
    for (const { ui } of sessions) {
      if (
        ui?.environment === ENVIRONMENT_TYPE_FULLSCREEN &&
        ui.tabId !== undefined
      ) {
        tabs[ui.tabId] = true;
      }
    }
    return tabs;
  }

  function getOpenUiCounts() {
    let popupCount = 0;
    let sidePanelCount = 0;
    let notificationIsOpen = false;
    for (const { ui } of sessions) {
      switch (ui?.environment) {
        case ENVIRONMENT_TYPE_POPUP:
          popupCount += 1;
          break;
        case ENVIRONMENT_TYPE_SIDEPANEL:
          sidePanelCount += 1;
          break;
        case ENVIRONMENT_TYPE_NOTIFICATION:
          notificationIsOpen = true;
          break;
        default:
          break;
      }
    }
    return {
      popupCount,
      sidePanelCount,
      notificationIsOpen,
      fullscreenCount: Object.keys(getOpenMetamaskTabsIds()).length,
    };
  }

  return {
    has,
    isClientOpen: () => has(),
    getOpenMetamaskTabsIds,
    getOpenUiCounts,
  };
}

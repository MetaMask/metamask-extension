import type browser from 'webextension-polyfill';
import { isObject, hasProperty } from '@metamask/utils';
import log from 'loglevel';
import { type ErrorLike } from '../../../shared/constants/errors';
import {
  CriticalErrorRepairAction,
  CriticalErrorType,
  isStateCorruptionErrorType,
  METHOD_DISPLAY_STATE_CORRUPTION_ERROR,
} from '../../../shared/constants/critical-error';
import {
  APP_INIT_LIVENESS_METHOD,
  BACKGROUND_LIVENESS_METHOD,
  BACKGROUND_INITIALIZED_METHOD,
} from '../../../shared/constants/ui-initialization';
import {
  DISPLAY_GENERAL_STARTUP_ERROR,
  RELOAD_WINDOW,
} from '../../../shared/constants/start-up-errors';
import { ThemeType } from '../../../shared/constants/preferences';
import {
  displayCriticalErrorMessage,
  CriticalErrorTranslationKey,
  type DisplayCriticalErrorMessageOptions,
} from './display-critical-error';

// This should be long enough that it doesn't trigger when the popup is opened soon after startup.
// The extension can take a few seconds to start up after a reload.
// changed from 10_000 to 15_000 on 11/26/2025 in order to measure effect.
const BACKGROUND_CONNECTION_TIMEOUT = 15_000; // 15 Seconds

// Timeout for background controller initialization after the liveness check passes.
const BACKGROUND_INITIALIZATION_TIMEOUT = 16_000; // 16 seconds

// Timeout for the background to serialize and send the full state to the UI.
const STATE_SYNC_TIMEOUT = 16_000; // 16 seconds

const STARTUP_CHECKS = [
  {
    signal: BACKGROUND_LIVENESS_METHOD,
    delay: BACKGROUND_CONNECTION_TIMEOUT,
    message: 'Background connection unresponsive',
    type: CriticalErrorType.BackgroundConnectionTimeout,
  },
  {
    signal: BACKGROUND_INITIALIZED_METHOD,
    delay: BACKGROUND_INITIALIZATION_TIMEOUT,
    message: 'Background initialization timeout',
    type: CriticalErrorType.BackgroundInitTimeout,
  },
  {
    signal: 'state-sync',
    delay: STATE_SYNC_TIMEOUT,
    message: 'Background state sync timeout',
    type: CriticalErrorType.BackgroundStateSyncTimeout,
  },
] as const;

type StartupCheck = (typeof STARTUP_CHECKS)[number];

export class CriticalStartupErrorHandler {
  #port: browser.Runtime.Port;

  #container: HTMLElement;

  #receivedAppInitPing = false;

  #reached = new Set<StartupCheck['signal']>();

  #waitingFor?: StartupCheck;

  #timer?: ReturnType<typeof setTimeout>;

  #installed = false;

  // When true, a critical error has already been shown (e.g. via DISPLAY_GENERAL_STARTUP_ERROR
  // or a phase timeout). Prevents phase timeouts that fire later from calling
  // displayCriticalErrorMessage again (duplicate analytics, unhandled rejection).
  #criticalErrorAlreadyDisplayed = false;

  /**
   * Creates an instance of CriticalStartupErrorHandler.
   * This class listens for critical startup errors from the background script
   * and displays appropriate error messages in the UI.
   *
   * It monitors three sequential phases of startup:
   * 1. Liveness check: verifies the background connection is active (ALIVE message)
   * 2. Initialization check: verifies background controller initialization completes (BACKGROUND_INITIALIZED message)
   * 3. State sync check: verifies the background sends its state to the UI (START_UI_SYNC message)
   *
   * @param port - The port to listen for messages on.
   * @param container - The container element to display the error in.
   */
  constructor(port: browser.Runtime.Port, container: HTMLElement) {
    this.#port = port;
    this.#container = container;
  }

  /**
   * Attaches the app-init liveness Sentry tag to an error for diagnostics.
   * Used when displaying any phase timeout so we can tell whether the port
   * worked at app-init level (see PR #40189).
   *
   * @param error - The error to attach the tag to (mutated in place).
   */
  #attachAppInitPingSentryTag(error: ErrorLike): void {
    (error as unknown as { sentryTags?: Record<string, unknown> }).sentryTags =
      {
        // we want to know if a problem happens between app-init's onConnect and
        // this background's onConnect. if we receive the app-init liveness
        // ping, then we can be pretty confident that the connection was working
        // but something went wrong between app-init and background.js.
        // If after a few months, we find that most of the errors are happening
        // without receiving the app-init ping (`uiStartup.receivedAppInitPing`
        // is false), then we can be pretty confident that the port connection
        // itself just isn't working, and we can remove the
        // `uiStartup.receivedAppInitPing` tag and all logic related to it
        // since it won't be providing any useful information anymore. However,
        // if we find that some errors are happening with receiving the app-init
        // ping (`uiStartup.receivedAppInitPing` is true), then we know that the
        // connection _can be_ working, but something is going wrong somewhere else, probably
        // related to the background.js startup process, and in that case, we
        // can remove the app-init ping logic since it will have served its
        // purpose of helping us.
        'uiStartup.receivedAppInitPing': this.#receivedAppInitPing.toString(),
      };
  }

  /**
   * Declare that the start UI sync message has been received.
   */
  startUiSyncReceived() {
    this.#markReached('state-sync');
  }

  #markReached(signal: StartupCheck['signal']) {
    this.#reached.add(signal);
    this.#scheduleCheck();
  }

  #scheduleCheck() {
    if (!this.#installed || this.#criticalErrorAlreadyDisplayed) {
      return;
    }
    const next = STARTUP_CHECKS.find(
      ({ signal }) => !this.#reached.has(signal),
    );
    // A duplicate or early signal must not extend the current deadline.
    if (next === this.#waitingFor) {
      return;
    }
    clearTimeout(this.#timer);
    this.#waitingFor = next;
    if (next) {
      this.#timer = setTimeout(async () => {
        const error = new Error(next.message);
        this.#attachAppInitPingSentryTag(error);
        await this.#showError(error, { criticalErrorType: next.type });
      }, next.delay);
    }
  }

  async #showError(
    error: ErrorLike,
    options: DisplayCriticalErrorMessageOptions,
  ) {
    if (this.#criticalErrorAlreadyDisplayed) {
      return;
    }
    this.#criticalErrorAlreadyDisplayed = true;
    clearTimeout(this.#timer);
    await displayCriticalErrorMessage(
      this.#container,
      CriticalErrorTranslationKey.TroubleStarting,
      error,
      { ...options, port: this.#port },
    );
  }

  /**
   * Handles incoming messages from the background script.
   *
   * @param message - The message received from the background script.
   */
  #handler = async (message: unknown) => {
    if (!isObject(message) || !hasProperty(message, 'data')) {
      // Ignore messages that are not objects or do not have a 'data' property,
      // they're likely for some other purpose
      return;
    }
    const { data } = message;
    if (!isObject(data) || !hasProperty(data, 'method')) {
      // Ignore the data property if it not an object or does not have a
      // 'method' property, they're likely for some other purpose
      return;
    }
    const { method } = data;
    // Currently, we handle APP_INIT_LIVENESS_METHOD, BACKGROUND_LIVENESS_METHOD,
    // BACKGROUND_INITIALIZED_METHOD, RELOAD_WINDOW, the state corruption error
    // message, and the general startup error message.
    if (method === APP_INIT_LIVENESS_METHOD) {
      this.#receivedAppInitPing = true;
    } else if (
      method === BACKGROUND_LIVENESS_METHOD ||
      method === BACKGROUND_INITIALIZED_METHOD
    ) {
      this.#markReached(method);
    } else if (method === RELOAD_WINDOW) {
      // This is a special case where we want to reload the page
      window.location.reload();
    } else if (method === METHOD_DISPLAY_STATE_CORRUPTION_ERROR) {
      if (!hasProperty(data, 'params') || !isObject(data.params)) {
        log.error(
          'Received state corruption error message without valid params:',
          message,
        );
        return;
      }

      const {
        analyticsConsent,
        error,
        repairAction,
        criticalErrorType,
        currentLocale,
        theme,
      } = data.params as {
        analyticsConsent?: boolean;
        error: ErrorLike;
        repairAction?: CriticalErrorRepairAction;
        criticalErrorType?: CriticalErrorType;
        currentLocale?: string;
        theme?: ThemeType;
      };
      if (
        !isStateCorruptionErrorType(criticalErrorType) ||
        (repairAction !== CriticalErrorRepairAction.Recover &&
          repairAction !== CriticalErrorRepairAction.Reset) ||
        typeof analyticsConsent !== 'boolean'
      ) {
        log.error(
          'Received state corruption error message without valid derived fields:',
          message,
        );
        return;
      }
      await this.#showError(error, {
        currentLocale,
        theme,
        criticalErrorType,
        repairActionFromBackground: repairAction,
        analyticsConsentFromBackground: analyticsConsent,
        backgroundCaptureAttempted: true,
      });
    } else if (method === DISPLAY_GENERAL_STARTUP_ERROR) {
      if (!hasProperty(data, 'params') || !isObject(data.params)) {
        log.error(
          'Received general start up error message without valid params:',
          message,
        );
        return;
      }

      const { error, currentLocale, theme } = data.params as {
        error: ErrorLike;
        currentLocale?: string;
        theme?: ThemeType;
      };
      await this.#showError(error, {
        currentLocale,
        theme,
        criticalErrorType: CriticalErrorType.GeneralStartupError,
        backgroundCaptureAttempted: true,
      });
    }
  };

  /**
   * Detect and react to critical errors such as state corruption.
   *
   * This function attempts to verify that the connection to the background is active, displaying
   * a critical error if it's not.
   *
   * It also attaches an error listener to the provided port to handle state corruption errors.
   * This function listens for messages from the background script and displays a state corruption
   * error if the appropriate message is received.
   *
   * Critical error messages are transferred over a raw browser `Port`, not with
   * `PortStream` wrapper. We want to be as close to the "metal" as possible here,
   * it minimize abstractions that could cause further issues.
   */
  install() {
    this.#installed = true;
    this.#port.onMessage.addListener(this.#handler);
    this.#scheduleCheck();
  }

  /**
   * Uninstall the error listeners from the port, and cancel any ongoing checks.
   */
  uninstall() {
    this.#installed = false;
    this.#port.onMessage.removeListener(this.#handler);
    clearTimeout(this.#timer);
    this.#waitingFor = undefined;
  }
}

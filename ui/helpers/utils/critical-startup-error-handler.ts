import type browser from 'webextension-polyfill';
import { createDeferredPromise } from '@metamask/utils';
import { isObject, hasProperty } from '@metamask/type-utils';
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
} from './display-critical-error';

// This should be long enough that it doesn't trigger when the popup is opened soon after startup.
// The extension can take a few seconds to start up after a reload.
// changed from 10_000 to 15_000 on 11/26/2025 in order to measure effect.
const BACKGROUND_CONNECTION_TIMEOUT = 15_000; // 15 Seconds

// Timeout for background controller initialization after the liveness check passes.
const BACKGROUND_INITIALIZATION_TIMEOUT = 16_000; // 16 seconds

// Timeout for the background to serialize and send the full state to the UI.
const STATE_SYNC_TIMEOUT = 16_000; // 16 seconds

export class CriticalStartupErrorHandler {
  #port: browser.Runtime.Port;

  #container: HTMLElement;

  #receivedAppInitPing = false;

  #livenessCheckTimeoutId?: NodeJS.Timeout;

  #livenessPromise!: Promise<void>;

  #onLivenessCheckCompleted?: () => void;

  #initializationCheckTimeoutId?: NodeJS.Timeout;

  #initializationPromise!: Promise<void>;

  #onInitializationCheckCompleted?: () => void;

  #initializationCompleted = false;

  #startUiSyncTimeoutId?: NodeJS.Timeout;

  #stateSyncPromise!: Promise<void>;

  #onStartUiSyncCompleted?: () => void;

  #startUiSyncCompleted = false;

  // Guards against starting new phases after uninstall(). When uninstall()
  // resolves pending promises to prevent memory leaks, those resolutions can
  // trigger the next phase (e.g., liveness -> initialization). This flag
  // ensures those transitions are suppressed once the handler is uninstalled.
  #uninstalled = false;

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
    this.#startUiSyncCompleted = true;
    if (this.#onStartUiSyncCompleted) {
      this.#onStartUiSyncCompleted();
    }
  }

  /**
   * Phase 1: Verify that the background connection is operational.
   * Waits for the ALIVE message from the background.
   */
  async #startLivenessCheck() {
    const livenessCheckTimeoutPromise = new Promise<void>(
      (_resolve, reject) => {
        this.#livenessCheckTimeoutId = setTimeout(
          () => reject(new Error('Background connection unresponsive')),
          BACKGROUND_CONNECTION_TIMEOUT,
        );
      },
    );

    let livenessError: Error | null = null;
    try {
      await Promise.race([this.#livenessPromise, livenessCheckTimeoutPromise]);
    } catch (error) {
      livenessError = error as Error;
    }

    clearTimeout(this.#livenessCheckTimeoutId);
    this.#livenessCheckTimeoutId = undefined;
    if (livenessError !== null) {
      if (this.#criticalErrorAlreadyDisplayed) {
        return;
      }
      this.#criticalErrorAlreadyDisplayed = true;
      // add sentryTags to the error for better debugging in Sentry.
      this.#attachAppInitPingSentryTag(livenessError as ErrorLike);

      await displayCriticalErrorMessage(
        this.#container,
        CriticalErrorTranslationKey.TroubleStarting,
        livenessError as ErrorLike,
        {
          port: this.#port,
          criticalErrorType: CriticalErrorType.BackgroundConnectionTimeout,
        },
      );
    } else if (!this.#uninstalled) {
      if (!this.#initializationCompleted) {
        await this.#startInitializationCheck();
      } else if (!this.#startUiSyncCompleted) {
        await this.#startStateSyncCheck();
      }
    }
  }

  /**
   * Phase 2: Verify that background controller initialization completes.
   * Waits for the BACKGROUND_INITIALIZED message from the background.
   */
  async #startInitializationCheck() {
    const initializationTimeoutPromise = new Promise<void>(
      (_resolve, reject) => {
        this.#initializationCheckTimeoutId = setTimeout(
          () => reject(new Error('Background initialization timeout')),
          BACKGROUND_INITIALIZATION_TIMEOUT,
        );
      },
    );

    let initError: Error | null = null;
    try {
      await Promise.race([
        this.#initializationPromise,
        initializationTimeoutPromise,
      ]);
    } catch (error) {
      initError = error as Error;
    }

    clearTimeout(this.#initializationCheckTimeoutId);
    this.#initializationCheckTimeoutId = undefined;
    if (initError !== null) {
      if (this.#criticalErrorAlreadyDisplayed) {
        return;
      }
      this.#criticalErrorAlreadyDisplayed = true;
      // add sentryTags to the error for better debugging in Sentry.
      this.#attachAppInitPingSentryTag(initError as ErrorLike);

      await displayCriticalErrorMessage(
        this.#container,
        CriticalErrorTranslationKey.TroubleStarting,
        initError as ErrorLike,
        {
          port: this.#port,
          criticalErrorType: CriticalErrorType.BackgroundInitTimeout,
        },
      );
    } else if (!this.#uninstalled && !this.#startUiSyncCompleted) {
      await this.#startStateSyncCheck();
    }
  }

  /**
   * Phase 3: Verify that the background sends its state to the UI.
   * Waits for the START_UI_SYNC message from the background.
   */
  async #startStateSyncCheck() {
    const stateSyncTimeoutPromise = new Promise<void>((_resolve, reject) => {
      this.#startUiSyncTimeoutId = setTimeout(
        () => reject(new Error('Background state sync timeout')),
        STATE_SYNC_TIMEOUT,
      );
    });

    let stateSyncError: Error | null = null;
    try {
      await Promise.race([this.#stateSyncPromise, stateSyncTimeoutPromise]);
    } catch (error) {
      stateSyncError = error as Error;
    }

    clearTimeout(this.#startUiSyncTimeoutId);
    this.#startUiSyncTimeoutId = undefined;
    if (stateSyncError !== null) {
      if (this.#criticalErrorAlreadyDisplayed) {
        return;
      }
      this.#criticalErrorAlreadyDisplayed = true;
      // add sentryTags to the error for better debugging in Sentry.
      this.#attachAppInitPingSentryTag(stateSyncError as ErrorLike);

      await displayCriticalErrorMessage(
        this.#container,
        CriticalErrorTranslationKey.TroubleStarting,
        stateSyncError as ErrorLike,
        {
          port: this.#port,
          criticalErrorType: CriticalErrorType.BackgroundStateSyncTimeout,
        },
      );
    }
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
    } else if (method === BACKGROUND_LIVENESS_METHOD) {
      if (this.#onLivenessCheckCompleted) {
        this.#onLivenessCheckCompleted();
      } else if (!this.#criticalErrorAlreadyDisplayed) {
        // Unreachable in normal flow (ALIVE received but liveness check not initialized).
        this.#criticalErrorAlreadyDisplayed = true;
        await displayCriticalErrorMessage(
          this.#container,
          CriticalErrorTranslationKey.TroubleStarting,
          new Error('Unreachable error, liveness check not initialized'),
          {
            port: this.#port,
            criticalErrorType: CriticalErrorType.UnreachableLivenessCheck,
          },
        );
      }
    } else if (method === BACKGROUND_INITIALIZED_METHOD) {
      this.#initializationCompleted = true;
      if (this.#onInitializationCheckCompleted) {
        this.#onInitializationCheckCompleted();
      } else if (!this.#criticalErrorAlreadyDisplayed) {
        // Unreachable in normal flow (BACKGROUND_INITIALIZED received but init check not initialized).
        this.#criticalErrorAlreadyDisplayed = true;
        await displayCriticalErrorMessage(
          this.#container,
          CriticalErrorTranslationKey.TroubleStarting,
          new Error('Unreachable error, initialization check not initialized'),
          {
            port: this.#port,
            criticalErrorType: CriticalErrorType.UnreachableInitializationCheck,
          },
        );
      }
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
      if (!this.#criticalErrorAlreadyDisplayed) {
        this.#criticalErrorAlreadyDisplayed = true;
        await displayCriticalErrorMessage(
          this.#container,
          CriticalErrorTranslationKey.TroubleStarting,
          error,
          {
            currentLocale,
            theme,
            port: this.#port,
            criticalErrorType,
            repairActionFromBackground: repairAction,
            analyticsConsentFromBackground: analyticsConsent,
            backgroundCaptureAttempted: true,
          },
        );
      }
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
      if (!this.#criticalErrorAlreadyDisplayed) {
        this.#criticalErrorAlreadyDisplayed = true;
        await displayCriticalErrorMessage(
          this.#container,
          CriticalErrorTranslationKey.TroubleStarting,
          error as ErrorLike,
          {
            currentLocale,
            theme,
            port: this.#port,
            criticalErrorType: CriticalErrorType.GeneralStartupError,
            backgroundCaptureAttempted: true,
          },
        );
      }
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
    // The port may lack `onMessage` in browsers where the native `browser`
    // namespace is present, making webextension-polyfill a no-op. Guard so a
    // missing listener sink doesn't crash UI startup (see #45337).
    this.#port.onMessage?.addListener(this.#handler);

    // Pre-register all phase completion callbacks so messages can arrive before we enter
    // the corresponding phase (avoids race where BACKGROUND_INITIALIZED or START_UI_SYNC
    // arrives before we've set the callback).
    const { promise: livenessPromise, resolve: onLivenessCheckCompleted } =
      createDeferredPromise<void>();
    const {
      promise: initializationPromise,
      resolve: onInitializationCheckCompleted,
    } = createDeferredPromise<void>();
    const { promise: stateSyncPromise, resolve: onStateSyncCompleted } =
      createDeferredPromise<void>();

    this.#livenessPromise = livenessPromise;
    this.#initializationPromise = initializationPromise;
    this.#stateSyncPromise = stateSyncPromise;
    this.#onLivenessCheckCompleted = onLivenessCheckCompleted;
    this.#onInitializationCheckCompleted = onInitializationCheckCompleted;
    this.#onStartUiSyncCompleted = onStateSyncCompleted;

    // Called without `await` intentionally to ensure listeners for other messages are added as
    // quickly as possible.
    this.#startLivenessCheck();
  }

  /**
   * Uninstall the error listeners from the port, and cancel any ongoing checks.
   */
  uninstall() {
    this.#uninstalled = true;
    this.#port.onMessage?.removeListener(this.#handler);

    clearTimeout(this.#livenessCheckTimeoutId);
    clearTimeout(this.#initializationCheckTimeoutId);
    clearTimeout(this.#startUiSyncTimeoutId);

    // This may be called before the `START_UI_SYNC` message is received
    // If so, we can resolve the promise here. This also ensures it doesn't leak memory.
    if (this.#onStartUiSyncCompleted) {
      this.#onStartUiSyncCompleted();
      this.#onStartUiSyncCompleted = undefined;
    }
    // Resolve just to allow any unresolved Promise to be garbage collected.
    if (this.#onInitializationCheckCompleted) {
      this.#onInitializationCheckCompleted();
      this.#onInitializationCheckCompleted = undefined;
    }
    if (this.#onLivenessCheckCompleted) {
      this.#onLivenessCheckCompleted();
      this.#onLivenessCheckCompleted = undefined;
    }
  }
}

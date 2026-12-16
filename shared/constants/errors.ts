import type { StateCorruptionErrorType } from './critical-error';

export type ErrorLike = {
  message: string;
  name?: string;
  stack?: string;
  cause?: unknown;
  sentryTags?: Record<string, string>;
  /**
   * The type of state corruption, when the failure makes persisted state
   * unusable.
   */
  corruptionType?: StateCorruptionErrorType;
};

// This error is emitted from background.js and meant to be handled in the ui
export const MISSING_VAULT_ERROR =
  'Data error: storage.local does not contain vault data';

export const INACCESSIBLE_DATABASE_ERROR =
  'Data error: storage.local is not accessible';

// This error comes from the browser. Some more details are here https://github.com/MetaMask/metamask-extension/issues/25728
export const CORRUPTION_BLOCK_CHECKSUM_MISMATCH =
  'Corruption: block checksum mismatch';

/**
 * Chrome rejects with this from `PreRunValidation` once the browser has begun
 * shutting down, for `chrome.storage.*`, `chrome.tabs.*`, `chrome.windows.*` and
 * many other extension APIs. It is expected and not actionable: by the time it
 * appears Chrome will shut down (or hang), the flags that cause it are never
 * unset, and it only surfaces once every window, tab, popup and sidepanel has
 * been destroyed.
 */
export const BROWSER_SHUTTING_DOWN_ERROR = 'The browser is shutting down.';

/**
 * Checks whether a thrown value is the browser's shutdown rejection, which
 * means a storage operation failed only because the browser is closing rather
 * than because anything is wrong with the data.
 *
 * @param error - The thrown value to check.
 * @returns True if the error is the browser shutdown rejection.
 */
export function isBrowserShuttingDownError(error: unknown): error is Error {
  return (
    error instanceof Error && error.message === BROWSER_SHUTTING_DOWN_ERROR
  );
}

/**
 * Chrome storage error substring for a device that is out of disk space.
 * Appears in browser storage write/read failure messages.
 */
export const FILE_ERROR_NO_SPACE = 'FILE_ERROR_NO_SPACE';

/**
 * Type of storage write error that occurred.
 * Used to show specific error messages in the storage error toast.
 */
export enum StorageWriteErrorType {
  /** A general storage write error */
  Default = 'default',
  /** Device is out of disk space */
  FileErrorNoSpace = 'file-error-no-space',
}

/**
 * Checks whether a storage error message indicates that the device is out of
 * disk space. Such errors are expected and are not reported to Sentry.
 *
 * @param errorMessage - The error message from the failed operation.
 * @returns Whether the message represents a missing disk space error.
 */
export function isFileErrorNoSpaceError(errorMessage: string): boolean {
  return errorMessage.includes(FILE_ERROR_NO_SPACE);
}

/**
 * Determines the storage write error type from an error message.
 *
 * @param errorMessage - The error message from the failed operation.
 * @returns The appropriate StorageWriteErrorType.
 */
export function getStorageWriteErrorType(
  errorMessage: string,
): StorageWriteErrorType {
  if (isFileErrorNoSpaceError(errorMessage)) {
    return StorageWriteErrorType.FileErrorNoSpace;
  }
  return StorageWriteErrorType.Default;
}

import { detectSIWE } from '@metamask/controller-utils';
import type { SIWEMessage } from '@metamask/controller-utils';
import type { MessageParamsPersonal } from '@metamask/signature-controller';
import { add0x, bytesToHex, remove0x, stringToBytes } from '@metamask/utils';
import type { Hex } from '@metamask/utils';

const HEX_DIGITS_REGEX = /^[0-9A-Fa-f]+$/u;

/**
 * Normalizes `personal_sign` data to a `0x`-prefixed hex string.
 *
 * This mirrors `normalizePersonalMessageData` in
 * `@metamask/signature-controller`, which is what decides the bytes the
 * keyring signs: data made only of hex digits (with or without `0x`) is
 * treated as hex, and anything else is UTF-8 encoded. The function is
 * idempotent, so running the controller normalization on its output yields
 * the same value.
 *
 * @param data - The raw `personal_sign` data sent by the dapp.
 * @returns The hex-encoded message data.
 */
export function normalizePersonalMessageData(data: string): Hex {
  const stripped = remove0x(data);

  if (HEX_DIGITS_REGEX.test(stripped)) {
    return add0x(stripped);
  }

  return bytesToHex(stringToBytes(data));
}

/**
 * Detects a Sign-In With Ethereum (EIP-4361) message in `personal_sign` data.
 *
 * `detectSIWE` only decodes hex data, so a SIWE message sent as plain UTF-8
 * text is not recognised. Normalizing the data first makes plaintext and hex
 * requests produce the same result.
 *
 * @param data - The raw `personal_sign` data sent by the dapp.
 * @returns The SIWE detection result.
 */
export function detectPersonalMessageSIWE(data: string): SIWEMessage {
  return detectSIWE({ data: normalizePersonalMessageData(data) });
}

/**
 * Normalizes the `data` of `personal_sign` message params to hex.
 *
 * Missing, empty or non-string data is returned unchanged so the
 * `SignatureController` validation still rejects it with its usual error.
 *
 * @param messageParams - The `personal_sign` message params.
 * @returns The message params with hex-encoded data.
 */
export function normalizePersonalMessageParams(
  messageParams: MessageParamsPersonal,
): MessageParamsPersonal {
  const { data } = messageParams;

  if (typeof data !== 'string' || data === '') {
    return messageParams;
  }

  return { ...messageParams, data: normalizePersonalMessageData(data) };
}

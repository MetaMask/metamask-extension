// This MFA engine is kept identical to metamask-mobile's
// (app/util/identity/mfa/engine) so both clients behave the same, so it
// follows mobile's convention of interfaces over types.
/* eslint-disable @typescript-eslint/consistent-type-definitions */

// Our SDK's WebAuthn types have the same names as the browser's built-in
// ones; these imports are the ones we want.
/* eslint-disable @typescript-eslint/no-shadow */
import type {
  AuthenticationResponseJSON,
  BeginEnrollmentRequest,
  BeginVerificationRequest,
  CompleteEnrollmentRequest,
  CompleteVerificationRequest,
  EnrolledCredential,
  EnrollmentChallenge,
  GetVerificationTokenRequest,
  MfaCredentialType,
  MfaErrorCode,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
  VerificationChallenge,
  VerificationToken,
} from '@metamask/profile-sync-controller/sdk';
import type { MfaErrorCta, MfaTrackEvent } from './analytics';
/* eslint-enable @typescript-eslint/no-shadow */

export type MfaMethod = MfaCredentialType;

export type MfaPlatform = 'mobile' | 'extension';

/**
 * What the kit knows about one method for the current profile and platform.
 */
export interface MethodStatus {
  method: MfaMethod;
  /** Listed by the server with `status: active`, provider-backed email included. */
  isActive: boolean;
  /** Active, and this platform can run the verification ceremony. */
  canVerify: boolean;
  /** This platform can run the setup ceremony and the server would accept it. */
  canEnroll: boolean;
  /**
   * Identifier of a setup that was started but never confirmed (the email
   * address for `email_otp`).
   */
  pendingIdentifier?: string;
  /** Rows of this type, as returned by the server. */
  credentials: EnrolledCredential[];
}

export type MethodStatuses = Record<MfaMethod, MethodStatus>;

/**
 * The live verification session, as returned by `getVerificationToken()`.
 */
export type SessionSnapshot = Pick<VerificationToken, 'obtainedAt'> & {
  amr: VerificationToken['claims']['amr'];
};

/**
 * - `refresh`: the client's view of the profile was stale; refresh the
 * credentials and re-plan, once per step.
 * - `inline`: the user can fix it on the same step.
 * - `restart`: the server-side challenge is gone; the step needs a new one.
 * - `cooldown`: the server is rate limiting; wait before the next request.
 * - `failure`: the flow ends on the failure screen, or rejects upfront if
 * nothing was shown.
 * - `support`: only support can help; the flow always ends on the failure
 * screen, which offers to contact support.
 * - `transient`: a server or network error; the user can try again.
 */
export type MfaErrorHandling =
  | 'refresh'
  | 'inline'
  | 'restart'
  | 'cooldown'
  | 'failure'
  | 'support'
  | 'transient';

/**
 * Codes the kit itself rejects with, on top of the controller's `MfaErrorCode`.
 */
export type MfaKitErrorCode =
  | 'flow_cancelled'
  | 'flow_in_progress'
  | 'passkey_unsupported'
  | 'passkey_ceremony_cancelled'
  | 'passkey_already_exists'
  | 'invalid_request'
  | 'email_already_enrolled'
  | 'totp_already_enrolled';

/**
 * Every code `verifyOrEnroll` and `enroll` can reject with, as read by
 * `getMfaErrorCode()`.
 */
export type MfaFlowErrorCode = MfaErrorCode | MfaKitErrorCode;

/**
 * The features that use the kit. A new one is added here, and to
 * `entry_point` in segment-schema's `metamask-mfa-base.yaml`.
 */
export type MfaEntryPoint = 'vba' | 'ukyc' | 'settings' | 'qa';

export interface MfaReason {
  /**
   * The feature and what it does, as in `vba.verifyEmail`. Sent to the
   * controller (trace tags); analytics report the feature as `entry_point`.
   */
  operation: `${MfaEntryPoint}.${string}`;
  /** Mobile presentation for full-screen steps. Defaults to a modal. */
  presentation?: 'card' | 'modal';
  /**
   * Already-translated line shown when the flow sets up missing methods,
   * replacing the generic one. UI only.
   */
  enrollDescription?: string;
  /**
   * Already-translated line saying what the verification is for, shown when
   * the user picks how to verify (for example "Verify it's you to send
   * $20.00"). Not shown when confirming before a setup. UI only.
   */
  verifyDescription?: string;
}

/**
 * Each client's implementation of the platform passkey sheet.
 */
export interface PasskeyAdapter {
  create: (
    options: PublicKeyCredentialCreationOptionsJSON,
  ) => Promise<RegistrationResponseJSON>;
  get: (
    options: PublicKeyCredentialRequestOptionsJSON,
  ) => Promise<AuthenticationResponseJSON>;
}

/**
 * Each client's way of calling the AuthenticationController. Every call is
 * asynchronous, because the extension reaches the controller through its
 * background.
 */
export interface MfaControllerAdapter {
  refreshEnrolledCredentials: () => Promise<EnrolledCredential[]>;
  beginCredentialEnrollment: (
    request: BeginEnrollmentRequest,
  ) => Promise<EnrollmentChallenge>;
  completeCredentialEnrollment: (
    request: CompleteEnrollmentRequest,
  ) => Promise<EnrolledCredential[]>;
  beginCredentialVerification: (
    request: BeginVerificationRequest,
  ) => Promise<VerificationChallenge>;
  completeCredentialVerification: (
    request: CompleteVerificationRequest,
  ) => Promise<VerificationToken>;
  getVerificationToken: (
    request?: GetVerificationTokenRequest,
  ) => Promise<VerificationToken | null>;
  clearVerificationSession: () => Promise<void>;
}

export interface VerifyOrEnrollRequest {
  /** Methods that must be active. Missing ones are set up in the flow. */
  methods: MfaMethod[];
  /** Methods, all within `methods`, that may prove it's the user now. */
  verifyWith?: MfaMethod | MfaMethod[];
  /** Tightens how old a reused verification may be. */
  maxSessionAgeMs?: number;
  /**
   * Never sets anything up, for a wallet that cannot enroll, such as one that
   * is still locked. `methods` are then the ones that may prove it's the user,
   * and `verifyWith` is required: the flow verifies with the active ones this
   * platform runs, or rejects with `credential_not_enrolled` when none is.
   */
  verifyOnly?: boolean;
}

export type VerifyOrEnrollOptions = VerifyOrEnrollRequest & {
  reason: MfaReason;
};

export interface EnrollOptions {
  method: MfaMethod;
  reason: MfaReason;
}

export type PlanStep =
  | { kind: 'intro'; methods: MfaMethod[]; missing: MfaMethod[] }
  | { kind: 'confirm'; options: MfaMethod[] }
  | { kind: 'setup'; method: MfaMethod; prefillEmail?: string }
  | { kind: 'verify'; options: MfaMethod[] };

export type Plan =
  | { ok: true; steps: PlanStep[] }
  | { ok: false; code: MfaFlowErrorCode };

export interface PlanContext {
  platform: MfaPlatform;
  credentials: EnrolledCredential[];
  /** From `getVerificationToken()` with no age limit, or `null`. */
  session: SessionSnapshot | null;
  flowStartedAt: number;
  now: number;
  /** The intro was already shown in this flow. */
  introShown: boolean;
}

export type MfaFlowRequest =
  | ({ kind: 'verifyOrEnroll' } & VerifyOrEnrollRequest)
  | { kind: 'enroll'; method: MfaMethod };

export type MfaPurpose = 'setup' | 'confirm' | 'verify';

export type MfaFlowStep =
  | { name: 'idle' }
  | {
      name: 'intro';
      /** Every method the feature asked for; those not `missing` are set up. */
      methods: MfaMethod[];
      missing: MfaMethod[];
      /** The email set up for codes, if any. */
      email?: string;
    }
  | {
      name: 'picker';
      purpose: Exclude<MfaPurpose, 'setup'>;
      options: MfaMethod[];
    }
  | { name: 'emailEntry'; prefillEmail?: string }
  | {
      name: 'totpSetup';
      /** Base32 secret, for typing into the authenticator app. */
      secret: string;
      /** PNG data URL of the QR code, for setting up another device. */
      qrCode: string;
      /** `otpauth://` link that opens an authenticator app on this device. */
      setupUri: string;
      /**
       * The previous setup expired and this one has a new secret: an account
       * already added to the app from the old one no longer works.
       */
      isRestart: boolean;
    }
  | {
      name: 'otp';
      purpose: MfaPurpose;
      /** Where the code comes from: an email, or the authenticator app. */
      method: 'email_otp' | 'totp';
      email?: string;
      codeSent: boolean;
    }
  | { name: 'passkey'; purpose: MfaPurpose }
  | { name: 'failure'; code: MfaFlowErrorCode; canRetry: boolean };

export interface MfaFlowState {
  step: MfaFlowStep;
  busy: boolean;
  /** Code of an error to show on the current screen. */
  error?: MfaFlowErrorCode;
  /** A new email code was sent after the user asked for one. */
  codeResent?: boolean;
  /** When the next code may be requested. */
  resendAvailableAt?: number;
  /** Setup progress: the method being set up, out of all set up in the flow. */
  progress: { current: number; total: number };
  /**
   * A screen of this flow is behind the current one, so `back` returns to it:
   * a setup code's setup, or the picker a verification code was chosen from.
   * Otherwise, or when absent as in a state built outside the engine,
   * leaving the screen cancels the flow.
   */
  canGoBack?: boolean;
}

export type MfaFlowAction =
  | { type: 'continue' }
  | { type: 'choose'; method: MfaMethod }
  | { type: 'submitEmail'; email: string }
  | { type: 'submitCode'; code: string }
  | { type: 'resend' }
  | { type: 'retry' }
  | { type: 'errorCtaClicked'; cta: MfaErrorCta }
  | { type: 'dismiss' }
  | { type: 'cancel' }
  | { type: 'back' };

export interface MfaFlowResult {
  credentials: EnrolledCredential[];
  token?: VerificationToken;
}

export interface MfaFlowOptions {
  request: MfaFlowRequest;
  reason: MfaReason;
  platform: MfaPlatform;
  controller: MfaControllerAdapter;
  passkey?: PasskeyAdapter;
  now?: () => number;
  /**
   * Called when the flow fails because of a bug on our side (see `isReportable`),
   * for error reporting. The context never holds an email address.
   */
  reportError?: (error: unknown, context: MfaErrorContext) => void;
  /**
   * Sends the kit's analytics events. Never receives an email address, a
   * code or a secret.
   */
  trackEvent?: MfaTrackEvent;
  /**
   * Whether the flow runs while the wallet is locked, as social login
   * recovery does. Any other flow ends when the wallet locks.
   */
  whileLocked?: boolean;
}

export interface MfaErrorContext {
  code: MfaFlowErrorCode;
  operation: string;
  step: MfaFlowStep['name'];
}

export interface MfaFlow {
  readonly reason: MfaReason;
  readonly whileLocked: boolean;
  readonly result: Promise<MfaFlowResult>;
  start: () => Promise<void>;
  getState: () => MfaFlowState;
  subscribe: (listener: () => void) => () => void;
  dispatch: (action: MfaFlowAction) => void;
}

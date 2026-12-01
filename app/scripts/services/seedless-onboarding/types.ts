import type { Messenger } from '@metamask/messenger';
import type {
  KeyringControllerChangePasswordAction,
  KeyringControllerGetStateAction,
  KeyringControllerVerifyPasswordAction,
} from '@metamask/keyring-controller';
import type { PasskeyControllerChangePasswordWithPasskeyVerificationAction } from '@metamask/passkey-controller';
import type {
  SeedlessOnboardingControllerChangePasswordAction,
  SeedlessOnboardingControllerCompletePasswordChangeAction,
  SeedlessOnboardingControllerIdentifyIncompleteMetadataBackupAction,
  SeedlessOnboardingControllerLoadKeyringEncryptionKeyAction,
  SeedlessOnboardingControllerMarkPasswordChangeKeySyncPendingAction,
  SeedlessOnboardingControllerReconcilePasswordAction,
  SeedlessOnboardingControllerResolvePasswordSyncStateAction,
  SeedlessOnboardingControllerRevokePendingRefreshTokensAction,
  SeedlessOnboardingControllerSetLockedAction,
} from '@metamask/seedless-onboarding-controller';
import type { OnboardingControllerGetIsSocialLoginFlowAction } from '../../controllers/onboarding-method-action-types';
import type { OnboardingControllerGetStateAction } from '../../controllers/onboarding';
import type {
  SentryTracingServiceBufferedEndTraceAction,
  SentryTracingServiceBufferedTraceAction,
} from '../sentry/sentry-tracing-service-method-action-types';
import type {
  LegacyBackgroundApiServiceSetLockedAction,
  LegacyBackgroundApiServiceSubmitPasswordOrEncryptionKeyAction,
  LegacyBackgroundApiServiceSyncKeyringEncryptionKeyAction,
} from '../legacy-background-api-service-method-action-types';
import type { SeedlessOnboardingServiceMethodActions } from './seedless-onboarding-service-method-action-types';
import type { SERVICE_NAME } from './constants';

export type ServiceName = typeof SERVICE_NAME;

/**
 * Actions that this service is allowed to call.
 */
export type AllowedActions =
  | KeyringControllerChangePasswordAction
  | KeyringControllerGetStateAction
  | KeyringControllerVerifyPasswordAction
  | LegacyBackgroundApiServiceSetLockedAction
  | LegacyBackgroundApiServiceSubmitPasswordOrEncryptionKeyAction
  | LegacyBackgroundApiServiceSyncKeyringEncryptionKeyAction
  | OnboardingControllerGetIsSocialLoginFlowAction
  | OnboardingControllerGetStateAction
  | PasskeyControllerChangePasswordWithPasskeyVerificationAction
  | SentryTracingServiceBufferedEndTraceAction
  | SentryTracingServiceBufferedTraceAction
  | SeedlessOnboardingControllerChangePasswordAction
  | SeedlessOnboardingControllerCompletePasswordChangeAction
  | SeedlessOnboardingControllerIdentifyIncompleteMetadataBackupAction
  | SeedlessOnboardingControllerLoadKeyringEncryptionKeyAction
  | SeedlessOnboardingControllerMarkPasswordChangeKeySyncPendingAction
  | SeedlessOnboardingControllerReconcilePasswordAction
  | SeedlessOnboardingControllerResolvePasswordSyncStateAction
  | SeedlessOnboardingControllerRevokePendingRefreshTokensAction
  | SeedlessOnboardingControllerSetLockedAction;

/**
 * Events that this service is allowed to subscribe to.
 */
export type AllowedEvents = never;

/**
 * The messenger for the {@link SeedlessOnboardingService}.
 */
export type SeedlessOnboardingServiceMessenger = Messenger<
  ServiceName,
  SeedlessOnboardingServiceMethodActions | AllowedActions,
  AllowedEvents
>;

/**
 * Options for the {@link SeedlessOnboardingService}.
 */
export type SeedlessOnboardingServiceOptions = {
  /**
   * The messenger used to communicate with other controllers and services.
   */
  messenger: SeedlessOnboardingServiceMessenger;
};

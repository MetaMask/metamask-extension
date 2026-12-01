import type { Messenger } from '@metamask/messenger';
import type {
  KeyringControllerChangePasswordAction,
  KeyringControllerExportEncryptionKeyAction,
  KeyringControllerGetStateAction,
  KeyringControllerVerifyPasswordAction,
} from '@metamask/keyring-controller';
import type { PasskeyControllerChangePasswordWithPasskeyVerificationAction } from '@metamask/passkey-controller';
import type {
  SeedlessOnboardingControllerAddNewSecretDataAction,
  SeedlessOnboardingControllerChangePasswordAction,
  SeedlessOnboardingControllerClearStateAction,
  SeedlessOnboardingControllerCompletePasswordChangeAction,
  SeedlessOnboardingControllerCreateToprfKeyAndBackupSeedPhraseAction,
  SeedlessOnboardingControllerFetchAllSecretDataAction,
  SeedlessOnboardingControllerGetSecretDataBackupStateAction,
  SeedlessOnboardingControllerGetStateAction,
  SeedlessOnboardingControllerIdentifyIncompleteMetadataBackupAction,
  SeedlessOnboardingControllerLoadKeyringEncryptionKeyAction,
  SeedlessOnboardingControllerMarkPasswordChangeKeySyncPendingAction,
  SeedlessOnboardingControllerReconcilePasswordAction,
  SeedlessOnboardingControllerResolvePasswordSyncStateAction,
  SeedlessOnboardingControllerRestoreVaultWithPasswordAction,
  SeedlessOnboardingControllerRevokePendingRefreshTokensAction,
  SeedlessOnboardingControllerRunMigrationsAction,
  SeedlessOnboardingControllerSetLockedAction,
  SeedlessOnboardingControllerStoreKeyringEncryptionKeyAction,
  SeedlessOnboardingControllerSubmitPasswordAction,
  SeedlessOnboardingControllerUpdateBackupMetadataStateAction,
} from '@metamask/seedless-onboarding-controller';
import type { OnboardingControllerGetIsSocialLoginFlowAction } from '../../controllers/onboarding-method-action-types';
import type { OnboardingControllerGetStateAction } from '../../controllers/onboarding';
import type {
  SentryTracingServiceBufferedEndTraceAction,
  SentryTracingServiceBufferedTraceAction,
} from '../sentry/sentry-tracing-service-method-action-types';
import type {
  LegacyBackgroundApiServiceCreateNewVaultAndRestoreAction,
  LegacyBackgroundApiServiceImportAccountWithStrategyAction,
  LegacyBackgroundApiServiceImportMnemonicToVaultAction,
  LegacyBackgroundApiServiceSetLockedAction,
  LegacyBackgroundApiServiceSubmitPasswordOrEncryptionKeyAction,
} from '../legacy-background-api-service-method-action-types';
import type { SeedlessOnboardingServiceMethodActions } from './seedless-onboarding-service-method-action-types';
import type { SERVICE_NAME } from './constants';

export type ServiceName = typeof SERVICE_NAME;

/**
 * Actions that this service is allowed to call.
 */
export type AllowedActions =
  | KeyringControllerChangePasswordAction
  | KeyringControllerExportEncryptionKeyAction
  | KeyringControllerGetStateAction
  | KeyringControllerVerifyPasswordAction
  | LegacyBackgroundApiServiceCreateNewVaultAndRestoreAction
  | LegacyBackgroundApiServiceImportAccountWithStrategyAction
  | LegacyBackgroundApiServiceImportMnemonicToVaultAction
  | LegacyBackgroundApiServiceSetLockedAction
  | LegacyBackgroundApiServiceSubmitPasswordOrEncryptionKeyAction
  | OnboardingControllerGetIsSocialLoginFlowAction
  | OnboardingControllerGetStateAction
  | PasskeyControllerChangePasswordWithPasskeyVerificationAction
  | SentryTracingServiceBufferedEndTraceAction
  | SentryTracingServiceBufferedTraceAction
  | SeedlessOnboardingControllerAddNewSecretDataAction
  | SeedlessOnboardingControllerChangePasswordAction
  | SeedlessOnboardingControllerClearStateAction
  | SeedlessOnboardingControllerCompletePasswordChangeAction
  | SeedlessOnboardingControllerCreateToprfKeyAndBackupSeedPhraseAction
  | SeedlessOnboardingControllerFetchAllSecretDataAction
  | SeedlessOnboardingControllerGetSecretDataBackupStateAction
  | SeedlessOnboardingControllerGetStateAction
  | SeedlessOnboardingControllerIdentifyIncompleteMetadataBackupAction
  | SeedlessOnboardingControllerLoadKeyringEncryptionKeyAction
  | SeedlessOnboardingControllerMarkPasswordChangeKeySyncPendingAction
  | SeedlessOnboardingControllerReconcilePasswordAction
  | SeedlessOnboardingControllerResolvePasswordSyncStateAction
  | SeedlessOnboardingControllerRestoreVaultWithPasswordAction
  | SeedlessOnboardingControllerRevokePendingRefreshTokensAction
  | SeedlessOnboardingControllerRunMigrationsAction
  | SeedlessOnboardingControllerSetLockedAction
  | SeedlessOnboardingControllerStoreKeyringEncryptionKeyAction
  | SeedlessOnboardingControllerSubmitPasswordAction
  | SeedlessOnboardingControllerUpdateBackupMetadataStateAction;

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

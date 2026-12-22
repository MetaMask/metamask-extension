import { addHexPrefix, isHexString } from 'ethereumjs-util';
import { createSelector } from 'reselect';
import { mergeGasFeeEstimates } from '@metamask/transaction-controller';
import { AlertTypes } from '../../../shared/constants/alerts';
import {
  GasEstimateTypes,
  NetworkCongestionThresholds,
} from '../../../shared/constants/gas';
import {
  getTokensControllerAllTokens,
  getCurrencyRateControllerCurrencyRates,
  getCurrencyRateControllerCurrentCurrency,
  getTokenBalancesControllerTokenBalances,
} from '../../../shared/lib/selectors/assets-migration';
import { KeyringType } from '../../../shared/constants/keyring';
import { DEFAULT_AUTO_LOCK_TIME_LIMIT } from '../../../shared/constants/preferences';
import { decGWEIToHexWEI } from '../../../shared/lib/conversion.utils';
import {
  accountsWithSendEtherInfoSelector,
  checkNetworkAndAccountSupports1559,
  getAddressBook,
} from '../../selectors/selectors';
import { getProviderConfig } from '../../../shared/lib/selectors/networks';
import { getSelectedInternalAccount } from '../../../shared/lib/selectors/accounts';
import * as actionConstants from '../../store/actionConstants';
import { updateTransactionGasFees } from '../../store/actions/update-transaction-gas-fees';
import { setCustomGasLimit, setCustomGasPrice } from '../gas/gas.duck';
import { FirstTimeFlowType } from '../../../shared/constants/onboarding';
import { EMPTY_ARRAY } from '../../selectors/shared';
import { getIsUnlocked } from './base-selectors';

const initialState = {
  isInitialized: false,
  isUnlocked: false,
  internalAccounts: { accounts: {}, selectedAccount: '' },
  transactions: [],
  networkConfigurations: {},
  addressBook: [],
  featureFlags: {},
  currentLocale: '',
  preferences: {
    autoLockTimeLimit: DEFAULT_AUTO_LOCK_TIME_LIMIT,
    showExtensionInFullSizeView: false,
    showFiatInTestnets: false,
    showTestNetworks: false,
    smartTransactionsOptInStatus: true,
    featureNotificationsEnabled: false,
    privacyMode: false,
    showMultiRpcModal: false,
  },
  firstTimeFlowType: null,
  completedOnboarding: false,
  hasSeenOnboardingCompletionPage: false,
  knownMethodData: {},
  use4ByteResolution: true,
  analyticsId: null,
  optedIn: false,
  consentDecisionMade: false,
  optedInToMarketing: false,
  marketingConsentDecisionMade: false,
  currencyRates: {
    ETH: {
      conversionRate: null,
    },
  },
  throttledOrigins: {},
  isSeedlessOnboardingUserAuthenticated: false,
};

/**
 * Temporary types for this slice so that inferrence of MetaMask state tree can
 * occur
 *
 * @param {typeof initialState} state - State
 * @param {any} action
 * @returns {typeof initialState}
 */
export default function reduceMetamask(state = initialState, action) {
  // I don't think we should be spreading initialState into this. Once the
  // state tree has begun by way of the first reduce call the initialState is
  // set. The only time it should be used again is if we reset the state with a
  // deliberate action. However, our tests are *relying upon the initialState
  // tree above to be spread into the reducer as a way of hydrating the state
  // for this slice*. I attempted to remove this and it caused nearly 40 test
  // failures. We are going to refactor this slice anyways, possibly removing
  // it so we will fix this issue when that time comes.
  const metamaskState = { ...initialState, ...state };
  switch (action.type) {
    case actionConstants.UPDATE_METAMASK_STATE:
      return { ...metamaskState, ...action.value };

    case actionConstants.LOCK_METAMASK:
      return {
        ...metamaskState,
        isUnlocked: false,
      };

    case actionConstants.SET_ACCOUNT_LABEL: {
      const { account } = action.value;
      const name = action.value.label;
      const accountToUpdate = Object.values(
        metamaskState.internalAccounts.accounts,
      ).find((internalAccount) => {
        return internalAccount.address.toLowerCase() === account.toLowerCase();
      });

      const internalAccounts = {
        ...metamaskState.internalAccounts,
        accounts: {
          ...metamaskState.internalAccounts.accounts,
          [accountToUpdate.id]: {
            ...accountToUpdate,
            metadata: {
              ...accountToUpdate.metadata,
              name,
            },
          },
        },
      };
      return Object.assign(metamaskState, { internalAccounts });
    }

    case actionConstants.UPDATE_TRANSACTION_PARAMS: {
      const { id: txId, value } = action;
      let { transactions } = metamaskState;
      transactions = transactions.map((tx) => {
        if (tx.id === txId) {
          const newTx = { ...tx };
          newTx.txParams = value;
          return newTx;
        }
        return tx;
      });

      return {
        ...metamaskState,
        transactions,
      };
    }

    case actionConstants.SET_PARTICIPATE_IN_METAMETRICS:
      return {
        ...metamaskState,
        consentDecisionMade: action.value !== null,
        optedIn: action.value === true,
      };

    case actionConstants.SET_DATA_COLLECTION_FOR_MARKETING:
      return {
        ...metamaskState,
        optedInToMarketing: action.value === true,
        marketingConsentDecisionMade: true,
      };

    case actionConstants.COMPLETE_ONBOARDING: {
      return {
        ...metamaskState,
        completedOnboarding: true,
      };
    }

    case actionConstants.COMPLETE_ONBOARDING_WITH_SIDEPANEL: {
      return {
        ...metamaskState,
        completedOnboarding: true,
        openedWithSidepanel: true,
      };
    }

    case actionConstants.SET_HAS_SEEN_ONBOARDING_COMPLETION_PAGE: {
      return {
        ...metamaskState,
        hasSeenOnboardingCompletionPage: true,
      };
    }

    case actionConstants.RESET_ONBOARDING: {
      return {
        ...metamaskState,
        isInitialized: false,
        completedOnboarding: false,
        hasSeenOnboardingCompletionPage: false,
        firstTimeFlowType: null,
        isUnlocked: false,
        onboardingTabs: {},
        seedPhraseBackedUp: null,
        srpBackupStatus: {},
        // reset analytics opt-in status
        analyticsId: null,
        optedIn: false,
        consentDecisionMade: false,
        optedInToMarketing: false,
        marketingConsentDecisionMade: false,
      };
    }

    case actionConstants.SET_FIRST_TIME_FLOW_TYPE: {
      return {
        ...metamaskState,
        firstTimeFlowType: action.value,
      };
    }

    case actionConstants.RESET_SOCIAL_LOGIN_ONBOARDING: {
      return {
        ...metamaskState,
        userId: undefined,
        accessToken: undefined,
        refreshToken: undefined,
        socialLoginEmail: undefined,
        authConnection: undefined,
        nodeAuthTokens: undefined,
        passwordOutdatedCache: undefined,
        isSeedlessOnboardingUserAuthenticated: false,
      };
    }

    default:
      return metamaskState;
  }
}

const toHexWei = (value, expectHexWei) => {
  return addHexPrefix(expectHexWei ? value : decGWEIToHexWEI(value));
};

// Action Creators
export function updateGasFees({
  gasPrice,
  gasLimit,
  maxPriorityFeePerGas,
  maxFeePerGas,
  transaction,
  expectHexWei = false,
}) {
  return async (dispatch) => {
    const txParamsCopy = { ...transaction.txParams, gas: gasLimit };
    if (gasPrice) {
      dispatch(
        setCustomGasPrice(toHexWei(txParamsCopy.gasPrice, expectHexWei)),
      );
      txParamsCopy.gasPrice = toHexWei(gasPrice, expectHexWei);
    } else if (maxFeePerGas && maxPriorityFeePerGas) {
      txParamsCopy.maxFeePerGas = toHexWei(maxFeePerGas, expectHexWei);
      txParamsCopy.maxPriorityFeePerGas = addHexPrefix(
        decGWEIToHexWEI(maxPriorityFeePerGas),
      );
    }
    const updatedTx = {
      ...transaction,
      txParams: txParamsCopy,
    };

    const customGasLimit = isHexString(addHexPrefix(gasLimit))
      ? addHexPrefix(gasLimit)
      : addHexPrefix(gasLimit.toString(16));
    dispatch(setCustomGasLimit(customGasLimit));
    await dispatch(updateTransactionGasFees(updatedTx.id, updatedTx));
  };
}

// Selectors

export const getAlertEnabledness = (state) => state.metamask.alertEnabledness;

export const getUnconnectedAccountAlertEnabledness = (state) =>
  getAlertEnabledness(state)[AlertTypes.unconnectedAccount];

export const getWeb3ShimUsageAlertEnabledness = (state) =>
  getAlertEnabledness(state)[AlertTypes.web3ShimUsage];

export const getUnconnectedAccountAlertShown = (state) =>
  state.metamask.unconnectedAccountAlertShownOrigins;

export const getTokens = (state) => {
  const allTokens = getTokensControllerAllTokens(state);
  const { address: selectedAddress } = getSelectedInternalAccount(state);
  const { chainId } = getProviderConfig(state);
  return allTokens?.[chainId]?.[selectedAddress] || [];
};

export const getTokensByChainId = (state, chainId) => {
  const allTokens = getTokensControllerAllTokens(state);
  const { address: selectedAddress } = getSelectedInternalAccount(state);
  return allTokens?.[chainId]?.[selectedAddress] || [];
};

export function getNftsDropdownState(state) {
  return state.metamask.nftsDropdownState;
}

export const getNfts = (state) => {
  const {
    metamask: { allNfts },
  } = state;
  const { address: selectedAddress } = getSelectedInternalAccount(state);

  const { chainId } = getProviderConfig(state);

  return allNfts?.[selectedAddress]?.[chainId] ?? EMPTY_ARRAY;
};

export const getAllNfts = (state) => {
  const {
    metamask: { allNfts },
  } = state;
  const { address: selectedAddress } = getSelectedInternalAccount(state);

  return allNfts?.[selectedAddress] ?? EMPTY_ARRAY;
};

export const getNFTsByChainId = (state, chainId) => {
  const {
    metamask: { allNfts },
  } = state;
  const { address: selectedAddress } = getSelectedInternalAccount(state);

  return allNfts?.[selectedAddress]?.[chainId] ?? EMPTY_ARRAY;
};

export const getNftContracts = (state) => {
  const {
    metamask: { allNftContracts },
  } = state;
  const { address: selectedAddress } = getSelectedInternalAccount(state);
  const { chainId } = getProviderConfig(state);
  return allNftContracts?.[selectedAddress]?.[chainId] ?? EMPTY_ARRAY;
};

export function getNativeCurrency(state) {
  return getProviderConfig(state).ticker;
}

export function getConversionRateByTicker(state, ticker) {
  return getCurrencyRateControllerCurrencyRates(state)[ticker]?.conversionRate;
}

export { getCurrencyRateControllerCurrencyRates as getCurrencyRates };

export function getSendHexDataFeatureFlagState(state) {
  return state.metamask.featureFlags.sendHexData;
}

export function getSendToAccounts(state) {
  const fromAccounts = accountsWithSendEtherInfoSelector(state);
  const addressBookAccounts = getAddressBook(state);
  return [...fromAccounts, ...addressBookAccounts];
}

function getGasFeeControllerEstimateType(state) {
  return state.metamask.gasEstimateType;
}

function getGasFeeControllerEstimateTypeByChainId(state, chainId) {
  return state.metamask.gasFeeEstimatesByChainId?.[chainId]?.gasEstimateType;
}

function getGasFeeControllerEstimates(state) {
  return state.metamask.gasFeeEstimates;
}

function getGasFeeControllerEstimatesByChainId(state, chainId) {
  return state.metamask.gasFeeEstimatesByChainId?.[chainId]?.gasFeeEstimates;
}

function getTransactionGasFeeEstimates(state) {
  const transactionMetadata = state.confirmTransaction?.txData;
  return transactionMetadata?.gasFeeEstimates;
}

function getTransactionGasFeeEstimatesByChainId(state, chainId) {
  const transactionMetadata = state.confirmTransaction?.txData;
  const transactionChainId = transactionMetadata?.chainId;

  if (transactionChainId !== chainId) {
    return undefined;
  }

  return transactionMetadata?.gasFeeEstimates;
}

const getTransactionGasFeeEstimateType = createSelector(
  getTransactionGasFeeEstimates,
  (transactionGasFeeEstimates) => transactionGasFeeEstimates?.type,
);

const getTransactionGasFeeEstimateTypeByChainId = createSelector(
  getTransactionGasFeeEstimatesByChainId,
  (transactionGasFeeEstimates) => transactionGasFeeEstimates?.type,
);

export const getGasEstimateType = createSelector(
  getGasFeeControllerEstimateType,
  getTransactionGasFeeEstimateType,
  (gasFeeControllerEstimateType, transactionGasFeeEstimateType) => {
    return transactionGasFeeEstimateType ?? gasFeeControllerEstimateType;
  },
);

export const getGasEstimateTypeByChainId = createSelector(
  getGasFeeControllerEstimateTypeByChainId,
  getTransactionGasFeeEstimateTypeByChainId,
  (gasFeeControllerEstimateType, transactionGasFeeEstimateType) => {
    return transactionGasFeeEstimateType ?? gasFeeControllerEstimateType;
  },
);

/**
 * Returns the balances of imported and detected tokens across all accounts and chains.
 *
 * @param {*} state
 * @returns { import('@metamask/assets-controllers').TokenBalancesControllerState['tokenBalances']}
 */
export { getTokenBalancesControllerTokenBalances as getTokenBalances };

export const getGasFeeEstimatesByChainId = createSelector(
  getGasFeeControllerEstimatesByChainId,
  getTransactionGasFeeEstimatesByChainId,
  (gasFeeControllerEstimates, transactionGasFeeEstimates) => {
    if (transactionGasFeeEstimates) {
      return mergeGasFeeEstimates({
        gasFeeControllerEstimates,
        transactionGasFeeEstimates,
      });
    }

    return gasFeeControllerEstimates;
  },
);

export const getGasFeeEstimates = createSelector(
  getGasFeeControllerEstimates,
  getTransactionGasFeeEstimates,
  (gasFeeControllerEstimates, transactionGasFeeEstimates) => {
    if (transactionGasFeeEstimates) {
      return mergeGasFeeEstimates({
        gasFeeControllerEstimates,
        transactionGasFeeEstimates,
      });
    }

    return gasFeeControllerEstimates;
  },
);

export function getEstimatedGasFeeTimeBounds(state) {
  return state.metamask.estimatedGasFeeTimeBounds;
}

export function getEstimatedGasFeeTimeBoundsByChainId(state, chainId) {
  return state.metamask.gasFeeEstimatesByChainId?.[chainId]
    ?.estimatedGasFeeTimeBounds;
}

export function getIsGasEstimatesLoading(state) {
  const networkAndAccountSupports1559 =
    checkNetworkAndAccountSupports1559(state);
  const gasEstimateType = getGasEstimateType(state);

  // We consider the gas estimate to be loading if the gasEstimateType is
  // 'NONE' or if the current gasEstimateType cannot be supported by the current
  // network
  const isEIP1559TolerableEstimateType =
    gasEstimateType === GasEstimateTypes.feeMarket ||
    gasEstimateType === GasEstimateTypes.ethGasPrice;
  const isGasEstimatesLoading =
    gasEstimateType === GasEstimateTypes.none ||
    (networkAndAccountSupports1559 && !isEIP1559TolerableEstimateType) ||
    (!networkAndAccountSupports1559 &&
      gasEstimateType === GasEstimateTypes.feeMarket);

  return isGasEstimatesLoading;
}

export function getIsGasEstimatesLoadingByChainId(
  state,
  { chainId, networkClientId },
) {
  const networkAndAccountSupports1559 = checkNetworkAndAccountSupports1559(
    state,
    networkClientId,
  );
  const gasEstimateType = getGasEstimateTypeByChainId(state, chainId);

  // We consider the gas estimate to be loading if the gasEstimateType is
  // 'NONE' or if the current gasEstimateType cannot be supported by the current
  // network
  const isEIP1559TolerableEstimateType =
    gasEstimateType === GasEstimateTypes.feeMarket ||
    gasEstimateType === GasEstimateTypes.ethGasPrice;
  const isGasEstimatesLoading =
    gasEstimateType === GasEstimateTypes.none ||
    (networkAndAccountSupports1559 && !isEIP1559TolerableEstimateType) ||
    (!networkAndAccountSupports1559 &&
      gasEstimateType === GasEstimateTypes.feeMarket);

  return isGasEstimatesLoading;
}

export function getIsNetworkBusyByChainId(state, chainId) {
  const gasFeeEstimates = getGasFeeEstimatesByChainId(state, chainId);
  return gasFeeEstimates?.networkCongestion >= NetworkCongestionThresholds.busy;
}

export function getCompletedOnboarding(state) {
  return state.metamask.completedOnboarding;
}

export function getHasSeenOnboardingCompletionPage(state) {
  return state.metamask.hasSeenOnboardingCompletionPage;
}

export function getIsInitialized(state) {
  return state.metamask.isInitialized;
}

/**
 * This function checks if the wallet is currently being reset.
 *
 * @param {object} state
 * @returns {boolean}
 */
export function getIsWalletResetInProgress(state) {
  return state.metamask.isWalletResetInProgress;
}

export function getSeedPhraseBackedUp(state) {
  return state.metamask.seedPhraseBackedUp;
}

const EMPTY_SRP_BACKUP_STATUS = {};

export function getSrpBackupStatus(state) {
  return state.metamask.srpBackupStatus ?? EMPTY_SRP_BACKUP_STATUS;
}

/**
 * Check whether the first (primary) seed phrase which was created during onboarding, is backed up.
 *
 * Returns true if the first (primary) seed phrase is backed up when the user creates a new wallet.
 *
 * @param {object} state - the redux state object
 * @returns {boolean} true if the first (primary) seed phrase is backed up when the user creates a new wallet, or the user has imported/restored a wallet.
 */
export function getIsPrimarySeedPhraseBackedUp(state) {
  // when user imports/restores a seed phrase, we can assume that user has already backed up the seed phrase.
  if (state.metamask.firstTimeFlowType !== FirstTimeFlowType.create) {
    return true;
  }

  return state.metamask.seedPhraseBackedUp;
}

/**
 * Retrieves the outdated status of the seedless password.
 *
 * @param {object} state - The Redux state object.
 * @returns {boolean} True if the seedless password is considered outdated, false otherwise.
 */
export function getIsSeedlessPasswordOutdated(state) {
  return Boolean(state.metamask.passwordOutdatedCache?.isExpiredPwd);
}

/**
 * Given the redux state object, returns a boolean indicating whether the user has any Ledger accounts added to MetaMask (i.e. Ledger keyrings
 * in state)
 *
 * @param {object} state - the redux state object
 * @returns {boolean} true if the user has a Ledger account and false otherwise
 */
export function doesUserHaveALedgerAccount(state) {
  return state.metamask.keyrings.some((kr) => {
    return kr.type === KeyringType.ledger;
  });
}

export { getCurrencyRateControllerCurrentCurrency as getCurrentCurrency };

/**
 * Returns a boolean indicating whether the user opened the extension with the sidepanel.
 *
 * @param {object} state - the redux state object
 * @returns {boolean} true if the user opened the extension with the sidepanel, false otherwise
 */
export function getOpenedWithSidepanel(state) {
  return state.metamask.openedWithSidepanel;
}

/**
 * When true, unlock UI must not auto-start WebAuthn passkey unlock (from background).
 *
 * @param {object} state - Redux root state
 * @returns {boolean}
 */
export function getPasskeyAutoUnlockSuppressed(state) {
  return Boolean(state.metamask.passkeyAutoUnlockSuppressed);
}

/**
 * Returns when the legacy passkey PRF migration reminder was last shown.
 *
 * @param {object} state - Redux root state
 * @returns {number|null}
 */
export function getLastShownPrfMigrationReminderAt(state) {
  return state.metamask.lastShownPrfMigrationReminderAt ?? null;
}

/**
 * True when a locked user should unlock before resuming the onboarding
 * completion page (return visit without tapping Done).
 *
 * @param {object} state - MetaMask state tree
 * @returns {boolean} Whether the user must unlock before onboarding completion
 */
export function getShouldUnlockBeforeOnboardingCompletion(state) {
  const { hasSeenOnboardingCompletionPage, completedOnboarding } =
    state.metamask;

  return (
    hasSeenOnboardingCompletionPage &&
    !completedOnboarding &&
    !getIsUnlocked(state) &&
    getIsInitialized(state) &&
    !getIsWalletResetInProgress(state)
  );
}

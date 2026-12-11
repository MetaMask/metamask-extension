import { BaseController } from '@metamask/base-controller';
import log from 'loglevel';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import { isAddress as isSolanaAddress } from '@solana/addresses';
import {
  CaipAccountId,
  parseCaipChainId,
  toCaipAccountId,
} from '@metamask/utils';
import { base58, isAddress as isEvmAddress } from 'ethers/lib/utils';
import { SnapControllerHandleRequestAction } from '@metamask/snaps-controllers';
import { detectSIWE } from '@metamask/controller-utils';
import type { KeyringController } from '@metamask/keyring-controller';
import {
  isBtcMainnetAddress,
  isBtcTestnetAddress,
  isTronAddress,
} from '../../../../shared/lib/multichain/accounts';
import { toEvmCaipAccountId } from '../../../../shared/lib/multichain/scope-utils';
import {
  EstimatedPointsDto,
  EstimatePointsDto,
  SeasonDtoState,
  SeasonStatusState,
  SeasonTierState,
  RewardsGeoMetadata,
  OptInStatusInputDto,
  OptInStatusDto,
} from '../../../../shared/types/rewards';
import {
  type RewardsControllerState,
  type RewardsAccountState,
  type LoginResponseDto,
  type SeasonTierDto,
  type SeasonStatusDto,
  type SubscriptionDto,
  type PointsEstimateHistoryEntry,
  type VipFeesResponseDto,
  type VipPerpsFeesState,
  SeasonStateDto,
  SeasonMetadataDto,
  DiscoverSeasonsDto,
  ChallengeDto,
  RewardsControllerMessenger,
} from './rewards-controller.types';
import {
  AccountAlreadyRegisteredError,
  AuthorizationFailedError,
  InvalidTimestampError,
  SeasonNotFoundError,
} from './rewards-data-service';
import { signSolanaRewardsMessage } from './utils/solana-snap';
import { signBitcoinRewardsMessage } from './utils/bitcoin-snap';
import { signTronRewardsMessage } from './utils/tron-snap';
import { sortAccounts } from './utils/sortAccounts';
import { isHardwareAccount } from './utils/isHardwareAccount';

export const DEFAULT_BLOCKED_REGIONS = ['UK', 'GB', 'GI'];

const controllerName = 'RewardsController';

// Season status cache threshold
const SEASON_STATUS_CACHE_THRESHOLD_MS = 1000 * 60 * 1; // 1 minute

// Season metadata cache threshold
const SEASON_METADATA_CACHE_THRESHOLD_MS = 1000 * 60 * 1; // 1 minute

// Opt-in status stale threshold for not opted-in accounts to force a fresh check (less strict than in mobile for now)
const NOT_OPTED_IN_OIS_STALE_CACHE_THRESHOLD_MS = 1000 * 60 * 60; // 1 hour

// VIP perps fees cache threshold — read on every perps trade UI render, so
// cache for 1 hour to keep traffic to /vip/fees low.
const VIP_PERPS_FEES_CACHE_THRESHOLD_MS = 1000 * 60 * 60;

// Maximum number of points estimate history entries to keep for Customer Support diagnostics
const MAX_POINTS_ESTIMATE_HISTORY_ENTRIES = 50;

type OptInStatusEntry = {
  ois: boolean;
  sid: string | null;
  /**
   * True when the address was invalidated (opt-in, reset, etc.)
   * after the request started, so the payload may predate newer state.
   */
  stale: boolean;
};

/**
 * How many times `getOptInStatus` re-reads addresses whose in-flight read was
 * invalidated before it settled.
 */
const MAX_OPT_IN_STATUS_STALE_RETRIES = 1;

/**
 * Per-address bookkeeping for `getOptInStatus`:
 * - Concurrent reads share one in-flight promise per normalized address.
 * - Mutations bump `generation` and drop `inFlight` so an older read already in
 * flight cannot overwrite newer opt-in / opt-out state when it settles.
 */
type OptInStatusReadTrackers = {
  generation: Map<string, number>;
  inFlight: Map<string, Promise<OptInStatusEntry>>;
};

const MAX_OPT_IN_STATUS_BATCH_SIZE = 500;

function normalizeOptInStatusAddressKey(address: string): string {
  return address.startsWith('0x') || address.startsWith('0X')
    ? address.toLowerCase()
    : address;
}

function bumpOptInStatusGeneration(
  trackers: OptInStatusReadTrackers,
  key: string,
): number {
  const generation = (trackers.generation.get(key) ?? 0) + 1;
  trackers.generation.set(key, generation);
  return generation;
}

function invalidateOptInStatusRead(
  trackers: OptInStatusReadTrackers,
  address: string,
): void {
  const key = normalizeOptInStatusAddressKey(address);
  bumpOptInStatusGeneration(trackers, key);
  trackers.inFlight.delete(key);
}

function invalidateAllOptInStatusReads(
  trackers: OptInStatusReadTrackers,
): void {
  const keys = new Set([
    ...trackers.generation.keys(),
    ...trackers.inFlight.keys(),
  ]);
  keys.forEach((key) => {
    bumpOptInStatusGeneration(trackers, key);
  });
  trackers.inFlight.clear();
}

/**
 * State metadata for the RewardsController
 */
const metadata = {
  rewardsActiveAccount: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: true,
  },
  rewardsAccounts: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: true,
  },
  rewardsSubscriptions: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: true,
  },
  rewardsSeasons: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: true,
  },
  rewardsSeasonStatuses: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: true,
  },
  rewardsSubscriptionTokens: {
    includeInStateLogs: false,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: false,
  },
  rewardsEnabled: {
    includeInStateLogs: true,
    persist: false,
    includeInDebugSnapshot: false,
    usedInUi: true,
  },
  rewardsPointsEstimateHistory: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: false,
  },
  rewardsVipPerpsFees: {
    includeInStateLogs: true,
    persist: true,
    includeInDebugSnapshot: false,
    usedInUi: false,
  },
};

/**
 * Get the default state for the RewardsController
 */
export const getRewardsControllerDefaultState = (): RewardsControllerState => ({
  rewardsActiveAccount: null,
  rewardsAccounts: {},
  rewardsSubscriptions: {},
  rewardsSeasons: {},
  rewardsSeasonStatuses: {},
  rewardsSubscriptionTokens: {},
  rewardsPointsEstimateHistory: [],
  rewardsVipPerpsFees: {},
});

export const defaultRewardsControllerState = getRewardsControllerDefaultState();

// eslint-disable-next-line @typescript-eslint/naming-convention
type CacheReader<T> = (
  key: string,
) => { payload: T; lastFetched?: number } | undefined;

// eslint-disable-next-line @typescript-eslint/naming-convention
type CacheWriter<T> = (key: string, payload: T) => void;

// eslint-disable-next-line @typescript-eslint/naming-convention
type CacheOptions<T> = {
  key: string;
  ttl: number;
  readCache: CacheReader<T>;
  fetchFresh: () => Promise<T>;
  writeCache: CacheWriter<T>;
  swrCallback?: (old: T, fresh: T) => void; // Callback triggered after SWR refresh, to invalidate cache
};

// when rewards went live on mobile, take this date for subscriptions we detect first on device.
// candidate subscriptions are sorted by candidateAt, so subscriptions marked with this date will be the first ones to be detected on device. (for i.e. linking new accounts)
const INITIAL_DEVICE_SUBSCRIPTION_CANDIDATE_AT = new Date(
  '2025-10-27T00:00:00.000Z',
);

/**
 * Get a value, from cache if exist
 */
// eslint-disable-next-line @typescript-eslint/naming-convention
export async function wrapWithCache<T>({
  key,
  ttl,
  readCache,
  fetchFresh,
  writeCache,
  swrCallback,
}: CacheOptions<T>): Promise<T> {
  // Try cache
  try {
    const cached = readCache(key);

    if (cached) {
      const isStale =
        !cached.lastFetched || Date.now() - cached.lastFetched > ttl;

      // If cache is fresh, return it immediately and do NOT trigger SWR
      if (!isStale) {
        return cached.payload;
      }

      // If stale and SWR enabled → return stale data + background refresh
      if (swrCallback) {
        (async () => {
          try {
            const fresh = await fetchFresh();
            writeCache(key, fresh);
            swrCallback(cached.payload, fresh);
          } catch (err) {
            log.error(
              'SWR revalidation failed:',
              err instanceof Error ? err.message : String(err),
            );
          }
        })();
        return cached.payload;
      }
    }
  } catch (error) {
    log.error(
      'RewardsController: wrapWithCache cache read failed, fetching fresh',
      error instanceof Error ? error.message : String(error),
    );
  }

  // Fetch fresh
  const freshValue = await fetchFresh();

  // Write cache
  try {
    writeCache(key, freshValue);
  } catch (error) {
    log.error(
      'RewardsController: wrapWithCache writeCache failed',
      error instanceof Error ? error.message : String(error),
    );
  }

  return freshValue;
}

const MESSENGER_EXPOSED_METHODS = [
  'getHasAccountOptedIn',
  'estimatePoints',
  'isRewardsFeatureEnabled',
  'getSeasonMetadata',
  'getSeasonStatus',
  'optIn',
  'getGeoRewardsMetadata',
  'linkAccountToSubscriptionCandidate',
  'linkAccountsToSubscriptionCandidate',
  'getCandidateSubscriptionId',
  'getOptInStatus',
  'isOptInSupported',
  'getActualSubscriptionId',
  'getPerpsDiscountForAccount',
  'getVipTierForAccount',
  'resetState',
] as const;

/**
 * Controller for managing user rewards and campaigns
 * Handles reward claiming, campaign fetching, and reward history
 */
export class RewardsController extends BaseController<
  typeof controllerName,
  RewardsControllerState,
  RewardsControllerMessenger
> {
  #geoLocation: RewardsGeoMetadata | null = null;

  #isDisabled: () => boolean;

  #isVipDisabled: () => boolean;

  #reauthPromises: Map<string, Promise<void>> = new Map();

  readonly #optInStatusReads: OptInStatusReadTrackers = {
    generation: new Map(),
    inFlight: new Map(),
  };

  // Deduplicates concurrent /vip/fees fetches for the same subscriptionId.
  // Cleared when the promise settles (success or failure).
  #vipFeesFetchInFlight: Map<string, Promise<VipFeesResponseDto | 0>> =
    new Map();

  /**
   * Perform silent re-authentication for a given subscription ID.
   * Clears the stale token, tries the active account first, then falls back
   * to iterating all linked software accounts.
   *
   * @param subscriptionId - The subscription ID to re-authenticate for
   */
  async #performReauthForSubscription(subscriptionId: string): Promise<void> {
    this.#removeSubscriptionToken(subscriptionId);

    // Fetch all accounts once; used by both the active-account fast-path and
    // the linked-accounts fallback below.
    const allAccounts = await this.messenger.call(
      'AccountsController:listMultichainAccounts',
    );

    // Fast path: if the rewards active account owns this subscription, try it
    // first.  We look it up by its stored CAIP account ID rather than by
    // getSelectedMultichainAccount so that a wallet-UI account switch cannot
    // cause us to authenticate the wrong account.
    if (this.state.rewardsActiveAccount?.subscriptionId === subscriptionId) {
      const rewardsActiveAccountCaipId =
        this.state.rewardsActiveAccount.account;
      const activeAccount = allAccounts.find((acc: InternalAccount) => {
        const accCaipId = this.convertInternalAccountToCaipAccountId(acc);
        return accCaipId === rewardsActiveAccountCaipId;
      }) as InternalAccount | undefined;

      if (activeAccount && !isHardwareAccount(activeAccount)) {
        log.debug(
          'RewardsController: Attempting reauth with active account after 403',
        );
        const result = await this.performSilentAuth(
          activeAccount,
          false,
          false,
        );
        if (!result) {
          throw new Error(
            `Reauth failed for subscription ID: ${subscriptionId}`,
          );
        }
        return;
      }
      // Fall through: the rewards active account is a hardware wallet or was
      // not found in the accounts list — try all linked accounts below.
    }

    // Active account can't sign (e.g. hardware wallet) or doesn't match —
    // find any software account linked to this subscription.
    const allLinkedAccounts = Object.values(this.state.rewardsAccounts).filter(
      (acc) => acc.subscriptionId === subscriptionId,
    );

    if (allLinkedAccounts.length > 0) {
      for (const linkedAccount of allLinkedAccounts) {
        const intAccount = allAccounts.find((acc: InternalAccount) => {
          const accCaipId = this.convertInternalAccountToCaipAccountId(acc);
          return accCaipId === linkedAccount.account && !isHardwareAccount(acc);
        });
        if (intAccount) {
          log.debug(
            'RewardsController: Attempting reauth with linked account after 403',
          );
          const result = await this.performSilentAuth(
            intAccount as InternalAccount,
            false,
            false,
          );
          if (!result) {
            throw new Error(
              `Reauth failed for subscription ID: ${subscriptionId}`,
            );
          }
          return;
        }
      }
    }

    throw new Error(
      `No signable account found for subscription ID: ${subscriptionId}`,
    );
  }

  /**
   * Wrap a data service call with automatic re-authentication on 403 errors.
   * Coalesces concurrent reauth attempts and retries the original call once on success.
   *
   * @param fn - The function to execute
   * @param subscriptionId - The subscription ID used to look up the account for reauth
   */
  async #withAuthRetry<TResult>(
    fn: () => Promise<TResult>,
    subscriptionId: string,
  ): Promise<TResult> {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof AuthorizationFailedError)) {
        throw error;
      }

      if (this.#reauthPromises.has(subscriptionId)) {
        log.debug(
          'RewardsController: 403 detected, reauth already in progress for subscription',
          subscriptionId,
        );
      } else {
        log.debug(
          'RewardsController: 403 detected, initiating reauth for subscription',
          subscriptionId,
        );
        const promise = this.#performReauthForSubscription(
          subscriptionId,
        ).finally(() => {
          this.#reauthPromises.delete(subscriptionId);
        });
        this.#reauthPromises.set(subscriptionId, promise);
      }

      try {
        await this.#reauthPromises.get(subscriptionId);
      } catch (reauthError) {
        this.invalidateSubscriptionCache(subscriptionId);
        this.invalidateSubscriptionAndAccounts(subscriptionId);
        throw reauthError;
      }

      return await fn();
    }
  }

  /**
   * Calculate tier status and next tier information
   */
  calculateTierStatus(
    seasonTiers: SeasonTierDto[],
    currentTierId: string,
    currentPoints: number,
  ): SeasonTierState {
    // Sort tiers by points needed (ascending)
    const sortedTiers = [...seasonTiers].sort(
      (a, b) => a.pointsNeeded - b.pointsNeeded,
    );

    // Find current tier
    const currentTier = sortedTiers.find((tier) => tier.id === currentTierId);
    if (!currentTier) {
      log.warn(
        `Current tier ${currentTierId} not found in season tiers, skip calculating tier status`,
      );
      return {
        currentTier: null,
        nextTier: null,
        nextTierPointsNeeded: null,
      };
    }

    // Find next tier (first tier with more points needed than current tier)
    const currentTierIndex = sortedTiers.findIndex(
      (tier) => tier.id === currentTierId,
    );
    const nextTier =
      currentTierIndex < sortedTiers.length - 1
        ? sortedTiers[currentTierIndex + 1]
        : null;

    // Calculate points needed for next tier
    const nextTierPointsNeeded = nextTier
      ? Math.max(0, nextTier.pointsNeeded - currentPoints)
      : null;

    return {
      currentTier,
      nextTier,
      nextTierPointsNeeded,
    };
  }

  /**
   * Convert SeasonDto to SeasonDtoState for storage
   */
  #convertSeasonToState(season: SeasonStatusDto['season']): SeasonDtoState {
    return {
      id: season.id,
      name: season.name,
      startDate: season.startDate.getTime(),
      endDate: season.endDate.getTime(),
      tiers: season.tiers,
    };
  }

  /**
   * Combine season metadata and season state into a SeasonStatusDto
   */
  convertToSeasonStatusDto(
    seasonMetadata: SeasonDtoState,
    seasonState: SeasonStateDto,
  ): SeasonStatusDto {
    return {
      season: {
        id: seasonMetadata.id,
        name: seasonMetadata.name,
        startDate: new Date(seasonMetadata.startDate),
        endDate: new Date(seasonMetadata.endDate),
        tiers: seasonMetadata.tiers,
      },
      balance: {
        total: seasonState.balance,
        updatedAt: seasonState.updatedAt,
      },
      currentTierId: seasonState.currentTierId,
    };
  }

  /**
   * Convert SeasonStatusDto to SeasonStatusState and update seasons map
   */
  #convertSeasonStatusToSubscriptionState(
    seasonStatus: SeasonStatusDto,
  ): SeasonStatusState {
    const tierState = this.calculateTierStatus(
      seasonStatus.season.tiers,
      seasonStatus.currentTierId,
      seasonStatus.balance.total,
    );

    return {
      season: this.#convertSeasonToState(seasonStatus.season),
      balance: {
        total: seasonStatus.balance.total,
        updatedAt: seasonStatus.balance.updatedAt?.getTime(),
      },
      tier: tierState,
      lastFetched: Date.now(),
    };
  }

  constructor({
    messenger,
    state,
    isDisabled,
    isVipDisabled,
  }: {
    messenger: RewardsControllerMessenger;
    state?: Partial<RewardsControllerState>;
    isDisabled: () => boolean;
    isVipDisabled: () => boolean;
  }) {
    super({
      name: controllerName,
      metadata,
      messenger,
      state: {
        ...defaultRewardsControllerState,
        ...state,
      },
    });

    this.messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );
    this.#initializeEventSubscriptions();
    this.#isDisabled = isDisabled;
    this.#isVipDisabled = isVipDisabled;
  }

  /**
   * Initialize event subscriptions based on feature flag state
   */
  #initializeEventSubscriptions(): void {
    // Subscribe to account changes for silent authentication
    this.messenger.subscribe(
      'AccountTreeController:selectedAccountGroupChange',
      () => this.handleAuthenticationTrigger('Account Group changed'),
    );

    // Subscribe to KeyringController unlock events to retry silent auth
    this.messenger.subscribe('KeyringController:unlock', () =>
      this.handleAuthenticationTrigger('KeyringController unlocked'),
    );
  }

  /**
   * Reset controller state to default
   */
  resetState(): void {
    invalidateAllOptInStatusReads(this.#optInStatusReads);
    this.update(() => getRewardsControllerDefaultState());
  }

  /**
   * Get account state for a given CAIP-10 address
   */
  #getAccountState(account: CaipAccountId): RewardsAccountState | null {
    let accState = null;
    if (account?.startsWith('eip155')) {
      const address = account.split(':')[2];
      accState =
        this.state.rewardsAccounts[
          toEvmCaipAccountId(address?.toLowerCase())
        ] || this.state.rewardsAccounts[toEvmCaipAccountId(address)];
    }
    if (!accState) {
      accState = this.state.rewardsAccounts[account];
    }
    return accState || null;
  }

  /**
   * Get the actual subscription ID for a given CAIP account ID
   *
   * @param account - The CAIP account ID to check
   * @returns The subscription ID or null if not found
   */
  getActualSubscriptionId(account: CaipAccountId): string | null {
    const accountState = this.#getAccountState(account);
    return accountState?.subscriptionId || null;
  }

  /**
   * Get perps fee discount for an account.
   *
   * Calls the authenticated `/vip/fees` endpoint (bypassing the local
   * `subscription.features.vip.enabled` flag — the backend is the source of
   * truth) and converts the absolute VIP builder fee into a discount fraction
   * relative to `baseFeeBips`. Responses are cached per-subscription for
   * `VIP_PERPS_FEES_CACHE_THRESHOLD_MS` to keep traffic low. When the backend
   * returns a valid fee response, the controller also flips the
   * subscription's `features.vip.enabled` flag to `true` so the rest of the
   * app reflects the user's VIP status.
   *
   * @param account - The account address in CAIP-10 format
   * @param baseFeeBips - The perps MetaMask builder base fee in basis points
   * that the caller would apply absent any discount. Used to convert the VIP
   * absolute fee into a discount fraction (caller owns the source of truth
   * for the base fee; the controller is a pure transformer).
   * @returns Promise<number | null> - Discount in basis points (0-10000), or
   * null when the discount is currently unknowable (rewards disabled, no
   * subscription, unhydrated cache, fetch error). Callers should treat null
   * as "no discount available yet" — skip caching and retry next call. A
   * literal 0 means "no discount applies — safe to cache" (tier 0 / non-VIP
   * response, out-of-range bips).
   */
  async getPerpsDiscountForAccount(
    account: CaipAccountId,
    baseFeeBips: number,
  ): Promise<number | null> {
    if (!this.isRewardsFeatureEnabled()) {
      return null;
    }

    const vipDiscountBips = await this.#getVipPerpsDiscountBips(
      account,
      baseFeeBips,
    );
    return vipDiscountBips;
  }

  async #getVipFeesForAccount(
    subscriptionId: string,
  ): Promise<VipFeesResponseDto | 0 | null> {
    // Deduplicate concurrent fetches: if there's already an in-flight
    // request for this subscriptionId, await it instead of firing another.
    let inFlight = this.#vipFeesFetchInFlight.get(subscriptionId);
    if (!inFlight) {
      inFlight = this.#withAuthRetry(() => {
        const subscriptionToken = this.#getSubscriptionToken(subscriptionId);
        if (!subscriptionToken) {
          throw new AuthorizationFailedError(
            `No subscription token found for subscription ID: ${subscriptionId}`,
          );
        }
        return this.messenger.call(
          'RewardsDataService:getVipFees',
          subscriptionToken,
        );
      }, subscriptionId).then((vipFeeResponse): VipFeesResponseDto | 0 => {
        // Backend contract: tier-0 responses have fees=null and vipTier=0.
        if (!vipFeeResponse?.fees || vipFeeResponse.vipTier <= 0) {
          return 0;
        }
        return vipFeeResponse;
      });
      this.#vipFeesFetchInFlight.set(subscriptionId, inFlight);
      const cleanup = () => this.#vipFeesFetchInFlight.delete(subscriptionId);
      inFlight.then(cleanup, cleanup);
    }

    const result = await inFlight;
    return result;
  }

  async getVipTierForAccount(account: CaipAccountId): Promise<number | null> {
    if (!this.isRewardsFeatureEnabled()) {
      return null;
    }

    const subscriptionId = this.getActualSubscriptionId(account);
    if (!subscriptionId) {
      return null;
    }
    if (!this.state.rewardsSubscriptions[subscriptionId]) {
      // Subscription record missing from state — treat as unhydrated so the
      // caller can retry once the subscription is loaded.
      return null;
    }

    const vipFeeResponse = await this.#getVipFeesForAccount(subscriptionId);
    if (!vipFeeResponse) {
      return null;
    }
    return vipFeeResponse.vipTier;
  }

  /**
   * Resolve a VIP-driven perps discount for the given account. Returns null
   * when the discount is currently unknowable (invalid input, no subscription,
   * fetch error). Returns 0 when no discount applies (tier-0 response,
   * out-of-range bips).
   */
  async #getVipPerpsDiscountBips(
    account: CaipAccountId,
    baseFeeBips: number,
  ): Promise<number | null> {
    if (!Number.isFinite(baseFeeBips) || baseFeeBips <= 0) {
      return null;
    }

    const subscriptionId = this.getActualSubscriptionId(account);
    if (!subscriptionId) {
      return null;
    }

    const subscription = this.state.rewardsSubscriptions[subscriptionId];
    if (!subscription) {
      // Subscription record missing from state — treat as unhydrated so the
      // caller can retry once the subscription is loaded.
      return null;
    }

    let builderFeeBipsRaw: string;
    const cached = this.state.rewardsVipPerpsFees[subscriptionId];
    const cacheAgeMs = cached ? Date.now() - cached.lastFetched : null;
    if (
      cached &&
      cacheAgeMs !== null &&
      cacheAgeMs < VIP_PERPS_FEES_CACHE_THRESHOLD_MS
    ) {
      builderFeeBipsRaw = cached.hyperliquidBuilderFeeBips;
    } else {
      const feeResponse = this.#getVipFeesForAccount(subscriptionId).then(
        (vipFeeResponse): VipFeesResponseDto | 0 | null => {
          if (!vipFeeResponse) {
            return vipFeeResponse;
          }
          if (!vipFeeResponse.fees?.hyperliquid?.builderFeeBips) {
            // VIP tier may be set while perps builder fee is absent — treat as
            // no discount (0), not unknowable (null).
            return 0;
          }
          const rawBips = vipFeeResponse.fees.hyperliquid.builderFeeBips;
          const next: VipPerpsFeesState = {
            hyperliquidBuilderFeeBips: rawBips,
            lastFetched: Date.now(),
          };
          this.update((state) => {
            state.rewardsVipPerpsFees[subscriptionId] = next;
            const subState = state.rewardsSubscriptions[subscriptionId];
            if (subState) {
              subState.features = {
                ...subState.features,
                vip: { enabled: true },
              };
            }
          });
          return vipFeeResponse;
        },
      );
      try {
        const result = await feeResponse;
        if (!result) {
          return result;
        }
        builderFeeBipsRaw = result.fees?.hyperliquid?.builderFeeBips ?? '';
      } catch (error) {
        log.warn(
          'RewardsController: VIP fees fetch failed; returning no discount:',
          error instanceof Error ? error.message : String(error),
        );
        return null;
      }
    }

    const builderFeeBips = parseFloat(builderFeeBipsRaw);
    if (!Number.isFinite(builderFeeBips) || builderFeeBips < 0) {
      log.warn(
        'RewardsController: VIP fees returned a non-numeric builderFeeBips:',
        builderFeeBipsRaw,
      );
      return null;
    }

    // Valid range is [0, 10000]: 0 means VIP fee equals base (no discount),
    // 10000 means VIP fee is 0 (100% discount). Anything outside that range
    // would require a negative builder fee or one larger than the base —
    // both indicate backend misconfig, so log and return 0.
    const rawDiscountBips = Math.round(
      10000 * (1 - builderFeeBips / baseFeeBips),
    );
    if (rawDiscountBips < 0 || rawDiscountBips > 10000) {
      return 0;
    }
    return rawDiscountBips;
  }

  /**
   * Create composite key for state storage
   */
  #createSeasonSubscriptionCompositeKey(
    seasonId: string,
    subscriptionId: string,
  ): string {
    return `${seasonId}:${subscriptionId}`;
  }

  /**
   * Sign a message for rewards authentication
   */
  async #signRewardsMessage(
    account: InternalAccount,
    timestamp: number,
  ): Promise<{ signature: string; challenge?: ChallengeDto }> {
    const isEvm = isEvmAddress(account.address);

    if (isHardwareAccount(account) && isEvm) {
      const challenge = await this.messenger.call(
        'RewardsDataService:generateChallenge',
        {
          address: account.address,
        },
      );
      const result = await this.signSiweEvmMessage(account, challenge);
      return { signature: result, challenge };
    } else if (isHardwareAccount(account) && !isEvm) {
      throw new Error('Unsupported account type for signing rewards message');
    }

    const hotWalletMessage = `rewards,${account.address},${timestamp}`;

    if (isSolanaAddress(account.address)) {
      const result = await signSolanaRewardsMessage(
        this.messenger.call.bind(
          this.messenger,
          'SnapController:handleRequest',
        ) as unknown as SnapControllerHandleRequestAction['handler'],
        account.id,
        Buffer.from(hotWalletMessage, 'utf8').toString('base64'),
      );
      return {
        signature: `0x${Buffer.from(base58.decode(result.signature)).toString(
          'hex',
        )}`,
      };
    } else if (
      isBtcMainnetAddress(account.address) ||
      isBtcTestnetAddress(account.address)
    ) {
      const result = await signBitcoinRewardsMessage(
        this.messenger.call.bind(
          this.messenger,
          'SnapController:handleRequest',
        ) as unknown as SnapControllerHandleRequestAction['handler'],
        account.id,
        Buffer.from(hotWalletMessage, 'utf8').toString('base64'),
      );
      // Bitcoin signatures are typically hex-encoded, return as-is or convert if needed
      return {
        signature: result.signature.startsWith('0x')
          ? result.signature
          : `0x${result.signature}`,
      };
    } else if (isTronAddress(account.address)) {
      const result = await signTronRewardsMessage(
        this.messenger.call.bind(
          this.messenger,
          'SnapController:handleRequest',
        ) as unknown as SnapControllerHandleRequestAction['handler'],
        account.id,
        Buffer.from(hotWalletMessage, 'utf8').toString('base64'),
      );
      // Tron signatures are typically hex-encoded, return as-is or convert if needed
      return {
        signature: result.signature.startsWith('0x')
          ? result.signature
          : `0x${result.signature}`,
      };
    } else if (isEvm) {
      const result = await this.#signEvmMessage(account, hotWalletMessage);
      return { signature: result };
    }

    throw new Error('Unsupported account type for signing rewards message');
  }

  async #signEvmMessage(
    account: InternalAccount,
    message: string,
  ): Promise<string> {
    // Convert message to hex format for signing
    const hexMessage = `0x${Buffer.from(message, 'utf8').toString('hex')}`;

    // Use KeyringController to sign the message
    const signature = await this.messenger.call(
      'KeyringController:signPersonalMessage',
      {
        data: hexMessage,
        from: account.address,
      },
    );
    return signature;
  }

  /**
   * Sign a SIWE (Sign-In with Ethereum) message for rewards authentication
   *
   * @param account - The account to sign with
   * @param challenge - The challenge DTO containing the message string to sign
   * @returns The signature of the SIWE message
   */
  async signSiweEvmMessage(
    account: InternalAccount,
    challenge: ChallengeDto,
  ): Promise<string> {
    const messageHex = `0x${Buffer.from(challenge.message, 'utf8').toString('hex')}`;
    const siwe = detectSIWE({ data: messageHex });
    const signature = await this.messenger.call(
      'KeyringController:signPersonalMessage',
      {
        data: messageHex,
        from: account.address,
        siwe,
      },
    );
    return signature;
  }

  /**
   * Handle authentication triggers (account changes, keyring unlock)
   */
  async handleAuthenticationTrigger(_reason?: string): Promise<void> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();

    if (!rewardsEnabled) {
      await this.performSilentAuth(null, true, true);
      return;
    }

    try {
      const accounts = this.messenger.call(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
      ) as InternalAccount[];

      if (!accounts || accounts.length === 0) {
        await this.performSilentAuth(null, true, true);
      } else {
        const sortedAccounts = sortAccounts(accounts);

        try {
          const addressesToCheck: string[] = [];
          const seenAddressKeys = new Set<string>();
          const pushSupportedAddress = (candidate: InternalAccount): void => {
            if (addressesToCheck.length >= MAX_OPT_IN_STATUS_BATCH_SIZE) {
              return;
            }
            if (!this.isOptInSupported(candidate)) {
              return;
            }
            const key = normalizeOptInStatusAddressKey(candidate.address);
            if (seenAddressKeys.has(key)) {
              return;
            }
            seenAddressKeys.add(key);
            addressesToCheck.push(candidate.address);
          };

          for (const account of sortedAccounts) {
            pushSupportedAddress(account);
          }

          // When no subscription is stored yet, candidate lookup
          // (`getCandidateSubscriptionId`) checks all supported accounts across
          // groups. Including them in this first batch shares one
          // `/public/rewards/ois` call across launch and caches every supported
          // account for subsequent account switches.
          const hasStoredSubscription =
            Boolean(this.state.rewardsActiveAccount?.subscriptionId) ||
            Object.keys(this.state.rewardsSubscriptions).length > 0;
          if (!hasStoredSubscription) {
            const allAccounts = this.messenger.call(
              'AccountsController:listMultichainAccounts',
            );
            if (Array.isArray(allAccounts)) {
              for (const account of allAccounts) {
                pushSupportedAddress(account);
              }
            }
          }

          if (addressesToCheck.length > 0) {
            // Prefer to get opt in status in bulk for supported accounts.
            await this.getOptInStatus({
              addresses: addressesToCheck,
            });
          }
        } catch {
          // Failed to get opt in status in bulk for sorted accounts, let silent auth do it individually
        }

        // Try silent auth on each account until one succeeds
        let successAccount: InternalAccount | null = null;
        for (const account of sortedAccounts) {
          try {
            if (isHardwareAccount(account)) {
              continue;
            }
            const subscriptionId = await this.performSilentAuth(
              account,
              false,
              true,
            );
            if (subscriptionId && !successAccount) {
              successAccount = account;
              break;
            }
          } catch {
            // Continue to next account
          }
        }

        // Set the active account to the first successful account or the first account in the sorted accounts array
        const activeAccountCandidate: InternalAccount =
          successAccount || sortedAccounts[0];
        if (activeAccountCandidate) {
          const caipAccount = this.convertInternalAccountToCaipAccountId(
            activeAccountCandidate,
          );
          if (caipAccount) {
            const accountState = this.#getAccountState(caipAccount);
            if (accountState) {
              this.update((state: RewardsControllerState) => {
                state.rewardsActiveAccount = accountState;
              });
            }
          }
        }
      }
    } catch {
      // Silent authentication failed
    }
  }

  /**
   * Check if silent authentication should be skipped
   */
  shouldSkipSilentAuth(
    account: CaipAccountId,
    internalAccount: InternalAccount,
  ): boolean {
    // Skip if opt-in is not supported (e.g., hardware wallets, unsupported account types)
    if (!this.isOptInSupported(internalAccount)) {
      return true;
    }

    const accountState = this.#getAccountState(account);
    if (accountState) {
      if (accountState.hasOptedIn === false) {
        if (!accountState.lastFreshOptInStatusCheck) {
          return false;
        }

        return (
          Date.now() - accountState.lastFreshOptInStatusCheck <=
          NOT_OPTED_IN_OIS_STALE_CACHE_THRESHOLD_MS
        );
      }

      return (
        Boolean(accountState.subscriptionId) &&
        Boolean(
          this.#getSubscriptionToken(accountState.subscriptionId as string),
        )
      );
    }

    return false;
  }

  /**
   * Check if an internal account supports opt-in for rewards.
   *
   * @param account - The internal account to check
   * @returns boolean - True if the account supports silent opt-in, false otherwise
   */
  isOptInSupported(account: InternalAccount): boolean {
    try {
      // Check if it's an EVM address (not non-EVM)
      if (isEvmAddress(account.address)) {
        return true;
      }

      // Check if it's a Solana address
      if (isSolanaAddress(account.address)) {
        return true;
      }

      if (
        isBtcMainnetAddress(account.address) ||
        isBtcTestnetAddress(account.address)
      ) {
        return true;
      }

      if (isTronAddress(account.address)) {
        return true;
      }

      // If it's none of the supported types, opt-in is not supported
      return false;
    } catch (error) {
      // If there's an exception (e.g., checking hardware wallet status fails),
      // assume opt-in is not supported
      log.error(
        'RewardsController: Exception checking opt-in support, assuming not supported:',
        error,
      );
      return false;
    }
  }

  convertInternalAccountToCaipAccountId(
    account: InternalAccount,
  ): CaipAccountId | null {
    try {
      const [scope] = account.scopes;
      const { namespace, reference } = parseCaipChainId(scope);
      return toCaipAccountId(namespace, reference, account.address);
    } catch (error) {
      log.error(
        'RewardsController: Failed to convert address to CAIP-10 format:',
        error,
      );
      return null;
    }
  }

  #storeSubscriptionToken(subscriptionId: string, token: string): void {
    this.update((state: RewardsControllerState) => {
      state.rewardsSubscriptionTokens[subscriptionId] = token;
    });
  }

  #removeSubscriptionToken(subscriptionId: string): void {
    this.update((state: RewardsControllerState) => {
      delete state.rewardsSubscriptionTokens[subscriptionId];
    });
  }

  #getSubscriptionToken(subscriptionId: string): string | undefined {
    return this.state.rewardsSubscriptionTokens[subscriptionId];
  }

  /**
   * Perform silent authentication for the given address
   */
  async performSilentAuth(
    internalAccount?: InternalAccount | null,
    shouldBecomeActiveAccount = true,
    respectSkipSilentAuth = true,
    hardwareWalletSignResult?: {
      signature: string;
      challenge?: ChallengeDto;
    } | null,
  ): Promise<string | null> {
    if (!internalAccount) {
      if (shouldBecomeActiveAccount) {
        this.update((state: RewardsControllerState) => {
          state.rewardsActiveAccount = null;
        });
      }
      return null;
    }

    const account: CaipAccountId | null =
      this.convertInternalAccountToCaipAccountId(internalAccount);

    let shouldSkip: boolean;
    let effectiveRespectSkipSilentAuth = respectSkipSilentAuth;

    const hardwareAcc = isHardwareAccount(internalAccount);

    // Assume we can't silent auth for hardware accounts
    if (
      hardwareAcc &&
      (!hardwareWalletSignResult?.challenge ||
        !hardwareWalletSignResult?.signature)
    ) {
      effectiveRespectSkipSilentAuth = true;
      shouldSkip = true;
    } else {
      shouldSkip = account
        ? this.shouldSkipSilentAuth(account, internalAccount)
        : false;
    }

    if (shouldSkip && effectiveRespectSkipSilentAuth) {
      // This means that we'll have a record for this account
      let accountState = this.#getAccountState(account as CaipAccountId);
      if (accountState) {
        // Update last authenticated account
        this.update((state: RewardsControllerState) => {
          if (shouldBecomeActiveAccount) {
            state.rewardsActiveAccount = accountState;
          }
        });
      } else {
        // Update accounts map && last authenticated account
        accountState = {
          account: account as CaipAccountId,
          hasOptedIn: false,
          subscriptionId: null,
          perpsFeeDiscount: null, // Default value, will be updated when fetched
          lastPerpsDiscountRateFetched: null,
        };
        this.update((state: RewardsControllerState) => {
          state.rewardsAccounts[account as CaipAccountId] =
            accountState as RewardsAccountState;
          if (shouldBecomeActiveAccount) {
            state.rewardsActiveAccount = accountState;
          }
        });
      }
      return accountState?.subscriptionId || null;
    }

    let subscription: SubscriptionDto | null = null;
    let authUnexpectedError = false;

    if (respectSkipSilentAuth && !shouldSkip) {
      // First, check opt-in status before attempting login
      try {
        const optInStatusResult = await this.getOptInStatus({
          addresses: [internalAccount.address],
        });

        // Check if the account has not opted in (result is false)
        if (optInStatusResult.ois && optInStatusResult.ois[0] === false) {
          // Account hasn't opted in, don't proceed with login
          subscription = null;
          // Update state to reflect not opted in
          this.update((state: RewardsControllerState) => {
            if (!account) {
              return;
            }
            const accountState: RewardsAccountState = {
              account,
              hasOptedIn: false,
              subscriptionId: null,
              perpsFeeDiscount: null,
              lastPerpsDiscountRateFetched: null,
              lastFreshOptInStatusCheck: Date.now(),
            };
            state.rewardsAccounts[account] = accountState;
            if (shouldBecomeActiveAccount) {
              state.rewardsActiveAccount = accountState;
            }
          });

          return null;
        }
      } catch {
        // Continue with silent login attempt
      }
    }

    try {
      // Generate timestamp and sign the message
      let timestamp = Math.floor(Date.now() / 1000);
      let signature: string = hardwareAcc
        ? hardwareWalletSignResult?.signature || ''
        : '';
      const challenge = hardwareAcc
        ? hardwareWalletSignResult?.challenge
        : undefined;
      let retryAttempt = 0;
      const MAX_RETRY_ATTEMPTS = 1;

      if (!hardwareAcc) {
        try {
          const signResult = await this.#signRewardsMessage(
            internalAccount,
            timestamp,
          );
          signature = signResult.signature;
        } catch (signError) {
          log.error(
            'RewardsController: Failed to generate signature:',
            signError,
          );

          // Check if the error is due to locked keyring
          if (
            signError &&
            typeof signError === 'object' &&
            'message' in signError
          ) {
            const errorMessage = (signError as Error).message;
            if (errorMessage.includes('controller is locked')) {
              return null; // Exit silently when keyring is locked
            }
          }

          throw signError;
        }
      }

      // Function to execute the login call with retry logic
      const executeLogin = async (
        sig: string,
        challengeDto?: ChallengeDto,
      ): Promise<LoginResponseDto> => {
        try {
          // Use SIWE login if we have a challenge (hardware wallet)
          if (challengeDto) {
            return await this.messenger.call('RewardsDataService:siweLogin', {
              challengeId: challengeDto.id,
              signature: sig as `0x${string}`,
            });
          }
          // Use regular login for non-hardware wallets
          return await this.messenger.call('RewardsDataService:login', {
            account: internalAccount.address,
            timestamp,
            signature: sig,
          });
        } catch (error) {
          // Check if it's an InvalidTimestampError and we haven't exceeded retry attempts
          // Only retry for regular login (not SIWE login)
          if (
            error instanceof InvalidTimestampError &&
            retryAttempt < MAX_RETRY_ATTEMPTS &&
            !hardwareAcc
          ) {
            retryAttempt += 1;
            // Use the timestamp from the error for retry
            timestamp = error.timestamp;
            const signResult = await this.#signRewardsMessage(
              internalAccount,
              timestamp,
            );
            signature = signResult.signature;
            return await executeLogin(signature, challenge);
          }
          throw error;
        }
      };

      const loginResponse: LoginResponseDto = await executeLogin(
        signature,
        challenge,
      );

      // Update state with successful authentication
      subscription = loginResponse.subscription;

      // Store the session token for this subscription
      this.#storeSubscriptionToken(subscription.id, loginResponse.sessionId);
    } catch (error: unknown) {
      if (error instanceof Error && error.message.includes('401')) {
        // Not opted in
        log.error('RewardsController: Account not opt-in', account);
      } else {
        // Unknown error
        subscription = null;
        authUnexpectedError = true;
      }
    } finally {
      if (account && !authUnexpectedError) {
        invalidateOptInStatusRead(
          this.#optInStatusReads,
          internalAccount.address,
        );
      }
      // Update state
      this.update((state: RewardsControllerState) => {
        if (!account) {
          return;
        }

        // Update accounts map && last authenticated account
        const accountState: RewardsAccountState = {
          account,
          hasOptedIn: authUnexpectedError ? undefined : Boolean(subscription),
          subscriptionId: subscription?.id || null,
          perpsFeeDiscount: null, // Default value, will be updated when fetched
          lastPerpsDiscountRateFetched: null,
          lastFreshOptInStatusCheck: Date.now(),
        };
        state.rewardsAccounts[account] = accountState;
        if (shouldBecomeActiveAccount) {
          state.rewardsActiveAccount = accountState;
        }

        if (subscription) {
          if (!state.rewardsSubscriptions[subscription.id]?.candidateAt) {
            const candidateAt =
              Object.keys(state.rewardsSubscriptions ?? {}).length > 0
                ? new Date()
                : INITIAL_DEVICE_SUBSCRIPTION_CANDIDATE_AT;
            subscription.candidateAt = candidateAt.toISOString();
          }
          state.rewardsSubscriptions[subscription.id] = subscription;
        }
      });
    }

    return subscription?.id || null;
  }

  /**
   * Check if the given account (caip-10 format) has opted in to rewards
   *
   * @param account - The account address in CAIP-10 format
   * @returns Promise<boolean> - True if the account has opted in, false otherwise
   */
  async getHasAccountOptedIn(account: CaipAccountId): Promise<boolean> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();
    if (!rewardsEnabled) {
      return false;
    }
    return (
      (this.#getAccountState(account)?.hasOptedIn &&
        this.#getAccountState(account)?.subscriptionId !== null) ??
      false
    );
  }

  checkOptInStatusAgainstCache(
    addresses: string[],
    addressToAccountMap: Map<string, InternalAccount>,
  ): {
    cachedOptInResults: (boolean | null)[];
    cachedSubscriptionIds: (string | null)[];
    addressesNeedingFresh: string[];
  } {
    // Arrays to track cached vs fresh data needed
    const cachedOptInResults: (boolean | null)[] = new Array(
      addresses.length,
    ).fill(null);
    const cachedSubscriptionIds: (string | null)[] = new Array(
      addresses.length,
    ).fill(null);
    const addressesNeedingFresh: string[] = [];

    // Check storage state for each address
    for (let i = 0; i < addresses.length; i++) {
      const address = addresses[i];
      const internalAccount = addressToAccountMap.get(address.toLowerCase());

      if (internalAccount) {
        const caipAccount =
          this.convertInternalAccountToCaipAccountId(internalAccount);
        if (caipAccount) {
          const accountState = this.#getAccountState(caipAccount);
          if (accountState?.hasOptedIn !== undefined) {
            // Check if account is not opted in and needs a recheck
            const shouldRecheckFresh =
              !accountState.lastFreshOptInStatusCheck ||
              Date.now() - accountState.lastFreshOptInStatusCheck >
                NOT_OPTED_IN_OIS_STALE_CACHE_THRESHOLD_MS;
            if (accountState.hasOptedIn === false && shouldRecheckFresh) {
              // Force a fresh check for this not-opted-in account
              addressesNeedingFresh.push(address);
              continue;
            }

            // Use cached data
            cachedOptInResults[i] = accountState.hasOptedIn;
            cachedSubscriptionIds[i] = accountState.subscriptionId || null;
            continue;
          }
        }
      }

      // No cached data found, need fresh API call
      addressesNeedingFresh.push(address);
    }

    return {
      cachedOptInResults,
      cachedSubscriptionIds,
      addressesNeedingFresh,
    };
  }

  /**
   * Get opt-in status for multiple addresses with feature flag check
   *
   * @param params - The request parameters containing addresses
   * @returns Promise<OptInStatusDto> - The opt-in status response
   */
  async getOptInStatus(params: OptInStatusInputDto): Promise<OptInStatusDto> {
    return this.#readOptInStatus(params, MAX_OPT_IN_STATUS_STALE_RETRIES);
  }

  async #readOptInStatus(
    params: OptInStatusInputDto,
    staleRetriesLeft: number,
  ): Promise<OptInStatusDto> {
    if (!this.isRewardsFeatureEnabled()) {
      // Return empty arrays when feature flag is disabled
      return {
        ois: params.addresses.map(() => false),
        sids: params.addresses.map(() => null),
      };
    }

    try {
      // Get all internal accounts to convert addresses to CAIP format
      const allAccounts = this.messenger.call(
        'AccountsController:listMultichainAccounts',
      );

      // Create a map of address to internal account for quick lookup
      const addressToAccountMap = new Map<string, InternalAccount>();
      for (const account of allAccounts) {
        addressToAccountMap.set(account.address.toLowerCase(), account);
      }

      const {
        cachedOptInResults,
        cachedSubscriptionIds,
        addressesNeedingFresh,
      } = this.checkOptInStatusAgainstCache(
        params.addresses,
        addressToAccountMap,
      );

      // Resolve uncached addresses via shared in-flight promises or a single
      // fresh batch request for the addresses not yet in flight.
      let freshEntries: OptInStatusEntry[] = [];
      if (addressesNeedingFresh.length > 0) {
        const trackers = this.#optInStatusReads;
        const entryPromisesByKey = new Map<string, Promise<OptInStatusEntry>>();
        const addressesToFetch: string[] = [];
        const keysToFetch: string[] = [];

        addressesNeedingFresh.forEach((address) => {
          const key = normalizeOptInStatusAddressKey(address);
          if (entryPromisesByKey.has(key)) {
            return;
          }
          const existingInFlight = trackers.inFlight.get(key);
          if (existingInFlight) {
            entryPromisesByKey.set(key, existingInFlight);
            return;
          }
          entryPromisesByKey.set(
            key,
            Promise.resolve({ ois: false, sid: null, stale: false }),
          );
          addressesToFetch.push(address);
          keysToFetch.push(key);
        });

        if (addressesToFetch.length > 0) {
          const requestGenerations = new Map<string, number>();
          keysToFetch.forEach((key) => {
            requestGenerations.set(
              key,
              bumpOptInStatusGeneration(trackers, key),
            );
          });

          const batchPromise = this.messenger
            .call('RewardsDataService:getOptInStatus', {
              addresses: addressesToFetch,
            })
            .then((freshResponse) => {
              const freshOptInResults = freshResponse.ois;
              const freshSubscriptionIds = freshResponse.sids;

              // Update state with fresh results for future caching
              addressesToFetch.forEach((address, i) => {
                const key = keysToFetch[i];
                if (
                  trackers.generation.get(key) !== requestGenerations.get(key)
                ) {
                  return;
                }

                const hasOptedIn = freshOptInResults[i];
                const subscriptionId =
                  Array.isArray(freshSubscriptionIds) &&
                  i < freshSubscriptionIds.length
                    ? freshSubscriptionIds[i]
                    : null;
                const internalAccount = addressToAccountMap.get(
                  address.toLowerCase(),
                );

                const canUseSubscriptionId =
                  subscriptionId &&
                  (this.#getSubscriptionToken(subscriptionId) ||
                    (internalAccount && !isHardwareAccount(internalAccount)));

                if (internalAccount) {
                  const caipAccount =
                    this.convertInternalAccountToCaipAccountId(internalAccount);
                  if (caipAccount) {
                    const lastFreshOptInStatusCheck = Date.now();
                    this.update((state: RewardsControllerState) => {
                      // Update or create account state with fresh opt-in status
                      if (state.rewardsAccounts[caipAccount]) {
                        state.rewardsAccounts[caipAccount].hasOptedIn =
                          hasOptedIn;
                        state.rewardsAccounts[caipAccount].subscriptionId =
                          canUseSubscriptionId ? subscriptionId : null;
                        state.rewardsAccounts[
                          caipAccount
                        ].lastFreshOptInStatusCheck = lastFreshOptInStatusCheck;
                      } else {
                        state.rewardsAccounts[caipAccount] = {
                          account: caipAccount,
                          hasOptedIn,
                          subscriptionId: canUseSubscriptionId
                            ? subscriptionId
                            : null,
                          perpsFeeDiscount: null,
                          lastPerpsDiscountRateFetched: null,
                          lastFreshOptInStatusCheck,
                        };
                      }

                      if (state.rewardsActiveAccount?.account === caipAccount) {
                        state.rewardsActiveAccount.hasOptedIn = hasOptedIn;
                        state.rewardsActiveAccount.subscriptionId =
                          canUseSubscriptionId ? subscriptionId : null;
                        state.rewardsActiveAccount.lastFreshOptInStatusCheck =
                          lastFreshOptInStatusCheck;
                      }
                    });
                  }
                }
              });

              return freshResponse;
            });

          keysToFetch.forEach((key, index) => {
            const entryPromise: Promise<OptInStatusEntry> = batchPromise
              .then((freshResponse) => ({
                ois: freshResponse.ois[index],
                sid:
                  Array.isArray(freshResponse.sids) &&
                  index < freshResponse.sids.length
                    ? freshResponse.sids[index]
                    : null,
                stale:
                  trackers.generation.get(key) !== requestGenerations.get(key),
              }))
              .finally(() => {
                if (trackers.inFlight.get(key) === entryPromise) {
                  trackers.inFlight.delete(key);
                }
              });
            entryPromise.catch(() => undefined);
            trackers.inFlight.set(key, entryPromise);
            entryPromisesByKey.set(key, entryPromise);
          });
        }

        freshEntries = await Promise.all(
          addressesNeedingFresh.map(
            async (address): Promise<OptInStatusEntry> =>
              entryPromisesByKey.get(
                normalizeOptInStatusAddressKey(address),
              ) as Promise<OptInStatusEntry>,
          ),
        );

        // A mutation (opt-in, reset, etc.) landed while the shared read was in
        // flight. The state write was already skipped; also avoid handing the
        // outdated payload to callers that act on it.
        const staleIndexes = freshEntries.flatMap((entry, index) =>
          entry.stale ? [index] : [],
        );
        if (staleIndexes.length > 0 && staleRetriesLeft > 0) {
          const reread = await this.#readOptInStatus(
            {
              addresses: staleIndexes.map(
                (index) => addressesNeedingFresh[index],
              ),
            },
            staleRetriesLeft - 1,
          );
          staleIndexes.forEach((entryIndex, rereadIndex) => {
            freshEntries[entryIndex] = {
              ois: reread.ois[rereadIndex],
              sid: reread.sids[rereadIndex] ?? null,
              stale: false,
            };
          });
        }
      }

      // Combine cached and fresh results in the correct order
      const finalOptInResults: boolean[] = [];
      const finalSubscriptionIds: (string | null)[] = [];
      let freshIndex = 0;

      for (let i = 0; i < params.addresses.length; i++) {
        if (cachedOptInResults[i] === null) {
          // Use fresh result
          finalOptInResults[i] = freshEntries[freshIndex].ois;
          finalSubscriptionIds[i] = freshEntries[freshIndex].sid;
          freshIndex += 1;
        } else {
          // Use cached result
          finalOptInResults[i] = cachedOptInResults[i] as boolean;
          finalSubscriptionIds[i] = cachedSubscriptionIds[i];
        }
      }

      return { ois: finalOptInResults, sids: finalSubscriptionIds };
    } catch (error) {
      log.error(
        'RewardsController: Failed to get opt-in status:',
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  }

  /**
   * Estimate points for a given activity
   *
   * @param request - The estimate points request containing activity type and context
   * @returns Promise<EstimatedPointsDto> - The estimated points and bonus information
   */
  async estimatePoints(
    request: EstimatePointsDto,
  ): Promise<EstimatedPointsDto> {
    if (!this.isRewardsFeatureEnabled()) {
      return { pointsEstimate: 0, bonusBips: 0 };
    }
    try {
      const estimatedPoints = await this.messenger.call(
        'RewardsDataService:estimatePoints',
        request,
      );

      // Track successful estimate in history for Customer Support diagnostics
      // Wrapped in its own try-catch so history tracking failures don't affect the main functionality
      try {
        this.addPointsEstimateToHistory(request, estimatedPoints);
      } catch (historyError) {
        log.error(
          'RewardsController: Failed to add points estimate to history:',
          historyError instanceof Error
            ? historyError.message
            : String(historyError),
        );
      }

      return estimatedPoints;
    } catch (error) {
      log.error(
        'RewardsController: Failed to estimate points:',
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  }

  /**
   * Add a successful points estimate to the history for Customer Support diagnostics.
   * Maintains a bounded history of the last N estimates.
   *
   * @param request - The estimate request containing activity details
   * @param response - The estimated points response
   */
  addPointsEstimateToHistory(
    request: EstimatePointsDto,
    response: EstimatedPointsDto,
  ): void {
    const { activityContext } = request;

    const entry: PointsEstimateHistoryEntry = {
      timestamp: Date.now(),
      requestActivityType: request.activityType,
      requestAccount: request.account,
      // Swap context fields (if applicable) - flattened for easier diagnostics
      ...(activityContext.swapContext && {
        requestSwapSrcAssetId: activityContext.swapContext.srcAsset.id,
        requestSwapSrcAssetAmount: activityContext.swapContext.srcAsset.amount,
        requestSwapSrcAssetUsdPrice:
          activityContext.swapContext.srcAsset.usdPrice,
        requestSwapDestAssetId: activityContext.swapContext.destAsset.id,
        requestSwapDestAssetAmount:
          activityContext.swapContext.destAsset.amount,
        requestSwapDestAssetUsdPrice:
          activityContext.swapContext.destAsset.usdPrice,
        requestSwapFeeAssetId: activityContext.swapContext.feeAsset.id,
        requestSwapFeeAssetAmount: activityContext.swapContext.feeAsset.amount,
        requestSwapFeeAssetUsdPrice:
          activityContext.swapContext.feeAsset.usdPrice,
      }),
      // Perps context fields (if applicable)
      ...(activityContext.perpsContext &&
        !Array.isArray(activityContext.perpsContext) && {
          requestPerpsType: activityContext.perpsContext.type,
          requestPerpsUsdFeeValue: activityContext.perpsContext.usdFeeValue,
          requestPerpsCoin: activityContext.perpsContext.coin,
        }),
      // Shield context fields (if applicable)
      ...(activityContext.shieldContext && {
        requestShieldRecurringInterval:
          activityContext.shieldContext.recurringInterval,
      }),
      // Response fields
      responsePointsEstimate: response.pointsEstimate,
      responseBonusBips: response.bonusBips,
    };

    this.update((state: RewardsControllerState) => {
      // Add new entry at the beginning (most recent first)
      state.rewardsPointsEstimateHistory.unshift(entry);

      // Keep only the last N entries
      if (
        state.rewardsPointsEstimateHistory.length >
        MAX_POINTS_ESTIMATE_HISTORY_ENTRIES
      ) {
        state.rewardsPointsEstimateHistory =
          state.rewardsPointsEstimateHistory.slice(
            0,
            MAX_POINTS_ESTIMATE_HISTORY_ENTRIES,
          );
      }
    });
  }

  /**
   * Check if the rewards feature is enabled via feature flag
   *
   * @returns boolean - True if rewards feature is enabled, false otherwise
   */
  isRewardsFeatureEnabled(): boolean {
    return !this.#isDisabled();
  }

  /**
   * Check if the VIP feature is enabled.
   *
   * VIP surfaces (the VIP referral tag, VIP fee discounts) require both the
   * rewards feature to be on AND the VIP program flag to be enabled locally.
   *
   * @returns boolean - True if the VIP feature is enabled, false otherwise
   */
  isVipFeatureEnabled(): boolean {
    if (!this.isRewardsFeatureEnabled()) {
      return false;
    }
    if (this.#isVipDisabled()) {
      return false;
    }
    return true;
  }

  /**
   * Get season metadata with caching. This fetches and caches the season metadata including id, name, dates, and tiers.
   *
   * @param type - The type of season to get
   * @returns Promise<SeasonDtoState> - The season metadata
   */
  async getSeasonMetadata(
    type: 'current' | 'next' | 'previous' = 'current',
  ): Promise<SeasonDtoState> {
    const result = await wrapWithCache<SeasonDtoState>({
      key: type,
      ttl: SEASON_METADATA_CACHE_THRESHOLD_MS,
      readCache: (key) => {
        const cached = this.state.rewardsSeasons[key] || undefined;
        if (!cached) {
          return undefined;
        }
        return {
          payload: cached,
          lastFetched: cached.lastFetched,
        };
      },

      fetchFresh: async () => {
        // Get discover seasons to find if this season has a valid start date
        const discoverSeasons = (await this.messenger.call(
          'RewardsDataService:getDiscoverSeasons',
        )) as DiscoverSeasonsDto;

        // Check if the requested season is either current or next
        let seasonInfo = null;
        if (type === 'current') {
          seasonInfo = discoverSeasons.current;
        } else if (type === 'next') {
          seasonInfo = discoverSeasons.next;
        } else if (type === 'previous') {
          seasonInfo = discoverSeasons.previous;
        }

        // If found with valid start date, fetch metadata and populate cache
        if (seasonInfo?.startDate) {
          // Fetch season metadata
          const seasonMetadata = (await this.messenger.call(
            'RewardsDataService:getSeasonMetadata',
            seasonInfo.id,
          )) as SeasonMetadataDto;

          // Convert to state format
          const seasonStateFromMetadata = this.#convertSeasonToState({
            id: seasonMetadata.id,
            name: seasonMetadata.name,
            startDate: seasonMetadata.startDate,
            endDate: seasonMetadata.endDate,
            tiers: seasonMetadata.tiers,
          });

          // Add lastFetched timestamp

          const seasonStateWithTimestamp = {
            ...seasonStateFromMetadata,
            lastFetched: Date.now(),
          };

          return seasonStateWithTimestamp;
        }

        throw new Error(
          `No valid season metadata could be found for type: ${type}`,
        );
      },

      writeCache: (key, value) => {
        this.update((state: RewardsControllerState) => {
          state.rewardsSeasons[key] = value;

          state.rewardsSeasons[value.id] = value;
        });
      },
    });

    return result;
  }

  /**
   * Get season status with caching
   *
   * @param subscriptionId - The subscription ID for authentication
   * @param seasonId - The ID of the season to get status for
   * @returns Promise<SeasonStatusState> - The season status data
   */
  async getSeasonStatus(
    subscriptionId: string,
    seasonId: string,
  ): Promise<SeasonStatusState | null> {
    if (!this.isRewardsFeatureEnabled()) {
      return null;
    }

    const season = this.state.rewardsSeasons[seasonId];
    if (!season) {
      throw new Error(
        `Failed to get season status: season not found for seasonId: ${seasonId}`,
      );
    }

    const result = await wrapWithCache<SeasonStatusState>({
      key: this.#createSeasonSubscriptionCompositeKey(seasonId, subscriptionId),
      ttl: SEASON_STATUS_CACHE_THRESHOLD_MS,
      readCache: (key) => {
        const cached = this.state.rewardsSeasonStatuses[key] || undefined;
        if (!cached) {
          return undefined;
        }
        return { payload: cached, lastFetched: cached.lastFetched };
      },
      fetchFresh: async () => {
        try {
          const seasonState = await this.#withAuthRetry(() => {
            const subscriptionToken =
              this.#getSubscriptionToken(subscriptionId);
            if (!subscriptionToken) {
              throw new AuthorizationFailedError(
                `No subscription token found for subscription ID: ${subscriptionId}`,
              );
            }
            return this.messenger.call(
              'RewardsDataService:getSeasonStatus',
              seasonId,
              subscriptionToken,
            );
          }, subscriptionId);
          const seasonStatus = this.convertToSeasonStatusDto(
            season,
            seasonState,
          );
          return this.#convertSeasonStatusToSubscriptionState(seasonStatus);
        } catch (error) {
          if (error instanceof SeasonNotFoundError) {
            this.update((state: RewardsControllerState) => {
              state.rewardsSeasons = {};
            });
            throw error;
          }
          throw error;
        }
      },
      writeCache: (key, subscriptionSeasonStatus) => {
        this.update((state: RewardsControllerState) => {
          // Update season status with composite key
          state.rewardsSeasonStatuses[key] = subscriptionSeasonStatus;
        });
      },
    });

    return result;
  }

  invalidateSubscriptionAndAccounts(subscriptionId: string): void {
    Object.entries(this.state.rewardsAccounts).forEach(
      ([caipAccount, accountState]) => {
        if (accountState.subscriptionId === subscriptionId) {
          const [, , address] = caipAccount.split(':');
          if (address) {
            invalidateOptInStatusRead(this.#optInStatusReads, address);
          }
        }
      },
    );
    if (this.state.rewardsActiveAccount?.subscriptionId === subscriptionId) {
      const [, , activeAddress] =
        this.state.rewardsActiveAccount.account.split(':');
      if (activeAddress) {
        invalidateOptInStatusRead(this.#optInStatusReads, activeAddress);
      }
    }

    this.update((state: RewardsControllerState) => {
      delete state.rewardsSubscriptions[subscriptionId];

      Object.entries(state.rewardsAccounts).forEach(
        ([caipAccount, accountState]) => {
          if (accountState.subscriptionId === subscriptionId) {
            state.rewardsAccounts[caipAccount as CaipAccountId] = {
              ...accountState,
              hasOptedIn: false,
              subscriptionId: null,
              perpsFeeDiscount: null,
              lastPerpsDiscountRateFetched: null,
              lastFreshOptInStatusCheck: null,
            };
          }
        },
      );

      if (state.rewardsActiveAccount?.subscriptionId === subscriptionId) {
        state.rewardsActiveAccount = {
          ...state.rewardsActiveAccount,
          hasOptedIn: false,
          subscriptionId: null,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
          lastFreshOptInStatusCheck: null,
        };
      }

      delete state.rewardsSubscriptionTokens[subscriptionId];
      delete state.rewardsVipPerpsFees[subscriptionId];
    });

    log.debug(
      'RewardsController: Invalidated subscription and accounts',
      subscriptionId,
    );
  }

  /**
   * Perform the complete opt-in process for rewards
   *
   * @param accounts - The accounts to opt in
   */
  async optIn(accounts: InternalAccount[]): Promise<string | null> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();
    if (!rewardsEnabled) {
      return null;
    }

    if (!accounts || accounts.length === 0) {
      return null;
    }

    // Sort accounts using utility function
    const sortedAccounts = sortAccounts(accounts);

    // Try to opt in iteratively
    let successfulAccount: InternalAccount | null = null;
    let optinResult: {
      subscription: SubscriptionDto;
      sessionId: string;
    } | null = null;

    for (const accountToTry of sortedAccounts) {
      try {
        optinResult = await this.#optIn(accountToTry);
      } catch (error) {
        // Hardware wallet errors must propagate — the user explicitly interacted with their device
        if (isHardwareAccount(accountToTry)) {
          throw error;
        }
        // Allow one failure to pass through for non-hardware accounts
      }

      if (optinResult) {
        successfulAccount = accountToTry;
        break;
      }
    }

    if (!successfulAccount || !optinResult) {
      throw new Error('Failed to opt in any account from the account group');
    }

    // Link all other accounts to the successful subscription
    const remainingAccounts = sortedAccounts.filter(
      (accountToFilter: InternalAccount) =>
        accountToFilter.address !== successfulAccount?.address,
    );

    if (remainingAccounts.length > 0) {
      await this.linkAccountsToSubscriptionCandidate(remainingAccounts);
    }

    return optinResult?.subscription.id || null;
  }

  /**
   * Private method to perform opt-in for a single internal account (using mobile opt-in logic)
   *
   * @param account - The internal account to opt in
   * @returns Promise with subscription data or null if failed
   */
  async #optIn(
    account: InternalAccount,
  ): Promise<{ subscription: SubscriptionDto; sessionId: string } | null> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();
    if (!rewardsEnabled) {
      return null;
    }
    // Generate timestamp and sign the message for mobile optin
    let timestamp = Math.floor(Date.now() / 1000);
    let { signature, challenge } = await this.#signRewardsMessage(
      account,
      timestamp,
    );
    let retryAttempt = 0;
    const MAX_RETRY_ATTEMPTS = 1;
    const executeMobileOptin = async (
      ts: number,
      sig: string,
      chal?: ChallengeDto,
    ): Promise<LoginResponseDto> => {
      try {
        if (chal) {
          return await this.messenger.call('RewardsDataService:siweLogin', {
            challengeId: chal.id,
            signature: sig as `0x${string}`,
          });
        }
        return await this.messenger.call('RewardsDataService:mobileOptin', {
          account: account.address,
          timestamp: ts,
          signature: sig as `0x${string}`,
        });
      } catch (error) {
        // Check if it's an InvalidTimestampError and we haven't exceeded retry attempts
        if (
          error instanceof InvalidTimestampError &&
          retryAttempt < MAX_RETRY_ATTEMPTS
        ) {
          retryAttempt += 1;
          // Use the timestamp from the error for retry
          timestamp = error.timestamp;
          const { signature: newSignature, challenge: newChallenge } =
            await this.#signRewardsMessage(account, timestamp);
          signature = newSignature;
          challenge = newChallenge;
          return await executeMobileOptin(timestamp, signature, newChallenge);
        }
        // Check if it's an AccountAlreadyRegisteredError
        if (error instanceof AccountAlreadyRegisteredError) {
          // Try to perform silent auth for this account
          const subscriptionId = await this.performSilentAuth(
            account,
            false,
            false,
            challenge ? { signature, challenge } : null,
          );

          // If silent auth returned a subscription ID, recover with login response
          if (
            subscriptionId &&
            this.state.rewardsSubscriptions[subscriptionId]
          ) {
            const subscription =
              this.state.rewardsSubscriptions[subscriptionId];
            const subscriptionToken =
              this.#getSubscriptionToken(subscriptionId);
            if (subscriptionToken) {
              return {
                sessionId: subscriptionToken,
                subscription,
              };
            }
          }
        }
        throw error;
      }
    };

    const optinResponse = await executeMobileOptin(
      timestamp,
      signature,
      challenge,
    );
    // Store the subscription token for authenticated requests
    if (optinResponse.subscription?.id && optinResponse.sessionId) {
      this.#storeSubscriptionToken(
        optinResponse.subscription.id,
        optinResponse.sessionId,
      );
    }
    invalidateOptInStatusRead(this.#optInStatusReads, account.address);
    // Update state with opt-in response data
    this.update((state) => {
      const caipAccount: CaipAccountId | null =
        this.convertInternalAccountToCaipAccountId(account);
      if (!caipAccount) {
        return;
      }
      const accountState: RewardsAccountState = {
        account: caipAccount,
        hasOptedIn: true,
        subscriptionId: optinResponse.subscription.id,
        perpsFeeDiscount: null,
        lastPerpsDiscountRateFetched: null,
      };
      if (
        state.rewardsActiveAccount &&
        state.rewardsActiveAccount.account === caipAccount
      ) {
        state.rewardsActiveAccount = accountState;
      }

      state.rewardsAccounts[caipAccount] = accountState;
      if (
        optinResponse?.subscription?.id &&
        !state.rewardsSubscriptions[optinResponse.subscription.id]?.candidateAt
      ) {
        const candidateAt =
          Object.keys(state.rewardsSubscriptions ?? {}).length > 0
            ? new Date()
            : INITIAL_DEVICE_SUBSCRIPTION_CANDIDATE_AT;
        optinResponse.subscription.candidateAt = candidateAt.toISOString();
      }
      state.rewardsSubscriptions[optinResponse.subscription.id] =
        optinResponse.subscription;
    });
    return {
      subscription: optinResponse.subscription,
      sessionId: optinResponse.sessionId,
    };
  }

  /**
   * Get geo rewards metadata including location and opt-in support status
   *
   * @returns Promise<GeoRewardsMetadata> - The geo rewards metadata
   */
  async getGeoRewardsMetadata(): Promise<RewardsGeoMetadata> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();
    if (!rewardsEnabled) {
      return {
        geoLocation: 'UNKNOWN',
        optinAllowedForGeo: false,
      };
    }

    if (this.#geoLocation) {
      return this.#geoLocation;
    }

    try {
      // Get geo location from data service
      const geoLocation = await this.messenger.call(
        'RewardsDataService:fetchGeoLocation',
      );

      // Check if the location is supported (not in blocked regions)
      const optinAllowedForGeo = !DEFAULT_BLOCKED_REGIONS.some(
        (blockedRegion) => geoLocation.startsWith(blockedRegion),
      );

      const result: RewardsGeoMetadata = {
        geoLocation,
        optinAllowedForGeo,
      };

      this.#geoLocation = result;
      return result;
    } catch (error) {
      // Return fallback metadata on error
      return {
        geoLocation: 'UNKNOWN',
        optinAllowedForGeo: true,
      };
    }
  }

  /**
   * Get subscription ID from primary wallet account group accounts
   * Validates that hardware wallet accounts are authenticated if opted in
   *
   * @param primaryWalletGroupAccounts - Optional list of internal accounts from the primary account group of the active wallet
   * @returns Promise<string | null> - The subscription ID or null if none found
   * @throws Error if a hardware wallet account is opted in but not authenticated
   */
  async getPrimaryWalletSubscriptionId(
    primaryWalletGroupAccounts?: InternalAccount[],
  ): Promise<string | null> {
    if (
      !primaryWalletGroupAccounts ||
      primaryWalletGroupAccounts.length === 0
    ) {
      return null;
    }

    await this.getOptInStatus({
      addresses: primaryWalletGroupAccounts.map((account) => account.address),
    });

    for (const account of primaryWalletGroupAccounts) {
      const caipAccount = this.convertInternalAccountToCaipAccountId(account);
      if (caipAccount) {
        const accountState = this.#getAccountState(caipAccount);
        if (
          accountState?.hasOptedIn &&
          accountState.subscriptionId === null &&
          isHardwareAccount(account)
        ) {
          throw new Error(
            'Primary wallet account group has opted in but is not authenticated yet',
          );
        } else if (accountState?.subscriptionId) {
          // Prefer the subscription ID of the primary/first account group of the active wallet if it exists
          return accountState.subscriptionId;
        }
      }
    }

    return null;
  }

  /**
   * Get candidate subscription ID with fallback logic
   *
   * @param primaryWalletGroupAccounts - Optional list of internal accounts from the primary account group of the active wallet
   * @returns Promise<string | null> - The subscription ID or null if none found
   */
  async getCandidateSubscriptionId(
    primaryWalletGroupAccounts?: InternalAccount[],
  ): Promise<string | null> {
    if (!this.isRewardsFeatureEnabled()) {
      return null;
    }

    // First, check if there's an active account with a subscription
    if (this.state.rewardsActiveAccount?.subscriptionId) {
      return this.state.rewardsActiveAccount.subscriptionId;
    }

    // Check if any of the provided accounts are opted in but have no subscription ID
    const primaryWalletSubscriptionId =
      await this.getPrimaryWalletSubscriptionId(primaryWalletGroupAccounts);

    if (primaryWalletSubscriptionId) {
      return primaryWalletSubscriptionId;
    }

    // Fallback to the first subscription ID from the subscriptions map
    const subscriptionIds = Object.keys(this.state.rewardsSubscriptions);
    if (subscriptionIds.length === 1) {
      return subscriptionIds[0];
    } else if (subscriptionIds.length > 1) {
      const sortedSubscriptions = Object.values(
        this.state.rewardsSubscriptions,
      ).sort((subscriptionA, subscriptionB) => {
        try {
          const priorityA =
            subscriptionA?.candidateAt || subscriptionA?.createdAt;
          const priorityB =
            subscriptionB?.candidateAt || subscriptionB?.createdAt;

          return new Date(priorityA).getTime() - new Date(priorityB).getTime();
        } catch {
          return 0;
        }
      });
      if (sortedSubscriptions.length > 0) {
        return sortedSubscriptions[0].id;
      }
      return subscriptionIds[0];
    }

    // If no subscriptions found, call optinstatus for all internal accounts
    let optInStatusResponse: OptInStatusDto | undefined;
    let supportedAccounts: InternalAccount[] = [];
    try {
      const allAccounts = this.messenger.call(
        'AccountsController:listMultichainAccounts',
      );

      // Extract addresses from internal accounts using isOptInSupported
      supportedAccounts =
        allAccounts?.filter((account: InternalAccount) =>
          this.isOptInSupported(account),
        ) || [];
      if (!supportedAccounts || supportedAccounts.length === 0) {
        return null;
      }

      const addresses = supportedAccounts.map(
        (account: InternalAccount) => account.address,
      );

      // Call opt-in status check
      optInStatusResponse = await this.getOptInStatus({ addresses });
      if (!optInStatusResponse?.ois?.filter((ois: boolean) => ois).length) {
        return null;
      }

      // Loop through all accounts that have opted in (ois[i] === true)
      // Only process the first 10 accounts with a 500ms delay between each
      const maxSilentAuthAttempts = Math.min(
        10,
        optInStatusResponse.ois.length,
      );
      let silentAuthAttempts = 0;
      for (let i = 0; i < supportedAccounts.length; i++) {
        if (silentAuthAttempts > maxSilentAuthAttempts) {
          break;
        }
        const account = supportedAccounts[i];
        if (!account || optInStatusResponse.ois[i] === false) {
          continue;
        }
        // Defensive: Ensure sids is an array and i is within bounds
        let subscriptionId =
          Array.isArray(optInStatusResponse?.sids) &&
          i < optInStatusResponse.sids.length
            ? optInStatusResponse.sids[i]
            : null;
        const sessionToken = subscriptionId
          ? this.state.rewardsSubscriptionTokens[subscriptionId]
          : undefined;
        if (
          subscriptionId &&
          Boolean(sessionToken) &&
          this.state.rewardsSubscriptions[subscriptionId]
        ) {
          return subscriptionId;
        }
        try {
          if (isHardwareAccount(account)) {
            continue;
          }
          silentAuthAttempts += 1;
          subscriptionId = await this.performSilentAuth(
            account,
            false, // shouldBecomeActiveAccount = false
            false, // respectSkipSilentAuth = false
          );
          if (subscriptionId) {
            return subscriptionId;
          }
        } catch (error) {
          // Continue to next account if this one fails
          log.error(
            'RewardsController: Silent auth failed for account during candidate search:',
            account.address,
            error instanceof Error ? error.message : String(error),
          );
        }
      }
    } catch (error) {
      log.error(
        'RewardsController: Failed to get candidate subscription ID:',
        error instanceof Error ? error.message : String(error),
      );
    }

    // Only throw if there are opted-in accounts but none are hot wallets
    if (optInStatusResponse?.ois) {
      const hasOptedInHotWallet = supportedAccounts.some(
        (account, i) =>
          optInStatusResponse.ois[i] && account && !isHardwareAccount(account),
      );

      if (hasOptedInHotWallet) {
        throw new Error(
          'No candidate subscription ID found after all silent auth attempts. There is an opted in account but we cannot use it to fetch the season status.',
        );
      }
    }

    // Subscription id was found but only hardware wallets were opted in,
    //  we can't silently auth so users will have to opt in again.
    return null;
  }

  /**
   * Link an account to a subscription via mobile join
   *
   * @param account - The account to link to the subscription
   * @param invalidateRelatedData - Whether to invalidate related cache data
   * @param primaryWalletGroupAccounts - Optional list of internal accounts from the primary account group of the active wallet
   * @returns Promise<boolean> - The updated subscription information
   */
  async linkAccountToSubscriptionCandidate(
    account: InternalAccount,
    invalidateRelatedData: boolean = true,
    primaryWalletGroupAccounts?: InternalAccount[],
  ): Promise<boolean> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();
    if (!rewardsEnabled) {
      return false;
    }

    // Convert account to CAIP format
    const caipAccount = this.convertInternalAccountToCaipAccountId(account);
    if (!caipAccount) {
      throw new Error('Failed to convert account to CAIP-10 format');
    }

    // Check if account already has a subscription (short-circuit)
    const existingAccountState = this.#getAccountState(caipAccount);
    if (existingAccountState?.subscriptionId) {
      const existingSubscription =
        this.state.rewardsSubscriptions[existingAccountState.subscriptionId];
      if (existingSubscription) {
        return true;
      }
    }

    // Get candidate subscription ID using the new method
    const candidateSubscriptionId = await this.getCandidateSubscriptionId(
      primaryWalletGroupAccounts,
    );
    if (!candidateSubscriptionId) {
      throw new Error('No valid subscription found to link account to');
    }

    if (!this.isOptInSupported(account)) {
      return false;
    }

    try {
      // Generate timestamp and sign the message for mobile join
      let timestamp = Math.floor(Date.now() / 1000);
      let { signature, challenge } = await this.#signRewardsMessage(
        account,
        timestamp,
      );
      let retryAttempt = 0;
      const MAX_RETRY_ATTEMPTS = 1;

      // Function to execute the mobile join call
      const executeMobileJoin = async (
        ts: number,
        sig: string,
        chal?: ChallengeDto,
      ): Promise<SubscriptionDto> => {
        try {
          const subscriptionToken = this.#getSubscriptionToken(
            candidateSubscriptionId,
          );
          if (!subscriptionToken) {
            throw new Error(
              `No subscription token found for subscription ID: ${candidateSubscriptionId}`,
            );
          }
          if (chal) {
            return (await this.messenger.call(
              'RewardsDataService:siweJoin',
              {
                challengeId: chal.id,
                signature: sig as `0x${string}`,
              },
              subscriptionToken,
            )) as SubscriptionDto;
          }
          return (await this.messenger.call(
            'RewardsDataService:mobileJoin',
            {
              account: account.address,
              timestamp: ts,
              signature: sig as `0x${string}`,
            },
            subscriptionToken,
          )) as SubscriptionDto;
        } catch (error) {
          // Check if it's an InvalidTimestampError and we haven't exceeded retry attempts
          if (
            error instanceof InvalidTimestampError &&
            retryAttempt < MAX_RETRY_ATTEMPTS
          ) {
            retryAttempt += 1;
            // Use the timestamp from the error for retry
            timestamp = error.timestamp;
            const { signature: newSignature, challenge: newChallenge } =
              await this.#signRewardsMessage(account, timestamp);
            signature = newSignature;
            challenge = newChallenge;
            return await executeMobileJoin(timestamp, signature, challenge);
          }
          if (error instanceof AccountAlreadyRegisteredError) {
            // Try to perform silent auth for this account
            const subscriptionId = await this.performSilentAuth(
              account,
              false,
              false,
              challenge ? { signature, challenge } : null,
            );

            // If silent auth returned a subscription ID, return the subscription from cache
            if (
              subscriptionId &&
              this.state.rewardsSubscriptions[subscriptionId]
            ) {
              return this.state.rewardsSubscriptions[subscriptionId];
            }
          }
          throw error;
        }
      };

      // Call mobile join via messenger with retry logic
      const updatedSubscription: SubscriptionDto = await executeMobileJoin(
        timestamp,
        signature,
        challenge,
      );

      invalidateOptInStatusRead(this.#optInStatusReads, account.address);
      // Update store with accounts and subscriptions (but not activeAccount)
      this.update((state: RewardsControllerState) => {
        // Update accounts state
        state.rewardsAccounts[caipAccount] = {
          account: caipAccount,
          hasOptedIn: true, // via linking this is now opted in.
          subscriptionId: updatedSubscription.id,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        };
        if (state.rewardsActiveAccount?.account === caipAccount) {
          state.rewardsActiveAccount = state.rewardsAccounts[caipAccount];
        }
      });

      // Only invalidate related data if requested
      if (invalidateRelatedData) {
        // Invalidate cache for the linked account
        this.invalidateSubscriptionCache(updatedSubscription.id);

        // Emit event to trigger UI refresh
        this.messenger.publish('RewardsController:accountLinked', {
          subscriptionId: updatedSubscription.id,
          account: caipAccount,
        });
      }

      return true;
    } catch (error) {
      log.error(
        'RewardsController: Failed to link account to subscription',
        caipAccount,
        candidateSubscriptionId,
        error,
      );
      return false;
    }
  }

  /**
   * Link multiple accounts to a subscription candidate
   *
   * @param accounts - Array of accounts to link to the subscription
   * @param primaryWalletGroupAccounts - Optional list of internal accounts from the primary account group of the active wallet
   */
  async linkAccountsToSubscriptionCandidate(
    accounts: InternalAccount[],
    primaryWalletGroupAccounts?: InternalAccount[],
  ): Promise<{ account: InternalAccount; success: boolean }[]> {
    const rewardsEnabled = this.isRewardsFeatureEnabled();
    if (!rewardsEnabled) {
      return accounts.map((account) => ({ account, success: false }));
    }

    if (accounts.length === 0) {
      return [];
    }

    let lastSuccessfullyLinked: RewardsAccountState | null = null;
    const results: { account: InternalAccount; success: boolean }[] = [];

    for (const accountToLink of accounts) {
      try {
        const caipAccountAccountToLink =
          this.convertInternalAccountToCaipAccountId(accountToLink);
        const existingAccountState = this.#getAccountState(
          caipAccountAccountToLink as CaipAccountId,
        );
        if (existingAccountState?.subscriptionId) {
          continue;
        }

        const success = await this.linkAccountToSubscriptionCandidate(
          accountToLink,
          false, // we will invalidate at the end of the loop
          primaryWalletGroupAccounts,
        );

        if (success) {
          const accountStateForLinked = this.#getAccountState(
            caipAccountAccountToLink as CaipAccountId,
          );
          if (accountStateForLinked) {
            lastSuccessfullyLinked = accountStateForLinked;
          }
          results.push({ account: accountToLink, success });
        } else {
          results.push({ account: accountToLink, success: false });
        }
      } catch {
        // Continue with other accounts even if one fails
        results.push({ account: accountToLink, success: false });
      }
    }

    // Invalidate cache and emit event if at least one account was successfully linked
    if (lastSuccessfullyLinked?.subscriptionId) {
      // Invalidate cache for the linked account
      this.invalidateSubscriptionCache(lastSuccessfullyLinked.subscriptionId);

      // Emit event to trigger UI refresh
      this.messenger.publish('RewardsController:accountLinked', {
        subscriptionId: lastSuccessfullyLinked.subscriptionId,
        account: lastSuccessfullyLinked.account,
      });
    }

    return results;
  }

  /**
   * Invalidate cached data for a subscription
   *
   * @param subscriptionId - The subscription ID to invalidate cache for
   * @param seasonId - The season ID (defaults to current season)
   */
  invalidateSubscriptionCache(subscriptionId: string, seasonId?: string): void {
    if (seasonId) {
      // Invalidate specific season
      const compositeKey = this.#createSeasonSubscriptionCompositeKey(
        seasonId,
        subscriptionId,
      );
      this.update((state: RewardsControllerState) => {
        delete state.rewardsSeasonStatuses[compositeKey];
      });
    } else {
      // Invalidate all seasons for this subscription
      this.update((state: RewardsControllerState) => {
        Object.keys(state.rewardsSeasonStatuses).forEach((key) => {
          if (key.includes(subscriptionId)) {
            delete state.rewardsSeasonStatuses[key];
          }
        });
      });
    }
  }
}

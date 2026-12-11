/**
 * @jest-environment node
 */
import log from 'loglevel';
import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';
import { EthAccountType } from '@metamask/keyring-api';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import { CaipAccountId } from '@metamask/utils';
import { SnapControllerHandleRequestAction } from '@metamask/snaps-controllers';
import {
  AccountTreeControllerGetAccountsFromSelectedAccountGroupAction,
  AccountTreeControllerSelectedAccountGroupChangeEvent,
} from '@metamask/account-tree-controller';
import {
  AccountsControllerGetSelectedMultichainAccountAction,
  AccountsControllerListMultichainAccountsAction,
} from '@metamask/accounts-controller';
import {
  KeyringControllerSignPersonalMessageAction,
  KeyringControllerUnlockEvent,
} from '@metamask/keyring-controller';
import {
  RECURRING_INTERVALS,
  RecurringInterval,
} from '@metamask/subscription-controller';
import { HardwareKeyringType } from '../../../../shared/constants/hardware-wallets';
import { getRootMessenger } from '../../lib/messenger';
import {
  EstimatedPointsDto,
  EstimatePointsDto,
  SeasonDtoState,
} from '../../../../shared/types/rewards';
import {
  RewardsControllerActions,
  RewardsControllerEvents,
  RewardsControllerMessenger,
} from './rewards-controller.types';
import {
  RewardsController,
  getRewardsControllerDefaultState,
  wrapWithCache,
  DEFAULT_BLOCKED_REGIONS,
} from './rewards-controller';
import type {
  RewardsControllerState,
  RewardsAccountState,
  SeasonTierDto,
  LoginResponseDto,
  DiscoverSeasonsDto,
  SeasonMetadataDto,
  SeasonStateDto,
  SubscriptionDto,
  ChallengeDto,
  VipFeesResponseDto,
} from './rewards-controller.types';
import {
  InvalidTimestampError,
  AccountAlreadyRegisteredError,
  AuthorizationFailedError,
  SeasonNotFoundError,
} from './rewards-data-service';
import {
  RewardsDataServiceEstimatePointsAction,
  RewardsDataServiceFetchGeoLocationAction,
  RewardsDataServiceGetDiscoverSeasonsAction,
  RewardsDataServiceGetOptInStatusAction,
  RewardsDataServiceGetSeasonMetadataAction,
  RewardsDataServiceGetSeasonStatusAction,
  RewardsDataServiceGetVipFeesAction,
  RewardsDataServiceLoginAction,
  RewardsDataServiceMobileJoinAction,
  RewardsDataServiceMobileOptinAction,
  RewardsDataServiceGenerateChallengeAction,
  RewardsDataServiceSiweLoginAction,
  RewardsDataServiceSiweJoinAction,
} from './rewards-data-service-method-action-types';

type AllActions = MessengerActions<RewardsControllerMessenger>;

type AllEvents = MessengerEvents<RewardsControllerMessenger>;

// Mock loglevel
jest.mock('loglevel', () => ({
  error: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
}));

// Test constants
const MOCK_ACCOUNT_ADDRESS = '0x1234567890123456789012345678901234567890';
const MOCK_ACCOUNT_ADDRESS_ALT = '0x1234567890123456789012345678901234567891';
const MOCK_CAIP_ACCOUNT: CaipAccountId =
  'eip155:1:0x1234567890123456789012345678901234567890' as CaipAccountId;
const MOCK_SUBSCRIPTION_ID = 'sub_12345';
const MOCK_SESSION_TOKEN = 'session_token_123';
const MOCK_SEASON_ID = 'season_123';

const MOCK_INTERNAL_ACCOUNT: InternalAccount = {
  id: 'account-1',
  address: MOCK_ACCOUNT_ADDRESS,
  type: EthAccountType.Eoa,
  scopes: ['eip155:1'],
  options: {},
  methods: [],
  metadata: {
    name: 'Test Account',
    keyring: {
      type: 'HD Key Tree',
    },
    importTime: Date.now(),
  },
};

const MOCK_SUBSCRIPTION: SubscriptionDto = {
  id: MOCK_SUBSCRIPTION_ID,
  referralCode: 'REF123',
  accounts: [
    {
      address: MOCK_ACCOUNT_ADDRESS,
      chainId: 1,
    },
  ],
  createdAt: new Date().toISOString(),
  candidateAt: new Date().toISOString(),
};

const MOCK_LOGIN_RESPONSE: LoginResponseDto = {
  sessionId: MOCK_SESSION_TOKEN,
  subscription: MOCK_SUBSCRIPTION,
};

const MOCK_SEASON_TIERS: SeasonTierDto[] = [
  {
    id: 'tier-1',
    name: 'Bronze',
    pointsNeeded: 0,
    levelNumber: '1',
    image: {
      lightModeUrl: 'https://example.com/bronze-light.png',
      darkModeUrl: 'https://example.com/bronze-dark.png',
    },
    rewards: [],
  },
  {
    id: 'tier-2',
    name: 'Silver',
    pointsNeeded: 100,
    levelNumber: '2',
    image: {
      lightModeUrl: 'https://example.com/silver-light.png',
      darkModeUrl: 'https://example.com/silver-dark.png',
    },
    rewards: [],
  },
  {
    id: 'tier-3',
    name: 'Gold',
    pointsNeeded: 500,
    levelNumber: '3',
    image: {
      lightModeUrl: 'https://example.com/gold-light.png',
      darkModeUrl: 'https://example.com/gold-dark.png',
    },
    rewards: [],
  },
];

const MOCK_SEASON_METADATA: SeasonMetadataDto = {
  id: MOCK_SEASON_ID,
  name: 'Season 1',
  startDate: new Date('2024-01-01T00:00:00.000Z'),
  endDate: new Date('2024-12-31T23:59:59.999Z'),
  tiers: MOCK_SEASON_TIERS,
  activityTypes: [],
};

const MOCK_SEASON_STATE: SeasonStateDto = {
  balance: 250,
  currentTierId: 'tier-2',
  updatedAt: new Date('2024-06-01T00:00:00.000Z'),
};

type WithControllerCallback<ReturnValue> = ({
  controller,
  messenger,
  mockMessengerCall,
}: {
  controller: RewardsController;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  messenger: Messenger<any, any>;
  mockMessengerCall: jest.Mock;
}) => ReturnValue | Promise<ReturnValue>;

type WithControllerArgs<ReturnValue> = [
  {
    state?: Partial<RewardsControllerState>;
    isDisabled?: boolean;
    isVipDisabled?: boolean;
  },
  WithControllerCallback<ReturnValue>,
];

async function withController<ReturnValue>(
  ...args: WithControllerArgs<ReturnValue>
): Promise<ReturnValue> {
  const [options, fn] = args;
  const { state, isDisabled = false, isVipDisabled = false } = options;

  type TestAllowedActions =
    | AccountsControllerGetSelectedMultichainAccountAction
    | AccountsControllerListMultichainAccountsAction
    | KeyringControllerSignPersonalMessageAction
    | RewardsDataServiceLoginAction
    | RewardsDataServiceEstimatePointsAction
    | RewardsDataServiceGetSeasonStatusAction
    | RewardsDataServiceFetchGeoLocationAction
    | RewardsDataServiceMobileOptinAction
    | RewardsDataServiceMobileJoinAction
    | RewardsDataServiceGetOptInStatusAction
    | RewardsDataServiceGetSeasonMetadataAction
    | RewardsDataServiceGetDiscoverSeasonsAction
    | RewardsDataServiceGenerateChallengeAction
    | RewardsDataServiceGetVipFeesAction
    | RewardsDataServiceSiweLoginAction
    | RewardsDataServiceSiweJoinAction
    | AccountTreeControllerGetAccountsFromSelectedAccountGroupAction
    | SnapControllerHandleRequestAction;

  type TestAllowedEvents =
    | KeyringControllerUnlockEvent
    | AccountTreeControllerSelectedAccountGroupChangeEvent;

  const messenger = getRootMessenger<
    RewardsControllerActions | TestAllowedActions,
    RewardsControllerEvents | TestAllowedEvents
  >();

  const controllerMessenger = new Messenger<
    'RewardsController',
    AllActions,
    AllEvents,
    typeof messenger
  >({
    namespace: 'RewardsController',
    parent: messenger,
  });
  messenger.delegate({
    messenger: controllerMessenger,
    actions: [
      'RewardsDataService:login',
      'RewardsDataService:estimatePoints',
      'RewardsDataService:getOptInStatus',
      'RewardsDataService:mobileOptin',
      'RewardsDataService:mobileJoin',
      'RewardsDataService:siweLogin',
      'RewardsDataService:siweJoin',
      'RewardsDataService:generateChallenge',
      'RewardsDataService:getSeasonStatus',
      'RewardsDataService:fetchGeoLocation',
      'RewardsDataService:getDiscoverSeasons',
      'RewardsDataService:getSeasonMetadata',
      'RewardsDataService:getVipFees',
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      'AccountsController:listMultichainAccounts',
      'AccountsController:getSelectedMultichainAccount',
      'KeyringController:signPersonalMessage',
      'SnapController:handleRequest',
    ],
    events: [
      'AccountTreeController:selectedAccountGroupChange',
      'KeyringController:unlock',
    ],
  });

  // Setup default mocks
  const mockMessengerCall = jest.fn();

  jest.spyOn(controllerMessenger, 'call').mockImplementation(mockMessengerCall);

  const controller = new RewardsController({
    messenger: controllerMessenger,
    state,
    isDisabled: () => isDisabled,
    isVipDisabled: () => isVipDisabled,
  });

  return await fn({
    controller,
    messenger,
    mockMessengerCall,
  });
}

describe('RewardsController', () => {
  describe('constructor', () => {
    it('should initialize with default state when rewards are disabled', async () => {
      await withController({ isDisabled: true }, ({ controller }) => {
        expect(controller.state).toMatchObject({
          ...getRewardsControllerDefaultState(),
        });
        expect(controller.isRewardsFeatureEnabled()).toBe(false);
      });
    });

    it('should initialize with default state when rewards are enabled', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        expect(controller.state).toMatchObject({
          ...getRewardsControllerDefaultState(),
        });
        expect(controller.isRewardsFeatureEnabled()).toBe(true);
      });
    });

    it('should initialize with provided state', async () => {
      const customState: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state: customState, isDisabled: false },
        ({ controller }) => {
          expect(controller.state.rewardsAccounts).toEqual(
            customState.rewardsAccounts,
          );
        },
      );
    });

    it('should register action handlers', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        // Verify controller is instantiated
        expect(controller).toBeDefined();
        expect(controller.isRewardsFeatureEnabled()).toBe(true);
      });
    });
  });

  describe('getRewardsControllerDefaultState', () => {
    it('should return default state', () => {
      const defaultState = getRewardsControllerDefaultState();

      expect(defaultState).toEqual({
        rewardsActiveAccount: null,
        rewardsAccounts: {},
        rewardsSubscriptions: {},
        rewardsSeasons: {},
        rewardsSeasonStatuses: {},
        rewardsSubscriptionTokens: {},
        rewardsPointsEstimateHistory: [],
        rewardsVipPerpsFees: {},
      });
    });
  });

  describe('resetState', () => {
    it('should reset state to default', async () => {
      const customState: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state: customState, isDisabled: false },
        ({ controller }) => {
          expect(controller.state.rewardsAccounts).toEqual(
            customState.rewardsAccounts,
          );

          controller.resetState();

          expect(controller.state).toEqual(getRewardsControllerDefaultState());
        },
      );
    });
  });

  describe('isRewardsFeatureEnabled', () => {
    it('should return true when rewards are enabled', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        expect(controller.isRewardsFeatureEnabled()).toBe(true);
      });
    });

    it('should return false when rewards are disabled', async () => {
      await withController({ isDisabled: true }, ({ controller }) => {
        expect(controller.isRewardsFeatureEnabled()).toBe(false);
      });
    });
  });

  describe('calculateTierStatus', () => {
    it('should calculate tier status correctly for middle tier', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const tierStatus = controller.calculateTierStatus(
          MOCK_SEASON_TIERS,
          'tier-2',
          250,
        );

        expect(tierStatus).toEqual({
          currentTier: MOCK_SEASON_TIERS[1],
          nextTier: MOCK_SEASON_TIERS[2],
          nextTierPointsNeeded: 250, // 500 - 250
        });
      });
    });

    it('should calculate tier status correctly for first tier', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const tierStatus = controller.calculateTierStatus(
          MOCK_SEASON_TIERS,
          'tier-1',
          50,
        );

        expect(tierStatus).toEqual({
          currentTier: MOCK_SEASON_TIERS[0],
          nextTier: MOCK_SEASON_TIERS[1],
          nextTierPointsNeeded: 50, // 100 - 50
        });
      });
    });

    it('should calculate tier status correctly for last tier', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const tierStatus = controller.calculateTierStatus(
          MOCK_SEASON_TIERS,
          'tier-3',
          1000,
        );

        expect(tierStatus).toEqual({
          currentTier: MOCK_SEASON_TIERS[2],
          nextTier: null,
          nextTierPointsNeeded: null,
        });
      });
    });

    it('should return null tier state if current tier is not found', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const tierStatus = controller.calculateTierStatus(
          MOCK_SEASON_TIERS,
          'invalid-tier',
          100,
        );

        expect(tierStatus).toEqual({
          currentTier: null,
          nextTier: null,
          nextTierPointsNeeded: null,
        });
      });
    });
  });

  describe('convertToSeasonStatusDto', () => {
    it('should convert season metadata and state to SeasonStatusDto', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const seasonDtoState: SeasonDtoState = {
          id: MOCK_SEASON_ID,
          name: 'Season 1',
          startDate: new Date('2024-01-01').getTime(),
          endDate: new Date('2024-12-31').getTime(),
          tiers: MOCK_SEASON_TIERS,
        };

        const seasonState: SeasonStateDto = {
          balance: 250,
          currentTierId: 'tier-2',
          updatedAt: new Date('2024-06-01'),
        };

        const result = controller.convertToSeasonStatusDto(
          seasonDtoState,
          seasonState,
        );

        expect(result).toEqual({
          season: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date(seasonDtoState.startDate),
            endDate: new Date(seasonDtoState.endDate),
            tiers: MOCK_SEASON_TIERS,
          },
          balance: {
            total: 250,
            updatedAt: seasonState.updatedAt,
          },
          currentTierId: 'tier-2',
        });
      });
    });
  });

  describe('convertInternalAccountToCaipAccountId', () => {
    it('should convert internal account to CAIP account ID', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const result = controller.convertInternalAccountToCaipAccountId(
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(
          'eip155:1:0x1234567890123456789012345678901234567890',
        );
      });
    });

    it('should return null if conversion fails', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const invalidAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          scopes: [],
        };

        const result =
          controller.convertInternalAccountToCaipAccountId(invalidAccount);

        expect(result).toBeNull();
      });
    });
  });

  describe('isOptInSupported', () => {
    it('should return true for EVM accounts that are not hardware wallets', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const result = controller.isOptInSupported(MOCK_INTERNAL_ACCOUNT);

        expect(result).toBe(true);
      });
    });

    it('should return true for hardware wallet accounts (EVM)', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const hardwareAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          metadata: {
            ...MOCK_INTERNAL_ACCOUNT.metadata,
            keyring: {
              type: HardwareKeyringType.ledger,
            },
          },
        };

        // Hardware wallets are now supported for opt-in via SIWE flow
        const result = controller.isOptInSupported(hardwareAccount);

        expect(result).toBe(true);
      });
    });

    it('should return true for Bitcoin mainnet addresses', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const bitcoinAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          address: 'bc1qwl8399fz829uqvqly9tcatgrgtwp3udnhxfq4k',
        };

        const result = controller.isOptInSupported(bitcoinAccount);

        expect(result).toBe(true);
      });
    });

    it('should return true for Bitcoin testnet addresses', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const bitcoinAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          address: 'tb1q6rmsq3vlfdhjdhtkxlqtuhhlr6pmj09y6w43g8',
        };

        const result = controller.isOptInSupported(bitcoinAccount);

        expect(result).toBe(true);
      });
    });

    it('should return true for Bitcoin addresses', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const bitcoinAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          address: 'bc1qwl8399fz829uqvqly9tcatgrgtwp3udnhxfq4k',
        };

        const result = controller.isOptInSupported(bitcoinAccount);

        expect(result).toBe(true);
      });
    });

    it('should return true for Tron addresses', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const tronAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        };

        const result = controller.isOptInSupported(tronAccount);

        expect(result).toBe(true);
      });
    });
  });

  describe('getActualSubscriptionId', () => {
    it('should return subscription ID for known account', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const result = controller.getActualSubscriptionId(MOCK_CAIP_ACCOUNT);

        expect(result).toBe(MOCK_SUBSCRIPTION_ID);
      });
    });

    it('should return null for unknown account', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const result = controller.getActualSubscriptionId(MOCK_CAIP_ACCOUNT);

        expect(result).toBeNull();
      });
    });
  });

  describe('getPerpsDiscountForAccount', () => {
    const BASE_FEE_BIPS = 10;
    const VIP_SUB_ID = 'sub-vip-1';
    const VIP_SUB_TOKEN = 'token-for-sub-vip-1';
    const VIP_ACCOUNT = MOCK_CAIP_ACCOUNT;
    const NON_VIP_SUB_ID = 'sub-non-vip-1';

    const vipSubscription: SubscriptionDto = {
      id: VIP_SUB_ID,
      referralCode: 'REF',
      accounts: [{ address: MOCK_ACCOUNT_ADDRESS, chainId: 1 }],
      createdAt: new Date().toISOString(),
      features: { vip: { enabled: true } },
    };

    const nonVipSubscription: SubscriptionDto = {
      id: NON_VIP_SUB_ID,
      referralCode: 'REF2',
      accounts: [{ address: MOCK_ACCOUNT_ADDRESS, chainId: 1 }],
      createdAt: new Date().toISOString(),
      features: { vip: { enabled: false } },
    };

    const buildVipFeesResponse = (
      builderFeeBips: string,
    ): VipFeesResponseDto => ({
      vipTier: 1,
      fees: {
        hyperliquid: { builderCode: '0xbuilder', builderFeeBips },
        swaps: { feeBips: '50' },
      },
      updatedAt: '2026-05-01T00:00:00.000Z',
    });

    const vipAccountState = (overrides: Partial<RewardsAccountState> = {}) =>
      ({
        account: VIP_ACCOUNT,
        hasOptedIn: true,
        subscriptionId: VIP_SUB_ID,
        perpsFeeDiscount: null,
        lastPerpsDiscountRateFetched: null,
        ...overrides,
      }) as RewardsAccountState;

    const stateWithVipAccount = (
      overrides: Partial<RewardsControllerState> = {},
    ): Partial<RewardsControllerState> => ({
      rewardsAccounts: { [VIP_ACCOUNT]: vipAccountState() },
      rewardsSubscriptions: { [VIP_SUB_ID]: vipSubscription },
      rewardsSubscriptionTokens: { [VIP_SUB_ID]: VIP_SUB_TOKEN },
      ...overrides,
    });

    it('returns null when rewards is disabled', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: true },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
          expect(mockMessengerCall).not.toHaveBeenCalled();
        },
      );
    });

    it('returns null for accounts the controller has never seen', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
          expect(mockMessengerCall).not.toHaveBeenCalled();
        },
      );
    });

    it('returns null when the account has no linked subscription', async () => {
      await withController(
        {
          state: {
            rewardsAccounts: {
              [VIP_ACCOUNT]: vipAccountState({ subscriptionId: null }),
            },
          },
          isDisabled: false,
        },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
          expect(mockMessengerCall).not.toHaveBeenCalled();
        },
      );
    });

    it('returns null when baseFeeBips is non-positive (defensive)', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            0,
          );

          expect(result).toBeNull();
          expect(mockMessengerCall).not.toHaveBeenCalled();
        },
      );
    });

    it('returns null when the subscription record is missing from state (unhydrated)', async () => {
      await withController(
        {
          state: {
            rewardsAccounts: {
              [VIP_ACCOUNT]: vipAccountState({
                subscriptionId: NON_VIP_SUB_ID,
              }),
            },
            // Note: rewardsSubscriptions intentionally omits NON_VIP_SUB_ID
            // to simulate an unhydrated subscription record.
          },
          isDisabled: false,
        },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
          expect(mockMessengerCall).not.toHaveBeenCalled();
        },
      );
    });

    it('returns null when the subscription record is missing even if a VIP fees cache entry exists', async () => {
      await withController(
        {
          state: {
            rewardsAccounts: {
              [VIP_ACCOUNT]: vipAccountState({
                subscriptionId: NON_VIP_SUB_ID,
              }),
            },
            rewardsVipPerpsFees: {
              [NON_VIP_SUB_ID]: {
                hyperliquidBuilderFeeBips: '5',
                lastFetched: Date.now(),
              },
            },
          },
          isDisabled: false,
        },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
          expect(mockMessengerCall).not.toHaveBeenCalled();
        },
      );
    });

    it('calls /vip/fees even when the subscription is flagged as not VIP, and promotes the subscription on a valid response', async () => {
      await withController(
        {
          state: {
            rewardsAccounts: {
              [VIP_ACCOUNT]: vipAccountState({
                subscriptionId: NON_VIP_SUB_ID,
              }),
            },
            rewardsSubscriptions: { [NON_VIP_SUB_ID]: nonVipSubscription },
            rewardsSubscriptionTokens: { [NON_VIP_SUB_ID]: VIP_SUB_TOKEN },
          },
          isDisabled: false,
        },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('5'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(5000);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:getVipFees',
            VIP_SUB_TOKEN,
          );
          expect(
            controller.state.rewardsSubscriptions[NON_VIP_SUB_ID]?.features?.vip
              ?.enabled,
          ).toBe(true);
        },
      );
    });

    it('converts the absolute VIP builder fee into a discount fraction', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('5'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(5000);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:getVipFees',
            VIP_SUB_TOKEN,
          );
        },
      );
    });

    it('persists the raw VIP builder fee in the per-subscription cache', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('5'));
              }
              return Promise.resolve(undefined);
            },
          );

          await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(controller.state.rewardsVipPerpsFees[VIP_SUB_ID]).toEqual({
            hyperliquidBuilderFeeBips: '5',
            lastFetched: expect.any(Number),
          });
          // VIP path must not pollute the per-account legacy cache slot.
          expect(
            controller.state.rewardsAccounts[VIP_ACCOUNT].perpsFeeDiscount,
          ).toBeNull();
          expect(
            controller.state.rewardsAccounts[VIP_ACCOUNT]
              .lastPerpsDiscountRateFetched,
          ).toBeNull();
        },
      );
    });

    it('reuses the per-subscription cache within the TTL without re-fetching', async () => {
      await withController(
        {
          state: stateWithVipAccount({
            rewardsVipPerpsFees: {
              [VIP_SUB_ID]: {
                hyperliquidBuilderFeeBips: '5',
                lastFetched: Date.now(),
              },
            },
          }),
          isDisabled: false,
        },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(5000);
          expect(mockMessengerCall).not.toHaveBeenCalledWith(
            'RewardsDataService:getVipFees',
            expect.anything(),
          );
        },
      );
    });

    it('re-derives the discount from cache when baseFeeBips changes', async () => {
      await withController(
        {
          state: stateWithVipAccount({
            rewardsVipPerpsFees: {
              [VIP_SUB_ID]: {
                hyperliquidBuilderFeeBips: '5',
                lastFetched: Date.now(),
              },
            },
          }),
          isDisabled: false,
        },
        async ({ controller }) => {
          const a = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            10,
          );
          const b = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            20,
          );

          expect(a).toBe(5000);
          expect(b).toBe(7500);
        },
      );
    });

    it('returns 0 and logs when the VIP builder fee exceeds the base (negative discount)', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('15'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(0);
        },
      );
    });

    it('returns null and logs when the VIP builder fee is negative', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('-5'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
          expect(log.warn).toHaveBeenCalledWith(
            'RewardsController: VIP fees returned a non-numeric builderFeeBips:',
            '-5',
          );
        },
      );
    });

    it('returns 10000 when the VIP builder fee is 0 (full discount, boundary)', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('0'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(10000);
        },
      );
    });

    it('returns 0 with no warning when the VIP builder fee equals the base (boundary)', async () => {
      jest.mocked(log.warn).mockClear();
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve(buildVipFeesResponse('10'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(0);
        },
      );
    });

    it('returns null when /vip/fees errors (no legacy fallback)', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.reject(new Error('boom'));
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBeNull();
        },
      );
    });

    it('returns 0 when /vip/fees has fees but no hyperliquid builderFeeBips', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve({
                  vipTier: 2,
                  fees: {
                    swaps: { feeBips: '50' },
                  },
                  updatedAt: '2026-05-01T00:00:00.000Z',
                } as VipFeesResponseDto);
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(0);
          expect(
            controller.state.rewardsVipPerpsFees[VIP_SUB_ID],
          ).toBeUndefined();
        },
      );
    });

    it('returns 0 when /vip/fees returns tier 0 (fees=null)', async () => {
      await withController(
        { state: stateWithVipAccount(), isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation(
            (method: string, ..._args: unknown[]): unknown => {
              if (method === 'RewardsDataService:getVipFees') {
                return Promise.resolve({
                  vipTier: 0,
                  fees: null,
                  updatedAt: null,
                } as VipFeesResponseDto);
              }
              return Promise.resolve(undefined);
            },
          );

          const result = await controller.getPerpsDiscountForAccount(
            VIP_ACCOUNT,
            BASE_FEE_BIPS,
          );

          expect(result).toBe(0);
        },
      );
    });
  });

  describe('performSilentAuth', () => {
    it('should set rewardsActiveAccount to null when no internal account provided', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.performSilentAuth(null, true, true);

        expect(result).toBeNull();
        expect(controller.state.rewardsActiveAccount).toBeNull();
      });
    });

    it('should skip silent auth for hardware accounts', async () => {
      const hardwareAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        metadata: {
          ...MOCK_INTERNAL_ACCOUNT.metadata,
          keyring: {
            type: 'Ledger Hardware',
          },
        },
      };

      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.performSilentAuth(
          hardwareAccount,
          true,
          true,
        );

        expect(result).toBeNull();
      });
    });

    it('should successfully perform silent auth for EVM account', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(controller.state.rewardsActiveAccount).toMatchObject({
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
        },
      );
    });

    it('should successfully perform silent auth for Bitcoin mainnet account when Bitcoin rewards are enabled', async () => {
      const bitcoinAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'bitcoin-account-1',
        address: 'bc1qwl8399fz829uqvqly9tcatgrgtwp3udnhxfq4k',
        scopes: ['bip122:000000000019d6689c085ae165831e93'],
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'SnapController:handleRequest') {
              return Promise.resolve({
                signature: '0xbitcoinSignature123',
                signedMessage: 'mockSignedMessage',
                signatureType: 'ecdsa',
              });
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            bitcoinAccount,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'SnapController:handleRequest',
            expect.objectContaining({
              snapId: 'npm:@metamask/bitcoin-wallet-snap',
              request: expect.objectContaining({
                method: 'signRewardsMessage',
              }),
            }),
          );
        },
      );
    });

    it('should successfully perform silent auth for Bitcoin testnet account when Bitcoin rewards are enabled', async () => {
      const bitcoinAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'bitcoin-account-1',
        address: 'tb1q6rmsq3vlfdhjdhtkxlqtuhhlr6pmj09y6w43g8',
        scopes: [
          'bip122:000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943',
        ],
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'SnapController:handleRequest') {
              return Promise.resolve({
                signature: '0xbitcoinSignature123',
                signedMessage: 'mockSignedMessage',
                signatureType: 'ecdsa',
              });
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            bitcoinAccount,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'SnapController:handleRequest',
            expect.objectContaining({
              snapId: 'npm:@metamask/bitcoin-wallet-snap',
              request: expect.objectContaining({
                method: 'signRewardsMessage',
              }),
            }),
          );
        },
      );
    });

    it('should successfully perform silent auth for Tron account when Tron rewards are enabled', async () => {
      const tronAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'tron-account-1',
        address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        scopes: ['tron:728126428'],
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'SnapController:handleRequest') {
              return Promise.resolve({
                signature: '0xtronSignature123',
                signedMessage: 'mockSignedMessage',
                signatureType: 'ecdsa',
              });
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            tronAccount,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'SnapController:handleRequest',
            expect.objectContaining({
              snapId: 'npm:@metamask/tron-wallet-snap',
              request: expect.objectContaining({
                method: 'signRewardsMessage',
              }),
            }),
          );
        },
      );
    });

    it('should handle Bitcoin signature without 0x prefix', async () => {
      const bitcoinAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'bitcoin-account-1',
        address: 'bc1qwl8399fz829uqvqly9tcatgrgtwp3udnhxfq4k',
        scopes: ['bip122:000000000019d6689c085ae165831e93'],
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'SnapController:handleRequest') {
              return Promise.resolve({
                signature: 'bitcoinSignature123', // No 0x prefix
                signedMessage: 'mockSignedMessage',
                signatureType: 'ecdsa',
              });
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            bitcoinAccount,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should handle Tron signature without 0x prefix', async () => {
      const tronAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'tron-account-1',
        address: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        scopes: ['tron:728126428'],
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'SnapController:handleRequest') {
              return Promise.resolve({
                signature: 'tronSignature123', // No 0x prefix
                signedMessage: 'mockSignedMessage',
                signatureType: 'ecdsa',
              });
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            tronAccount,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should handle login failure', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.reject(new Error('Login failed: 401'));
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({ ois: [true], sids: [null] });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          expect(result).toBeNull();
        },
      );
    });

    it('should handle invalid timestamp error with retry', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let loginAttempts = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              loginAttempts += 1;
              if (loginAttempts === 1) {
                throw new InvalidTimestampError(
                  'Invalid timestamp',
                  Math.floor(Date.now() / 1000),
                );
              }
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(loginAttempts).toBe(2);
        },
      );
    });

    it('should set candidateAt to INITIAL_DEVICE_SUBSCRIPTION_CANDIDATE_AT when no existing subscriptions', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const subscriptionWithoutCandidateAt: SubscriptionDto = {
            ...MOCK_SUBSCRIPTION,
            candidateAt: undefined,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: subscriptionWithoutCandidateAt,
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          const storedSubscription =
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID];
          expect(storedSubscription?.candidateAt).toBe(
            '2025-10-27T00:00:00.000Z',
          );
        },
      );
    });

    it('should set candidateAt to current date when existing subscriptions are present', async () => {
      const existingSubscriptionId = 'existing_sub_123';
      const existingSubscription: SubscriptionDto = {
        id: existingSubscriptionId,
        referralCode: 'REF456',
        accounts: [],
        createdAt: new Date().toISOString(),
        candidateAt: new Date().toISOString(),
      };

      await withController(
        {
          isDisabled: false,
          state: {
            rewardsSubscriptions: {
              [existingSubscriptionId]: existingSubscription,
            },
          },
        },
        async ({ controller, mockMessengerCall }) => {
          const subscriptionWithoutCandidateAt: SubscriptionDto = {
            ...MOCK_SUBSCRIPTION,
            candidateAt: undefined,
          };

          const beforeAuth = Date.now();

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: subscriptionWithoutCandidateAt,
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          const afterAuth = Date.now();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          const storedSubscription =
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID];
          expect(storedSubscription?.candidateAt).toBeDefined();
          const candidateAtTime = new Date(
            storedSubscription?.candidateAt as string,
          ).getTime();
          expect(candidateAtTime).toBeGreaterThanOrEqual(beforeAuth);
          expect(candidateAtTime).toBeLessThanOrEqual(afterAuth);
        },
      );
    });

    it('should not set candidateAt when subscription already has candidateAt in state', async () => {
      const existingCandidateAt = '2024-01-01T00:00:00.000Z';
      const existingSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        candidateAt: existingCandidateAt,
      };

      await withController(
        {
          isDisabled: false,
          state: {
            rewardsSubscriptions: {
              [MOCK_SUBSCRIPTION_ID]: existingSubscription,
            },
          },
        },
        async ({ controller, mockMessengerCall }) => {
          const subscriptionWithCandidateAt: SubscriptionDto = {
            ...MOCK_SUBSCRIPTION,
            candidateAt: '2024-06-01T00:00:00.000Z',
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: subscriptionWithCandidateAt,
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          const storedSubscription =
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID];
          // When state already has candidateAt, the code doesn't modify the subscription object's candidateAt
          // The subscription object from login response is stored as-is
          expect(storedSubscription?.candidateAt).toBe(
            '2024-06-01T00:00:00.000Z',
          );
        },
      );
    });
  });

  describe('getHasAccountOptedIn', () => {
    it('should return false when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.getHasAccountOptedIn(MOCK_CAIP_ACCOUNT);

        expect(result).toBe(false);
      });
    });

    it('should return true when account has opted in', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result =
            await controller.getHasAccountOptedIn(MOCK_CAIP_ACCOUNT);

          expect(result).toBe(true);
        },
      );
    });

    it('should return false when account has not opted in', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result =
            await controller.getHasAccountOptedIn(MOCK_CAIP_ACCOUNT);

          expect(result).toBe(false);
        },
      );
    });

    it('should return false when account is not in state', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.getHasAccountOptedIn(MOCK_CAIP_ACCOUNT);

        expect(result).toBe(false);
      });
    });
  });

  describe('getOptInStatus', () => {
    it('should return false for all addresses when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.getOptInStatus({
          addresses: [MOCK_ACCOUNT_ADDRESS],
        });

        expect(result).toEqual({
          ois: [false],
          sids: [null],
        });
      });
    });

    it('should return opt-in status for addresses', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.getOptInStatus({
            addresses: [MOCK_ACCOUNT_ADDRESS],
          });

          expect(result).toEqual({
            ois: [true],
            sids: [MOCK_SUBSCRIPTION_ID],
          });
        },
      );
    });

    it('should use cached opt-in status when available', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            return undefined;
          });

          const result = await controller.getOptInStatus({
            addresses: [MOCK_ACCOUNT_ADDRESS],
          });

          expect(result).toEqual({
            ois: [true],
            sids: [MOCK_SUBSCRIPTION_ID],
          });
        },
      );
    });

    it('should store subscriptionId in state for non-hardware accounts', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          await controller.getOptInStatus({
            addresses: [MOCK_ACCOUNT_ADDRESS],
          });

          // Non-hardware accounts should have subscriptionId stored in state
          expect(
            controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT]?.subscriptionId,
          ).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should NOT store subscriptionId in state for hardware accounts without subscription token', async () => {
      const hardwareAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        metadata: {
          ...MOCK_INTERNAL_ACCOUNT.metadata,
          keyring: {
            type: HardwareKeyringType.ledger,
          },
        },
      };

      const hardwareCaipAccount =
        `eip155:1:${hardwareAccount.address}` as CaipAccountId;

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [hardwareAccount];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          await controller.getOptInStatus({
            addresses: [hardwareAccount.address],
          });

          // Hardware accounts without subscription token should NOT have subscriptionId stored
          expect(
            controller.state.rewardsAccounts[hardwareCaipAccount]
              ?.subscriptionId,
          ).toBeNull();
        },
      );
    });

    it('should store subscriptionId in state for hardware accounts WITH subscription token', async () => {
      const hardwareAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        metadata: {
          ...MOCK_INTERNAL_ACCOUNT.metadata,
          keyring: {
            type: HardwareKeyringType.ledger,
          },
        },
      };

      const hardwareCaipAccount =
        `eip155:1:${hardwareAccount.address}` as CaipAccountId;

      // Pre-populate state with subscription token for the subscription ID
      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [hardwareAccount];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          await controller.getOptInStatus({
            addresses: [hardwareAccount.address],
          });

          // Hardware accounts WITH subscription token SHOULD have subscriptionId stored
          expect(
            controller.state.rewardsAccounts[hardwareCaipAccount]
              ?.subscriptionId,
          ).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should update existing rewardsActiveAccount subscriptionId based on canUseSubscriptionId', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: false,
          subscriptionId: null,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          await controller.getOptInStatus({
            addresses: [MOCK_ACCOUNT_ADDRESS],
          });

          // rewardsActiveAccount should also be updated with subscriptionId
          expect(controller.state.rewardsActiveAccount?.subscriptionId).toBe(
            MOCK_SUBSCRIPTION_ID,
          );
        },
      );
    });

    it('should NOT update rewardsActiveAccount subscriptionId for hardware account without token', async () => {
      const hardwareAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        metadata: {
          ...MOCK_INTERNAL_ACCOUNT.metadata,
          keyring: {
            type: HardwareKeyringType.ledger,
          },
        },
      };

      const hardwareCaipAccount =
        `eip155:1:${hardwareAccount.address}` as CaipAccountId;

      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: hardwareCaipAccount,
          hasOptedIn: false,
          subscriptionId: null,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [hardwareAccount];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          await controller.getOptInStatus({
            addresses: [hardwareAccount.address],
          });

          // Hardware account active account should NOT have subscriptionId updated without token
          expect(controller.state.rewardsActiveAccount?.subscriptionId).toBe(
            null,
          );
        },
      );
    });
  });

  describe('estimatePoints', () => {
    it('should return zero points when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            swapContext: {
              srcAsset: {
                id: 'eip155:1/slip44:60',
                amount: '1000000000000000000',
              },
              destAsset: {
                id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                amount: '4500000000',
              },
              feeAsset: {
                id: 'eip155:1/slip44:60',
                amount: '5000000000000000',
              },
            },
          },
        };

        const result = await controller.estimatePoints(request);

        expect(result).toEqual({ pointsEstimate: 0, bonusBips: 0 });
      });
    });

    it('should estimate points for swap activity', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const mockEstimatedPoints: EstimatedPointsDto = {
            pointsEstimate: 100,
            bonusBips: 500,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:estimatePoints') {
              return Promise.resolve(mockEstimatedPoints);
            }
            return undefined;
          });

          const request: EstimatePointsDto = {
            activityType: 'SWAP',
            account: MOCK_CAIP_ACCOUNT,
            activityContext: {
              swapContext: {
                srcAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '1000000000000000000',
                },
                destAsset: {
                  id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                  amount: '4500000000',
                },
                feeAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '5000000000000000',
                },
              },
            },
          };

          const result = await controller.estimatePoints(request);

          expect(result).toEqual(mockEstimatedPoints);
        },
      );
    });

    it('should estimate points for shield activity', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const recurringInterval: RecurringInterval =
            RECURRING_INTERVALS.month;
          const mockEstimatedPoints: EstimatedPointsDto = {
            pointsEstimate:
              recurringInterval === RECURRING_INTERVALS.month ? 1000 : 10000,
            bonusBips: 0,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:estimatePoints') {
              return Promise.resolve(mockEstimatedPoints);
            }
            return undefined;
          });

          const request: EstimatePointsDto = {
            activityType: 'SHIELD',
            account: MOCK_CAIP_ACCOUNT,
            activityContext: {
              shieldContext: {
                recurringInterval,
              },
            },
          };

          const result = await controller.estimatePoints(request);

          expect(result).toEqual(mockEstimatedPoints);
        },
      );
    });

    it('should add successful estimate to history', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const mockEstimatedPoints: EstimatedPointsDto = {
            pointsEstimate: 150,
            bonusBips: 300,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:estimatePoints') {
              return Promise.resolve(mockEstimatedPoints);
            }
            return undefined;
          });

          const request: EstimatePointsDto = {
            activityType: 'SWAP',
            account: MOCK_CAIP_ACCOUNT,
            activityContext: {
              swapContext: {
                srcAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '1000000000000000000',
                },
                destAsset: {
                  id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                  amount: '4500000000',
                },
                feeAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '5000000000000000',
                },
              },
            },
          };

          // History should be empty initially
          expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(0);

          await controller.estimatePoints(request);

          // History should now have one entry
          expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(1);
          const historyEntry = controller.state.rewardsPointsEstimateHistory[0];
          // Verify flattened request fields
          expect(historyEntry.requestActivityType).toBe(request.activityType);
          expect(historyEntry.requestAccount).toBe(request.account);
          // Verify flattened swap source asset fields
          expect(historyEntry.requestSwapSrcAssetId).toBe(
            request.activityContext.swapContext?.srcAsset.id,
          );
          expect(historyEntry.requestSwapSrcAssetAmount).toBe(
            request.activityContext.swapContext?.srcAsset.amount,
          );
          expect(historyEntry.requestSwapSrcAssetUsdPrice).toBe(
            request.activityContext.swapContext?.srcAsset.usdPrice,
          );
          // Verify flattened swap destination asset fields
          expect(historyEntry.requestSwapDestAssetId).toBe(
            request.activityContext.swapContext?.destAsset.id,
          );
          expect(historyEntry.requestSwapDestAssetAmount).toBe(
            request.activityContext.swapContext?.destAsset.amount,
          );
          expect(historyEntry.requestSwapDestAssetUsdPrice).toBe(
            request.activityContext.swapContext?.destAsset.usdPrice,
          );
          // Verify flattened swap fee asset fields
          expect(historyEntry.requestSwapFeeAssetId).toBe(
            request.activityContext.swapContext?.feeAsset.id,
          );
          expect(historyEntry.requestSwapFeeAssetAmount).toBe(
            request.activityContext.swapContext?.feeAsset.amount,
          );
          expect(historyEntry.requestSwapFeeAssetUsdPrice).toBe(
            request.activityContext.swapContext?.feeAsset.usdPrice,
          );
          // Verify flattened response fields
          expect(historyEntry.responsePointsEstimate).toBe(
            mockEstimatedPoints.pointsEstimate,
          );
          expect(historyEntry.responseBonusBips).toBe(
            mockEstimatedPoints.bonusBips,
          );
          expect(historyEntry.timestamp).toBeGreaterThan(0);
        },
      );
    });

    it('should not add to history when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            swapContext: {
              srcAsset: {
                id: 'eip155:1/slip44:60',
                amount: '1000000000000000000',
              },
              destAsset: {
                id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                amount: '4500000000',
              },
              feeAsset: {
                id: 'eip155:1/slip44:60',
                amount: '5000000000000000',
              },
            },
          },
        };

        await controller.estimatePoints(request);

        // History should remain empty when disabled
        expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(0);
      });
    });

    it('should limit history to 50 entries', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:estimatePoints') {
              return Promise.resolve({ pointsEstimate: 100, bonusBips: 0 });
            }
            return undefined;
          });

          const request: EstimatePointsDto = {
            activityType: 'SWAP',
            account: MOCK_CAIP_ACCOUNT,
            activityContext: {
              swapContext: {
                srcAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '1000000000000000000',
                },
                destAsset: {
                  id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                  amount: '4500000000',
                },
                feeAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '5000000000000000',
                },
              },
            },
          };

          // Make 55 calls - should only keep last 50
          for (let i = 0; i < 55; i++) {
            await controller.estimatePoints(request);
          }

          expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(
            50,
          );
        },
      );
    });

    it('should store most recent estimates first in history', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let callCount = 0;
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:estimatePoints') {
              callCount += 1;
              return Promise.resolve({
                pointsEstimate: callCount * 100,
                bonusBips: 0,
              });
            }
            return undefined;
          });

          const request: EstimatePointsDto = {
            activityType: 'SWAP',
            account: MOCK_CAIP_ACCOUNT,
            activityContext: {
              swapContext: {
                srcAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '1000000000000000000',
                },
                destAsset: {
                  id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                  amount: '4500000000',
                },
                feeAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '5000000000000000',
                },
              },
            },
          };

          await controller.estimatePoints(request);
          await controller.estimatePoints(request);
          await controller.estimatePoints(request);

          // Most recent (300 points) should be first
          expect(
            controller.state.rewardsPointsEstimateHistory[0]
              .responsePointsEstimate,
          ).toBe(300);
          expect(
            controller.state.rewardsPointsEstimateHistory[1]
              .responsePointsEstimate,
          ).toBe(200);
          expect(
            controller.state.rewardsPointsEstimateHistory[2]
              .responsePointsEstimate,
          ).toBe(100);
        },
      );
    });

    it('returns estimated points even when history tracking fails', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const mockEstimatedPoints: EstimatedPointsDto = {
            pointsEstimate: 250,
            bonusBips: 100,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:estimatePoints') {
              return Promise.resolve(mockEstimatedPoints);
            }
            return undefined;
          });

          // Mock addPointsEstimateToHistory to throw an error
          const originalAddToHistory =
            controller.addPointsEstimateToHistory.bind(controller);
          jest
            .spyOn(controller, 'addPointsEstimateToHistory')
            .mockImplementation(() => {
              throw new Error('State update failed');
            });

          const request: EstimatePointsDto = {
            activityType: 'SWAP',
            account: MOCK_CAIP_ACCOUNT,
            activityContext: {
              swapContext: {
                srcAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '1000000000000000000',
                },
                destAsset: {
                  id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                  amount: '4500000000',
                },
                feeAsset: {
                  id: 'eip155:1/slip44:60',
                  amount: '5000000000000000',
                },
              },
            },
          };

          // Should still return successful estimate despite history tracking failure
          const result = await controller.estimatePoints(request);

          expect(result).toEqual(mockEstimatedPoints);

          // Restore original implementation
          jest.restoreAllMocks();

          // Verify history was not updated (since it threw)
          expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(0);

          // Call again with working history to verify it works after restore
          originalAddToHistory(request, mockEstimatedPoints);
          expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(1);
        },
      );
    });
  });

  describe('addPointsEstimateToHistory', () => {
    it('adds a swap activity entry to history', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            swapContext: {
              srcAsset: {
                id: 'eip155:1/slip44:60',
                amount: '1000000000000000000',
                usdPrice: '2500',
              },
              destAsset: {
                id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                amount: '4500000000',
                usdPrice: '1',
              },
              feeAsset: {
                id: 'eip155:1/slip44:60',
                amount: '5000000000000000',
                usdPrice: '2500',
              },
            },
          },
        };

        const response: EstimatedPointsDto = {
          pointsEstimate: 250,
          bonusBips: 100,
        };

        controller.addPointsEstimateToHistory(request, response);

        expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(1);
        const entry = controller.state.rewardsPointsEstimateHistory[0];

        expect(entry.requestActivityType).toBe('SWAP');
        expect(entry.requestAccount).toBe(MOCK_CAIP_ACCOUNT);
        expect(entry.requestSwapSrcAssetId).toBe('eip155:1/slip44:60');
        expect(entry.requestSwapSrcAssetAmount).toBe('1000000000000000000');
        expect(entry.requestSwapSrcAssetUsdPrice).toBe('2500');
        expect(entry.requestSwapDestAssetId).toBe(
          'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        );
        expect(entry.requestSwapDestAssetAmount).toBe('4500000000');
        expect(entry.requestSwapDestAssetUsdPrice).toBe('1');
        expect(entry.requestSwapFeeAssetId).toBe('eip155:1/slip44:60');
        expect(entry.requestSwapFeeAssetAmount).toBe('5000000000000000');
        expect(entry.requestSwapFeeAssetUsdPrice).toBe('2500');
        expect(entry.responsePointsEstimate).toBe(250);
        expect(entry.responseBonusBips).toBe(100);
        expect(entry.timestamp).toBeGreaterThan(0);
      });
    });

    it('adds a perps activity entry to history', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'PERPS',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            perpsContext: {
              type: 'OPEN_POSITION',
              usdFeeValue: '25.5',
              coin: 'ETH',
            },
          },
        };

        const response: EstimatedPointsDto = {
          pointsEstimate: 500,
          bonusBips: 200,
        };

        controller.addPointsEstimateToHistory(request, response);

        expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(1);
        const entry = controller.state.rewardsPointsEstimateHistory[0];

        expect(entry.requestActivityType).toBe('PERPS');
        expect(entry.requestAccount).toBe(MOCK_CAIP_ACCOUNT);
        expect(entry.requestPerpsType).toBe('OPEN_POSITION');
        expect(entry.requestPerpsUsdFeeValue).toBe('25.5');
        expect(entry.requestPerpsCoin).toBe('ETH');
        expect(entry.responsePointsEstimate).toBe(500);
        expect(entry.responseBonusBips).toBe(200);
        // Swap fields should be undefined for perps
        expect(entry.requestSwapSrcAssetId).toBeUndefined();
      });
    });

    it('adds a shield activity entry to history', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SHIELD',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            shieldContext: {
              recurringInterval: 'month',
            },
          },
        };

        const response: EstimatedPointsDto = {
          pointsEstimate: 1000,
          bonusBips: 0,
        };

        controller.addPointsEstimateToHistory(request, response);

        expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(1);
        const entry = controller.state.rewardsPointsEstimateHistory[0];

        expect(entry.requestActivityType).toBe('SHIELD');
        expect(entry.requestAccount).toBe(MOCK_CAIP_ACCOUNT);
        expect(entry.requestShieldRecurringInterval).toBe('month');
        expect(entry.responsePointsEstimate).toBe(1000);
        expect(entry.responseBonusBips).toBe(0);
        // Swap and perps fields should be undefined
        expect(entry.requestSwapSrcAssetId).toBeUndefined();
        expect(entry.requestPerpsType).toBeUndefined();
      });
    });

    it('limits history to 50 entries', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            swapContext: {
              srcAsset: {
                id: 'eip155:1/slip44:60',
                amount: '1000000000000000000',
              },
              destAsset: {
                id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                amount: '4500000000',
              },
              feeAsset: {
                id: 'eip155:1/slip44:60',
                amount: '5000000000000000',
              },
            },
          },
        };

        // Add 55 entries directly
        for (let i = 0; i < 55; i++) {
          controller.addPointsEstimateToHistory(request, {
            pointsEstimate: i * 10,
            bonusBips: 0,
          });
        }

        expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(50);
      });
    });

    it('stores most recent entries first', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {
            swapContext: {
              srcAsset: {
                id: 'eip155:1/slip44:60',
                amount: '1000000000000000000',
              },
              destAsset: {
                id: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
                amount: '4500000000',
              },
              feeAsset: {
                id: 'eip155:1/slip44:60',
                amount: '5000000000000000',
              },
            },
          },
        };

        controller.addPointsEstimateToHistory(request, {
          pointsEstimate: 100,
          bonusBips: 0,
        });
        controller.addPointsEstimateToHistory(request, {
          pointsEstimate: 200,
          bonusBips: 0,
        });
        controller.addPointsEstimateToHistory(request, {
          pointsEstimate: 300,
          bonusBips: 0,
        });

        // Most recent (300 points) should be first
        expect(
          controller.state.rewardsPointsEstimateHistory[0]
            .responsePointsEstimate,
        ).toBe(300);
        expect(
          controller.state.rewardsPointsEstimateHistory[1]
            .responsePointsEstimate,
        ).toBe(200);
        expect(
          controller.state.rewardsPointsEstimateHistory[2]
            .responsePointsEstimate,
        ).toBe(100);
      });
    });

    it('handles activity with empty context gracefully', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {},
        };

        const response: EstimatedPointsDto = {
          pointsEstimate: 50,
          bonusBips: 0,
        };

        controller.addPointsEstimateToHistory(request, response);

        expect(controller.state.rewardsPointsEstimateHistory).toHaveLength(1);
        const entry = controller.state.rewardsPointsEstimateHistory[0];

        expect(entry.requestActivityType).toBe('SWAP');
        expect(entry.requestAccount).toBe(MOCK_CAIP_ACCOUNT);
        expect(entry.responsePointsEstimate).toBe(50);
        // All context-specific fields should be undefined
        expect(entry.requestSwapSrcAssetId).toBeUndefined();
        expect(entry.requestPerpsType).toBeUndefined();
        expect(entry.requestShieldRecurringInterval).toBeUndefined();
      });
    });

    it('records timestamp at the time of adding entry', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const beforeTimestamp = Date.now();

        const request: EstimatePointsDto = {
          activityType: 'SWAP',
          account: MOCK_CAIP_ACCOUNT,
          activityContext: {},
        };

        controller.addPointsEstimateToHistory(request, {
          pointsEstimate: 100,
          bonusBips: 0,
        });

        const afterTimestamp = Date.now();
        const entry = controller.state.rewardsPointsEstimateHistory[0];

        expect(entry.timestamp).toBeGreaterThanOrEqual(beforeTimestamp);
        expect(entry.timestamp).toBeLessThanOrEqual(afterTimestamp);
      });
    });
  });

  describe('getSeasonMetadata', () => {
    it('should fetch current season metadata', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const mockDiscoverSeasons: DiscoverSeasonsDto = {
            current: {
              id: MOCK_SEASON_ID,
              startDate: new Date('2024-01-01'),
              endDate: new Date('2024-12-31'),
            },
            next: null,
            previous: null,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getDiscoverSeasons') {
              return Promise.resolve(mockDiscoverSeasons);
            }
            if (actionType === 'RewardsDataService:getSeasonMetadata') {
              return Promise.resolve(MOCK_SEASON_METADATA);
            }
            return undefined;
          });

          const result = await controller.getSeasonMetadata('current');

          expect(result).toMatchObject({
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            tiers: MOCK_SEASON_TIERS,
          });
        },
      );
    });

    it('should use cached season metadata when available', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          current: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
            lastFetched: Date.now(),
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.getSeasonMetadata('current');

          expect(result).toMatchObject({
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            tiers: MOCK_SEASON_TIERS,
          });
        },
      );
    });
  });

  describe('getSeasonStatus', () => {
    it('should return null when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.getSeasonStatus(
          MOCK_SUBSCRIPTION_ID,
          MOCK_SEASON_ID,
        );

        expect(result).toBeNull();
      });
    });

    it('should fetch season status', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              return Promise.resolve(MOCK_SEASON_STATE);
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(result?.balance.total).toBe(250);
          expect(result?.tier.currentTier?.id).toBe('tier-2');
        },
      );
    });

    it('should throw error when season not found', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        await expect(
          controller.getSeasonStatus(MOCK_SUBSCRIPTION_ID, 'invalid-season'),
        ).rejects.toThrow(
          'Failed to get season status: season not found for seasonId: invalid-season',
        );
      });
    });

    it('should attempt reauth and throw when subscription token is missing and no signable account exists', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          await expect(
            controller.getSeasonStatus(MOCK_SUBSCRIPTION_ID, MOCK_SEASON_ID),
          ).rejects.toThrow(
            `No signable account found for subscription ID: ${MOCK_SUBSCRIPTION_ID}`,
          );
        },
      );
    });
  });

  describe('optIn', () => {
    it('should return null when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.optIn([MOCK_INTERNAL_ACCOUNT]);

        expect(result).toBeNull();
      });
    });

    it('should return null when accounts is null', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.optIn(
          null as unknown as InternalAccount[],
        );

        expect(result).toBeNull();
      });
    });

    it('should return null when accounts is empty array', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.optIn([]);

        expect(result).toBeNull();
      });
    });

    it('should opt in account successfully', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          const result = await controller.optIn([MOCK_INTERNAL_ACCOUNT]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(
            controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT],
          ).toMatchObject({
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
        },
      );
    });

    it('should throw error when all accounts fail to opt in', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.reject(new Error('Opt-in failed'));
            }
            return undefined;
          });

          await expect(
            controller.optIn([MOCK_INTERNAL_ACCOUNT]),
          ).rejects.toThrow(
            'Failed to opt in any account from the account group',
          );
        },
      );
    });

    it('should link remaining accounts when one account succeeds', async () => {
      const account2: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'account-2',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
      };

      await withController(
        {
          isDisabled: false,
          state: {
            rewardsSubscriptions: {
              [MOCK_SUBSCRIPTION_ID]: { ...MOCK_SUBSCRIPTION },
            },
            rewardsSubscriptionTokens: {
              [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
            },
          },
        },
        async ({ controller, mockMessengerCall }) => {
          let optInCallCount = 0;
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              optInCallCount += 1;
              if (optInCallCount === 1) {
                // First account fails
                return Promise.reject(new Error('First account failed'));
              }
              // Second account succeeds
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            return undefined;
          });

          const result = await controller.optIn([
            MOCK_INTERNAL_ACCOUNT,
            account2,
          ]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(optInCallCount).toBe(2);
        },
      );
    });

    it('should opt in with multiple accounts and link remaining ones', async () => {
      const account2: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'account-2',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            return undefined;
          });

          const result = await controller.optIn([
            MOCK_INTERNAL_ACCOUNT,
            account2,
          ]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(
            controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT],
          ).toMatchObject({
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
        },
      );
    });

    it('should set candidateAt to INITIAL_DEVICE_SUBSCRIPTION_CANDIDATE_AT when no existing subscriptions', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const subscriptionWithoutCandidateAt: SubscriptionDto = {
            ...MOCK_SUBSCRIPTION,
            candidateAt: undefined,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: subscriptionWithoutCandidateAt,
              });
            }
            return undefined;
          });

          const result = await controller.optIn([MOCK_INTERNAL_ACCOUNT]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          const storedSubscription =
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID];
          expect(storedSubscription?.candidateAt).toBe(
            '2025-10-27T00:00:00.000Z',
          );
        },
      );
    });

    it('should set candidateAt to current date when existing subscriptions are present', async () => {
      const existingSubscriptionId = 'existing_sub_123';
      const existingSubscription: SubscriptionDto = {
        id: existingSubscriptionId,
        referralCode: 'REF456',
        accounts: [],
        createdAt: new Date().toISOString(),
        candidateAt: new Date().toISOString(),
      };

      await withController(
        {
          isDisabled: false,
          state: {
            rewardsSubscriptions: {
              [existingSubscriptionId]: existingSubscription,
            },
          },
        },
        async ({ controller, mockMessengerCall }) => {
          const subscriptionWithoutCandidateAt: SubscriptionDto = {
            ...MOCK_SUBSCRIPTION,
            candidateAt: undefined,
          };

          const beforeOptIn = Date.now();

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: subscriptionWithoutCandidateAt,
              });
            }
            return undefined;
          });

          const result = await controller.optIn([MOCK_INTERNAL_ACCOUNT]);

          const afterOptIn = Date.now();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          const storedSubscription =
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID];
          expect(storedSubscription?.candidateAt).toBeDefined();
          const candidateAtTime = new Date(
            storedSubscription?.candidateAt as string,
          ).getTime();
          expect(candidateAtTime).toBeGreaterThanOrEqual(beforeOptIn);
          expect(candidateAtTime).toBeLessThanOrEqual(afterOptIn);
        },
      );
    });

    it('should not set candidateAt when subscription already has candidateAt in state', async () => {
      const existingCandidateAt = '2024-01-01T00:00:00.000Z';
      const existingSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        candidateAt: existingCandidateAt,
      };

      await withController(
        {
          isDisabled: false,
          state: {
            rewardsSubscriptions: {
              [MOCK_SUBSCRIPTION_ID]: existingSubscription,
            },
          },
        },
        async ({ controller, mockMessengerCall }) => {
          const subscriptionWithCandidateAt: SubscriptionDto = {
            ...MOCK_SUBSCRIPTION,
            candidateAt: '2024-06-01T00:00:00.000Z',
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: subscriptionWithCandidateAt,
              });
            }
            return undefined;
          });

          const result = await controller.optIn([MOCK_INTERNAL_ACCOUNT]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          const storedSubscription =
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID];
          // When state already has candidateAt, the code doesn't modify the subscription object's candidateAt
          // The subscription object from opt-in response is stored as-is
          expect(storedSubscription?.candidateAt).toBe(
            '2024-06-01T00:00:00.000Z',
          );
        },
      );
    });
  });

  describe('getGeoRewardsMetadata', () => {
    it('should return unknown location when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.getGeoRewardsMetadata();

        expect(result).toEqual({
          geoLocation: 'UNKNOWN',
          optinAllowedForGeo: false,
        });
      });
    });

    it('should fetch and cache geo location', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:fetchGeoLocation') {
              return Promise.resolve('US');
            }
            return undefined;
          });

          const result = await controller.getGeoRewardsMetadata();

          expect(result).toEqual({
            geoLocation: 'US',
            optinAllowedForGeo: true,
          });

          // Verify caching - second call should not fetch again
          const cachedResult = await controller.getGeoRewardsMetadata();
          expect(cachedResult).toEqual(result);
        },
      );
    });

    it('should mark UK as blocked region', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:fetchGeoLocation') {
              return Promise.resolve('UK');
            }
            return undefined;
          });

          const result = await controller.getGeoRewardsMetadata();

          expect(result).toEqual({
            geoLocation: 'UK',
            optinAllowedForGeo: false,
          });
        },
      );
    });

    it('should mark GB as blocked region', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:fetchGeoLocation') {
              return Promise.resolve('GB');
            }
            return undefined;
          });

          const result = await controller.getGeoRewardsMetadata();

          expect(result).toEqual({
            geoLocation: 'GB',
            optinAllowedForGeo: false,
          });
        },
      );
    });

    it('should mark GI as blocked region', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:fetchGeoLocation') {
              return Promise.resolve('GI');
            }
            return undefined;
          });

          const result = await controller.getGeoRewardsMetadata();

          expect(result).toEqual({
            geoLocation: 'GI',
            optinAllowedForGeo: false,
          });
        },
      );
    });
  });

  describe('isVipFeatureEnabled', () => {
    it('returns false when rewards are disabled', async () => {
      await withController(
        { isDisabled: true, isVipDisabled: false },
        ({ controller }) => {
          expect(controller.isVipFeatureEnabled()).toBe(false);
        },
      );
    });

    it('returns false when the VIP program is disabled', async () => {
      await withController(
        { isDisabled: false, isVipDisabled: true },
        ({ controller }) => {
          expect(controller.isVipFeatureEnabled()).toBe(false);
        },
      );
    });

    it('returns true when rewards are on and VIP is not disabled', async () => {
      await withController(
        { isDisabled: false, isVipDisabled: false },
        ({ controller }) => {
          expect(controller.isVipFeatureEnabled()).toBe(true);
        },
      );
    });
  });

  describe('linkAccountToSubscriptionCandidate', () => {
    it('should return false when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.linkAccountToSubscriptionCandidate(
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(false);
      });
    });

    it('should link account to subscription', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: 'eip155:1:0xotheraddress' as CaipAccountId,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            return undefined;
          });

          const result = await controller.linkAccountToSubscriptionCandidate(
            MOCK_INTERNAL_ACCOUNT,
          );

          expect(result).toBe(true);
          expect(
            controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT],
          ).toMatchObject({
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
        },
      );
    });

    it('should return true if account already has subscription', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.linkAccountToSubscriptionCandidate(
            MOCK_INTERNAL_ACCOUNT,
          );

          expect(result).toBe(true);
        },
      );
    });
  });

  describe('invalidateSubscriptionCache', () => {
    it('should invalidate cache for specific season', async () => {
      const compositeKey = `${MOCK_SEASON_ID}:${MOCK_SUBSCRIPTION_ID}`;
      const state: Partial<RewardsControllerState> = {
        rewardsSeasonStatuses: {
          [compositeKey]: {
            season: {
              id: MOCK_SEASON_ID,
              name: 'Season 1',
              startDate: new Date('2024-01-01').getTime(),
              endDate: new Date('2024-12-31').getTime(),
              tiers: MOCK_SEASON_TIERS,
            },
            balance: { total: 250 },
            tier: {
              currentTier: MOCK_SEASON_TIERS[1],
              nextTier: MOCK_SEASON_TIERS[2],
              nextTierPointsNeeded: 250,
            },
            lastFetched: Date.now(),
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        expect(
          controller.state.rewardsSeasonStatuses[compositeKey],
        ).toBeDefined();

        controller.invalidateSubscriptionCache(
          MOCK_SUBSCRIPTION_ID,
          MOCK_SEASON_ID,
        );

        expect(
          controller.state.rewardsSeasonStatuses[compositeKey],
        ).toBeUndefined();
      });
    });

    it('should invalidate cache for all seasons', async () => {
      const compositeKey1 = `season_1:${MOCK_SUBSCRIPTION_ID}`;
      const compositeKey2 = `season_2:${MOCK_SUBSCRIPTION_ID}`;
      const state: Partial<RewardsControllerState> = {
        rewardsSeasonStatuses: {
          [compositeKey1]: {
            season: {
              id: 'season_1',
              name: 'Season 1',
              startDate: new Date('2024-01-01').getTime(),
              endDate: new Date('2024-12-31').getTime(),
              tiers: MOCK_SEASON_TIERS,
            },
            balance: { total: 250 },
            tier: {
              currentTier: MOCK_SEASON_TIERS[1],
              nextTier: MOCK_SEASON_TIERS[2],
              nextTierPointsNeeded: 250,
            },
            lastFetched: Date.now(),
          },
          [compositeKey2]: {
            season: {
              id: 'season_2',
              name: 'Season 2',
              startDate: new Date('2024-01-01').getTime(),
              endDate: new Date('2024-12-31').getTime(),
              tiers: MOCK_SEASON_TIERS,
            },
            balance: { total: 100 },
            tier: {
              currentTier: MOCK_SEASON_TIERS[0],
              nextTier: MOCK_SEASON_TIERS[1],
              nextTierPointsNeeded: 50,
            },
            lastFetched: Date.now(),
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        expect(
          controller.state.rewardsSeasonStatuses[compositeKey1],
        ).toBeDefined();
        expect(
          controller.state.rewardsSeasonStatuses[compositeKey2],
        ).toBeDefined();

        controller.invalidateSubscriptionCache(MOCK_SUBSCRIPTION_ID);

        expect(
          controller.state.rewardsSeasonStatuses[compositeKey1],
        ).toBeUndefined();
        expect(
          controller.state.rewardsSeasonStatuses[compositeKey2],
        ).toBeUndefined();
      });
    });
  });

  describe('invalidateSubscriptionAndAccounts', () => {
    it('should invalidate the specified subscription and its linked accounts', async () => {
      const OTHER_SUBSCRIPTION_ID = 'other-sub-id';
      const OTHER_CAIP_ACCOUNT =
        `eip155:1:${MOCK_ACCOUNT_ADDRESS_ALT}` as CaipAccountId;

      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
          [OTHER_CAIP_ACCOUNT]: {
            account: OTHER_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: OTHER_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
          [OTHER_SUBSCRIPTION_ID]: {
            ...MOCK_SUBSCRIPTION,
            id: OTHER_SUBSCRIPTION_ID,
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
          [OTHER_SUBSCRIPTION_ID]: 'other-token',
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        controller.invalidateSubscriptionAndAccounts(MOCK_SUBSCRIPTION_ID);

        expect(controller.state.rewardsActiveAccount).toMatchObject({
          hasOptedIn: false,
          subscriptionId: null,
        });

        expect(
          controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT],
        ).toMatchObject({
          hasOptedIn: false,
          subscriptionId: null,
        });

        // Other subscription's account should be untouched
        expect(
          controller.state.rewardsAccounts[OTHER_CAIP_ACCOUNT],
        ).toMatchObject({
          hasOptedIn: true,
          subscriptionId: OTHER_SUBSCRIPTION_ID,
        });

        // Targeted subscription removed, other subscription preserved
        expect(
          controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID],
        ).toBeUndefined();
        expect(
          controller.state.rewardsSubscriptions[OTHER_SUBSCRIPTION_ID],
        ).toBeDefined();

        // Targeted token removed, other token preserved
        expect(
          controller.state.rewardsSubscriptionTokens[MOCK_SUBSCRIPTION_ID],
        ).toBeUndefined();
        expect(
          controller.state.rewardsSubscriptionTokens[OTHER_SUBSCRIPTION_ID],
        ).toBe('other-token');
      });
    });

    it('should not modify activeAccount when it belongs to a different subscription', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: 'different-sub',
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsAccounts: {},
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        controller.invalidateSubscriptionAndAccounts(MOCK_SUBSCRIPTION_ID);

        expect(controller.state.rewardsActiveAccount).toMatchObject({
          hasOptedIn: true,
          subscriptionId: 'different-sub',
        });
      });
    });
  });

  describe('handleAuthenticationTrigger', () => {
    it('should handle authentication trigger when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        await controller.handleAuthenticationTrigger('Test trigger');

        // Should not throw and should set rewardsActiveAccount to null
        expect(controller.state.rewardsActiveAccount).toBeNull();
      });
    });

    it('should handle authentication trigger with no accounts', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [];
            }
            return undefined;
          });

          await controller.handleAuthenticationTrigger('Account changed');

          expect(controller.state.rewardsActiveAccount).toBeNull();
        },
      );
    });
  });

  describe('getCandidateSubscriptionId', () => {
    it('should return null when rewards are disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.getCandidateSubscriptionId();

        expect(result).toBeNull();
      });
    });

    it('should return active account subscription ID', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should return first subscription ID when no active account', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should return earliest subscription ID when multiple subscriptions exist (sorted by candidateAt)', async () => {
      const earlierDate = new Date('2025-01-01T00:00:00.000Z').toISOString();
      const laterDate = new Date('2025-01-02T00:00:00.000Z').toISOString();
      const earliestDate = new Date('2024-12-31T00:00:00.000Z').toISOString();

      const earliestSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_earliest',
        candidateAt: earliestDate,
      };
      const earlierSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_earlier',
        candidateAt: earlierDate,
      };
      const laterSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_later',
        candidateAt: laterDate,
      };

      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptions: {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_later: laterSubscription,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_earlier: earlierSubscription,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_earliest: earliestSubscription,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe('sub_earliest');
        },
      );
    });

    it('should return earliest subscription ID when multiple subscriptions exist (sorted by createdAt when candidateAt missing)', async () => {
      const earlierDate = new Date('2025-01-01T00:00:00.000Z').toISOString();
      const laterDate = new Date('2025-01-02T00:00:00.000Z').toISOString();
      const earliestDate = new Date('2024-12-31T00:00:00.000Z').toISOString();

      const earliestSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_earliest',
        createdAt: earliestDate,
        candidateAt: undefined,
      };
      const earlierSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_earlier',
        createdAt: earlierDate,
        candidateAt: undefined,
      };
      const laterSubscription: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_later',
        createdAt: laterDate,
        candidateAt: undefined,
      };

      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptions: {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_later: laterSubscription,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_earlier: earlierSubscription,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_earliest: earliestSubscription,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe('sub_earliest');
        },
      );
    });

    it('should prioritize candidateAt over createdAt when both exist', async () => {
      const candidateAtDate = new Date(
        '2024-12-31T00:00:00.000Z',
      ).toISOString();
      const createdAtDate = new Date('2025-01-01T00:00:00.000Z').toISOString();
      const laterCreatedAtDate = new Date(
        '2025-01-02T00:00:00.000Z',
      ).toISOString();

      const subscriptionWithCandidateAt: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_with_candidate',
        candidateAt: candidateAtDate,
        createdAt: createdAtDate,
      };
      const subscriptionWithoutCandidateAt: SubscriptionDto = {
        ...MOCK_SUBSCRIPTION,
        id: 'sub_without_candidate',
        candidateAt: undefined,
        createdAt: laterCreatedAtDate,
      };

      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptions: {
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_without_candidate: subscriptionWithoutCandidateAt,
          // eslint-disable-next-line @typescript-eslint/naming-convention
          sub_with_candidate: subscriptionWithCandidateAt,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe('sub_with_candidate');
        },
      );
    });
  });

  describe('linkAccountsToSubscriptionCandidate', () => {
    it('should return empty array for no accounts', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.linkAccountsToSubscriptionCandidate([]);

        expect(result).toEqual([]);
      });
    });

    it('should link multiple accounts', async () => {
      const account2: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'account-2',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
      };

      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [account2];
            }
            return undefined;
          });

          const result = await controller.linkAccountsToSubscriptionCandidate([
            account2,
          ]);

          expect(result).toHaveLength(1);
          expect(result[0].success).toBe(true);
        },
      );
    });
  });

  describe('checkOptInStatusAgainstCache', () => {
    it('should return cached results when available', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        expect(result.cachedOptInResults).toEqual([true]);
        expect(result.cachedSubscriptionIds).toEqual([MOCK_SUBSCRIPTION_ID]);
        expect(result.addressesNeedingFresh).toEqual([]);
      });
    });

    it('should identify addresses needing fresh data', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        expect(result.cachedOptInResults).toEqual([null]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([MOCK_ACCOUNT_ADDRESS]);
      });
    });

    it('should force fresh check for not-opted-in accounts checked more than 60 minutes ago', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 61, // 61 minutes ago (exceeds 60 minute threshold)
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        expect(result.cachedOptInResults).toEqual([null]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([MOCK_ACCOUNT_ADDRESS]);
      });
    });

    it('should use cached data for not-opted-in accounts checked within 60 minutes', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 30, // 30 minutes ago (within 60 minute threshold)
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        expect(result.cachedOptInResults).toEqual([false]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([]);
      });
    });

    it('should force fresh check for not-opted-in accounts without lastFreshOptInStatusCheck', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: undefined,
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        expect(result.cachedOptInResults).toEqual([null]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([MOCK_ACCOUNT_ADDRESS]);
      });
    });

    it('should use cached data for opted-in accounts WITHOUT subscriptionId regardless of staleness', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: null, // Opted in but missing subscriptionId
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 61, // 61 minutes ago
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        // hasOptedIn is true so stale-cache check only applies to hasOptedIn === false
        expect(result.cachedOptInResults).toEqual([true]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([]);
      });
    });

    it('should use cached data for opted-in accounts WITHOUT subscriptionId checked within 60 minutes', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: null, // Opted in but missing subscriptionId
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 30, // 30 minutes ago (within 60 minute threshold)
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        // Should use cached data because recently checked (within threshold)
        expect(result.cachedOptInResults).toEqual([true]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([]);
      });
    });

    it('should use cached data for opted-in accounts WITH subscriptionId regardless of lastFreshOptInStatusCheck', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID, // Has subscriptionId
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 120, // 2 hours ago (very stale)
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        // Should use cached data because opted-in WITH subscriptionId (no need for fresh check)
        expect(result.cachedOptInResults).toEqual([true]);
        expect(result.cachedSubscriptionIds).toEqual([MOCK_SUBSCRIPTION_ID]);
        expect(result.addressesNeedingFresh).toEqual([]);
      });
    });

    it('should use cached data for opted-in accounts WITHOUT subscriptionId even without lastFreshOptInStatusCheck', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: null, // Opted in but missing subscriptionId
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: undefined, // Never checked fresh
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const addressToAccountMap = new Map<string, InternalAccount>();
        addressToAccountMap.set(
          MOCK_ACCOUNT_ADDRESS.toLowerCase(),
          MOCK_INTERNAL_ACCOUNT,
        );

        const result = controller.checkOptInStatusAgainstCache(
          [MOCK_ACCOUNT_ADDRESS],
          addressToAccountMap,
        );

        // Should use cached data because only hasOptedIn === false triggers a fresh recheck
        expect(result.cachedOptInResults).toEqual([true]);
        expect(result.cachedSubscriptionIds).toEqual([null]);
        expect(result.addressesNeedingFresh).toEqual([]);
      });
    });
  });

  describe('shouldSkipSilentAuth', () => {
    it('should not skip for hardware accounts (they are now supported via SIWE)', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const hardwareAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          metadata: {
            ...MOCK_INTERNAL_ACCOUNT.metadata,
            keyring: {
              type: HardwareKeyringType.ledger,
            },
          },
        };

        // Hardware wallets are now supported via SIWE, so shouldSkipSilentAuth returns false
        // (meaning silent auth should NOT be skipped, though it will require interactive signing)
        const result = controller.shouldSkipSilentAuth(
          MOCK_CAIP_ACCOUNT,
          hardwareAccount,
        );

        expect(result).toBe(false);
      });
    });

    it('should skip for recently checked not-opted-in accounts', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now(),
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const result = controller.shouldSkipSilentAuth(
          MOCK_CAIP_ACCOUNT,
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(true);
      });
    });

    it('should skip for not-opted-in accounts checked within 60 minutes', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 30, // 30 minutes ago (within 60 minute threshold)
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const result = controller.shouldSkipSilentAuth(
          MOCK_CAIP_ACCOUNT,
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(true);
      });
    });

    it('should not skip for stale not-opted-in accounts', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: Date.now() - 1000 * 60 * 61, // 61 minutes ago (exceeds 60 minute threshold)
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const result = controller.shouldSkipSilentAuth(
          MOCK_CAIP_ACCOUNT,
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(false);
      });
    });
  });
});

describe('wrapWithCache', () => {
  it('should return cached value when cache is fresh', async () => {
    const mockPayload = { data: 'cached' };
    const mockReadCache = jest.fn(() => ({
      payload: mockPayload,
      lastFetched: Date.now(),
    }));
    const mockFetchFresh = jest.fn();
    const mockWriteCache = jest.fn();

    const result = await wrapWithCache({
      key: 'test-key',
      ttl: 60000,
      readCache: mockReadCache,
      fetchFresh: mockFetchFresh,
      writeCache: mockWriteCache,
    });

    expect(result).toEqual(mockPayload);
    expect(mockReadCache).toHaveBeenCalledWith('test-key');
    expect(mockFetchFresh).not.toHaveBeenCalled();
    expect(mockWriteCache).not.toHaveBeenCalled();
  });

  it('should fetch fresh value when cache is stale and no SWR callback', async () => {
    const mockFreshPayload = { data: 'fresh' };
    const mockReadCache = jest.fn(() => ({
      payload: { data: 'stale' },
      lastFetched: Date.now() - 120000, // 2 minutes ago
    }));
    const mockFetchFresh = jest.fn().mockResolvedValue(mockFreshPayload);
    const mockWriteCache = jest.fn();

    const result = await wrapWithCache({
      key: 'test-key',
      ttl: 60000, // 1 minute TTL
      readCache: mockReadCache,
      fetchFresh: mockFetchFresh,
      writeCache: mockWriteCache,
    });

    expect(result).toEqual(mockFreshPayload);
    expect(mockFetchFresh).toHaveBeenCalled();
    expect(mockWriteCache).toHaveBeenCalledWith('test-key', mockFreshPayload);
  });

  it('should return stale data and revalidate in background when SWR enabled', async () => {
    const mockStalePayload = { data: 'stale' };
    const mockFreshPayload = { data: 'fresh' };
    const mockReadCache = jest.fn(() => ({
      payload: mockStalePayload,
      lastFetched: Date.now() - 120000,
    }));
    const mockFetchFresh = jest.fn().mockResolvedValue(mockFreshPayload);
    const mockWriteCache = jest.fn();
    const mockSwrCallback = jest.fn();

    const result = await wrapWithCache({
      key: 'test-key',
      ttl: 60000,
      readCache: mockReadCache,
      fetchFresh: mockFetchFresh,
      writeCache: mockWriteCache,
      swrCallback: mockSwrCallback,
    });

    expect(result).toEqual(mockStalePayload);

    // Wait for background revalidation
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(mockFetchFresh).toHaveBeenCalled();
  });

  it('should fetch fresh when cache read fails', async () => {
    const mockFreshPayload = { data: 'fresh' };
    const mockReadCache = jest.fn(() => {
      throw new Error('Cache read failed');
    });
    const mockFetchFresh = jest.fn().mockResolvedValue(mockFreshPayload);
    const mockWriteCache = jest.fn();

    const result = await wrapWithCache({
      key: 'test-key',
      ttl: 60000,
      readCache: mockReadCache,
      fetchFresh: mockFetchFresh,
      writeCache: mockWriteCache,
    });

    expect(result).toEqual(mockFreshPayload);
    expect(mockFetchFresh).toHaveBeenCalled();
  });

  it('should fetch fresh when no cache exists', async () => {
    const mockFreshPayload = { data: 'fresh' };
    const mockReadCache = jest.fn(() => undefined);
    const mockFetchFresh = jest.fn().mockResolvedValue(mockFreshPayload);
    const mockWriteCache = jest.fn();

    const result = await wrapWithCache({
      key: 'test-key',
      ttl: 60000,
      readCache: mockReadCache,
      fetchFresh: mockFetchFresh,
      writeCache: mockWriteCache,
    });

    expect(result).toEqual(mockFreshPayload);
    expect(mockFetchFresh).toHaveBeenCalled();
    expect(mockWriteCache).toHaveBeenCalledWith('test-key', mockFreshPayload);
  });

  it('should handle write cache failure gracefully', async () => {
    const mockFreshPayload = { data: 'fresh' };
    const mockReadCache = jest.fn(() => undefined);
    const mockFetchFresh = jest.fn().mockResolvedValue(mockFreshPayload);
    const mockWriteCache = jest.fn(() => {
      throw new Error('Write failed');
    });

    const result = await wrapWithCache({
      key: 'test-key',
      ttl: 60000,
      readCache: mockReadCache,
      fetchFresh: mockFetchFresh,
      writeCache: mockWriteCache,
    });

    expect(result).toEqual(mockFreshPayload);
  });
});

describe('DEFAULT_BLOCKED_REGIONS', () => {
  it('should include UK as a blocked region', () => {
    expect(DEFAULT_BLOCKED_REGIONS).toContain('UK');
  });
});

describe('Additional RewardsController edge cases', () => {
  describe('performSilentAuth - additional scenarios', () => {
    it('should skip opt-in check when account has no opt-in status check timestamp', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
            lastFreshOptInStatusCheck: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({ ois: [false], sids: [null] });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            true,
          );

          expect(result).toBeNull();
        },
      );
    });

    it('should handle keyring locked error gracefully', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              const error = new Error(
                'KeyringController: controller is locked',
              );
              return Promise.reject(error);
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            false,
          );

          expect(result).toBeNull();
        },
      );
    });

    it('should not become active account when shouldBecomeActiveAccount is false', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            false,
            false,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(controller.state.rewardsActiveAccount).toBeNull();
        },
      );
    });

    it('should handle already opted-in account state', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            true,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should perform silent auth when account is opted-in but no subscription token available', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_INTERNAL_ACCOUNT,
            true,
            true,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(controller.state.rewardsActiveAccount).toMatchObject({
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
          expect(
            controller.state.rewardsSubscriptionTokens[MOCK_SUBSCRIPTION_ID],
          ).toBe(MOCK_SESSION_TOKEN);
        },
      );
    });

    it('should create new account state when skipping but no account state exists', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const hardwareAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          metadata: {
            ...MOCK_INTERNAL_ACCOUNT.metadata,
            keyring: {
              type: 'Ledger Hardware',
            },
          },
        };

        const result = await controller.performSilentAuth(
          hardwareAccount,
          true,
          true,
        );

        expect(result).toBeNull();
      });
    });
  });

  describe('getSeasonStatus - error handling', () => {
    it('should attempt reauth on authorization failure', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let callCount = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              callCount += 1;
              if (callCount === 1) {
                throw new AuthorizationFailedError('Auth failed');
              }
              return Promise.resolve(MOCK_SEASON_STATE);
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(callCount).toBe(2);
        },
      );
    });

    it('should handle reauth failure and invalidate cache', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              throw new AuthorizationFailedError('Auth failed');
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.reject(new Error('Reauth failed'));
            }
            return undefined;
          });

          await expect(
            controller.getSeasonStatus(MOCK_SUBSCRIPTION_ID, MOCK_SEASON_ID),
          ).rejects.toThrow(
            `Reauth failed for subscription ID: ${MOCK_SUBSCRIPTION_ID}`,
          );

          expect(
            controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT],
          ).toMatchObject({
            subscriptionId: null,
          });
          expect(
            controller.state.rewardsAccounts[MOCK_CAIP_ACCOUNT].hasOptedIn,
          ).toBeFalsy();
          expect(
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID],
          ).toBeUndefined();
          expect(
            controller.state.rewardsSubscriptionTokens[MOCK_SUBSCRIPTION_ID],
          ).toBeUndefined();
        },
      );
    });

    it('should find and use account for subscription on reauth', async () => {
      const otherAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'other-account',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
      };
      const MOCK_CAIP_ACCOUNT_ALT: CaipAccountId =
        `eip155:1:${MOCK_ACCOUNT_ADDRESS_ALT}` as CaipAccountId;

      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: 'different-sub',
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT_ALT]: {
            account: MOCK_CAIP_ACCOUNT_ALT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let callCount = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              callCount += 1;
              if (callCount === 1) {
                throw new AuthorizationFailedError('Auth failed');
              }
              return Promise.resolve(MOCK_SEASON_STATE);
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, otherAccount];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: {
                  ...MOCK_SUBSCRIPTION,
                  id: MOCK_SUBSCRIPTION_ID,
                },
              });
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
        },
      );
    });

    it('should reauth using the rewards active account even when a different wallet account is currently selected', async () => {
      // Regression test: if the user switches the wallet-UI to a different
      // account, #performReauthForSubscription must still authenticate the
      // account tied to the subscription in rewards state, not whichever
      // account happens to be selected in the AccountsController.
      const differentlySelectedAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'different-selected-account',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
      };

      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT, // rewards active = MOCK_INTERNAL_ACCOUNT
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let callCount = 0;
          let reauthAccountAddress: string | undefined;

          mockMessengerCall.mockImplementation((actionType, ...args) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              callCount += 1;
              if (callCount === 1) {
                throw new AuthorizationFailedError('Auth failed');
              }
              return Promise.resolve(MOCK_SEASON_STATE);
            }
            // The wallet UI currently has differentlySelectedAccount selected,
            // but reauth must NOT use it.
            if (
              actionType === 'AccountsController:getSelectedMultichainAccount'
            ) {
              return differentlySelectedAccount;
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              // Both accounts are available; MOCK_INTERNAL_ACCOUNT owns the subscription.
              return [MOCK_INTERNAL_ACCOUNT, differentlySelectedAccount];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              // Capture which account address was used to sign.
              reauthAccountAddress = args[0]?.from;
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(callCount).toBe(2);
          // Reauth must have signed with the rewards-active account, not the
          // differently-selected wallet account.
          expect(reauthAccountAddress).toBe(MOCK_ACCOUNT_ADDRESS);
        },
      );
    });

    it('should handle SeasonNotFoundError and clear seasons', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
        rewardsSeasonStatuses: {
          [`${MOCK_SEASON_ID}:${MOCK_SUBSCRIPTION_ID}`]: {
            season: {
              id: MOCK_SEASON_ID,
              name: 'Season 1',
              startDate: new Date('2024-01-01').getTime(),
              endDate: new Date('2024-12-31').getTime(),
              tiers: MOCK_SEASON_TIERS,
            },
            balance: { total: 100 },
            tier: {
              currentTier: MOCK_SEASON_TIERS[0],
              nextTier: MOCK_SEASON_TIERS[1],
              nextTierPointsNeeded: 50,
            },
            // Set lastFetched to an old timestamp to make cache stale
            // Cache TTL is 1 minute, so use 2 minutes ago to ensure cache miss
            lastFetched: Date.now() - 2 * 60 * 1000,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              throw new SeasonNotFoundError('Season not found');
            }
            return undefined;
          });

          await expect(
            controller.getSeasonStatus(MOCK_SUBSCRIPTION_ID, MOCK_SEASON_ID),
          ).rejects.toThrow(SeasonNotFoundError);

          // Verify that rewardsSeasons was cleared
          expect(controller.state.rewardsSeasons).toEqual({});

          // Verify that accounts and subscriptions were NOT invalidated
          expect(controller.state.rewardsAccounts).toEqual({
            [MOCK_CAIP_ACCOUNT]: {
              account: MOCK_CAIP_ACCOUNT,
              hasOptedIn: true,
              subscriptionId: MOCK_SUBSCRIPTION_ID,
              perpsFeeDiscount: null,
              lastPerpsDiscountRateFetched: null,
            },
          });
          expect(controller.state.rewardsSubscriptions).toEqual({
            [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
          });
          expect(controller.state.rewardsSubscriptionTokens).toEqual({
            [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
          });

          // Verify that rewardsActiveAccount was NOT invalidated
          expect(controller.state.rewardsActiveAccount?.hasOptedIn).toBe(true);
          expect(controller.state.rewardsActiveAccount?.subscriptionId).toBe(
            MOCK_SUBSCRIPTION_ID,
          );
        },
      );
    });
  });

  describe('optIn - edge cases', () => {
    it('should return null when no accounts in account group', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.optIn([]);

        expect(result).toBeNull();
      });
    });

    it('should throw error when all accounts fail to opt in', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.reject(new Error('Signature failed'));
            }
            return undefined;
          });

          await expect(
            controller.optIn([MOCK_INTERNAL_ACCOUNT]),
          ).rejects.toThrow(
            'Failed to opt in any account from the account group',
          );
        },
      );
    });

    it('should link remaining accounts after successful opt-in', async () => {
      const account2: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'account-2',
        address: '0xsecondaccount',
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            return undefined;
          });

          const result = await controller.optIn([
            MOCK_INTERNAL_ACCOUNT,
            account2,
          ]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });
  });

  describe('linkAccountToSubscriptionCandidate - edge cases', () => {
    it('should return false for unsupported account types', async () => {
      await withController(
        {
          isDisabled: false,
          state: {
            rewardsActiveAccount: {
              account: 'eip155:1:0xotheraddress' as CaipAccountId,
              hasOptedIn: true,
              subscriptionId: MOCK_SUBSCRIPTION_ID,
              perpsFeeDiscount: null,
              lastPerpsDiscountRateFetched: null,
            },
          },
        },
        async ({ controller }) => {
          const hardwareAccount: InternalAccount = {
            ...MOCK_INTERNAL_ACCOUNT,
            metadata: {
              ...MOCK_INTERNAL_ACCOUNT.metadata,
              keyring: {
                type: 'Ledger Hardware',
              },
            },
          };

          const result =
            await controller.linkAccountToSubscriptionCandidate(
              hardwareAccount,
            );

          expect(result).toBe(false);
        },
      );
    });

    it('should handle invalid timestamp error with retry', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: 'eip155:1:0xotheraddress' as CaipAccountId,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let joinAttempts = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              joinAttempts += 1;
              if (joinAttempts === 1) {
                throw new InvalidTimestampError(
                  'Invalid timestamp',
                  Math.floor(Date.now() / 1000),
                );
              }
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            return undefined;
          });

          const result = await controller.linkAccountToSubscriptionCandidate(
            MOCK_INTERNAL_ACCOUNT,
          );

          expect(result).toBe(true);
          expect(joinAttempts).toBe(2);
        },
      );
    });

    it('should return false on link failure', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: 'eip155:1:0xotheraddress' as CaipAccountId,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              return Promise.reject(new Error('Mobile join failed'));
            }
            return undefined;
          });

          const result = await controller.linkAccountToSubscriptionCandidate(
            MOCK_INTERNAL_ACCOUNT,
          );

          expect(result).toBe(false);
        },
      );
    });

    it('should throw error when account cannot be converted to CAIP format', async () => {
      await withController(
        {
          isDisabled: false,
          state: {
            rewardsActiveAccount: {
              account: 'eip155:1:0xotheraddress' as CaipAccountId,
              hasOptedIn: true,
              subscriptionId: MOCK_SUBSCRIPTION_ID,
              perpsFeeDiscount: null,
              lastPerpsDiscountRateFetched: null,
            },
          },
        },
        async ({ controller }) => {
          const invalidAccount: InternalAccount = {
            ...MOCK_INTERNAL_ACCOUNT,
            scopes: [],
          };

          await expect(
            controller.linkAccountToSubscriptionCandidate(invalidAccount),
          ).rejects.toThrow('Failed to convert account to CAIP-10 format');
        },
      );
    });

    it('should handle account already registered by performing silent auth', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: 'eip155:1:0xotheraddress' as CaipAccountId,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              throw new AccountAlreadyRegisteredError('Already registered');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.linkAccountToSubscriptionCandidate(
            MOCK_INTERNAL_ACCOUNT,
            false,
          );

          expect(result).toBe(true);
        },
      );
    });
  });

  describe('getCandidateSubscriptionId - error scenarios', () => {
    it('should return subscription ID from cache if session token and subscription exist', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });

    it('should return null when no supported accounts found', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [];
            }
            return undefined;
          });

          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBeNull();
        },
      );
    });

    it('should continue to silent auth when subscription exists but session token is missing', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });
  });

  describe('linkAccountsToSubscriptionCandidate - error handling', () => {
    it('should return false results for all accounts when rewards disabled', async () => {
      await withController({ isDisabled: true }, async ({ controller }) => {
        const result = await controller.linkAccountsToSubscriptionCandidate([
          MOCK_INTERNAL_ACCOUNT,
        ]);

        expect(result).toEqual([
          { account: MOCK_INTERNAL_ACCOUNT, success: false },
        ]);
      });
    });

    it('should skip accounts that already have subscriptions', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller }) => {
          const result = await controller.linkAccountsToSubscriptionCandidate([
            MOCK_INTERNAL_ACCOUNT,
          ]);

          expect(result).toEqual([]);
        },
      );
    });

    it('should continue with other accounts even if one fails', async () => {
      const account2: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        id: 'account-2',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
      };
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: 'eip155:1:0xotheraddress' as CaipAccountId,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let callCount = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileJoin') {
              callCount += 1;
              if (callCount === 1) {
                return Promise.reject(new Error('Failed'));
              }
              return Promise.resolve({ ...MOCK_SUBSCRIPTION });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, account2];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.linkAccountsToSubscriptionCandidate([
            MOCK_INTERNAL_ACCOUNT,
            account2,
          ]);

          expect(result).toHaveLength(2);
          expect(result[0].success).toBe(false);
          expect(result[1].success).toBe(true);
        },
      );
    });
  });

  describe('getGeoRewardsMetadata - error handling', () => {
    it('should return fallback metadata on fetch failure', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:fetchGeoLocation') {
              return Promise.reject(new Error('Network error'));
            }
            return undefined;
          });

          const result = await controller.getGeoRewardsMetadata();

          expect(result).toEqual({
            geoLocation: 'UNKNOWN',
            optinAllowedForGeo: true,
          });
        },
      );
    });
  });

  describe('getSeasonMetadata - error handling', () => {
    it('should throw error when no valid season metadata found', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const mockDiscoverSeasons: DiscoverSeasonsDto = {
            current: null,
            next: null,
            previous: null,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getDiscoverSeasons') {
              return Promise.resolve(mockDiscoverSeasons);
            }
            return undefined;
          });

          await expect(controller.getSeasonMetadata('current')).rejects.toThrow(
            'No valid season metadata could be found for type: current',
          );
        },
      );
    });
  });

  describe('handleAuthenticationTrigger - additional scenarios', () => {
    it('should set active account to first account when no accounts succeed but account state exists', async () => {
      const account2: InternalAccount = {
        id: 'account-2',
        address: MOCK_ACCOUNT_ADDRESS_ALT,
        type: EthAccountType.Eoa,
        scopes: ['eip155:1'],
        options: {},
        methods: [],
        metadata: {
          name: 'Test Account',
          keyring: {
            type: 'HD Key Tree',
          },
          importTime: Date.now(),
        },
      };

      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [MOCK_INTERNAL_ACCOUNT, account2];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.reject(new Error('All accounts failed'));
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [false, false],
                sids: [null, null],
              });
            }
            return undefined;
          });

          await controller.handleAuthenticationTrigger('Test trigger');

          // Should set active account to first account since it has account state
          expect(controller.state.rewardsActiveAccount).toMatchObject({
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: undefined, // as we had an error when trying to signPersonalMessage
            subscriptionId: null,
          });
        },
      );
    });

    it('should not set active account when successful account has no account state after conversion fails', async () => {
      const invalidAccount: InternalAccount = {
        ...MOCK_INTERNAL_ACCOUNT,
        scopes: [], // Invalid scope to make conversion fail
      };

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [invalidAccount];
            }
            return undefined;
          });

          await controller.handleAuthenticationTrigger('Test trigger');

          // Should not set active account since conversion fails
          expect(controller.state.rewardsActiveAccount).toBeNull();
        },
      );
    });

    it('should handle error gracefully when AccountTreeController throws', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              throw new Error('Engine does not exist');
            }
            return undefined;
          });

          await expect(
            controller.handleAuthenticationTrigger('Test trigger'),
          ).resolves.not.toThrow();
        },
      );
    });

    it('should handle getOptInStatus error gracefully and continue authentication flow', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let getOptInStatusCallCount = 0;
          let loginCallCount = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              getOptInStatusCallCount += 1;
              // Throw error on getOptInStatus call from performSilentAuth
              // Error should be caught silently and login should proceed
              throw new Error('Failed to get opt-in status');
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              loginCallCount += 1;
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          await expect(
            controller.handleAuthenticationTrigger('Test trigger'),
          ).resolves.not.toThrow();

          // Verify getOptInStatus was called from performSilentAuth
          // Error should be caught silently
          expect(getOptInStatusCallCount).toBeGreaterThanOrEqual(1);
          // Verify that login still proceeded despite getOptInStatus errors
          expect(loginCallCount).toBe(1);
          // Verify that authentication succeeded and active account was set
          expect(controller.state.rewardsActiveAccount).toMatchObject({
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
        },
      );
    });
  });

  describe('convertInternalAccountToCaipAccountId - additional cases', () => {
    it('should handle Solana accounts', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const solanaAccount: InternalAccount = {
          ...MOCK_INTERNAL_ACCOUNT,
          address: 'So11111111111111111111111111111111111111112',
          scopes: ['solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'],
        };

        const result =
          controller.convertInternalAccountToCaipAccountId(solanaAccount);

        expect(result).toBeDefined();
      });
    });
  });

  describe('shouldSkipSilentAuth - additional scenarios', () => {
    it('should not skip when account has no last check timestamp and is not opted in', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: false,
            subscriptionId: null,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController({ state, isDisabled: false }, ({ controller }) => {
        const result = controller.shouldSkipSilentAuth(
          MOCK_CAIP_ACCOUNT,
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(false);
      });
    });

    it('should skip when no account state exists for unknown account', async () => {
      await withController({ isDisabled: false }, ({ controller }) => {
        const result = controller.shouldSkipSilentAuth(
          MOCK_CAIP_ACCOUNT,
          MOCK_INTERNAL_ACCOUNT,
        );

        expect(result).toBe(false);
      });
    });
  });
});

// Hardware wallet test constants
const MOCK_LEDGER_ACCOUNT: InternalAccount = {
  id: 'ledger-account-1',
  address: MOCK_ACCOUNT_ADDRESS,
  type: EthAccountType.Eoa,
  scopes: ['eip155:1'],
  options: {},
  methods: [],
  metadata: {
    name: 'Ledger Account',
    keyring: {
      type: HardwareKeyringType.ledger,
    },
    importTime: Date.now(),
  },
};

const MOCK_QR_ACCOUNT: InternalAccount = {
  id: 'qr-account-1',
  address: MOCK_ACCOUNT_ADDRESS,
  type: EthAccountType.Eoa,
  scopes: ['eip155:1'],
  options: {},
  methods: [],
  metadata: {
    name: 'QR Wallet Account',
    keyring: {
      type: HardwareKeyringType.qr,
    },
    importTime: Date.now(),
  },
};

const MOCK_CHALLENGE: ChallengeDto = {
  id: 'challenge-123',
  address: MOCK_ACCOUNT_ADDRESS,
  domain: 'rewards.metamask.io',
  nonce: BigInt(123456789),
  issuedAt: new Date().toISOString(),
  expirationTime: new Date(Date.now() + 3600000).toISOString(),
  message: `rewards.metamask.io wants you to sign in with your Ethereum account:\n${MOCK_ACCOUNT_ADDRESS}\n\nSign in to MetaMask Rewards\n\nURI: https://rewards.metamask.io\nVersion: 1\nChain ID: 1\nNonce: 123456789\nIssued At: ${new Date().toISOString()}`,
};

describe('Hardware Wallet Support for Rewards', () => {
  describe('optIn with hardware wallets', () => {
    it('should opt in with Ledger account using SIWE flow', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve(MOCK_CHALLENGE);
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmockhardwaresignature');
            }
            if (actionType === 'RewardsDataService:siweLogin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [false],
                sids: [null],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          const result = await controller.optIn([MOCK_LEDGER_ACCOUNT]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:generateChallenge',
            { address: MOCK_ACCOUNT_ADDRESS },
          );
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:siweLogin',
            expect.objectContaining({
              challengeId: MOCK_CHALLENGE.id,
              signature: '0xmockhardwaresignature',
            }),
          );
        },
      );
    });

    it('should opt in with QR hardware wallet using SIWE flow', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve(MOCK_CHALLENGE);
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmockqrsignature');
            }
            if (actionType === 'RewardsDataService:siweLogin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [false],
                sids: [null],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_QR_ACCOUNT];
            }
            return undefined;
          });

          const result = await controller.optIn([MOCK_QR_ACCOUNT]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:generateChallenge',
            { address: MOCK_ACCOUNT_ADDRESS },
          );
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:siweLogin',
            expect.objectContaining({
              challengeId: MOCK_CHALLENGE.id,
              signature: '0xmockqrsignature',
            }),
          );
        },
      );
    });

    it('should handle challenge generation failure for hardware wallet', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.reject(new Error('Challenge generation failed'));
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          await expect(controller.optIn([MOCK_LEDGER_ACCOUNT])).rejects.toThrow(
            'Challenge generation failed',
          );
        },
      );
    });

    it('should handle hardware wallet signing failure', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve(MOCK_CHALLENGE);
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.reject(new Error('User rejected the request'));
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          await expect(controller.optIn([MOCK_LEDGER_ACCOUNT])).rejects.toThrow(
            'User rejected the request',
          );
        },
      );
    });

    it('should handle SIWE login failure for hardware wallet', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve(MOCK_CHALLENGE);
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:siweLogin') {
              return Promise.reject(new Error('SIWE login failed'));
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          await expect(controller.optIn([MOCK_LEDGER_ACCOUNT])).rejects.toThrow(
            'SIWE login failed',
          );
        },
      );
    });

    it('should opt in with mixed account group (software + hardware)', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let optInCallCount = 0;
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve(MOCK_CHALLENGE);
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              optInCallCount += 1;
              // Software wallet succeeds
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:siweJoin') {
              // Ledger links via siweJoin
              return Promise.resolve(MOCK_SUBSCRIPTION);
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [false, false],
                sids: [null, null],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          // Software wallet should be tried first and succeed
          const result = await controller.optIn([
            MOCK_INTERNAL_ACCOUNT,
            MOCK_LEDGER_ACCOUNT,
          ]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(optInCallCount).toBe(1);
        },
      );
    });

    it('should propagate hardware wallet error without trying remaining accounts', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let mobileOptinCallCount = 0;
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.reject(new Error('User rejected the request'));
            }
            if (actionType === 'RewardsDataService:mobileOptin') {
              mobileOptinCallCount += 1;
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT, MOCK_INTERNAL_ACCOUNT];
            }
            return undefined;
          });

          // Hardware account is first; both are EVM so sortAccounts preserves input order
          await expect(
            controller.optIn([MOCK_LEDGER_ACCOUNT, MOCK_INTERNAL_ACCOUNT]),
          ).rejects.toThrow('User rejected the request');

          // The software account's opt-in must never be attempted
          expect(mobileOptinCallCount).toBe(0);
        },
      );
    });
  });

  describe('linkAccountToSubscriptionCandidate with hardware wallets', () => {
    it('should link Ledger account using SIWE join flow', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const ledgerAccountAlt: InternalAccount = {
            ...MOCK_LEDGER_ACCOUNT,
            id: 'ledger-account-2',
            address: MOCK_ACCOUNT_ADDRESS_ALT,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve({
                ...MOCK_CHALLENGE,
                address: MOCK_ACCOUNT_ADDRESS_ALT,
              });
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmockhardwaresignature');
            }
            if (actionType === 'RewardsDataService:siweJoin') {
              return Promise.resolve({
                ...MOCK_SUBSCRIPTION,
                accounts: [
                  ...MOCK_SUBSCRIPTION.accounts,
                  { address: MOCK_ACCOUNT_ADDRESS_ALT, chainId: 1 },
                ],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, ledgerAccountAlt];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, false],
                sids: [MOCK_SUBSCRIPTION_ID, null],
              });
            }
            return undefined;
          });

          const result =
            await controller.linkAccountToSubscriptionCandidate(
              ledgerAccountAlt,
            );

          expect(result).toBe(true);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:generateChallenge',
            { address: MOCK_ACCOUNT_ADDRESS_ALT },
          );
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:siweJoin',
            expect.objectContaining({
              challengeId: expect.any(String),
              signature: '0xmockhardwaresignature',
            }),
            MOCK_SESSION_TOKEN,
          );
        },
      );
    });

    it('should link QR wallet account using SIWE join flow', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const qrAccountAlt: InternalAccount = {
            ...MOCK_QR_ACCOUNT,
            id: 'qr-account-2',
            address: MOCK_ACCOUNT_ADDRESS_ALT,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve({
                ...MOCK_CHALLENGE,
                address: MOCK_ACCOUNT_ADDRESS_ALT,
              });
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmockqrsignature');
            }
            if (actionType === 'RewardsDataService:siweJoin') {
              return Promise.resolve({
                ...MOCK_SUBSCRIPTION,
                accounts: [
                  ...MOCK_SUBSCRIPTION.accounts,
                  { address: MOCK_ACCOUNT_ADDRESS_ALT, chainId: 1 },
                ],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, qrAccountAlt];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, false],
                sids: [MOCK_SUBSCRIPTION_ID, null],
              });
            }
            return undefined;
          });

          const result =
            await controller.linkAccountToSubscriptionCandidate(qrAccountAlt);

          expect(result).toBe(true);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:siweJoin',
            expect.objectContaining({
              challengeId: expect.any(String),
              signature: '0xmockqrsignature',
            }),
            MOCK_SESSION_TOKEN,
          );
        },
      );
    });

    it('should handle hardware wallet link failure gracefully', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const ledgerAccountAlt: InternalAccount = {
            ...MOCK_LEDGER_ACCOUNT,
            id: 'ledger-account-2',
            address: MOCK_ACCOUNT_ADDRESS_ALT,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve({
                ...MOCK_CHALLENGE,
                address: MOCK_ACCOUNT_ADDRESS_ALT,
              });
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.reject(new Error('Ledger device disconnected'));
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, ledgerAccountAlt];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, false],
                sids: [MOCK_SUBSCRIPTION_ID, null],
              });
            }
            return undefined;
          });

          const result =
            await controller.linkAccountToSubscriptionCandidate(
              ledgerAccountAlt,
            );

          expect(result).toBe(false);
        },
      );
    });

    it('should handle AccountAlreadyRegisteredError during hardware wallet link', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsSubscriptions: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const ledgerAccountAlt: InternalAccount = {
            ...MOCK_LEDGER_ACCOUNT,
            id: 'ledger-account-2',
            address: MOCK_ACCOUNT_ADDRESS_ALT,
          };
          let siweJoinCallCount = 0;

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:generateChallenge') {
              return Promise.resolve({
                ...MOCK_CHALLENGE,
                address: MOCK_ACCOUNT_ADDRESS_ALT,
              });
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmockhardwaresignature');
            }
            if (actionType === 'RewardsDataService:siweJoin') {
              siweJoinCallCount += 1;
              if (siweJoinCallCount === 1) {
                throw new AccountAlreadyRegisteredError(
                  'Account already registered',
                );
              }
              return Promise.resolve(MOCK_SUBSCRIPTION);
            }
            if (actionType === 'RewardsDataService:siweLogin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: MOCK_SUBSCRIPTION,
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, ledgerAccountAlt];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, true],
                sids: [MOCK_SUBSCRIPTION_ID, MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result =
            await controller.linkAccountToSubscriptionCandidate(
              ledgerAccountAlt,
            );

          expect(result).toBe(true);
        },
      );
    });
  });

  describe('performSilentAuth with hardware wallet sign result', () => {
    it('should authenticate hardware wallet with pre-signed SIWE result', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const hardwareWalletSignResult = {
            signature: '0xpresignedhardwaresignature',
            challenge: MOCK_CHALLENGE,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:siweLogin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.performSilentAuth(
            MOCK_LEDGER_ACCOUNT,
            true,
            false,
            hardwareWalletSignResult,
          );

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:siweLogin',
            expect.objectContaining({
              challengeId: MOCK_CHALLENGE.id,
              signature: '0xpresignedhardwaresignature',
            }),
          );
        },
      );
    });

    it('should skip silent auth for hardware wallet without pre-signed result', async () => {
      await withController({ isDisabled: false }, async ({ controller }) => {
        const result = await controller.performSilentAuth(
          MOCK_LEDGER_ACCOUNT,
          true,
          true,
          null, // No pre-signed result
        );

        expect(result).toBeNull();
      });
    });

    it('should update state correctly after hardware wallet authentication', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const hardwareWalletSignResult = {
            signature: '0xpresignedhardwaresignature',
            challenge: MOCK_CHALLENGE,
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:siweLogin') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          await controller.performSilentAuth(
            MOCK_LEDGER_ACCOUNT,
            true,
            false,
            hardwareWalletSignResult,
          );

          expect(controller.state.rewardsActiveAccount).toMatchObject({
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
          });
          expect(
            controller.state.rewardsSubscriptions[MOCK_SUBSCRIPTION_ID],
          ).toBeDefined();
        },
      );
    });
  });

  describe('signSiweEvmMessage', () => {
    it('should sign SIWE message for hardware wallet', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xsiwe_signature');
            }
            return undefined;
          });

          const result = await controller.signSiweEvmMessage(
            MOCK_LEDGER_ACCOUNT,
            MOCK_CHALLENGE,
          );

          expect(result).toBe('0xsiwe_signature');
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'KeyringController:signPersonalMessage',
            expect.objectContaining({
              from: MOCK_ACCOUNT_ADDRESS,
              siwe: expect.any(Object),
            }),
          );
        },
      );
    });

    it('should include SIWE detection in signature request', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let capturedRequest: unknown;
          mockMessengerCall.mockImplementation((actionType, request) => {
            if (actionType === 'KeyringController:signPersonalMessage') {
              capturedRequest = request;
              return Promise.resolve('0xsiwe_signature');
            }
            return undefined;
          });

          await controller.signSiweEvmMessage(
            MOCK_LEDGER_ACCOUNT,
            MOCK_CHALLENGE,
          );

          expect(capturedRequest).toMatchObject({
            from: MOCK_ACCOUNT_ADDRESS,
            data: expect.stringMatching(/^0x[0-9a-f]+$/u),
            siwe: expect.objectContaining({
              isSIWEMessage: expect.any(Boolean),
            }),
          });
        },
      );
    });
  });

  describe('handleAuthenticationTrigger with hardware wallets', () => {
    it('should skip silent auth for hardware wallet accounts in account group', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [MOCK_LEDGER_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [false],
                sids: [null],
              });
            }
            return undefined;
          });

          await controller.handleAuthenticationTrigger('Test trigger');

          // Silent auth should not be attempted for hardware wallets
          expect(mockMessengerCall).not.toHaveBeenCalledWith(
            'RewardsDataService:login',
            expect.any(Object),
          );
        },
      );
    });

    it('should handle mixed group with hardware and software wallets', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [MOCK_INTERNAL_ACCOUNT, MOCK_LEDGER_ACCOUNT];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, false],
                sids: [MOCK_SUBSCRIPTION_ID, null],
              });
            }
            return undefined;
          });

          await controller.handleAuthenticationTrigger('Test trigger');

          // Should attempt silent auth only for software wallet
          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:login',
            expect.objectContaining({
              account: MOCK_ACCOUNT_ADDRESS,
            }),
          );
        },
      );
    });
  });

  describe('getCandidateSubscriptionId with hardware wallets', () => {
    it('should skip hardware wallets during silent auth attempts', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT, MOCK_QR_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, true],
                sids: [MOCK_SUBSCRIPTION_ID, MOCK_SUBSCRIPTION_ID],
              });
            }
            return undefined;
          });

          const result = await controller.getCandidateSubscriptionId();

          // Should return null because only hardware wallets are available
          // and they require interactive signing
          expect(result).toBeNull();
        },
      );
    });

    it('should return subscription from mixed group if software wallet is opted in', async () => {
      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT, MOCK_LEDGER_ACCOUNT];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true, true],
                sids: [MOCK_SUBSCRIPTION_ID, MOCK_SUBSCRIPTION_ID],
              });
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          const result = await controller.getCandidateSubscriptionId();

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });
  });

  describe('getPrimaryWalletSubscriptionId with hardware wallets', () => {
    it('should throw error if hardware wallet is opted in but not authenticated', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: null, // Not authenticated
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [null],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          await expect(
            controller.getPrimaryWalletSubscriptionId([MOCK_LEDGER_ACCOUNT]),
          ).rejects.toThrow(
            'Primary wallet account group has opted in but is not authenticated yet',
          );
        },
      );
    });

    it('should return subscription ID if hardware wallet is authenticated', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({
                ois: [true],
                sids: [MOCK_SUBSCRIPTION_ID],
              });
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_LEDGER_ACCOUNT];
            }
            return undefined;
          });

          const result = await controller.getPrimaryWalletSubscriptionId([
            MOCK_LEDGER_ACCOUNT,
          ]);

          expect(result).toBe(MOCK_SUBSCRIPTION_ID);
        },
      );
    });
  });

  describe('getSeasonStatus with hardware wallets', () => {
    it('should fetch season status and balance for authenticated hardware wallet', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              return Promise.resolve(MOCK_SEASON_STATE);
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(result?.balance.total).toBe(250);
          expect(result?.balance.updatedAt).toBeDefined();
          expect(result?.tier.currentTier?.id).toBe('tier-2');
          expect(result?.tier.nextTier?.id).toBe('tier-3');
          expect(result?.tier.nextTierPointsNeeded).toBe(250);
        },
      );
    });

    it('should handle authorization failure and reauth for hardware wallet', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
        rewardsActiveAccount: {
          account: MOCK_CAIP_ACCOUNT,
          hasOptedIn: true,
          subscriptionId: MOCK_SUBSCRIPTION_ID,
          perpsFeeDiscount: null,
          lastPerpsDiscountRateFetched: null,
        },
        rewardsAccounts: {
          [MOCK_CAIP_ACCOUNT]: {
            account: MOCK_CAIP_ACCOUNT,
            hasOptedIn: true,
            subscriptionId: MOCK_SUBSCRIPTION_ID,
            perpsFeeDiscount: null,
            lastPerpsDiscountRateFetched: null,
          },
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          let getSeasonStatusCallCount = 0;
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              getSeasonStatusCallCount += 1;
              if (getSeasonStatusCallCount === 1) {
                throw new AuthorizationFailedError('Token expired');
              }
              return Promise.resolve(MOCK_SEASON_STATE);
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [MOCK_INTERNAL_ACCOUNT];
            }
            if (actionType === 'KeyringController:signPersonalMessage') {
              return Promise.resolve('0xmocksignature');
            }
            if (actionType === 'RewardsDataService:login') {
              return Promise.resolve({
                ...MOCK_LOGIN_RESPONSE,
                subscription: { ...MOCK_SUBSCRIPTION },
              });
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(result?.balance.total).toBe(250);
          expect(getSeasonStatusCallCount).toBe(2);
        },
      );
    });

    it('should return cached balance for hardware wallet when cache is fresh', async () => {
      const compositeKey = `${MOCK_SEASON_ID}:${MOCK_SUBSCRIPTION_ID}`;
      const cachedBalance = 500;
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsSeasonStatuses: {
          [compositeKey]: {
            season: {
              id: MOCK_SEASON_ID,
              name: 'Season 1',
              startDate: new Date('2024-01-01').getTime(),
              endDate: new Date('2024-12-31').getTime(),
              tiers: MOCK_SEASON_TIERS,
            },
            balance: { total: cachedBalance, updatedAt: Date.now() },
            tier: {
              currentTier: MOCK_SEASON_TIERS[2],
              nextTier: null,
              nextTierPointsNeeded: null,
            },
            lastFetched: Date.now(), // Fresh cache
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(result?.balance.total).toBe(cachedBalance);
          // Should not call the API when cache is fresh
          expect(mockMessengerCall).not.toHaveBeenCalledWith(
            'RewardsDataService:getSeasonStatus',
            expect.any(String),
            expect.any(String),
          );
        },
      );
    });

    it('should calculate tier status correctly for hardware wallet balance', async () => {
      const state: Partial<RewardsControllerState> = {
        rewardsSeasons: {
          [MOCK_SEASON_ID]: {
            id: MOCK_SEASON_ID,
            name: 'Season 1',
            startDate: new Date('2024-01-01').getTime(),
            endDate: new Date('2024-12-31').getTime(),
            tiers: MOCK_SEASON_TIERS,
          },
        },
        rewardsSubscriptionTokens: {
          [MOCK_SUBSCRIPTION_ID]: MOCK_SESSION_TOKEN,
        },
      };

      await withController(
        { state, isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          // Test with balance of 50 (tier 0, needs 50 for tier 1)
          const seasonStateWithLowBalance: SeasonStateDto = {
            balance: 50,
            currentTierId: 'tier-1',
            updatedAt: new Date('2024-06-01T00:00:00.000Z'),
          };

          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'RewardsDataService:getSeasonStatus') {
              return Promise.resolve(seasonStateWithLowBalance);
            }
            return undefined;
          });

          const result = await controller.getSeasonStatus(
            MOCK_SUBSCRIPTION_ID,
            MOCK_SEASON_ID,
          );

          expect(result).toBeDefined();
          expect(result?.balance.total).toBe(50);
          expect(result?.tier.currentTier?.id).toBe('tier-1');
          expect(result?.tier.nextTier?.id).toBe('tier-2');
          expect(result?.tier.nextTierPointsNeeded).toBe(50); // 100 - 50
        },
      );
    });
  });

  describe('opt-in status deduplication and launch batching', () => {
    const createAccount = (
      address: string,
      id: string,
      type: InternalAccount['type'] = 'eip155:eoa',
    ): InternalAccount => ({
      address,
      type,
      id,
      scopes:
        type === 'eip155:eoa'
          ? ['eip155:1']
          : ['solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'],
      options: {},
      methods: ['personal_sign'],
      metadata: {
        name: id,
        keyring: { type: 'HD Key Tree' },
        importTime: 0,
      },
    });

    it('shares one OIS batch across launch trigger, candidate lookup, and subsequent account switch when unsubscribed', async () => {
      const group1Account = createAccount(
        '0x1111111111111111111111111111111111111111',
        'group-1-account',
      );
      const group2Account = createAccount(
        '0x2222222222222222222222222222222222222222',
        'group-2-account',
      );

      let selectedGroupAccounts: InternalAccount[] = [group1Account];
      let resolveOis: (value: {
        ois: boolean[];
        sids: (string | null)[];
      }) => void = () => undefined;
      const oisCalls: string[][] = [];

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType, payload) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return selectedGroupAccounts;
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [group1Account, group2Account];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              oisCalls.push(
                (payload as { addresses?: string[] })?.addresses ?? [],
              );
              return new Promise((resolve) => {
                resolveOis = resolve;
              });
            }
            return undefined;
          });

          const launchTrigger = controller.handleAuthenticationTrigger(
            'KeyringController unlocked',
          );
          const candidateLookup = controller.getCandidateSubscriptionId();

          resolveOis({ ois: [false, false], sids: [null, null] });
          const [, candidateId] = await Promise.all([
            launchTrigger,
            candidateLookup,
          ]);

          selectedGroupAccounts = [group2Account];
          await controller.handleAuthenticationTrigger('Account Group changed');

          expect(candidateId).toBeNull();
          expect(oisCalls).toEqual([
            [group1Account.address, group2Account.address],
          ]);
          expect(controller.state.rewardsActiveAccount?.account).toBe(
            `eip155:1:${group2Account.address}`,
          );
        },
      );
    });

    it('checks only the selected account group when a subscription is already stored', async () => {
      const selectedAccount = createAccount(
        '0x2222222222222222222222222222222222222222',
        'selected-account',
      );
      const otherAccount = createAccount(
        '0x3333333333333333333333333333333333333333',
        'other-account',
      );

      await withController(
        {
          isDisabled: false,
          state: {
            rewardsSubscriptions: {
              [MOCK_SUBSCRIPTION_ID]: MOCK_SUBSCRIPTION,
            },
          },
        },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (
              actionType ===
              'AccountTreeController:getAccountsFromSelectedAccountGroup'
            ) {
              return [selectedAccount];
            }
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [selectedAccount, otherAccount];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return Promise.resolve({ ois: [false], sids: [null] });
            }
            return undefined;
          });

          await controller.handleAuthenticationTrigger('Account Group changed');

          expect(mockMessengerCall).toHaveBeenCalledWith(
            'RewardsDataService:getOptInStatus',
            { addresses: [selectedAccount.address] },
          );
        },
      );
    });

    it('shares one in-flight request across concurrent calls for the same EVM addresses regardless of case', async () => {
      const account = createAccount(
        '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01',
        'account-1',
      );
      let resolveOis: (value: {
        ois: boolean[];
        sids: (string | null)[];
      }) => void = () => undefined;
      let oisCallCount = 0;

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [account];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              oisCallCount += 1;
              return new Promise((resolve) => {
                resolveOis = resolve;
              });
            }
            return undefined;
          });

          const first = controller.getOptInStatus({
            addresses: [account.address],
          });
          const second = controller.getOptInStatus({
            addresses: [account.address.toLowerCase()],
          });

          expect(oisCallCount).toBe(1);

          resolveOis({ ois: [true], sids: ['sub_abc'] });
          const [firstResult, secondResult] = await Promise.all([
            first,
            second,
          ]);

          expect(firstResult).toEqual({ ois: [true], sids: ['sub_abc'] });
          expect(secondResult).toEqual({ ois: [true], sids: ['sub_abc'] });
        },
      );
    });

    it('fetches only addresses not already in flight when concurrent calls partially overlap', async () => {
      const account1 = createAccount(
        '0x1111111111111111111111111111111111111111',
        'account-1',
      );
      const account2 = createAccount(
        '0x2222222222222222222222222222222222222222',
        'account-2',
      );
      const oisCalls: string[][] = [];
      const resolvers: ((value: {
        ois: boolean[];
        sids: (string | null)[];
      }) => void)[] = [];

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType, payload) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [account1, account2];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              oisCalls.push(
                (payload as { addresses?: string[] })?.addresses ?? [],
              );
              return new Promise((resolve) => {
                resolvers.push(resolve);
              });
            }
            return undefined;
          });

          const first = controller.getOptInStatus({
            addresses: [account1.address],
          });
          const second = controller.getOptInStatus({
            addresses: [account1.address, account2.address],
          });

          expect(oisCalls).toEqual([[account1.address], [account2.address]]);

          resolvers[0]({ ois: [true], sids: ['sub_1'] });
          resolvers[1]({ ois: [false], sids: [null] });

          const [firstResult, secondResult] = await Promise.all([
            first,
            second,
          ]);

          expect(firstResult).toEqual({ ois: [true], sids: ['sub_1'] });
          expect(secondResult).toEqual({
            ois: [true, false],
            sids: ['sub_1', null],
          });
        },
      );
    });

    it('re-reads OIS and avoids overwriting state when resetState invalidates an in-flight read', async () => {
      const account = createAccount(
        '0x1111111111111111111111111111111111111111',
        'account-1',
      );
      const resolvers: ((value: {
        ois: boolean[];
        sids: (string | null)[];
      }) => void)[] = [];

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [account];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              return new Promise((resolve) => {
                resolvers.push(resolve);
              });
            }
            return undefined;
          });

          const pending = controller.getOptInStatus({
            addresses: [account.address],
          });

          controller.resetState();

          // Settle the invalidated first read with stale data
          resolvers[0]({ ois: [false], sids: [null] });

          // Wait for the stale retry to be issued
          await new Promise((resolve) => setTimeout(resolve, 0));

          expect(resolvers).toHaveLength(2);
          resolvers[1]({ ois: [true], sids: ['sub_fresh'] });

          const result = await pending;
          expect(result).toEqual({ ois: [true], sids: ['sub_fresh'] });
          expect(
            controller.state.rewardsAccounts[`eip155:1:${account.address}`]
              ?.hasOptedIn,
          ).toBe(true);
          expect(
            controller.state.rewardsAccounts[`eip155:1:${account.address}`]
              ?.subscriptionId,
          ).toBe('sub_fresh');
        },
      );
    });

    it('retries after an in-flight OIS request fails', async () => {
      const account = createAccount(
        '0x1111111111111111111111111111111111111111',
        'account-1',
      );
      let callCount = 0;

      await withController(
        { isDisabled: false },
        async ({ controller, mockMessengerCall }) => {
          mockMessengerCall.mockImplementation((actionType) => {
            if (actionType === 'AccountsController:listMultichainAccounts') {
              return [account];
            }
            if (actionType === 'RewardsDataService:getOptInStatus') {
              callCount += 1;
              if (callCount === 1) {
                return Promise.reject(new Error('Network error'));
              }
              return Promise.resolve({ ois: [true], sids: ['sub_retry'] });
            }
            return undefined;
          });

          await expect(
            controller.getOptInStatus({ addresses: [account.address] }),
          ).rejects.toThrow('Network error');

          const retryResult = await controller.getOptInStatus({
            addresses: [account.address],
          });

          expect(callCount).toBe(2);
          expect(retryResult).toEqual({ ois: [true], sids: ['sub_retry'] });
        },
      );
    });
  });
});

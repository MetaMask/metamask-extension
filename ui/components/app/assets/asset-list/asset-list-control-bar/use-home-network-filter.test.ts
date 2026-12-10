import { act } from '@testing-library/react';
import {
  NON_EVM_TESTNET_IDS,
  type MultichainNetworkConfiguration,
} from '@metamask/multichain-network-controller';
import { renderHookWithProvider } from '../../../../../../test/lib/render-helpers-navigate';
import mockState from '../../../../../../test/data/mock-state.json';
import * as actions from '../../../../../store/actions';
import {
  getSelectableChainId,
  useHomeNetworkFilter,
} from './use-home-network-filter';

describe('useHomeNetworkFilter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('handleSelectAllDefaultNetworks', () => {
    it('enables all popular networks and keeps the current EVM network', () => {
      const setEnabledAllPopularNetworksSpy = jest
        .spyOn(actions, 'setEnabledAllPopularNetworks')
        .mockReturnValue(() => Promise.resolve());
      const setActiveNetworkSpy = jest
        .spyOn(actions, 'setActiveNetwork')
        .mockReturnValue(() => Promise.resolve());
      const onClose = jest.fn();
      const { result } = renderHookWithProvider(
        () => useHomeNetworkFilter({ onClose }),
        mockState,
      );

      act(() => {
        result.current.handleSelectAllDefaultNetworks();
      });

      expect(setEnabledAllPopularNetworksSpy).toHaveBeenCalledTimes(1);
      expect(setActiveNetworkSpy).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('activates an EVM network when the current network is non-EVM', () => {
      const setEnabledAllPopularNetworksSpy = jest
        .spyOn(actions, 'setEnabledAllPopularNetworks')
        .mockReturnValue(() => Promise.resolve());
      const setActiveNetworkSpy = jest
        .spyOn(actions, 'setActiveNetwork')
        .mockReturnValue(() => Promise.resolve());
      const state = structuredClone(mockState);
      state.metamask.isEvmSelected = false;
      const { result } = renderHookWithProvider(
        () => useHomeNetworkFilter(),
        state,
      );

      act(() => {
        result.current.handleSelectAllDefaultNetworks();
      });

      expect(setEnabledAllPopularNetworksSpy).toHaveBeenCalledTimes(1);
      expect(setActiveNetworkSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('defaultNetworks for an EVM-only account group', () => {
    const LEDGER_GROUP =
      'keyring:Ledger Hardware/0xc42edfcc21ed14dda456aa0756c153f7985d8813';

    it('lists non-EVM mainnets as disabled and omits non-EVM testnets', () => {
      const buildNetwork = (chainId: string) =>
        ({
          chainId,
          name: chainId,
          isEvm: false,
          nativeCurrency: `${chainId}/slip44:0`,
        }) as unknown as MultichainNetworkConfiguration;
      const state = {
        ...mockState,
        metamask: {
          ...mockState.metamask,
          useExternalServices: true,
          accountTree: {
            ...mockState.metamask.accountTree,
            selectedAccountGroup: LEDGER_GROUP,
          },
          multichainNetworkConfigurationsByChainId: {
            ...mockState.metamask.multichainNetworkConfigurationsByChainId,
            ...Object.fromEntries(
              NON_EVM_TESTNET_IDS.map((id) => [id, buildNetwork(id)]),
            ),
          },
        },
      };

      const { result } = renderHookWithProvider(
        () => useHomeNetworkFilter(),
        state,
      );

      const chainIds = result.current.defaultNetworks.map(getSelectableChainId);
      expect(chainIds).toContain('solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp');
      for (const testnetId of NON_EVM_TESTNET_IDS) {
        expect(chainIds).not.toContain(testnetId);
      }
    });
  });

  describe('getSelectableChainId', () => {
    it('returns the hex chain id for an EVM network', () => {
      const network: MultichainNetworkConfiguration = {
        chainId: 'eip155:1',
        isEvm: true,
        name: 'Ethereum Mainnet',
        nativeCurrency: 'ETH',
        blockExplorerUrls: [],
        defaultBlockExplorerUrlIndex: 0,
      };

      expect(getSelectableChainId(network)).toBe('0x1');
    });

    it('returns the CAIP chain id for a non-EVM network', () => {
      const network: MultichainNetworkConfiguration = {
        chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        isEvm: false,
        name: 'Solana',
        nativeCurrency: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
      };

      expect(getSelectableChainId(network)).toBe(
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      );
    });
  });
});

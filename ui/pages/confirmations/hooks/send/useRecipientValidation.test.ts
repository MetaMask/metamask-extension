import { act, waitFor } from '@testing-library/react';

import mockState from '../../../../../test/data/mock-state.json';
import {
  BITCOIN_ASSET,
  EVM_ASSET,
  SOLANA_ASSET,
  STELLAR_NATIVE_ASSET,
  XRPL_NATIVE_ASSET,
} from '../../../../../test/data/send/assets';
import { renderHookWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { useSendContext } from '../../context/send';
import * as SendValidationUtils from '../../utils/sendValidations';
import * as NameValidation from './useNameValidation';
import { useSendType } from './useSendType';
import { useRecipientValidation } from './useRecipientValidation';
import { useSendAlerts } from './alerts/useSendAlerts';

jest.mock('../../../../hooks/useI18nContext');
jest.mock('../../context/send');
jest.mock('./useSendType');
jest.mock('./alerts/useSendAlerts');

describe('useRecipientValidation', () => {
  const mockUseI18nContext = jest.mocked(useI18nContext);
  const mockUseSendContext = jest.mocked(useSendContext);
  const mockUseSendType = jest.mocked(useSendType);
  const mockUseSendAlerts = jest.mocked(useSendAlerts);

  const mockT = jest.fn((key) => key);
  const mockAcknowledgeAlerts = jest.fn();

  function renderHook() {
    return renderHookWithProvider(useRecipientValidation, mockState);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    // Ensure real timers are active; the debouncing suite toggles fake timers.
    jest.useRealTimers();
    mockUseI18nContext.mockReturnValue(mockT);
    mockUseSendAlerts.mockReturnValue({
      alerts: [],
      hasUnacknowledgedAlerts: false,
      acknowledgeAlerts: mockAcknowledgeAlerts,
    });
    mockUseSendContext.mockReturnValue({
      to: '0xdB055877e6c13b6A6B25aBcAA29B393777dD0a73',
      chainId: '0x1',
      from: '',
      updateAsset: jest.fn(),
      updateCurrentPage: jest.fn(),
      updateTo: jest.fn(),
      updateValue: jest.fn(),
      value: '',
    } as unknown as ReturnType<typeof useSendContext>);
    mockUseSendType.mockReturnValue({
      isEvmSendType: true,
      isSolanaSendType: false,
      isStellarSendType: false,
    } as unknown as ReturnType<typeof useSendType>);
  });

  it('returns recipient validation functions and state', () => {
    const { result } = renderHook();

    expect(result.current).toEqual({
      recipientConfusableCharacters: undefined,
      recipientError: undefined,
      recipientWarning: undefined,
      recipientResolvedLookup: undefined,
      resolutionProtocol: undefined,
      toAddressValidated: undefined,
      isRecipientValidationPending: true,
      alerts: [],
      hasUnacknowledgedAlerts: false,
      acknowledgeAlerts: mockAcknowledgeAlerts,
    });
  });

  it('translates error messages', async () => {
    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: '0x123',
      chainId: '0x1',
      from: '',
      updateAsset: jest.fn(),
      updateCurrentPage: jest.fn(),
      updateTo: jest.fn(),
      updateValue: jest.fn(),
      value: '',
    } as unknown as ReturnType<typeof useSendContext>);

    const { result } = renderHook();

    await waitFor(() => {
      expect(result.current).toEqual(
        expect.objectContaining({
          recipientConfusableCharacters: undefined,
          recipientError: 'invalidAddress',
          recipientResolvedLookup: undefined,
          recipientWarning: undefined,
          resolutionProtocol: undefined,
          toAddressValidated: '0x123',
        }),
      );
      expect(mockT).toHaveBeenCalledWith('invalidAddress');
    });
  });

  it('returns resolved lookup when available', async () => {
    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: 'test.eth',
      chainId: '0x1',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({ resolvedLookup: '0x123', protocol: 'ens' }),
    });

    const { result } = renderHook();

    await waitFor(() => {
      expect(result.current.recipientResolvedLookup).toBe('0x123');
    });
  });

  it('clears the previous result when the recipient is cleared', async () => {
    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: 'vitalik.eth',
      chainId: '0x1',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({ resolvedLookup: '0x123', protocol: 'ens' }),
    });

    const { result, rerender } = renderHook();

    await waitFor(() => {
      expect(result.current.recipientResolvedLookup).toBe('0x123');
    });

    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: '',
      chainId: '0x1',
    } as unknown as ReturnType<typeof useSendContext>);
    rerender({});

    await waitFor(() => {
      expect(result.current.recipientResolvedLookup).toBeUndefined();
      expect(result.current.toAddressValidated).toBeUndefined();
      expect(result.current.isRecipientValidationPending).toBe(false);
    });
  });

  it('returns confusable characters when available', async () => {
    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: 'exаmple.eth',
      chainId: '0x1',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({
          resolvedLookup: '0x123',
          confusableCharacters: [
            { point: 'а', similarTo: 'a' },
            { point: 'е', similarTo: 'e' },
          ],
          protocol: 'ens',
        }),
    });

    const { result } = renderHook();

    await waitFor(() => {
      expect(result.current.recipientConfusableCharacters).toEqual([
        { point: 'а', similarTo: 'a' },
        { point: 'е', similarTo: 'e' },
      ]);
    });
  });

  it('returns empty result for empty address', async () => {
    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: '',
      chainId: '0x1',
    } as unknown as ReturnType<typeof useSendContext>);

    const { result } = renderHook();

    await waitFor(() => {
      expect(result.current).toEqual(
        expect.objectContaining({
          recipientConfusableCharacters: undefined,
          recipientError: undefined,
          recipientResolvedLookup: undefined,
          recipientWarning: undefined,
          resolutionProtocol: undefined,
          toAddressValidated: undefined,
        }),
      );
    });
  });

  it('returns empty result for undefined address', async () => {
    mockUseSendContext.mockReturnValue({
      asset: EVM_ASSET,
      to: undefined,
      chainId: '0x1',
    } as unknown as ReturnType<typeof useSendContext>);

    const { result } = renderHook();

    await waitFor(() => {
      expect(result.current).toEqual(
        expect.objectContaining({
          recipientConfusableCharacters: undefined,
          recipientError: undefined,
          recipientResolvedLookup: undefined,
          recipientWarning: undefined,
          resolutionProtocol: undefined,
          toAddressValidated: undefined,
        }),
      );
    });
  });

  it('validate hex value for EVM send type', async () => {
    mockUseSendType.mockReturnValue({
      isEvmSendType: true,
      isSolanaSendType: false,
      isStellarSendType: false,
    } as unknown as ReturnType<typeof useSendType>);

    const mockValidateHexAddress = jest
      .spyOn(SendValidationUtils, 'validateEvmHexAddress')
      .mockReturnValue({
        error: 'invalidAddress',
      });

    const { result } = renderHook();

    await waitFor(() => {
      expect(mockValidateHexAddress).toHaveBeenCalled();
      expect(result.current.recipientError).toEqual('invalidAddress');
    });
  });

  it('validate solana address for Solana send type', async () => {
    mockUseSendType.mockReturnValue({
      isEvmSendType: false,
      isSolanaSendType: true,
      isStellarSendType: false,
    } as unknown as ReturnType<typeof useSendType>);

    mockUseSendContext.mockReturnValue({
      asset: SOLANA_ASSET,
      to: 'H8UekPGwePSmQ3ttuYGPU1sxKnk7K3SR4VBGp5dAEwQs',
      chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({
          error: 'nameResolutionFailedError',
        }),
    });

    const mockValidateSolanaAddress = jest
      .spyOn(SendValidationUtils, 'validateSolanaAddress')
      .mockReturnValue({
        error: 'invalidAddress',
      });

    const { result } = renderHook();

    await waitFor(() => {
      expect(mockValidateSolanaAddress).toHaveBeenCalled();
      expect(result.current.recipientError).toEqual('invalidAddress');
    });
  });

  it('validate stellar address for Stellar send type', async () => {
    const validStellarAddress = `G${'A'.repeat(55)}`;

    mockUseSendType.mockReturnValue({
      isEvmSendType: false,
      isSolanaSendType: false,
      isBitcoinSendType: false,
      isStellarSendType: true,
      isTronSendType: false,
    } as unknown as ReturnType<typeof useSendType>);

    mockUseSendContext.mockReturnValue({
      asset: STELLAR_NATIVE_ASSET,
      to: validStellarAddress,
      chainId: 'stellar:pubnet',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({
          error: 'nameResolutionFailedError',
        }),
    });

    const mockValidateStellarAddress = jest
      .spyOn(SendValidationUtils, 'validateStellarAddress')
      .mockReturnValue({});

    const { result } = renderHook();

    await waitFor(() => {
      expect(mockValidateStellarAddress).toHaveBeenCalledWith(
        validStellarAddress,
      );
      expect(result.current.recipientError).toBeUndefined();
    });
  });

  it('validate xrpl address for XRPL send type', async () => {
    const validXrplAddress = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';

    mockUseSendType.mockReturnValue({
      isEvmSendType: false,
      isSolanaSendType: false,
      isBitcoinSendType: false,
      isStellarSendType: false,
      isXrplSendType: true,
      isTronSendType: false,
    } as unknown as ReturnType<typeof useSendType>);

    mockUseSendContext.mockReturnValue({
      asset: XRPL_NATIVE_ASSET,
      to: validXrplAddress,
      chainId: 'xrpl:0',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({
          error: 'nameResolutionFailedError',
        }),
    });

    const mockValidateXrplAddress = jest
      .spyOn(SendValidationUtils, 'validateXrplAddress')
      .mockReturnValue({});

    const { result } = renderHook();

    await waitFor(() => {
      expect(mockValidateXrplAddress).toHaveBeenCalledWith(validXrplAddress);
      expect(result.current.recipientError).toBeUndefined();
    });
  });

  it('validate bitcoin address for Bitcoin send type', async () => {
    mockUseSendType.mockReturnValue({
      isEvmSendType: false,
      isSolanaSendType: false,
      isBitcoinSendType: true,
      isStellarSendType: false,
    } as unknown as ReturnType<typeof useSendType>);

    mockUseSendContext.mockReturnValue({
      asset: BITCOIN_ASSET,
      to: 'bc1qux5pw7w5cjjs375at0c8j96le7nuky693uj3rm',
      chainId: 'bip122:000000000019d6689c085ae165831e93',
    } as unknown as ReturnType<typeof useSendContext>);

    jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
      validateName: () =>
        Promise.resolve({
          error: 'nameResolutionFailedError',
        }),
    });

    const mockValidateBtcAddress = jest
      .spyOn(SendValidationUtils, 'validateBtcAddress')
      .mockReturnValue({
        error: 'invalidAddress',
      });

    const { result } = renderHook();

    await waitFor(() => {
      expect(mockValidateBtcAddress).toHaveBeenCalled();
      expect(result.current.recipientError).toEqual('invalidAddress');
    });
  });

  describe('debouncing', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      // Flush and clear pending timers before restoring real timers so later
      // tests (lodash debounce + waitFor) are not stuck on fake timers.
      // RTL's waitFor schedules its own timers while fake timers are active.
      act(() => {
        try {
          jest.runOnlyPendingTimers();
        } catch {
          // Ignore if no fake timers are installed
        }
      });
      jest.clearAllTimers();
      jest.useRealTimers();
    });

    it('debounces validation calls when address changes rapidly', async () => {
      const mockValidateName = jest.fn().mockResolvedValue({
        resolvedLookup: '0x123',
        protocol: 'ens',
      });

      jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
        validateName: mockValidateName,
      });

      const { rerender } = renderHook();

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'v',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);
      rerender();

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vi',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);
      rerender();

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vit',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);
      rerender();

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vitalik.eth',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);
      rerender();

      expect(mockValidateName).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(500);
      });

      await waitFor(() => {
        expect(mockValidateName).toHaveBeenCalledTimes(1);
        expect(mockValidateName).toHaveBeenCalledWith(
          '0x1',
          'vitalik.eth',
          expect.any(Object),
        );
      });
    });

    it('reports validation as pending until the debounced result commits', async () => {
      const mockValidateName = jest.fn().mockResolvedValue({
        resolvedLookup: '0x123',
        protocol: 'ens',
      });

      jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
        validateName: mockValidateName,
      });

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vitalik.eth',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);

      const { result } = renderHook();

      expect(result.current.isRecipientValidationPending).toBe(true);
      expect(mockValidateName).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(500);
      });

      await waitFor(() => {
        expect(result.current.isRecipientValidationPending).toBe(false);
      });
      expect(result.current.recipientResolvedLookup).toBe('0x123');
      expect(result.current.toAddressValidated).toBe('vitalik.eth');
    });

    it('discards validation results when chainId changes during validation', async () => {
      type ValidationResult = {
        resolvedLookup: string;
        protocol: string;
      };
      let resolveValidation: ((value: ValidationResult) => void) | undefined;
      const validationPromise = new Promise<ValidationResult>((resolve) => {
        resolveValidation = resolve;
      });

      const mockValidateName = jest.fn().mockReturnValue(validationPromise);

      jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
        validateName: mockValidateName,
      });

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vitalik.eth',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);

      const { result, rerender } = renderHook();

      // Advance timers to trigger the debounced validation
      await act(async () => {
        jest.advanceTimersByTime(500);
      });

      await waitFor(() => {
        expect(mockValidateName).toHaveBeenCalledWith(
          '0x1',
          'vitalik.eth',
          expect.any(Object),
        );
      });

      // Change chainId while validation is in progress
      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vitalik.eth',
        chainId: '0x89', // Changed to Polygon
      } as unknown as ReturnType<typeof useSendContext>);
      rerender();

      // Now resolve the original validation (for chainId 0x1)
      await act(async () => {
        resolveValidation?.({
          resolvedLookup: '0xOldChainResult',
          protocol: 'ens',
        });
        await Promise.resolve();
      });

      // The result from chainId 0x1 should be discarded
      // because chainId has changed to 0x89
      expect(result.current.recipientResolvedLookup).toBeUndefined();

      // Flush the debounce scheduled for the new chainId so its setResult
      // does not fire outside act during afterEach timer cleanup.
      await act(async () => {
        jest.advanceTimersByTime(500);
        await Promise.resolve();
      });
    });
  });

  describe('domain completeness check', () => {
    it('does not validate partial domains', async () => {
      const mockValidateName = jest.fn().mockResolvedValue({
        resolvedLookup: '0x123',
        protocol: 'ens',
      });

      jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
        validateName: mockValidateName,
      });

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'v.e',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);

      const { result } = renderHook();

      await waitFor(() => {
        expect(mockValidateName).not.toHaveBeenCalled();
        expect(result.current).toEqual(
          expect.objectContaining({
            recipientConfusableCharacters: undefined,
            recipientError: 'invalidAddress',
            recipientResolvedLookup: undefined,
            recipientWarning: undefined,
            resolutionProtocol: undefined,
            toAddressValidated: 'v.e',
          }),
        );
      });
    });

    it('validates complete domains', async () => {
      const mockValidateName = jest.fn().mockResolvedValue({
        resolvedLookup: '0x123',
        protocol: 'ens',
      });

      jest.spyOn(NameValidation, 'useNameValidation').mockReturnValue({
        validateName: mockValidateName,
      });

      mockUseSendContext.mockReturnValue({
        asset: EVM_ASSET,
        to: 'vitalik.eth',
        chainId: '0x1',
      } as unknown as ReturnType<typeof useSendContext>);

      const { result } = renderHook();

      await waitFor(() => {
        expect(mockValidateName).toHaveBeenCalledWith(
          '0x1',
          'vitalik.eth',
          expect.any(Object),
        );
        expect(result.current.recipientResolvedLookup).toBe('0x123');
      });
    });
  });

  describe('alerts passthrough', () => {
    it('does not suppress a hard error when an unrelated alert is active', async () => {
      jest.spyOn(SendValidationUtils, 'validateEvmHexAddress').mockReturnValue({
        error: 'contractAddressError',
      });

      mockUseSendAlerts.mockReturnValue({
        alerts: [
          {
            key: 'firstTimeInteraction',
            title: 'First time',
            message: 'First time sending to this address',
          },
        ],
        hasUnacknowledgedAlerts: true,
        acknowledgeAlerts: mockAcknowledgeAlerts,
      });

      const { result } = renderHook();

      await waitFor(() => {
        expect(result.current.recipientError).toBe('contractAddressError');
        expect(result.current.hasUnacknowledgedAlerts).toBe(true);
      });
    });
  });
});

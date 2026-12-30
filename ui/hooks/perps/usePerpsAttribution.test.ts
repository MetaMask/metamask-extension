import { act, renderHook } from '@testing-library/react';
import React from 'react';
import { PERPS_EVENT_VALUE } from '../../../shared/constants/perps-events';
import { PerpsAttributionProvider } from '../../providers/perps/PerpsAttributionContext';
import { usePerpsAttribution } from './usePerpsAttribution';

// The provider reconciles the controller's attribution context on mount, so the
// background connection has to be stubbed here as it is in the sibling suites.
jest.mock('../../store/background-connection', () => ({
  submitRequestToBackground: jest.fn().mockResolvedValue(undefined),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(PerpsAttributionProvider, null, children);
}

describe('usePerpsAttribution', () => {
  it('builds tracking data with VIP fields and flow attribution', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    act(() => {
      result.current.setFlowAttribution({
        entryPoint: 'market_list',
        discoverySource: 'market_list',
      });
    });

    expect(
      result.current.buildTrackingData({
        totalFee: 1.5,
        metamaskFee: 1.1,
        marketPrice: 3000,
        vipTier: 2,
        vipDiscount: 25,
        hlFeeRate: 0.0004,
      }),
    ).toStrictEqual({
      totalFee: 1.5,
      metamaskFee: 1.1,
      marketPrice: 3000,
      vipTier: 2,
      vipDiscount: 25,
      hlFeeRate: 0.0004,
      entryPoint: 'market_list',
      discoverySource: 'market_list',
    });
  });

  it('carries the input method that produced the amount', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    const trackingData = result.current.buildTrackingData({
      totalFee: 1.5,
      marketPrice: 3000,
      vipTier: null,
      vipDiscount: undefined,
      inputMethod: 'percentage',
    });

    expect(trackingData.inputMethod).toBe('percentage');
  });

  it('omits the input method when the caller does not report one', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    const trackingData = result.current.buildTrackingData({
      totalFee: 1.5,
      marketPrice: 3000,
      vipTier: null,
      vipDiscount: undefined,
    });

    expect(trackingData).not.toHaveProperty('inputMethod');
  });

  it('carries market-order slippage context', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    const trackingData = result.current.buildTrackingData({
      totalFee: 1.5,
      marketPrice: 3000,
      vipTier: null,
      vipDiscount: undefined,
      maxSlippageBps: 300,
      maxSlippageSource: 'user_configured',
      estimatedSlippageBps: 125,
    });

    expect(trackingData).toMatchObject({
      maxSlippageBps: 300,
      maxSlippageSource: 'user_configured',
      estimatedSlippageBps: 125,
    });
  });

  it('builds TP/SL tracking data with flow attribution', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    act(() => {
      result.current.setFlowAttribution({ entryPoint: 'asset_details' });
    });

    expect(
      result.current.buildTpslTrackingData({
        direction: 'long',
        source: 'asset_details',
        positionSize: 0.5,
      }),
    ).toStrictEqual({
      direction: 'long',
      source: 'asset_details',
      positionSize: 0.5,
      entryPoint: 'asset_details',
    });
  });

  it('includes tradeAction (incl. flips) when provided', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    expect(
      result.current.buildTrackingData({
        totalFee: 1,
        marketPrice: 3000,
        vipTier: null,
        vipDiscount: undefined,
        tradeAction: PERPS_EVENT_VALUE.ACTION.FLIP_LONG_TO_SHORT,
      }),
    ).toStrictEqual({
      totalFee: 1,
      marketPrice: 3000,
      tradeAction: PERPS_EVENT_VALUE.ACTION.FLIP_LONG_TO_SHORT,
    });
  });

  it('omits vipDiscount when the fee source is subscription', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    expect(
      result.current.buildTrackingData({
        totalFee: 1,
        marketPrice: 3000,
        vipTier: 2,
        vipDiscount: 100,
        feeSource: 'subscription',
      }),
    ).toStrictEqual({
      totalFee: 1,
      marketPrice: 3000,
      vipTier: 2,
    });
  });

  it('omits vipDiscount when the fee source is grant', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    expect(
      result.current.buildTrackingData({
        totalFee: 1,
        marketPrice: 3000,
        vipTier: 2,
        vipDiscount: 100,
        feeSource: 'grant',
      }),
    ).toStrictEqual({
      totalFee: 1,
      marketPrice: 3000,
      vipTier: 2,
    });
  });

  it('keeps vipDiscount when the fee source is rewards', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    expect(
      result.current.buildTrackingData({
        totalFee: 1,
        marketPrice: 3000,
        vipTier: 2,
        vipDiscount: 25,
        feeSource: 'rewards',
      }),
    ).toStrictEqual({
      totalFee: 1,
      marketPrice: 3000,
      vipTier: 2,
      vipDiscount: 25,
    });
  });

  it('omits tradeAction when not provided', () => {
    const { result } = renderHook(() => usePerpsAttribution(), { wrapper });

    expect(
      result.current.buildTrackingData({
        totalFee: 1,
        marketPrice: 3000,
        vipTier: null,
        vipDiscount: undefined,
      }),
    ).not.toHaveProperty('tradeAction');
  });
});

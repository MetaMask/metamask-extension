import React, { useState } from 'react';
import type {
  Rule,
  AmountField,
  ExpiryField,
  I18nFunction,
  PermissionRenderContext,
  ReviewFieldView,
  SchemaElement,
  SchemaSection,
  TranslationKeys,
} from '@metamask/7715-permission-types';
import type { Hex } from '@metamask/byte-utils';
import {
  BoxFlexDirection,
  BoxJustifyContent,
  TextColor,
  TextAlign,
  TextVariant,
  Box,
  BoxAlignItems,
  Text,
  AvatarNetwork,
  AvatarNetworkSize,
} from '@metamask/design-system-react';
import { useSelector } from 'react-redux';
import {
  isPermissionDataWithTotalExposure,
  computeTotalExposureForPermission,
} from '../../../../../../shared/lib/gator-permissions/compute-total-exposure';
import { getPermissionSchemaEntry } from '../../../../../../shared/lib/gator-permissions/permission-detail-schemas';
import { throwUnhandledPermissionSchemaElement } from '../../../../../../shared/lib/gator-permissions/throw-unhandled-permission-schema-element';
import { translateI18nValue } from '../../../../../../shared/lib/gator-permissions/translate-i18n-value';

import { useI18nContext } from '../../../../../hooks/useI18nContext';
import { useAdvancedPermissionTranslationsMap } from '../../../../../hooks/gator-permissions/useAdvancedPermissionTranslationsMap';
import type { GatorTokenInfo } from '../../../../../hooks/gator-permissions/useGatorPermissionTokenInfo';
import {
  convertTimestampToReadableDate,
  extractAddressesFromRuleByType,
  extractExpiryTimestampFromRules,
  formatDecimalShiftedValue,
} from '../../../../../../shared/lib/gator-permissions';
import { getImageForChainId } from '../../../../../selectors/multichain';
import { getChainIdToNetworkImageUrlMap } from '../../../../../selectors/config-registry/config-registry';
import { PreferredAvatar } from '../../../../app/preferred-avatar';
import { CopyIcon } from '../../../../app/confirm/info/row/copy-icon';
import {
  shortenDisplayAddress,
  useGetDisplayName,
} from '../../../../../hooks/useGetDisplayName';
import { toChecksumHexAddress } from '../../../../../../shared/lib/hexstring-utils';
import NicknamePopovers from '../../../../app/modals/nickname-popovers';
import {
  GatorPermissionDetailRow,
  gatorPermissionDetailRowStyle,
} from './gator-permission-detail-row';

// ---------------------------------------------------------------------------
// Format helpers
// ---------------------------------------------------------------------------

function formatHexAmount(
  hexValue: Hex,
  decimals: number | undefined,
  symbol: string,
  isRatePerSecond = false,
): string {
  const formatted = formatDecimalShiftedValue(hexValue, decimals);
  const rateSuffix = isRatePerSecond ? '/sec' : '';
  const rawSuffix = typeof decimals === 'number' ? '' : ' (raw units)';
  return `${formatted} ${symbol}${rateSuffix}${rawSuffix}`;
}

function formatRawAmount(
  rawValue: bigint,
  decimals: number | undefined,
  symbol: string,
  isRatePerSecond = false,
): string {
  const hexValue = `0x${rawValue.toString(16)}` as Hex;
  return formatHexAmount(hexValue, decimals, symbol, isRatePerSecond);
}

function schemaElementDomKey(
  sectionTestId: string,
  element: SchemaElement,
  index: number,
): string {
  // Prefer schema `testId` so sibling rows stay unique even when they share a labelKey
  // (e.g. numeric vs unlimited max allowance) or the same type + labelKey if the schema grows.
  if (element.type === 'divider' || element.type === 'network') {
    return `${sectionTestId}-${element.type}-${index}`;
  }
  return `${sectionTestId}-${element.testId}`;
}

// ---------------------------------------------------------------------------
// Custom field components (use hooks, so must be React components)
// ---------------------------------------------------------------------------

const ReviewAddressDisplay = ({
  address,
  testId,
  style,
}: {
  address: string;
  testId: string;
  style?: React.CSSProperties;
}) => {
  const getDisplayName = useGetDisplayName();
  const [isNicknamePopoverShown, setIsNicknamePopoverShown] = useState(false);
  const handleDisplayNameClick = () => setIsNicknamePopoverShown(true);

  return (
    <>
      <Box
        flexDirection={BoxFlexDirection.Row}
        justifyContent={BoxJustifyContent.End}
        style={style}
        gap={2}
        alignItems={BoxAlignItems.Center}
        onClick={handleDisplayNameClick}
      >
        <PreferredAvatar address={address} />
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          data-testid={testId}
        >
          {getDisplayName(address) || shortenDisplayAddress(address)}
        </Text>
        <CopyIcon
          copyText={address}
          style={{ position: 'static', right: 'auto', top: 'auto' }}
          isStopPropagationEnabled
        />
      </Box>
      {isNicknamePopoverShown ? (
        <NicknamePopovers
          onClose={() => setIsNicknamePopoverShown(false)}
          address={toChecksumHexAddress(address)}
        />
      ) : null}
    </>
  );
};

const ReviewAccountRow = ({ address }: { address: string }) => {
  const i18nMap = useAdvancedPermissionTranslationsMap();

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      justifyContent={BoxJustifyContent.Between}
      style={gatorPermissionDetailRowStyle}
      gap={4}
      marginTop={2}
    >
      <Text
        textAlign={TextAlign.Left}
        color={TextColor.TextAlternative}
        variant={TextVariant.BodyMd}
      >
        {i18nMap.account}
      </Text>
      <ReviewAddressDisplay
        address={address}
        testId="review-gator-permission-account-name"
        style={gatorPermissionDetailRowStyle}
      />
    </Box>
  );
};

const ReviewNetworkRow = ({
  chainId,
  networkName,
}: {
  chainId: Hex;
  networkName: string;
}) => {
  const t = useI18nContext() as I18nFunction;
  const networkImageUrls = useSelector(getChainIdToNetworkImageUrlMap);

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      justifyContent={BoxJustifyContent.Between}
      style={gatorPermissionDetailRowStyle}
      gap={4}
      marginTop={2}
    >
      <Text
        textAlign={TextAlign.Left}
        color={TextColor.TextAlternative}
        variant={TextVariant.BodyMd}
      >
        {t('networks')}
      </Text>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Baseline}
        justifyContent={BoxJustifyContent.End}
        style={gatorPermissionDetailRowStyle}
        gap={2}
      >
        <AvatarNetwork
          src={getImageForChainId(chainId, networkImageUrls)}
          name={chainId}
          size={AvatarNetworkSize.Xs}
        />
        <Text
          textAlign={TextAlign.Right}
          color={TextColor.TextAlternative}
          variant={TextVariant.BodyMd}
          data-testid="review-gator-permission-network-name"
        >
          {networkName}
        </Text>
      </Box>
    </Box>
  );
};

const ReviewRuleAddressRow = ({
  addresses,
  label,
}: {
  addresses: string[];
  label: string;
}) => {
  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      justifyContent={BoxJustifyContent.Between}
      style={gatorPermissionDetailRowStyle}
      gap={4}
      marginTop={2}
    >
      <Text
        textAlign={TextAlign.Left}
        color={TextColor.TextAlternative}
        variant={TextVariant.BodyMd}
      >
        {label}
      </Text>
      <Box
        flexDirection={BoxFlexDirection.Column}
        alignItems={BoxAlignItems.End}
        style={gatorPermissionDetailRowStyle}
        gap={2}
      >
        {addresses.map((addr) => (
          <ReviewAddressDisplay
            key={addr}
            address={addr}
            testId="review-gator-permission-rule-address"
          />
        ))}
      </Box>
    </Box>
  );
};

// ---------------------------------------------------------------------------
// Element renderer
// ---------------------------------------------------------------------------

type RenderElementOptions = {
  sectionTestId: string;
  element: SchemaElement;
  ctx: PermissionRenderContext;
  t: I18nFunction;
  i18nMap: Record<TranslationKeys, string>;
  tokenSymbol: string;
  tokenDecimals: number | undefined;
  isLoading: boolean;
  index: number;
  viewMode: ReviewFieldView;
  extraProps: {
    permissionAccount?: string;
    networkName?: string;
  };
};

function renderElement({
  sectionTestId,
  element,
  ctx,
  t,
  i18nMap,
  tokenSymbol,
  tokenDecimals,
  isLoading: loading,
  index,
  viewMode,
  extraProps,
}: RenderElementOptions): React.ReactNode {
  // Skip elements not intended for the current view
  if (!element.includeInViews.includes(viewMode)) {
    return null;
  }

  const rowKey = schemaElementDomKey(sectionTestId, element, index);

  if ('isVisible' in element && !element.isVisible(ctx)) {
    return null;
  }

  switch (element.type) {
    case 'amount':
      return renderAmountElement(
        rowKey,
        element,
        ctx,
        i18nMap,
        tokenSymbol,
        tokenDecimals,
        loading,
      );

    case 'text':
      return (
        <GatorPermissionDetailRow
          key={rowKey}
          label={i18nMap[element.labelKey]}
          value={translateI18nValue(t, element.getValue(ctx))}
          testId={element.testId}
          tooltip={element.tooltip ? t(element.tooltip) : undefined}
        />
      );

    case 'raw-text':
      return (
        <GatorPermissionDetailRow
          key={rowKey}
          label={i18nMap[element.labelKey]}
          value={element.getValue(ctx)}
          testId={element.testId}
        />
      );

    case 'list':
      return (
        <GatorPermissionDetailRow
          key={rowKey}
          label={i18nMap[element.labelKey]}
          value={
            <ul style={{ listStyle: 'disc', paddingLeft: 20 }}>
              {element.getValue(ctx).map((value, valueIndex) => (
                <li key={`${value}-${valueIndex}`}>{t(value)}</li>
              ))}
            </ul>
          }
          testId={element.testId}
        />
      );

    case 'date':
      return (
        <GatorPermissionDetailRow
          key={rowKey}
          label={i18nMap[element.labelKey]}
          value={convertTimestampToReadableDate(element.getValue(ctx) ?? 0)}
          testId={element.testId}
        />
      );

    case 'expiry':
      return renderExpiryElement(rowKey, element, ctx, t, i18nMap);

    case 'justification': {
      const justificationValue = element.getValue(ctx);
      const justificationText =
        typeof justificationValue === 'string'
          ? justificationValue
          : translateI18nValue(t, justificationValue);
      return (
        <GatorPermissionDetailRow
          key={rowKey}
          label={i18nMap[element.labelKey]}
          value={justificationText}
          testId={element.testId}
        />
      );
    }

    case 'account':
      return extraProps.permissionAccount ? (
        <ReviewAccountRow key={rowKey} address={extraProps.permissionAccount} />
      ) : null;

    case 'network':
      return extraProps.networkName ? (
        <ReviewNetworkRow
          key={rowKey}
          chainId={ctx.chainId}
          networkName={extraProps.networkName}
        />
      ) : null;
    case 'rule-address': {
      const addresses = element.getValue(ctx);
      if (!addresses?.length) {
        return null;
      }
      return (
        <ReviewRuleAddressRow
          key={rowKey}
          addresses={addresses}
          label={i18nMap[element.labelKey]}
        />
      );
    }

    case 'divider':
    case 'origin':
    case 'address':
      throw new Error(
        `Unexpected schema element type in review renderer: ${element.type}`,
      );
    default: {
      const neverElement: never = element;
      return throwUnhandledPermissionSchemaElement(neverElement);
    }
  }
}

function renderAmountElement(
  rowKey: string,
  element: AmountField,
  ctx: PermissionRenderContext,
  i18nMap: Record<TranslationKeys, string>,
  tokenSymbol: string,
  tokenDecimals: number | undefined,
  loading: boolean,
): React.ReactNode {
  const rawValue = element.getValue(ctx);
  const displayValue = formatRawAmount(
    rawValue,
    tokenDecimals,
    tokenSymbol,
    Boolean(element.isRatePerSecond),
  );

  return (
    <GatorPermissionDetailRow
      key={rowKey}
      label={i18nMap[element.labelKey]}
      value={displayValue}
      testId={element.testId}
      isLoading={loading}
    />
  );
}

function renderExpiryElement(
  rowKey: string,
  element: ExpiryField,
  ctx: PermissionRenderContext,
  t: I18nFunction,
  i18nMap: Record<TranslationKeys, string>,
): React.ReactNode {
  const expiry = element.getValue(ctx);
  const displayValue =
    expiry === null
      ? t('gatorPermissionNoExpiration')
      : convertTimestampToReadableDate(expiry);

  return (
    <GatorPermissionDetailRow
      key={rowKey}
      label={i18nMap[element.labelKey]}
      value={displayValue}
      testId={element.testId}
    />
  );
}

// ---------------------------------------------------------------------------
// Section renderer
// ---------------------------------------------------------------------------

type RenderSectionOptions = {
  section: SchemaSection;
  ctx: PermissionRenderContext;
  t: I18nFunction;
  i18nMap: Record<TranslationKeys, string>;
  tokenSymbol: string;
  tokenDecimals: number | undefined;
  isLoading: boolean;
  viewMode: ReviewFieldView;
  extraProps: {
    permissionAccount?: string;
    networkName?: string;
  };
};

function renderSection({
  section,
  ctx,
  t,
  i18nMap,
  tokenSymbol,
  tokenDecimals,
  isLoading,
  viewMode,
  extraProps,
}: RenderSectionOptions): React.ReactNode {
  return (
    <React.Fragment key={section.testId}>
      {section.elements.map((element, index) =>
        renderElement({
          sectionTestId: section.testId,
          element,
          ctx,
          t,
          i18nMap,
          tokenSymbol,
          tokenDecimals,
          isLoading,
          index,
          viewMode,
          extraProps,
        }),
      )}
    </React.Fragment>
  );
}

// ---------------------------------------------------------------------------
// Main renderer component
// ---------------------------------------------------------------------------

export type ReviewPermissionRendererProps = {
  permissionType: string;
  permissionData: Record<string, unknown>;
  chainId: Hex;
  rules?: Rule[] | null;
  tokenInfo: Pick<GatorTokenInfo, 'symbol' | 'decimals'>;
  tokenLoading: boolean;
  /** Which review surface to filter fields by. Defaults to 'reviewDetail'. */
  viewMode?: ReviewFieldView;
  /** Optional request origin for schema fields that read `ctx.origin` in review (rare). */
  origin?: string;
  /** Account address for rendering account fields. */
  permissionAccount?: string;
  /** Network name for rendering network fields. */
  networkName?: string;
};

/**
 * Gator review-page renderer (`reviewDetail` / `reviewSummary` only). Confirmation UI uses
 * `PermissionDetailRenderer` with `includeInViews: ['confirmation']` instead.
 * Renders each schema element as a detail row with string-formatted values.
 * Does not run schema `validate`; tolerates imperfect stored data.
 * @param options0
 * @param options0.permissionType
 * @param options0.permissionData
 * @param options0.chainId
 * @param options0.rules
 * @param options0.tokenInfo
 * @param options0.tokenLoading
 * @param options0.viewMode
 * @param options0.origin
 * @param options0.permissionAccount
 * @param options0.networkName
 */
export const ReviewPermissionRenderer = ({
  permissionType,
  permissionData,
  chainId,
  rules,
  tokenInfo,
  tokenLoading: loading,
  viewMode = 'reviewDetail',
  origin,
  permissionAccount,
  networkName,
}: ReviewPermissionRendererProps) => {
  const t = useI18nContext() as I18nFunction;
  const i18nMap = useAdvancedPermissionTranslationsMap();

  const schemaEntry = getPermissionSchemaEntry(permissionType);

  const effectiveExpiry = extractExpiryTimestampFromRules(rules ?? []);
  const redeemerAddresses = extractAddressesFromRuleByType(
    rules ?? [],
    'redeemer',
  );
  const payeeAddresses = extractAddressesFromRuleByType(rules ?? [], 'payee');

  const ctx: PermissionRenderContext = {
    permission: {
      type: permissionType,
      data: permissionData,
      justification: permissionData.justification as string | undefined,
    },
    expiry: effectiveExpiry,
    redeemerAddresses,
    payeeAddresses,
    chainId,
    tokenInfo: {
      symbol: tokenInfo.symbol,
      decimals: tokenInfo.decimals,
    },
    ...(origin === undefined ? {} : { origin: origin ?? '' }),
    ...(isPermissionDataWithTotalExposure(permissionData)
      ? {
          streamTotalExposure: computeTotalExposureForPermission(
            permissionData,
            effectiveExpiry,
          ),
        }
      : {}),
  };

  const extraProps = { permissionAccount, networkName };

  return (
    <>
      {schemaEntry.sections.map((section) =>
        renderSection({
          section,
          ctx,
          t,
          i18nMap,
          tokenSymbol: tokenInfo.symbol,
          tokenDecimals: tokenInfo.decimals,
          isLoading: loading,
          viewMode,
          extraProps,
        }),
      )}
    </>
  );
};

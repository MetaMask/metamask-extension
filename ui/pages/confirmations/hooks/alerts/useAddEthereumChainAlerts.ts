import { useEffect, useMemo, useState } from 'react';
import { NETWORKS_BYPASSING_VALIDATION } from '@metamask/controller-utils';
import { Severity } from '../../../../helpers/constants/design-system';
import { useConfirmContext } from '../../context/confirm';
import type { Alert } from '../../../../ducks/confirm-alerts/confirm-alerts';
import {
  DEPRECATED_NETWORKS,
  NETWORK_TO_NAME_MAP,
} from '../../../../../shared/constants/network';
import { AddEthereumChainContext } from '../../external/add-ethereum-chain/types';
import { useI18nContext } from '../../../../hooks/useI18nContext';
import { useSafeChains } from '../../../../components/multichain/networks-form/use-safe-chains';
import {
  isRpcRateLimitError,
  jsonRpcRequest,
} from '../../../../../shared/lib/rpc.utils';
import { RowAlertKey } from '../../../../components/app/confirm/info/row/constants';
import { EMPTY_ARRAY } from '../../../../selectors/shared';
import { stripBidiControlCharacters } from '../../../../../shared/lib/string-utils';
import { isValidASCIIURL, toPunycodeURL } from '../../utils/confirm';
import { getChainNameSkeleton } from '../../utils/chain-name-skeleton';

const ROUTEMESH_RPC_ORIGIN = 'https://lb.routeme.sh';

// Precompute skeletons for MetaMask's built-in network display names (e.g.
// "Ethereum", "Polygon", "Arbitrum", "OP") which differ from full Chainlist
// names like "Ethereum Mainnet". This also covers lookalike detection if
// Chainlist fails to load.
const BUILTIN_NETWORK_SKELETONS = Object.entries(NETWORK_TO_NAME_MAP)
  .filter(([key]) => key.startsWith('0x'))
  .map(([chainIdHex, name]) => ({
    chainId: parseInt(chainIdHex, 16),
    skeleton: getChainNameSkeleton(name.trim()),
  }));

const isRouteMeshRpcForChain = (rpcUrl: URL, chainId: string) => {
  const pathname = rpcUrl.pathname.replace(/\/$/u, '');
  const decimalChainId = parseInt(chainId, 16);

  return (
    rpcUrl.origin === ROUTEMESH_RPC_ORIGIN &&
    pathname === `/rpc/evm/${decimalChainId}`
  );
};

// Ported from the legacy add-ethereum-chain approval template
export function useAddEthereumChainAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const t = useI18nContext();
  const { safeChains } = useSafeChains();
  const { currentConfirmation } = useConfirmContext<AddEthereumChainContext>();
  const pendingApproval = currentConfirmation;
  const chainId = pendingApproval?.requestData?.chainId;

  const matchedChain = useMemo(() => {
    if (!safeChains || !chainId) {
      return null;
    }

    return safeChains.find((c) => Number(c.chainId) === parseInt(chainId, 16));
  }, [safeChains, chainId]);

  useEffect(() => {
    if (!pendingApproval) {
      return;
    }

    const validate = async () => {
      const nextAlerts: Alert[] = [];
      const { requestData } = pendingApproval;

      if (!requestData) {
        setAlerts(nextAlerts);
        return;
      }

      if (requestData.rpcUrl && !isValidASCIIURL(requestData.rpcUrl)) {
        nextAlerts.push({
          key: 'rpcUrlIdnHomograph',
          message: t('networkUrlErrorWarning', [
            toPunycodeURL(requestData.rpcUrl) ?? '',
          ]),
          severity: Severity.Warning,
          field: RowAlertKey.RpcUrl,
          inlineAlertText: '',
          showArrow: false,
        });
      }

      // Only proceed with safe chains validation if we have a matched chain.
      // If no chain matches by chainId, still warn when the proposed chainName
      // collides with a well-known chain registered under a different chainId.
      if (!matchedChain) {
        const proposedName = stripBidiControlCharacters(
          requestData.chainName ?? '',
        ).trim();
        const proposedSkeleton = getChainNameSkeleton(proposedName);
        const decimalChainId = parseInt(requestData.chainId, 16);
        // Warn when the proposed name looks like a known chain (same UTS #39
        // skeleton, which also covers exact matches) under a different chainId.
        const nameCollidesWithKnownChain =
          Boolean(proposedName) &&
          (Boolean(
            safeChains?.some((c) => {
              const knownName = c.name?.trim() ?? '';
              if (Number(c.chainId) === decimalChainId || !knownName) {
                return false;
              }
              return getChainNameSkeleton(knownName) === proposedSkeleton;
            }),
          ) ||
            BUILTIN_NETWORK_SKELETONS.some(
              (entry) =>
                entry.chainId !== decimalChainId &&
                entry.skeleton === proposedSkeleton,
            ));

        if (nameCollidesWithKnownChain) {
          nextAlerts.push({
            key: 'mismatchedNetworkName',
            message: t('mismatchedNetworkName'),
            severity: Severity.Warning,
            field: RowAlertKey.ChainName,
            inlineAlertText: '',
            showArrow: false,
          });
        }

        setAlerts(nextAlerts);
        return;
      }

      const bypassMap = NETWORKS_BYPASSING_VALIDATION as Record<
        string,
        { name?: string; symbol?: string; rpcUrl?: string }
      >;
      const networkByPassingValidation =
        bypassMap[requestData.chainId.toLowerCase()] || {};

      // Default info alert
      const chainName = matchedChain.name || requestData.chainName;
      const title = t('allowAddRpc');

      nextAlerts.push({
        key: 'allowAddRpc',
        message: t('allowAddRpcDescription', [chainName]),
        severity: Severity.Info,
        field: RowAlertKey.RpcUrl,
        reason: title,
        inlineAlertText: '',
        showArrow: false,
      });

      if (
        matchedChain.name?.toLowerCase() !==
          requestData.chainName.toLowerCase() &&
        networkByPassingValidation?.name?.toLowerCase() !==
          requestData.chainName.toLowerCase()
      ) {
        nextAlerts.push({
          key: 'mismatchedNetworkName',
          message: t('mismatchedNetworkName'),
          severity: Severity.Warning,
          field: RowAlertKey.ChainName,
          inlineAlertText: '',
          showArrow: false,
        });
      }

      if (
        matchedChain.nativeCurrency?.symbol?.toLowerCase() !==
          requestData.ticker?.toLowerCase() &&
        networkByPassingValidation?.symbol?.toLowerCase() !==
          requestData.ticker?.toLowerCase()
      ) {
        nextAlerts.push({
          key: 'mismatchedNetworkSymbol',
          message: t('mismatchedNetworkSymbol'),
          severity: Severity.Warning,
          field: RowAlertKey.ChainName,
          inlineAlertText: '',
          showArrow: false,
        });
      }

      const rpcUrl = new URL(requestData.rpcUrl);

      if (
        !matchedChain.rpc
          ?.map((rpc) => new URL(rpc).origin)
          .includes(rpcUrl.origin) &&
        !networkByPassingValidation?.rpcUrl?.includes(rpcUrl.origin) &&
        !isRouteMeshRpcForChain(rpcUrl, requestData.chainId)
      ) {
        nextAlerts.push({
          key: 'mismatchedRpcUrl',
          message: t('mismatchedRpcUrl'),
          severity: Severity.Warning,
          field: RowAlertKey.RpcUrl,
          inlineAlertText: '',
          showArrow: false,
        });
      }

      if (
        (DEPRECATED_NETWORKS as unknown as string[]).includes(
          requestData.chainId,
        )
      ) {
        nextAlerts.push({
          key: 'deprecatedNetwork',
          message: t('deprecatedNetwork'),
          severity: Severity.Warning,
          field: RowAlertKey.ChainName,
          inlineAlertText: '',
          showArrow: false,
        });
      }

      try {
        const endpointChainId = (await jsonRpcRequest(
          requestData.rpcUrl,
          'eth_chainId',
        )) as string;

        if (requestData.chainId !== endpointChainId) {
          nextAlerts.push({
            key: 'mismatchedRpcChainId',
            message: t('mismatchedRpcChainId'),
            severity: Severity.Warning,
            field: RowAlertKey.ChainName,
            inlineAlertText: '',
            showArrow: false,
          });
        }
      } catch (err) {
        console.error(
          `Request for method 'eth_chainId' on ${requestData.rpcUrl} failed`,
          err,
        );

        const alertKey = isRpcRateLimitError(err)
          ? 'rpcUrlRateLimited'
          : 'errorWhileConnectingToRPC';

        nextAlerts.push({
          key: alertKey,
          message: t(alertKey),
          severity: Severity.Warning,
          field: RowAlertKey.RpcUrl,
          inlineAlertText: '',
          showArrow: false,
        });
      }

      setAlerts(nextAlerts);
    };

    validate();
  }, [chainId, matchedChain, pendingApproval, safeChains, t]);

  return pendingApproval ? alerts : EMPTY_ARRAY;
}

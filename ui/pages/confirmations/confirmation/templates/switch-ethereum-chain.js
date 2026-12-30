import { providerErrors } from '@metamask/rpc-errors';
import { TextVariant } from '@metamask/design-system-react';
import {
  JustifyContent,
  SEVERITIES,
  TextAlign,
  TextColor,
} from '../../../../helpers/constants/design-system';

const PENDING_TX_DROP_NOTICE = {
  id: 'PENDING_TX_DROP_NOTICE',
  severity: SEVERITIES.WARNING,
  content: {
    element: 'span',
    children: {
      element: 'MetaMaskTranslation',
      props: {
        translationKey: 'switchingNetworksCancelsPendingConfirmations',
      },
    },
  },
};

async function getAlerts(_pendingApproval, state) {
  const alerts = [];
  if (state.unapprovedTxsCount > 0) {
    alerts.push(PENDING_TX_DROP_NOTICE);
  }
  return alerts;
}

function getValues(pendingApproval, t, actions) {
  return {
    content: [
      {
        element: 'Text',
        key: 'title',
        children: t('switchEthereumChainConfirmationTitle'),
        props: {
          variant: TextVariant.HeadingMd,
          textAlign: TextAlign.Center,
          fontWeight: 'normal',
          // Match legacy Typography defaults (marginTop/Bottom = 1) plus the
          // old boxProps margin:[0,0,2] which only emitted md:m-2 (zeros were
          // skipped). Avoid margin:[0,0,2] on Text — it emits margin-0 at base
          // and wipes the vertical spacing.
          marginTop: 1,
          marginBottom: 1,
          // Same for padding:[0,4,0,4]: legacy Box skipped zeros so sm:p-4
          // carried through md; emitting md:p-0 would remove that padding.
          className: 'md:m-2 sm:p-4 lg:p-4',
        },
      },
      {
        element: 'Text',
        key: 'description',
        children: t('switchEthereumChainConfirmationDescription'),
        props: {
          variant: TextVariant.BodySm,
          color: TextColor.textAlternative,
          textAlign: TextAlign.Center,
          marginTop: 1,
          marginBottom: 1,
          className: 'sm:p-4 lg:p-4',
        },
      },
      {
        element: 'OriginPill',
        key: 'origin-pill',
        props: {
          origin: pendingApproval.origin,
          dataTestId: 'signature-origin-pill',
        },
      },
      {
        element: 'Box',
        key: 'status-box',
        props: {
          justifyContent: JustifyContent.center,
        },
        children: {
          element: 'ConfirmationNetworkSwitch',
          key: 'network-being-switched',
          props: {
            toNetwork: pendingApproval.requestData.toNetworkConfiguration,
            fromNetwork: pendingApproval.requestData.fromNetworkConfiguration,
          },
        },
      },
    ],
    cancelText: t('cancel'),
    submitText: t('switchNetwork'),
    onSubmit: () =>
      actions.resolvePendingApproval(
        pendingApproval.id,
        pendingApproval.requestData.toNetworkConfiguration,
      ),

    onCancel: () =>
      actions.rejectPendingApproval(
        pendingApproval.id,
        providerErrors.userRejectedRequest().serialize(),
      ),
    networkDisplay: true,
  };
}

const switchEthereumChain = {
  getAlerts,
  getValues,
};

export default switchEthereumChain;

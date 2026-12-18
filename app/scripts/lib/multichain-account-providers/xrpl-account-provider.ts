import type { Bip44Account } from '@metamask/account-api';
import type { TraceCallback } from '@metamask/controller-utils';
import { KeyringTypes } from '@metamask/keyring-controller';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import {
  SnapAccountProvider,
  type MultichainAccountServiceMessenger,
} from '@metamask/multichain-account-service';
import type { CaipChainId } from '@metamask/utils';

import { MultichainNetworks } from '../../../../shared/constants/multichain/networks';
import { XRPL_WALLET_SNAP_ID } from '../../../../shared/lib/accounts/xrpl-wallet-snap';

export const XRPL_ACCOUNT_PROVIDER_NAME = 'XRP Ledger';

/**
 * Account provider for the XRP Ledger wallet snap.
 *
 * The library ships providers for Solana, Bitcoin, Tron and Stellar only. XRPL
 * snap accounts use the generic `any:account` type, so compatibility is decided
 * by the snap ID that created the account.
 */
export class XrplAccountProvider extends SnapAccountProvider {
  static readonly providerName = XRPL_ACCOUNT_PROVIDER_NAME;

  // TODO: Remove once the Snap is fully v2 (see `XlmAccountProvider`).
  protected readonly v1DiscoveryScopes: CaipChainId[] = [
    MultichainNetworks.XRPL,
  ];

  /**
   * @param messenger - The multichain account service messenger.
   * @param config - Snap account provider config, shared with the other snaps.
   * @param trace - Optional trace callback.
   */
  constructor(
    messenger: MultichainAccountServiceMessenger,
    config: ConstructorParameters<typeof SnapAccountProvider>[2],
    trace?: TraceCallback,
  ) {
    super(XRPL_WALLET_SNAP_ID, messenger, config, trace);
  }

  getName(): string {
    return XrplAccountProvider.providerName;
  }

  // TODO ACCOUNT API: XRPL snap accounts use the generic `any:account` type, not
  // `XrpAccountType.Account`, so the Account API cannot map them to XRPL yet.
  isAccountCompatible(account: Bip44Account<InternalAccount>): boolean {
    return (
      account.metadata.keyring.type === KeyringTypes.snap &&
      account.metadata.snap?.id === XRPL_WALLET_SNAP_ID
    );
  }
}

import { SnapId } from '@metamask/snaps-sdk';

/**
 * Snap ID of the XRP Ledger wallet snap. Its bundle is preinstalled in builds
 * that include the `xrpl` feature (see `builds.yml`).
 */
export const XRPL_WALLET_SNAP_ID: SnapId =
  'npm:@metamask/xrpl-wallet-snap' as SnapId;

export const XRPL_WALLET_NAME: string = 'XRP Ledger';

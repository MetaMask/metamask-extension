import type { Hex } from '@metamask/utils';
import { CHAIN_IDS } from '../../../shared/constants/network';

/** The eight V1 chains, in display order. */
export const TOKEN_APPROVALS_CHAIN_IDS: Hex[] = [
  CHAIN_IDS.MAINNET,
  CHAIN_IDS.POLYGON,
  CHAIN_IDS.BSC,
  CHAIN_IDS.AVALANCHE,
  CHAIN_IDS.ARBITRUM,
  CHAIN_IDS.BASE,
  CHAIN_IDS.LINEA_MAINNET,
  CHAIN_IDS.OPTIMISM,
];

/** Rows rendered per risk group before "Show more". */
export const TOKEN_APPROVALS_PAGE_SIZE = 50;

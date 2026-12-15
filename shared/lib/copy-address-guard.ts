/**
 * The remote feature flag that gates the token contract address copy guard.
 * When enabled, copying the contract address on the token details page also
 * shows a toast warning that the address is a token contract, not a wallet
 * address. Defaults to false until the experiment is rolled out.
 */
export const TOKEN_CONTRACT_ADDRESS_COPY_GUARD_FLAG =
  'tokenContractAddressCopyGuardEnabled';

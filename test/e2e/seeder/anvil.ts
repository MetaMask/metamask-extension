import { execSync } from 'child_process';
import { delimiter, join } from 'path';
import type { Instance } from 'prool';
import { createAnvilClients } from './anvil-clients';

// prool's types stop at Prague: https://github.com/wevm/prool/issues/133
export type Hardfork =
  | NonNullable<Instance.anvil.Parameters['hardfork']>
  | 'Osaka'
  | 'Amsterdam';

type AnvilOptions = Omit<Instance.anvil.Parameters, 'hardfork'> & {
  hardfork?: Hardfork;
  network?: 'ethereum';
};

type Hex = `0x${string}`;

// Only Ethereum mainnet (and the local chains standing in for it) has
// Amsterdam; other networks (e.g. L2s) stay on Prague until they upgrade.
const AMSTERDAM_CHAIN_IDS = [1, 1337, 1338];

const defaultOptions: AnvilOptions = {
  balance: 25,
  chainId: 1337,
  gasLimit: 30000000,
  gasPrice: 2000000000,
  host: '127.0.0.1',
  mnemonic:
    'spread raise short crane omit tent fringe mandate neglect detail suspect cradle',
  port: 8545,
};

export class Anvil {
  #server: ReturnType<typeof Instance.anvil> | undefined;

  #options: AnvilOptions | undefined;

  async start(opts: AnvilOptions = {}): Promise<void> {
    const chainId = Number(opts.chainId ?? defaultOptions.chainId);
    const mergedOptions: AnvilOptions = {
      ...defaultOptions,
      hardfork: AMSTERDAM_CHAIN_IDS.includes(chainId) ? 'Amsterdam' : 'Prague',
      // Anvil infers the network from the chain ID (e.g. 10 is Optimism) and
      // rejects Ethereum hardforks for those chains, so it is pinned.
      network: 'ethereum',
      ...opts,
    };

    // Anvil boolean flags take no value, but prool passes `false` as
    // `--flag false`, which Anvil rejects, so disabled flags are omitted.
    const options = Object.fromEntries(
      Object.entries(mergedOptions).filter(([, value]) => value !== false),
    ) as AnvilOptions;

    // blockTime and noMining are incompatible.
    if (!options.noMining) {
      options.blockTime ??= 2;
    }

    // Determine the path to the anvil binary directory
    const anvilBinaryDir = join(process.cwd(), 'node_modules', '.bin');

    // Prepend the anvil binary directory to the PATH environment variable
    process.env.PATH = `${anvilBinaryDir}${delimiter}${process.env.PATH}`;

    // Verify that the anvil binary is accessible
    try {
      const versionOutput = execSync('anvil --version', { encoding: 'utf-8' });
      console.log(`Anvil version: ${versionOutput}`);
      console.log(
        `Anvil server started on port: ${options.port} with chainId: ${options.chainId}`,
      );
    } catch (error) {
      console.error('Failed to execute anvil:', error);
      throw new Error('Anvil binary is not accessible.');
    }

    // prool is ESM-only and this module is also loaded by CommonJS Jest tests,
    // so it is only imported once Anvil actually starts.
    const { Instance } = await import('prool');
    this.#options = options;
    // prool's types lag behind Anvil (no `Osaka`/`Amsterdam` or `network`,
    // see https://github.com/wevm/prool/issues/133), but every option is
    // still forwarded as a CLI flag.
    this.#server = Instance.anvil(options as Instance.anvil.Parameters, {
      timeout: 10_000,
    });
    await this.#server.start();
  }

  getProvider() {
    if (!this.#server || !this.#options) {
      throw new Error('Server not running yet');
    }
    const { walletClient, publicClient, testClient } = createAnvilClients(
      this.#server,
      this.#options.chainId ?? 1337,
      this.#options.port ?? 8545,
    );

    return { walletClient, publicClient, testClient };
  }

  /**
   * Returns the hardfork this node was started with.
   *
   * @returns The hardfork, as resolved from the start options.
   */
  getHardfork(): Hardfork {
    if (!this.#options?.hardfork) {
      throw new Error('Server not running yet');
    }
    return this.#options.hardfork;
  }

  async getAccounts(): Promise<string[]> {
    const provider = this.getProvider();

    const { walletClient } = provider;
    const accounts = await walletClient.getAddresses();
    return accounts;
  }

  async getBalance(address: Hex | null = null): Promise<number> {
    const provider = this.getProvider();

    if (!provider) {
      console.log('No provider found');
      return 0;
    }
    const { publicClient } = provider;

    const accountToUse = address || (await this.getAccounts())?.[0];

    if (!accountToUse) {
      console.log('No accounts found');
      return 0;
    }

    const balance = await publicClient.getBalance({
      address: accountToUse as Hex,
    });
    const balanceFormatted = Number(balance) / 10 ** 18;

    // Round to four decimal places to keep balance comparisons stable across tests.
    const balanceRounded = parseFloat(balanceFormatted.toFixed(4));
    return balanceRounded;
  }

  async getCode(address: Hex): Promise<Hex | undefined> {
    const provider = this.getProvider();

    if (!provider) {
      console.log('No provider found');
      return undefined;
    }
    const { publicClient } = provider;

    const bytecode = await publicClient.getCode({
      address,
    });
    return bytecode;
  }

  async getFiatBalance(): Promise<number> {
    const balance = await this.getBalance();
    const currencyConversionRate = 1700.0;
    const fiatBalance = (balance * currencyConversionRate).toFixed(2);

    return Number(fiatBalance);
  }

  async setAccountBalance(address: Hex, balance: string): Promise<void> {
    const provider = this.getProvider();
    const { testClient } = provider;

    const balanceInWei = BigInt(balance);
    await testClient.setBalance({
      address,
      value: balanceInWei,
    });
  }

  async mineBlock(): Promise<void> {
    const provider = this.getProvider();
    const { testClient } = provider;
    await testClient.mine({ blocks: 1 });
  }

  async quit(): Promise<void> {
    if (!this.#server) {
      throw new Error('Server not running yet');
    }
    try {
      await this.#server.stop();
    } catch (e) {
      console.log('Caught error while closing Anvil network:', e);
    }
  }
}

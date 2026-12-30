import path from 'path';
import type { Page, BrowserContext } from '@playwright/test';
import {
  type ISessionManager,
  type TrackedPage,
  type SessionLaunchInput,
  type SessionLaunchResult,
  type SessionScreenshotOptions,
  type TabRole,
  type SessionState,
  type SessionMetadata,
  type ScreenshotResult,
  type FixtureCapability,
  type ChainCapability,
  type ContractSeedingCapability,
  type StateSnapshotCapability,
  type ExtensionState,
  type WorkflowContext,
  type EnvironmentMode,
  ErrorCodes,
  generateSessionId,
  writeSessionMetadata,
} from '@metamask/client-mcp-core';
import { isHeadless, parseBoolean } from '../../../helpers/env';
import type {
  CreateMetaMaskContextOptions,
  CreateMetaMaskProdContextOptions,
} from './capabilities/factory';
import type { LauncherLaunchOptions } from './launcher-types';
import type { AnvilSeederWrapper } from './anvil-seeder-wrapper';
import { MetaMaskFixtureCapability } from './capabilities/fixture';
import { MetaMaskContractSeedingCapability } from './capabilities/seeding';
import {
  createMetaMaskE2EContext,
  createMetaMaskProdContext,
} from './capabilities/factory';
import { resolveRepoRoot } from './resolve-repo-root';
import { MetaMaskExtensionLauncher } from '.';

const DEFAULT_ANVIL_PORT = 8545;
const DEFAULT_FIXTURE_SERVER_PORT = 12345;
const DEFAULT_ARTIFACTS_DIR = 'test-artifacts';

// Preserve MM_HEADLESS as the explicit mm CLI override. Otherwise, share the
// Playwright harness convention: honor PLAYWRIGHT_HEADLESS/HEADLESS, use
// headless mode in CI, and launch headed locally by default.
const HEADLESS =
  process.env.MM_HEADLESS === undefined
    ? isHeadless('PLAYWRIGHT') || Boolean(process.env.CI)
    : parseBoolean(process.env.MM_HEADLESS);

export class MetaMaskSessionManager implements ISessionManager {
  private activeSession: {
    state: SessionState;
    launcher: MetaMaskExtensionLauncher;
  } | null = null;

  private activePage: Page | undefined;

  private refMap: Map<string, string> = new Map();

  private workflowContext: WorkflowContext | undefined;

  private sessionMetadata: SessionMetadata | undefined;

  hasActiveSession(): boolean {
    return this.activeSession !== null;
  }

  setWorkflowContext(context: WorkflowContext): void {
    this.workflowContext = context;
  }

  getWorkflowContext(): WorkflowContext | undefined {
    return this.workflowContext;
  }

  getEnvironmentMode(): EnvironmentMode {
    return this.workflowContext?.config?.environment ?? 'e2e';
  }

  getBuildCapability(): undefined {
    return undefined;
  }

  getFixtureCapability(): FixtureCapability | undefined {
    return this.workflowContext?.fixture;
  }

  getChainCapability(): ChainCapability | undefined {
    return this.workflowContext?.chain;
  }

  getContractSeedingCapability(): ContractSeedingCapability | undefined {
    return this.workflowContext?.contractSeeding;
  }

  getStateSnapshotCapability(): StateSnapshotCapability | undefined {
    return this.workflowContext?.stateSnapshot;
  }

  setContext(
    context: 'e2e' | 'prod',
    options?: CreateMetaMaskContextOptions | CreateMetaMaskProdContextOptions,
  ): void {
    if (this.hasActiveSession()) {
      throw new Error(
        `${ErrorCodes.MM_CONTEXT_SWITCH_BLOCKED}: Cannot switch context while session is active. ` +
          `Current session: ${this.getSessionId()}. Call mm cleanup first.`,
      );
    }

    const currentContext = this.getEnvironmentMode();
    const hasOptions = Boolean(options && Object.keys(options).length > 0);

    if (currentContext === context && !hasOptions) {
      return;
    }

    this.disposeCurrentCapabilities();

    const newContext =
      context === 'e2e'
        ? createMetaMaskE2EContext(options as CreateMetaMaskContextOptions)
        : createMetaMaskProdContext(
            options as CreateMetaMaskProdContextOptions,
          );

    this.setWorkflowContext(newContext as WorkflowContext);
  }

  private disposeCurrentCapabilities(): void {
    if (!this.workflowContext) {
      return;
    }

    const stops: Promise<void>[] = [];

    if (this.workflowContext.fixture) {
      stops.push(this.workflowContext.fixture.stop().catch(() => undefined));
    }
    if (this.workflowContext.chain) {
      stops.push(this.workflowContext.chain.stop().catch(() => undefined));
    }

    if (stops.length > 0) {
      Promise.allSettled(stops).catch(() => undefined);
    }
  }

  getContextInfo(): {
    currentContext: 'e2e' | 'prod';
    hasActiveSession: boolean;
    sessionId: string | null;
    capabilities: { available: string[] };
    canSwitchContext: boolean;
  } {
    const context = this.getEnvironmentMode();
    const hasSession = this.hasActiveSession();

    const availableCapabilities: string[] = [];
    if (this.getFixtureCapability()) {
      availableCapabilities.push('fixture');
    }
    if (this.getChainCapability()) {
      availableCapabilities.push('chain');
    }
    if (this.getContractSeedingCapability()) {
      availableCapabilities.push('contractSeeding');
    }
    if (this.getStateSnapshotCapability()) {
      availableCapabilities.push('stateSnapshot');
    }

    return {
      currentContext: context,
      hasActiveSession: hasSession,
      sessionId: this.getSessionId() ?? null,
      capabilities: { available: availableCapabilities },
      canSwitchContext: !hasSession,
    };
  }

  getSessionId(): string | undefined {
    return this.activeSession?.state.sessionId;
  }

  getSessionState(): SessionState | undefined {
    return this.activeSession?.state;
  }

  getSessionMetadata(): SessionMetadata | undefined {
    return this.sessionMetadata;
  }

  getLauncher(): MetaMaskExtensionLauncher | undefined {
    return this.activeSession?.launcher;
  }

  getSeeder(): AnvilSeederWrapper {
    if (!this.activeSession) {
      throw new Error('No active session. Call launch() first.');
    }

    const contractSeeding = this.getMetaMaskContractSeedingCapability();
    if (!contractSeeding) {
      throw new Error('ContractSeedingCapability not available.');
    }

    return contractSeeding.getSeeder();
  }

  private getMetaMaskFixtureCapability():
    | MetaMaskFixtureCapability
    | undefined {
    const capability = this.getFixtureCapability();
    if (capability instanceof MetaMaskFixtureCapability) {
      return capability;
    }
    return undefined;
  }

  private getMetaMaskContractSeedingCapability():
    | MetaMaskContractSeedingCapability
    | undefined {
    const capability = this.getContractSeedingCapability();
    if (capability instanceof MetaMaskContractSeedingCapability) {
      return capability;
    }
    return undefined;
  }

  private isActivePageValid(): boolean {
    return Boolean(this.activePage && !this.activePage.isClosed());
  }

  private fallbackToExtensionPage(): Page {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    const extensionPage = this.activeSession.launcher.getPage();
    this.activePage = extensionPage;
    this.clearRefMap();
    return extensionPage;
  }

  getPage(): Page {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    if (this.isActivePageValid()) {
      return this.activePage as Page;
    }
    return this.fallbackToExtensionPage();
  }

  setActivePage(page: Page): void {
    this.activePage = page;
    this.clearRefMap();
  }

  getTrackedPages(): TrackedPage[] {
    if (!this.activeSession) {
      return [];
    }

    const context = this.getContext();
    const { extensionId } = this.activeSession.state;

    return context
      .pages()
      .filter((page) => !page.isClosed())
      .map((page) => ({
        role: this.classifyPageRole(page, extensionId),
        url: page.url(),
        page,
      }));
  }

  classifyPageRole(page: Page, extensionId?: string): TabRole {
    const url = page.url();
    if (!extensionId) {
      return 'other';
    }

    const extPrefix = `chrome-extension://${extensionId}`;
    if (url.startsWith(extPrefix)) {
      if (url.includes('notification.html') || url.includes('sidepanel.html')) {
        return 'notification';
      }
      return 'extension';
    }
    if (url.startsWith('http')) {
      return 'dapp';
    }
    return 'other';
  }

  getContext(): BrowserContext {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    return this.activeSession.launcher.getContext();
  }

  async getExtensionState(): Promise<ExtensionState> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }

    const stateSnapshot = this.getStateSnapshotCapability();
    if (!stateSnapshot) {
      throw new Error('StateSnapshotCapability is not available.');
    }

    const chainId = this.workflowContext?.config?.defaultChainId ?? 1337;
    const extensionPage = this.activeSession.launcher.getPage();

    const baseState = await stateSnapshot.getState(extensionPage, {
      extensionId: this.activeSession.state.extensionId,
      chainId,
    });

    const activePage = this.getPage();
    const activeRole = this.classifyPageRole(
      activePage,
      this.activeSession.state.extensionId,
    );
    const activeUrl = activePage.url();

    let activeTitle: string | undefined;
    try {
      activeTitle = await activePage.title();
    } catch {
      // Non-fatal: page may have been closed while collecting metadata.
    }

    return {
      ...baseState,
      activeTab: {
        role: activeRole,
        url: activeUrl,
        title: activeTitle,
      },
    };
  }

  setRefMap(map: Map<string, string>): void {
    this.refMap = map;
  }

  getRefMap(): Map<string, string> {
    return this.refMap;
  }

  clearRefMap(): void {
    this.refMap.clear();
  }

  resolveA11yRef(ref: string): string | undefined {
    return this.refMap.get(ref);
  }

  async launch(input: SessionLaunchInput): Promise<SessionLaunchResult> {
    if (this.activeSession) {
      throw new Error(ErrorCodes.MM_SESSION_ALREADY_RUNNING);
    }

    const sessionId = generateSessionId();
    const stateMode = input.stateMode ?? 'default';
    const environment = this.workflowContext?.config?.environment ?? 'e2e';
    const isProdMode = environment === 'prod';

    const launchRequest = input as SessionLaunchInput & {
      selfOnboarding?: boolean;
      srp?: string;
      password?: string;
    };
    const secretRecoveryPhrase = launchRequest.srp;
    launchRequest.srp = undefined;
    const vaultPassword = launchRequest.password;
    launchRequest.password = undefined;

    const { extensionPath } = input;

    // In prod mode, reject fixture-related options (no fixtures available)
    if (isProdMode && (input.fixturePreset || input.fixture)) {
      throw new Error(
        'Fixture options (fixturePreset, fixture) are not available in prod mode.\n\n' +
          'Prod mode does not support fixtures. Options:\n' +
          '  1. Remove fixturePreset/fixture parameters\n' +
          '  2. Use stateMode: "onboarding" for fresh wallet setup\n' +
          '  3. Switch to e2e environment for fixture support',
      );
    }

    const fixtureCapability = this.getMetaMaskFixtureCapability();
    const chainCapability = this.getChainCapability();
    const contractSeedingCapability = this.getContractSeedingCapability();

    if (!isProdMode && !fixtureCapability) {
      throw new Error(
        'FixtureCapability is not available.\n\n' +
          'Ensure FixtureCapability is registered in the workflow context.',
      );
    }

    if (input.seedContracts?.length && !contractSeedingCapability) {
      throw new Error(
        'seedContracts provided but ContractSeedingCapability is not available.',
      );
    }

    const startedCapabilities: {
      fixture?: boolean;
      chain?: boolean;
    } = {};

    let launcher: MetaMaskExtensionLauncher | undefined;

    const workflowConfig = this.workflowContext?.config;
    const contextPorts =
      workflowConfig !== undefined && workflowConfig.environment === 'e2e'
        ? workflowConfig.ports
        : undefined;
    const resolvedFixturePort = contextPorts?.fixtureServer;

    // Core sets input.artifactsDir from MM_ARTIFACTS_DIR, else from the
    // workflow config. Relative paths resolve against the repo root.
    const artifactsDir = path.resolve(
      resolveRepoRoot(),
      input.artifactsDir ??
        workflowConfig?.artifactsDir ??
        DEFAULT_ARTIFACTS_DIR,
    );

    try {
      if (!isProdMode && fixtureCapability) {
        const fixtureState = fixtureCapability.resolveState({
          stateMode,
          fixturePreset: input.fixturePreset,
          fixture: input.fixture,
        });

        await fixtureCapability.start(fixtureState);
        startedCapabilities.fixture = true;
      }

      if (chainCapability) {
        await chainCapability.start();
        startedCapabilities.chain = true;
      }

      if (contractSeedingCapability) {
        contractSeedingCapability.initialize();

        if (input.seedContracts?.length) {
          await contractSeedingCapability.deployContracts(input.seedContracts);
        }
      }

      const launchOptions: LauncherLaunchOptions = {
        headless: HEADLESS,
        stateMode,
        slowMo: input.slowMo ?? 0,
        extensionPath,
        screenshotDir: path.join(artifactsDir, 'screenshots'),
        selfOnboarding: launchRequest.selfOnboarding === true,
        srp: secretRecoveryPhrase,
        password: vaultPassword,
        manifestFlags: resolvedFixturePort
          ? {
              testing: {
                fixtureServerPort: resolvedFixturePort,
              },
            }
          : undefined,
      };

      launcher = new MetaMaskExtensionLauncher(launchOptions);
      await launcher.launch();
    } catch (error) {
      await this.rollbackStartedCapabilities(
        startedCapabilities,
        launcher,
        fixtureCapability,
        chainCapability,
      );
      throw error;
    }

    const extensionId = launcher.getExtensionId();
    const stateSnapshot = this.getStateSnapshotCapability();
    if (!stateSnapshot) {
      throw new Error('StateSnapshotCapability is not available.');
    }

    const chainId = this.workflowContext?.config?.defaultChainId ?? 1337;
    const extensionState = await stateSnapshot.getState(launcher.getPage(), {
      extensionId,
      chainId,
    });
    const startedAt = new Date().toISOString();

    const resolvedAnvilPort = contextPorts?.anvil;

    this.activeSession = {
      state: {
        sessionId,
        extensionId,
        startedAt,
        ports: {
          // TODO - remove DEFAULT values once Types on client-mcp-core are updated.
          anvil: resolvedAnvilPort ?? DEFAULT_ANVIL_PORT,
          fixtureServer: resolvedFixturePort ?? DEFAULT_FIXTURE_SERVER_PORT,
        },
        stateMode,
      },
      launcher,
    };

    this.activePage = launcher.getPage();

    const metadata: SessionMetadata = {
      schemaVersion: 1,
      sessionId,
      createdAt: startedAt,
      tags: input.tags ?? [],
      launch: {
        stateMode,
        fixturePreset: input.fixturePreset ?? null,
        extensionPath,
        ports: {
          anvil: resolvedAnvilPort,
          fixtureServer: resolvedFixturePort,
        },
      },
    };

    // Writes <artifactsDir>/<sessionId>/session.json.
    await writeSessionMetadata(artifactsDir, metadata);
    this.sessionMetadata = metadata;

    return {
      sessionId,
      extensionId,
      state: extensionState,
    };
  }

  private async rollbackStartedCapabilities(
    started: { fixture?: boolean; chain?: boolean },
    launcher: MetaMaskExtensionLauncher | undefined,
    fixtureCapability: FixtureCapability | undefined,
    chainCapability: ChainCapability | undefined,
  ): Promise<void> {
    const stops: Promise<void>[] = [];

    if (launcher) {
      stops.push(launcher.cleanup().catch(() => undefined));
    }
    if (started.fixture && fixtureCapability) {
      stops.push(fixtureCapability.stop().catch(() => undefined));
    }
    if (started.chain && chainCapability) {
      stops.push(chainCapability.stop().catch(() => undefined));
    }

    await Promise.allSettled(stops);
  }

  async cleanup(): Promise<boolean> {
    if (!this.activeSession) {
      return false;
    }

    const stops: Promise<void>[] = [
      this.activeSession.launcher.cleanup().catch((e) => {
        console.warn('Failed to cleanup launcher:', e);
      }),
    ];

    const fixtureCapability = this.getFixtureCapability();
    if (fixtureCapability) {
      stops.push(
        fixtureCapability.stop().catch((e) => {
          console.warn('Failed to stop fixture server:', e);
        }),
      );
    }

    const chainCapability = this.getChainCapability();
    if (chainCapability) {
      stops.push(
        chainCapability.stop().catch((e) => {
          console.warn('Failed to stop chain:', e);
        }),
      );
    }

    try {
      await Promise.allSettled(stops);
    } finally {
      this.activeSession = null;
      this.activePage = undefined;
      this.sessionMetadata = undefined;
      this.clearRefMap();
    }

    return true;
  }

  async navigateToHome(): Promise<void> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    await this.activeSession.launcher.navigateToHome();
    const extensionPage = this.activeSession.launcher.getPage();
    this.setActivePage(extensionPage);
  }

  async navigateToSettings(): Promise<void> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    await this.activeSession.launcher.navigateToSettings();
    const extensionPage = this.activeSession.launcher.getPage();
    this.setActivePage(extensionPage);
  }

  async navigateToRoute(route: string): Promise<void> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    await this.activeSession.launcher.navigateToRoute(route);
    const extensionPage = this.activeSession.launcher.getPage();
    this.setActivePage(extensionPage);
  }

  async navigateToUrl(url: string): Promise<Page> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    const context = this.getContext();
    const newPage = await context.newPage();
    try {
      await newPage.goto(url);
      await newPage.waitForLoadState('domcontentloaded');
    } catch (error) {
      // A failed goto (for example net::ERR_ABORTED) leaves a crashed
      // about:blank tab behind, which breaks browserContext.route() and
      // Network.enable for everything else.
      await newPage.close().catch(() => undefined);
      throw error;
    }
    this.setActivePage(newPage);
    return newPage;
  }

  async navigateToNotification(): Promise<Page> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }

    const notificationPath = HEADLESS ? 'sidepanel' : 'notification';

    const context = this.getContext();
    const { extensionId } = this.activeSession.state;
    const notificationUrl = `chrome-extension://${extensionId}/${notificationPath}.html`;

    const existingNotification = context
      .pages()
      .find((p) => p.url().includes(`${notificationPath}.html`));

    if (existingNotification) {
      await existingNotification.bringToFront();
      await existingNotification.waitForLoadState('domcontentloaded');
      this.setActivePage(existingNotification);
      return existingNotification;
    }

    const newPage = await context.newPage();
    await newPage.goto(notificationUrl);
    await newPage.waitForLoadState('domcontentloaded');
    this.setActivePage(newPage);
    return newPage;
  }

  async waitForNotificationPage(timeoutMs: number): Promise<Page> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }
    const page = await this.activeSession.launcher.waitForNotificationPage(
      HEADLESS,
      timeoutMs,
    );
    this.setActivePage(page);
    return page;
  }

  async screenshot(
    options: SessionScreenshotOptions,
  ): Promise<ScreenshotResult> {
    if (!this.activeSession) {
      throw new Error(ErrorCodes.MM_NO_ACTIVE_SESSION);
    }

    return this.activeSession.launcher.screenshot({
      ...options,
      page: this.getPage(),
    });
  }
}

export const metaMaskSessionManager = new MetaMaskSessionManager();

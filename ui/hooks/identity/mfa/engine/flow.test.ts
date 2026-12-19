/* eslint-disable @typescript-eslint/naming-convention -- Segment properties are snake_case */
import { it } from '@jest/globals';
import {
  MfaError,
  getMfaErrorCode,
  type EnrolledCredential,
  type EnrollmentChallenge,
  type MfaErrorCode,
  type VerificationToken,
} from '@metamask/profile-sync-controller/sdk';
import { MfaFlowError } from './errors';
import { createMfaFlow } from './flow';
import type {
  MfaControllerAdapter,
  MfaFlowErrorCode,
  MfaFlow,
  MfaFlowOptions,
  MfaFlowRequest,
  MfaMethod,
  PasskeyAdapter,
} from './types';

// The sheet was closed, or the passkey refused.
const PASSKEY_FAILURES: MfaFlowErrorCode[] = [
  'passkey_ceremony_cancelled',
  'invalid_assertion',
];

const DEAD_EMAIL_CODE_ERRORS: MfaErrorCode[] = [
  'flow_expired',
  'invalid_flow',
  'too_many_attempts',
];

const NOW = 1_800_000_000_000;

const providerEmail: EnrolledCredential = {
  id: 'email_otp',
  type: 'email_otp',
  status: 'active',
  verified: true,
};
const activeEmail: EnrolledCredential = {
  id: 'email_otp',
  type: 'email_otp',
  status: 'active',
  email: 'a@b.co',
  verified: true,
};
const passkey: EnrolledCredential = {
  id: 'passkey',
  type: 'passkey',
  status: 'active',
};
const authenticatorApp: EnrolledCredential = {
  id: 'totp',
  type: 'totp',
  status: 'active',
};
const TOTP_SETUP = {
  secret: 'JBSWY3DPEHPK3PXP',
  qrCode: 'data:image/png;base64,QR',
  setupUri: 'otpauth://totp/MetaMask?secret=JBSWY3DPEHPK3PXP',
};

const EMAIL_ONLY: MfaFlowRequest = {
  kind: 'verifyOrEnroll',
  methods: ['email_otp'],
  verifyWith: 'email_otp',
};

const buildToken = (method: MfaMethod): VerificationToken => ({
  accessToken: `${method}-token`,
  expiresIn: 900,
  obtainedAt: NOW,
  claims: { sub: 'profile', amr: [method], exp: NOW / 1000 + 900 },
});

/**
 * In-memory stand-in for the AuthenticationController: enrollments add
 * credentials, and enrollments and verifications open a session proven with
 * their method.
 *
 * @param initialCredentials - The credentials the profile starts with.
 * @returns The fake controller and helpers to inspect it.
 */
const createFakeController = (initialCredentials: EnrolledCredential[]) => {
  let credentials = [...initialCredentials];
  let session: VerificationToken | null = null;
  let flowCount = 0;

  const controller: jest.Mocked<MfaControllerAdapter> = {
    refreshEnrolledCredentials: jest.fn(async () => credentials),
    beginCredentialEnrollment: jest.fn(
      async ({ type }): Promise<EnrollmentChallenge> => {
        flowCount += 1;
        const base = { flowId: `enroll-${flowCount}`, expiresAt: NOW };
        if (type === 'passkey') {
          return { ...base, type, publicKey: {} as never };
        }
        if (type === 'totp') {
          // A new secret each time, like the server.
          return {
            ...base,
            type,
            ...TOTP_SETUP,
            secret: `${TOTP_SETUP.secret}${flowCount}`,
          };
        }
        return { ...base, type };
      },
    ),
    completeCredentialEnrollment: jest.fn(async ({ proof }) => {
      const added: Record<MfaMethod, EnrolledCredential> = {
        passkey,
        totp: authenticatorApp,
        email_otp: { ...activeEmail, email: 'new@b.co' },
      };
      credentials = [...credentials, added[proof.type]];
      session = buildToken(proof.type);
      return credentials;
    }),
    beginCredentialVerification: jest.fn(async ({ type }) => {
      flowCount += 1;
      return type === 'passkey'
        ? {
            type,
            flowId: `verify-${flowCount}`,
            expiresAt: NOW,
            publicKey: {} as never,
          }
        : { type, flowId: `verify-${flowCount}`, expiresAt: NOW };
    }),
    completeCredentialVerification: jest.fn(async ({ proof }) => {
      session = buildToken(proof.type);
      return session;
    }),
    getVerificationToken: jest.fn(async () => session),
    clearVerificationSession: jest.fn(async () => {
      session = null;
    }),
  };

  return {
    controller,
    setSession: (token: VerificationToken | null) => {
      session = token;
    },
    setCredentials: (next: EnrolledCredential[]) => {
      credentials = next;
    },
  };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const passkeyAdapter: jest.Mocked<PasskeyAdapter> = {
  create: jest.fn().mockResolvedValue({}),
  get: jest.fn().mockResolvedValue({}),
};

const startFlow = async (
  request: MfaFlowRequest,
  controller: MfaControllerAdapter,
  overrides: {
    platform?: 'mobile' | 'extension';
    passkey?: PasskeyAdapter;
    reportError?: MfaFlowOptions['reportError'];
    trackEvent?: MfaFlowOptions['trackEvent'];
  } = {},
) => {
  const flow = createMfaFlow({
    request,
    reason: { operation: 'vba.activate', enrollDescription: 'Why we ask' },
    reportError: overrides.reportError,
    trackEvent: overrides.trackEvent,
    platform: overrides.platform ?? 'mobile',
    controller,
    passkey: 'passkey' in overrides ? overrides.passkey : passkeyAdapter,
    now: () => NOW,
  });
  const outcome = flow.result.then(
    (value) => ({ ok: true as const, value }),
    (error) => ({ ok: false as const, error }),
  );
  await flow.start();
  await flush();
  return { flow, outcome };
};

const act = async (
  flow: MfaFlow,
  action: Parameters<MfaFlow['dispatch']>[0],
) => {
  flow.dispatch(action);
  await flush();
};

describe('createMfaFlow', () => {
  it('resolves without any screen when everything is set up and a matching session is live', async () => {
    const fake = createFakeController([activeEmail]);
    fake.setSession(buildToken('email_otp'));

    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

    expect(flow.getState().step).toStrictEqual({ name: 'idle' });
    expect(await outcome).toStrictEqual({
      ok: true,
      value: { credentials: [activeEmail], token: buildToken('email_otp') },
    });
  });

  it('sets up email with one code for a profile with nothing set up', async () => {
    const fake = createFakeController([]);
    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

    expect(flow.getState()).toMatchObject({
      step: { name: 'emailEntry' },
      progress: { current: 1, total: 1 },
    });

    await act(flow, { type: 'submitEmail', email: 'new@b.co' });
    expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledWith({
      type: 'email_otp',
      email: 'new@b.co',
      reason: { operation: 'vba.activate' },
      maxSessionAgeMs: 120_000,
    });
    expect(flow.getState().step).toStrictEqual({
      name: 'otp',
      purpose: 'setup',
      method: 'email_otp',
      email: 'new@b.co',
      codeSent: true,
    });
    // No countdown of our own: the server's resend limit decides.
    expect(flow.getState().resendAvailableAt).toBeUndefined();

    await act(flow, { type: 'back' });
    expect(flow.getState().step).toStrictEqual({
      name: 'emailEntry',
      prefillEmail: 'new@b.co',
    });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });
    expect(flow.getState().step).toStrictEqual({
      name: 'otp',
      purpose: 'setup',
      method: 'email_otp',
      email: 'new@b.co',
      codeSent: true,
    });
    expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledTimes(1);

    await act(flow, { type: 'submitCode', code: '111111' });
    expect(fake.controller.completeCredentialEnrollment).toHaveBeenCalledWith({
      flowId: 'enroll-1',
      proof: { type: 'email_otp', code: '111111' },
      reason: { operation: 'vba.activate' },
    });
    expect(fake.controller.beginCredentialVerification).not.toHaveBeenCalled();
    await expect(flow.result).resolves.toBeDefined();

    expect(await outcome).toMatchObject({
      ok: true,
      value: { token: buildToken('email_otp') },
    });
  });

  it('keeps a failed email enrollment on the email screen', async () => {
    const fake = createFakeController([]);
    fake.controller.beginCredentialEnrollment.mockRejectedValueOnce(
      new MfaError('server_error', 'down'),
    );
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

    await act(flow, { type: 'continue' });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });

    expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledTimes(1);
    expect(flow.getState()).toMatchObject({
      step: { name: 'emailEntry' },
      error: 'server_error',
      busy: false,
    });
  });

  it('verifies with email when the enrollment opened no session', async () => {
    const fake = createFakeController([]);
    fake.controller.completeCredentialEnrollment.mockImplementationOnce(
      async () => {
        const credentials = [{ ...activeEmail, email: 'new@b.co' }];
        fake.setCredentials(credentials);
        return credentials;
      },
    );
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

    await act(flow, { type: 'continue' });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });
    await act(flow, { type: 'submitCode', code: '111111' });
    expect(flow.getState()).toMatchObject({
      step: {
        name: 'otp',
        purpose: 'verify',
        email: 'new@b.co',
        codeSent: true,
      },
      progress: { current: 1, total: 1 },
    });

    await act(flow, { type: 'submitCode', code: '222222' });
    await expect(flow.result).resolves.toBeDefined();
  });

  describe('Kalshi: email and passkey set up, verified with the passkey', () => {
    const KALSHI: MfaFlowRequest = {
      kind: 'verifyOrEnroll',
      methods: ['email_otp', 'passkey'],
      verifyWith: 'passkey',
    };
    const createPasskeyAdapter = (): jest.Mocked<PasskeyAdapter> => ({
      create: jest.fn().mockResolvedValue({}),
      get: jest.fn().mockResolvedValue({}),
    });

    it('takes one code and one passkey sheet for a profile with nothing set up', async () => {
      const fake = createFakeController([]);
      const adapter = createPasskeyAdapter();
      const { flow, outcome } = await startFlow(KALSHI, fake.controller, {
        passkey: adapter,
      });

      expect(flow.getState().step).toStrictEqual({
        name: 'intro',
        methods: ['email_otp', 'passkey'],
        missing: ['email_otp', 'passkey'],
        email: undefined,
      });
      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'new@b.co' });
      await act(flow, { type: 'submitCode', code: '111111' });
      await expect(flow.result).resolves.toBeDefined();
      expect(adapter.create).toHaveBeenCalledTimes(1);
      expect(adapter.get).not.toHaveBeenCalled();
      expect(
        fake.controller.beginCredentialVerification,
      ).not.toHaveBeenCalled();

      expect(await outcome).toMatchObject({
        ok: true,
        value: { token: buildToken('passkey') },
      });
    });

    it('takes one code to the provider email and one passkey sheet for a Google profile', async () => {
      const fake = createFakeController([providerEmail]);
      const adapter = createPasskeyAdapter();
      const { flow, outcome } = await startFlow(KALSHI, fake.controller, {
        passkey: adapter,
      });

      expect(flow.getState().step).toStrictEqual({
        name: 'intro',
        methods: ['email_otp', 'passkey'],
        missing: ['passkey'],
        email: undefined,
      });
      await act(flow, { type: 'continue' });
      expect(flow.getState().step).toMatchObject({
        name: 'otp',
        purpose: 'confirm',
      });

      await act(flow, { type: 'submitCode', code: '123456' });
      await expect(flow.result).resolves.toBeDefined();
      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        1,
      );
      expect(adapter.create).toHaveBeenCalledTimes(1);
      expect(adapter.get).not.toHaveBeenCalled();

      expect(await outcome).toMatchObject({
        ok: true,
        value: { token: buildToken('passkey') },
      });
    });

    it('lists the email already set up, with its address, on the intro', async () => {
      const fake = createFakeController([activeEmail]);
      const { flow } = await startFlow(KALSHI, fake.controller, {
        passkey: createPasskeyAdapter(),
      });

      expect(flow.getState().step).toStrictEqual({
        name: 'intro',
        methods: ['email_otp', 'passkey'],
        missing: ['passkey'],
        email: 'a@b.co',
      });
    });

    it('rejects with flow_cancelled and the methods already set up when the user backs out', async () => {
      const fake = createFakeController([]);
      const adapter = createPasskeyAdapter();
      adapter.create.mockRejectedValueOnce(
        new MfaFlowError('passkey_ceremony_cancelled'),
      );
      const { flow, outcome } = await startFlow(KALSHI, fake.controller, {
        passkey: adapter,
      });

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'new@b.co' });
      await act(flow, { type: 'submitCode', code: '111111' });
      expect(flow.getState()).toMatchObject({
        step: { name: 'passkey', purpose: 'setup' },
        progress: { current: 2, total: 2 },
        error: 'passkey_ceremony_cancelled',
      });
      await act(flow, { type: 'cancel' });

      const result = await outcome;
      expect(result.ok).toBe(false);
      expect(result.ok ? undefined : result.error).toMatchObject({
        mfaCode: 'flow_cancelled',
        data: { completed: ['email_otp'] },
      });
    });
  });

  it('verifies a Google profile through its provider email without an intro', async () => {
    const fake = createFakeController([providerEmail]);
    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

    expect(flow.getState().step).toStrictEqual({
      name: 'otp',
      purpose: 'verify',
      method: 'email_otp',
      email: undefined,
      codeSent: true,
    });

    await act(flow, { type: 'submitCode', code: '123456' });
    expect((await outcome).ok).toBe(true);
  });

  it('only sets up email when verifyWith is omitted', async () => {
    const fake = createFakeController([]);
    const { flow, outcome } = await startFlow(
      { kind: 'verifyOrEnroll', methods: ['email_otp'] },
      fake.controller,
    );

    await act(flow, { type: 'continue' });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });
    await act(flow, { type: 'submitCode', code: '111111' });
    expect(fake.controller.beginCredentialVerification).not.toHaveBeenCalled();

    expect(await outcome).toStrictEqual({
      ok: true,
      value: { credentials: [{ ...activeEmail, email: 'new@b.co' }] },
    });
  });

  it('offers a picker when several accepted methods are active', async () => {
    const fake = createFakeController([activeEmail, passkey]);
    const { flow } = await startFlow(
      {
        kind: 'verifyOrEnroll',
        methods: ['email_otp', 'passkey'],
        verifyWith: ['email_otp', 'passkey'],
      },
      fake.controller,
    );

    expect(flow.getState().step).toStrictEqual({
      name: 'picker',
      purpose: 'verify',
      options: ['passkey', 'email_otp'],
    });

    await act(flow, { type: 'choose', method: 'email_otp' });
    expect(flow.getState().step).toMatchObject({
      name: 'otp',
      purpose: 'verify',
      email: 'a@b.co',
    });
  });

  describe('errors', () => {
    it('keeps the user on the code screen after a wrong code', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.completeCredentialVerification.mockRejectedValueOnce(
        new MfaError('invalid_code', 'wrong'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'submitCode', code: '000000' });
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', purpose: 'verify' },
        error: 'invalid_code',
        busy: false,
      });

      await act(flow, { type: 'submitCode', code: '123456' });
      await expect(flow.result).resolves.toBeDefined();
    });

    it('asks the user for a new code after too many wrong ones, instead of sending one', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.completeCredentialVerification.mockRejectedValueOnce(
        new MfaError('too_many_attempts', 'too many'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'submitCode', code: '111111' });
      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        1,
      );
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', codeSent: true },
        busy: false,
        error: 'too_many_attempts',
      });

      await act(flow, { type: 'resend' });
      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        2,
      );
      expect(flow.getState()).toMatchObject({
        error: undefined,
        codeResent: true,
      });
    });

    it('shows a countdown when a code was sent less than a minute ago', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.beginCredentialVerification.mockRejectedValueOnce(
        new MfaError('otp_resend_cooldown', 'wait', { retryAfterMs: 30_000 }),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', codeSent: false },
        error: 'otp_resend_cooldown',
        resendAvailableAt: NOW + 30_000,
      });

      await act(flow, { type: 'resend' });
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', codeSent: true },
        error: undefined,
        resendAvailableAt: undefined,
      });
    });

    it.each(DEAD_EMAIL_CODE_ERRORS)(
      'shows a %s email code and sends a new one only when the user asks',
      async (code) => {
        const fake = createFakeController([activeEmail]);
        fake.controller.completeCredentialVerification.mockRejectedValueOnce(
          new MfaError(code, 'dead'),
        );
        const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

        await act(flow, { type: 'submitCode', code: '123456' });
        expect(
          fake.controller.beginCredentialVerification,
        ).toHaveBeenCalledTimes(1);
        expect(flow.getState()).toMatchObject({
          step: { name: 'otp', codeSent: true },
          error: code,
          busy: false,
        });

        await act(flow, { type: 'resend' });
        expect(
          fake.controller.beginCredentialVerification,
        ).toHaveBeenCalledTimes(2);
        expect(flow.getState()).toMatchObject({
          error: undefined,
          codeResent: true,
        });
      },
    );

    it('shows the error instead of resending when sending the code fails with too_many_attempts', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.beginCredentialVerification.mockRejectedValue(
        new MfaError('too_many_attempts', 'slow down'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        1,
      );
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', codeSent: false },
        error: 'too_many_attempts',
        busy: false,
      });
    });

    it('goes back to email entry when the address belongs to another account', async () => {
      const fake = createFakeController([]);
      fake.controller.completeCredentialEnrollment.mockRejectedValueOnce(
        new MfaError('credential_already_enrolled', 'taken'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'taken@b.co' });
      await act(flow, { type: 'submitCode', code: '111111' });
      expect(flow.getState()).toMatchObject({
        step: { name: 'emailEntry', prefillEmail: 'taken@b.co' },
        error: 'credential_already_enrolled',
      });

      // The spent challenge is not resumed: the same address gets a new code.
      await act(flow, { type: 'submitEmail', email: 'taken@b.co' });
      expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledTimes(
        2,
      );
      expect(flow.getState().step).toMatchObject({
        name: 'otp',
        purpose: 'setup',
        method: 'email_otp',
      });
    });

    it('keeps email entry when another profile uses the address', async () => {
      const fake = createFakeController([]);
      fake.controller.beginCredentialEnrollment.mockRejectedValueOnce(
        new MfaError('email_claimed', 'claimed'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'claimed@b.co' });
      expect(flow.getState()).toMatchObject({
        step: { name: 'emailEntry' },
        error: 'email_claimed',
        busy: false,
      });
    });

    it('refreshes and re-plans when the credential list was stale', async () => {
      const fake = createFakeController([]);
      fake.controller.beginCredentialEnrollment.mockImplementationOnce(
        async () => {
          fake.setCredentials([providerEmail]);
          throw new MfaError('email_socially_verified', 'social');
        },
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'me@gmail.com' });
      expect(flow.getState().step).toMatchObject({
        name: 'otp',
        purpose: 'verify',
        codeSent: true,
      });
    });

    it('goes to the failure screen when a stale-list fix fails twice', async () => {
      const fake = createFakeController([]);
      fake.controller.beginCredentialEnrollment.mockRejectedValue(
        new MfaError('aal2_required', 'verify first'),
      );
      const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'new@b.co' });
      await act(flow, { type: 'submitEmail', email: 'new@b.co' });
      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code: 'aal2_required',
        canRetry: false,
      });

      await act(flow, { type: 'dismiss' });
      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe('aal2_required');
    });

    it('shows a retry for temporary failures and repeats the last call', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.completeCredentialVerification.mockRejectedValueOnce(
        new MfaError('kratos_unavailable', 'down'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'submitCode', code: '123456' });
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp' },
        error: 'kratos_unavailable',
      });

      await act(flow, { type: 'retry' });
      await expect(flow.result).resolves.toBeDefined();
    });

    it('treats a network error without a code as temporary', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.completeCredentialVerification.mockRejectedValueOnce(
        new TypeError('Network request failed'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'submitCode', code: '123456' });
      expect(flow.getState().error).toBe('server_error');
    });

    it('offers a retry when the first refresh fails, before any screen', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.refreshEnrolledCredentials.mockRejectedValueOnce(
        new MfaError('kratos_unavailable', 'down'),
      );
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code: 'kratos_unavailable',
        canRetry: true,
      });

      await act(flow, { type: 'retry' });
      expect(flow.getState().step).toMatchObject({ name: 'otp' });
    });

    it('rejects upfront with no screen when the request cannot run', async () => {
      const fake = createFakeController([]);
      const { flow, outcome } = await startFlow(
        { kind: 'verifyOrEnroll', methods: ['passkey'], verifyWith: 'passkey' },
        fake.controller,
        { platform: 'extension' },
      );

      expect(flow.getState().step).toStrictEqual({ name: 'idle' });
      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'passkey_unsupported',
      );
    });

    it('rejects a passkey request upfront when the client has no passkey support', async () => {
      const fake = createFakeController([]);
      const { outcome } = await startFlow(
        { kind: 'enroll', method: 'passkey' },
        fake.controller,
        { passkey: undefined },
      );

      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'passkey_unsupported',
      );
      expect(fake.controller.refreshEnrolledCredentials).not.toHaveBeenCalled();
    });

    it('rejects upfront when the wallet cannot sign in', async () => {
      const fake = createFakeController([]);
      fake.controller.refreshEnrolledCredentials.mockRejectedValueOnce(
        new MfaError('authentication_required', 'locked'),
      );
      const { outcome } = await startFlow(EMAIL_ONLY, fake.controller);

      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'authentication_required',
      );
    });

    it('rejects with the code when the user closes the failure screen', async () => {
      const fake = createFakeController([]);
      fake.controller.beginCredentialEnrollment.mockRejectedValueOnce(
        new MfaError('max_identifiers_reached', 'full'),
      );
      const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitEmail', email: 'new@b.co' });
      await act(flow, { type: 'dismiss' });

      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'max_identifiers_reached',
      );
    });
  });

  it('stops after a cancel even when a call was in flight', async () => {
    const fake = createFakeController([activeEmail]);
    let finishVerification: () => void = () => undefined;
    fake.controller.completeCredentialVerification.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishVerification = () => resolve(buildToken('email_otp'));
        }),
    );
    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

    flow.dispatch({ type: 'submitCode', code: '123456' });
    await act(flow, { type: 'cancel' });
    const stateAtCancel = flow.getState();
    finishVerification();
    await flush();

    expect(flow.getState()).toBe(stateAtCancel);
    expect((await outcome).ok).toBe(false);
  });

  it('resolves as soon as the last step succeeds, with no screen after it', async () => {
    const fake = createFakeController([activeEmail]);
    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

    await act(flow, { type: 'submitCode', code: '123456' });
    await act(flow, { type: 'cancel' });

    expect((await outcome).ok).toBe(true);
  });

  it('rejects with the shown code when the host cancels on the failure screen', async () => {
    const fake = createFakeController([]);
    fake.controller.beginCredentialEnrollment.mockRejectedValueOnce(
      new MfaError('max_identifiers_reached', 'full'),
    );
    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

    await act(flow, { type: 'continue' });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });
    await act(flow, { type: 'cancel' });

    const result = await outcome;
    expect(result.ok || getMfaErrorCode(result.error)).toBe(
      'max_identifiers_reached',
    );
  });

  it('allows one silent recovery per step, not per flow', async () => {
    const fake = createFakeController([]);
    fake.controller.beginCredentialEnrollment.mockImplementationOnce(
      async () => {
        fake.setCredentials([providerEmail]);
        throw new MfaError('email_socially_verified', 'social');
      },
    );
    fake.controller.beginCredentialVerification.mockRejectedValueOnce(
      new MfaError('credential_not_enrolled', 'stale'),
    );
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

    await act(flow, { type: 'continue' });
    await act(flow, { type: 'submitEmail', email: 'me@gmail.com' });

    expect(fake.controller.refreshEnrolledCredentials).toHaveBeenCalledTimes(3);
    expect(flow.getState().step).toMatchObject({
      name: 'otp',
      purpose: 'verify',
      codeSent: true,
    });
  });

  it('announces a new code only once it was sent, not after recovering onto another method', async () => {
    const fake = createFakeController([activeEmail, authenticatorApp]);
    const { flow } = await startFlow(
      {
        kind: 'verifyOrEnroll',
        methods: ['email_otp', 'totp'],
        verifyWith: ['email_otp', 'totp'],
        verifyOnly: true,
      },
      fake.controller,
    );
    await act(flow, { type: 'choose', method: 'email_otp' });
    fake.controller.beginCredentialVerification.mockImplementationOnce(
      async () => {
        fake.setCredentials([authenticatorApp]);
        throw new MfaError('credential_not_enrolled', 'stale');
      },
    );

    await act(flow, { type: 'resend' });

    expect(flow.getState().step).toMatchObject({
      name: 'otp',
      method: 'totp',
    });
    expect(flow.getState().codeResent).toBeUndefined();
  });

  it('sends a new setup code when the user returns to the same email after the code died', async () => {
    const fake = createFakeController([]);
    fake.controller.completeCredentialEnrollment.mockRejectedValueOnce(
      new MfaError('flow_expired', 'expired'),
    );
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);
    await act(flow, { type: 'continue' });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });
    await act(flow, { type: 'submitCode', code: '111111' });
    expect(flow.getState().error).toBe('flow_expired');

    await act(flow, { type: 'back' });
    await act(flow, { type: 'submitEmail', email: 'new@b.co' });

    expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledTimes(2);
    expect(flow.getState()).toMatchObject({
      step: { name: 'otp', method: 'email_otp', codeSent: true },
      error: undefined,
    });
  });

  it('ignores actions while a call is in flight', async () => {
    const fake = createFakeController([activeEmail]);
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);

    flow.dispatch({ type: 'submitCode', code: '123456' });
    flow.dispatch({ type: 'submitCode', code: '123456' });
    await flush();

    expect(
      fake.controller.completeCredentialVerification,
    ).toHaveBeenCalledTimes(1);
  });

  describe('enroll', () => {
    it('sets up email from settings with no verification after', async () => {
      const fake = createFakeController([]);
      const { flow, outcome } = await startFlow(
        { kind: 'enroll', method: 'email_otp' },
        fake.controller,
      );

      expect(flow.getState().step).toMatchObject({ name: 'emailEntry' });
      await act(flow, { type: 'submitEmail', email: 'new@b.co' });
      await act(flow, { type: 'submitCode', code: '111111' });
      expect(
        fake.controller.beginCredentialVerification,
      ).not.toHaveBeenCalled();
      await expect(flow.result).resolves.toBeDefined();

      expect(await outcome).toMatchObject({ ok: true });
    });
  });

  describe('passkeys', () => {
    it('creates a passkey whose enrollment is the proof', async () => {
      const fake = createFakeController([]);
      const { flow, outcome } = await startFlow(
        { kind: 'verifyOrEnroll', methods: ['passkey'], verifyWith: 'passkey' },
        fake.controller,
      );

      await act(flow, { type: 'continue' });
      expect(passkeyAdapter.create).toHaveBeenCalled();
      expect(
        fake.controller.beginCredentialVerification,
      ).not.toHaveBeenCalled();
      await expect(flow.result).resolves.toBeDefined();

      expect(await outcome).toMatchObject({
        ok: true,
        value: { token: buildToken('passkey') },
      });
    });

    it('offers to try again when the password manager already holds a passkey', async () => {
      const fake = createFakeController([activeEmail]);
      fake.setSession(buildToken('email_otp'));
      passkeyAdapter.create.mockRejectedValueOnce(
        Object.assign(new Error('exists'), {
          mfaCode: 'passkey_already_exists',
        }),
      );
      const { flow } = await startFlow(
        { kind: 'enroll', method: 'passkey' },
        fake.controller,
      );

      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code: 'passkey_already_exists',
        canRetry: true,
      });

      const attempts = passkeyAdapter.create.mock.calls.length;
      await act(flow, { type: 'retry' });
      expect(passkeyAdapter.create).toHaveBeenCalledTimes(attempts + 1);
      await expect(flow.result).resolves.toBeDefined();
    });

    it('drops a session the server refused and confirms it is the user first', async () => {
      const fake = createFakeController([activeEmail]);
      fake.setSession(buildToken('email_otp'));
      fake.controller.beginCredentialEnrollment.mockRejectedValueOnce(
        new MfaError('aal2_required', 'verify first'),
      );
      const { flow } = await startFlow(
        { kind: 'enroll', method: 'passkey' },
        fake.controller,
      );

      await act(flow, { type: 'continue' });
      expect(fake.controller.clearVerificationSession).toHaveBeenCalled();
      expect(flow.getState().step).toMatchObject({
        name: 'otp',
        purpose: 'confirm',
        email: 'a@b.co',
      });
    });

    it('ends the flow when the system sheet is cancelled before any kit screen', async () => {
      const fake = createFakeController([passkey]);
      passkeyAdapter.get.mockRejectedValueOnce(
        Object.assign(new Error('cancelled'), {
          mfaCode: 'passkey_ceremony_cancelled',
        }),
      );
      const { flow, outcome } = await startFlow(
        { kind: 'verifyOrEnroll', methods: ['passkey'], verifyWith: 'passkey' },
        fake.controller,
      );

      expect(flow.getState().step).toStrictEqual({ name: 'idle' });
      const result = await outcome;
      expect(result.ok).toBe(false);
      expect(result.ok ? undefined : result.error).toMatchObject({
        mfaCode: 'flow_cancelled',
      });
    });

    it('shows the passkey retry screen when the system sheet fails for a non-cancel reason', async () => {
      const fake = createFakeController([passkey]);
      passkeyAdapter.get.mockClear();
      passkeyAdapter.get.mockRejectedValueOnce(new Error('hardware failed'));
      const { flow } = await startFlow(
        { kind: 'verifyOrEnroll', methods: ['passkey'], verifyWith: 'passkey' },
        fake.controller,
      );

      expect(flow.getState()).toMatchObject({
        step: { name: 'passkey', purpose: 'verify' },
        error: 'server_error',
      });

      await act(flow, { type: 'continue' });
      expect(passkeyAdapter.get).toHaveBeenCalledTimes(2);
      await expect(flow.result).resolves.toBeDefined();
    });
  });

  it('retries only what failed after a code was accepted', async () => {
    const fake = createFakeController([activeEmail]);
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);
    fake.controller.getVerificationToken.mockRejectedValueOnce(
      new MfaError('kratos_unavailable', 'down'),
    );

    await act(flow, { type: 'submitCode', code: '123456' });
    expect(flow.getState().error).toBe('kratos_unavailable');

    await act(flow, { type: 'retry' });
    expect(
      fake.controller.completeCredentialVerification,
    ).toHaveBeenCalledTimes(1);
    await expect(flow.result).resolves.toBeDefined();
  });

  it('does not offer a passkey to confirm with when the client has no passkey support', async () => {
    const fake = createFakeController([passkey]);
    const { outcome } = await startFlow(EMAIL_ONLY, fake.controller, {
      passkey: undefined,
    });

    const result = await outcome;
    expect(result.ok || getMfaErrorCode(result.error)).toBe(
      'passkey_unsupported',
    );
  });

  (
    [
      ['rate_limited', 'a cooldown'],
      ['flow_expired', 'an expired challenge'],
    ] as const
  ).forEach(([code, label]) => {
    it(`shows the failure screen for ${label} before any screen`, async () => {
      const fake = createFakeController([]);
      fake.controller.refreshEnrolledCredentials.mockRejectedValueOnce(
        new MfaError(code, 'no'),
      );
      const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code,
        canRetry: true,
      });

      await act(flow, { type: 'dismiss' });
      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(code);
    });
  });

  describe('errors only support can fix', () => {
    it('shows the failure screen without retry, and closes with the code', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.beginCredentialVerification.mockRejectedValueOnce(
        new MfaError('multi_primary_srp', 'unsupported wallet'),
      );
      const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller);

      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code: 'multi_primary_srp',
        canRetry: false,
      });

      await act(flow, { type: 'dismiss' });
      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'multi_primary_srp',
      );
    });
  });

  describe('error reporting', () => {
    it('reports a bug on our side with the step and operation', async () => {
      const fake = createFakeController([activeEmail]);
      const bug = new MfaError('invalid_response', 'bad shape');
      fake.controller.beginCredentialVerification.mockRejectedValueOnce(bug);
      const reportError = jest.fn();

      await startFlow(EMAIL_ONLY, fake.controller, { reportError });

      expect(reportError).toHaveBeenCalledWith(bug, {
        code: 'invalid_response',
        operation: 'vba.activate',
        step: 'otp',
      });
    });

    it('reports a request the planner rejects', async () => {
      const reportError = jest.fn();

      await startFlow(
        {
          kind: 'verifyOrEnroll',
          methods: ['email_otp'],
          verifyWith: 'passkey',
        },
        createFakeController([activeEmail]).controller,
        { reportError },
      );

      expect(reportError).toHaveBeenCalledWith(expect.any(MfaFlowError), {
        code: 'invalid_request',
        operation: 'vba.activate',
        step: 'idle',
      });
    });

    it('does not report a failure the server rules caused', async () => {
      const fake = createFakeController([activeEmail]);
      fake.controller.beginCredentialVerification.mockRejectedValueOnce(
        new MfaError('multi_primary_srp', 'unsupported wallet'),
      );
      const reportError = jest.fn();
      const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
        reportError,
      });

      expect(flow.getState().step).toMatchObject({
        name: 'failure',
        code: 'multi_primary_srp',
      });
      expect(reportError).not.toHaveBeenCalled();
    });
  });

  describe('authenticator app', () => {
    const TOTP_ONLY: MfaFlowRequest = {
      kind: 'verifyOrEnroll',
      methods: ['totp'],
      verifyWith: 'totp',
    };

    it('shows the setup, then completes it with the code from the app', async () => {
      const fake = createFakeController([]);
      const { flow, outcome } = await startFlow(
        { kind: 'enroll', method: 'totp' },
        fake.controller,
      );

      expect(flow.getState().step).toStrictEqual({
        name: 'totpSetup',
        ...TOTP_SETUP,
        secret: `${TOTP_SETUP.secret}1`,
        isRestart: false,
      });
      expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledWith({
        type: 'totp',
        reason: { operation: 'vba.activate' },
        maxSessionAgeMs: 120_000,
      });

      await act(flow, { type: 'continue' });
      expect(flow.getState().step).toStrictEqual({
        name: 'otp',
        purpose: 'setup',
        method: 'totp',
        codeSent: true,
      });

      // Back returns to the same setup, without starting another one.
      await act(flow, { type: 'back' });
      expect(flow.getState().step).toStrictEqual({
        name: 'totpSetup',
        ...TOTP_SETUP,
        secret: `${TOTP_SETUP.secret}1`,
        isRestart: false,
      });
      expect(fake.controller.beginCredentialEnrollment).toHaveBeenCalledTimes(
        1,
      );

      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitCode', code: '123456' });
      expect(fake.controller.completeCredentialEnrollment).toHaveBeenCalledWith(
        {
          flowId: 'enroll-1',
          proof: { type: 'totp', code: '123456' },
          reason: { operation: 'vba.activate' },
        },
      );
      expect(await outcome).toStrictEqual({
        ok: true,
        value: { credentials: [authenticatorApp] },
      });
    });

    it('offers to try again when the setup fails to start after confirming with email', async () => {
      const fake = createFakeController([activeEmail]);
      const { flow, outcome } = await startFlow(
        { kind: 'enroll', method: 'totp' },
        fake.controller,
      );
      // Adding a factor first confirms with the email.
      expect(flow.getState().step).toMatchObject({
        name: 'otp',
        purpose: 'confirm',
        method: 'email_otp',
      });
      fake.controller.beginCredentialEnrollment.mockRejectedValueOnce(
        new MfaError('server_error', 'down'),
      );

      await act(flow, { type: 'submitCode', code: '111111' });

      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code: 'server_error',
        canRetry: true,
      });
      // The accepted email code's screen is gone: nothing can resend it or
      // start an email setup.
      await act(flow, { type: 'resend' });
      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        1,
      );

      await act(flow, { type: 'retry' });

      expect(flow.getState().step).toMatchObject({ name: 'totpSetup' });
      expect(
        fake.controller.beginCredentialEnrollment,
      ).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'totp' }));
      await act(flow, { type: 'continue' });
      await act(flow, { type: 'submitCode', code: '123456' });
      expect(await outcome).toMatchObject({ ok: true });
    });

    it('restarts an expired setup with a new secret, flagged as such', async () => {
      const fake = createFakeController([]);
      const { flow } = await startFlow(
        { kind: 'enroll', method: 'totp' },
        fake.controller,
      );
      await act(flow, { type: 'continue' });
      fake.controller.completeCredentialEnrollment.mockRejectedValueOnce(
        new MfaError('flow_expired', 'expired'),
      );

      await act(flow, { type: 'submitCode', code: '123456' });

      expect(flow.getState().step).toStrictEqual({
        name: 'totpSetup',
        ...TOTP_SETUP,
        secret: `${TOTP_SETUP.secret}2`,
        isRestart: true,
      });
    });

    it('verifies with the code from the app, without sending anything', async () => {
      const fake = createFakeController([authenticatorApp]);
      const { flow, outcome } = await startFlow(TOTP_ONLY, fake.controller);

      expect(flow.getState().step).toStrictEqual({
        name: 'otp',
        purpose: 'verify',
        method: 'totp',
        email: undefined,
        codeSent: true,
      });
      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledWith({
        type: 'totp',
        reason: { operation: 'vba.activate' },
      });

      // There is nothing to resend: the app shows a new code.
      await act(flow, { type: 'resend' });
      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        1,
      );

      await act(flow, { type: 'submitCode', code: '654321' });
      expect(await outcome).toMatchObject({
        ok: true,
        value: { token: buildToken('totp') },
      });
    });

    it('starts a new verification when the old one expired and asks for a new code', async () => {
      const fake = createFakeController([authenticatorApp]);
      const { flow } = await startFlow(TOTP_ONLY, fake.controller);
      fake.controller.completeCredentialVerification.mockRejectedValueOnce(
        new MfaError('flow_expired', 'expired'),
      );

      await act(flow, { type: 'submitCode', code: '654321' });

      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        2,
      );
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', method: 'totp', codeSent: true },
        busy: false,
        error: 'flow_expired',
      });
    });

    it('starts a verification that failed to start again', async () => {
      const fake = createFakeController([authenticatorApp]);
      fake.controller.beginCredentialVerification.mockRejectedValueOnce(
        new MfaError('server_error', 'down'),
      );
      const { flow } = await startFlow(TOTP_ONLY, fake.controller);

      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', method: 'totp', codeSent: false },
        error: 'server_error',
      });

      await act(flow, { type: 'resend' });

      expect(fake.controller.beginCredentialVerification).toHaveBeenCalledTimes(
        2,
      );
      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', method: 'totp', codeSent: true },
        error: undefined,
      });
    });

    it('prefers the app over an email code when both can verify', async () => {
      const fake = createFakeController([activeEmail, authenticatorApp]);
      const { flow } = await startFlow(
        {
          kind: 'verifyOrEnroll',
          methods: ['email_otp', 'totp'],
          verifyWith: ['email_otp', 'totp'],
        },
        fake.controller,
      );

      expect(flow.getState().step).toStrictEqual({
        name: 'picker',
        purpose: 'verify',
        options: ['totp', 'email_otp'],
      });
    });
  });
});

describe('createMfaFlow analytics', () => {
  const sentEvents = (trackEvent: jest.Mock, name: string) =>
    trackEvent.mock.calls
      .filter(([event]) => event === name)
      .map(([, properties]) => properties);

  it('tracks the start, each new screen and the end of a flow', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent,
    });

    expect(trackEvent.mock.calls.map(([event]) => event)).toStrictEqual([
      'MFA Flow Status Updated',
      'MFA Step Viewed',
    ]);
    expect(sentEvents(trackEvent, 'MFA Step Viewed')[0]).toMatchObject({
      screen_name: 'otp',
      purpose: 'verify',
      method: 'email_otp',
    });

    await act(flow, { type: 'cancel' });

    expect(sentEvents(trackEvent, 'MFA Flow Status Updated')).toMatchObject([
      { status: 'started' },
      { status: 'cancelled', screen_name: 'otp' },
    ]);
  });

  it('tracks a completed flow', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    const { flow, outcome } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent,
    });

    await act(flow, { type: 'submitCode', code: '123456' });
    await outcome;

    expect(
      sentEvents(trackEvent, 'MFA Flow Status Updated').pop(),
    ).toMatchObject({ status: 'completed' });
  });

  it('tracks the method the user chooses', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail, passkey]);
    const { flow } = await startFlow(
      {
        kind: 'verifyOrEnroll',
        methods: ['email_otp', 'passkey'],
        verifyWith: ['email_otp', 'passkey'],
      },
      fake.controller,
      { trackEvent },
    );

    await act(flow, { type: 'choose', method: 'email_otp' });

    expect(sentEvents(trackEvent, 'MFA Method Selected')).toMatchObject([
      {
        method: 'email_otp',
        purpose: 'verify',
        methods_offered: ['passkey', 'email_otp'],
      },
    ]);
  });

  it('tracks a wrong code once, and again each time it appears', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    fake.controller.completeCredentialVerification
      .mockRejectedValueOnce(new MfaError('invalid_code', 'wrong'))
      .mockRejectedValueOnce(new MfaError('invalid_code', 'wrong'));
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent,
    });

    await act(flow, { type: 'submitCode', code: '111111' });
    expect(sentEvents(trackEvent, 'MFA Error Viewed')).toHaveLength(1);

    await act(flow, { type: 'submitCode', code: '222222' });
    expect(sentEvents(trackEvent, 'MFA Error Viewed')).toMatchObject([
      { error_code: 'invalid_code', error_type: 'incorrect_code' },
      { error_code: 'invalid_code', error_type: 'incorrect_code' },
    ]);
  });

  it('tracks no error while a cooldown shows as a countdown', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    fake.controller.beginCredentialVerification.mockRejectedValueOnce(
      new MfaError('otp_resend_cooldown', 'wait', { retryAfterMs: 30_000 }),
    );

    await startFlow(EMAIL_ONLY, fake.controller, { trackEvent });

    expect(sentEvents(trackEvent, 'MFA Error Viewed')).toHaveLength(0);
  });

  it('tracks the failure screen and what the user taps on it', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    fake.controller.beginCredentialVerification.mockRejectedValueOnce(
      new MfaError('multi_primary_srp', 'unsupported wallet'),
    );
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent,
    });

    await act(flow, { type: 'errorCtaClicked', cta: 'contact_support' });

    expect(sentEvents(trackEvent, 'MFA Error Viewed')).toMatchObject([
      {
        error_code: 'multi_primary_srp',
        screen_name: 'failure',
        can_retry: false,
      },
    ]);
    expect(sentEvents(trackEvent, 'MFA Error CTA Clicked')).toMatchObject([
      { error_code: 'multi_primary_srp', cta_type: 'contact_support' },
    ]);
  });

  it('tracks a CTA on the error of an inline screen', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    fake.controller.completeCredentialVerification.mockRejectedValueOnce(
      new MfaError('invalid_code', 'wrong'),
    );
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent,
    });
    await act(flow, { type: 'submitCode', code: '111111' });

    await act(flow, { type: 'errorCtaClicked', cta: 'learn_more' });

    expect(sentEvents(trackEvent, 'MFA Error CTA Clicked')).toMatchObject([
      { error_code: 'invalid_code', cta_type: 'learn_more' },
    ]);
  });

  it('flags each code the user asks for anew, so the code screen empties its boxes each time', async () => {
    const fake = createFakeController([activeEmail]);
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller);
    const codeResent: (boolean | undefined)[] = [];
    flow.subscribe(() => codeResent.push(flow.getState().codeResent));

    await act(flow, { type: 'resend' });
    await act(flow, { type: 'resend' });

    const newCodes = codeResent.filter(
      (value, index) => value && !codeResent[index - 1],
    );
    expect(newCodes).toHaveLength(2);
  });

  it('tracks each code the user asks for, and none after an expiry', async () => {
    const trackEvent = jest.fn();
    const fake = createFakeController([activeEmail]);
    fake.controller.completeCredentialVerification
      .mockRejectedValueOnce(new MfaError('flow_expired', 'expired'))
      .mockRejectedValueOnce(new MfaError('flow_expired', 'expired'));
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent,
    });

    await act(flow, { type: 'resend' });
    await act(flow, { type: 'submitCode', code: '111111' });
    await act(flow, { type: 'submitCode', code: '222222' });

    expect(
      sentEvents(trackEvent, 'MFA Code Resent').map(({ trigger }) => trigger),
    ).toStrictEqual(['user']);
  });

  it('keeps the flow running when analytics throws', async () => {
    const fake = createFakeController([activeEmail]);
    const { flow } = await startFlow(EMAIL_ONLY, fake.controller, {
      trackEvent: () => {
        throw new Error('analytics down');
      },
    });

    expect(flow.getState().step.name).toBe('otp');
  });

  describe('verify-only requests', () => {
    const EVERY_METHOD: MfaMethod[] = ['passkey', 'totp', 'email_otp'];
    const VERIFY_ONLY: MfaFlowRequest = {
      kind: 'verifyOrEnroll',
      methods: EVERY_METHOD,
      verifyWith: EVERY_METHOD,
      verifyOnly: true,
    };

    it('rejects upfront with no screen when the profile has nothing to verify with', async () => {
      const fake = createFakeController([]);
      const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);

      expect(flow.getState().step).toStrictEqual({ name: 'idle' });
      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'credential_not_enrolled',
      );
      expect(fake.controller.beginCredentialEnrollment).not.toHaveBeenCalled();
    });

    it('verifies with the one active method, fetching the credentials once and never setting anything up', async () => {
      const fake = createFakeController([providerEmail]);
      const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);

      expect(flow.getState().step).toStrictEqual({
        name: 'otp',
        purpose: 'verify',
        method: 'email_otp',
        email: undefined,
        codeSent: true,
      });

      await act(flow, { type: 'submitCode', code: '123456' });

      expect((await outcome).ok).toBe(true);
      expect(fake.controller.refreshEnrolledCredentials).toHaveBeenCalledTimes(
        1,
      );
      expect(fake.controller.beginCredentialEnrollment).not.toHaveBeenCalled();
    });

    it('does not need a passkey adapter when another method can verify', async () => {
      const fake = createFakeController([providerEmail]);
      const { flow } = await startFlow(VERIFY_ONLY, fake.controller, {
        passkey: undefined,
      });

      expect(flow.getState().step).toMatchObject({
        name: 'otp',
        method: 'email_otp',
      });
    });

    it('offers a picker when several methods are active', async () => {
      const fake = createFakeController([activeEmail, authenticatorApp]);
      const { flow } = await startFlow(VERIFY_ONLY, fake.controller);

      expect(flow.getState().step).toMatchObject({
        name: 'picker',
        purpose: 'verify',
        options: ['totp', 'email_otp'],
      });
    });

    it('rejects with flow_cancelled and skips the passkey retry screen when the sheet is cancelled before any kit screen', async () => {
      const fake = createFakeController([passkey]);
      passkeyAdapter.get.mockRejectedValueOnce(
        new MfaFlowError('passkey_ceremony_cancelled'),
      );

      const { flow, outcome } = await startFlow(
        {
          kind: 'verifyOrEnroll',
          methods: ['passkey'],
          verifyWith: ['passkey'],
          verifyOnly: true,
        },
        fake.controller,
      );

      expect(flow.getState().step).toStrictEqual({ name: 'idle' });
      const result = await outcome;
      expect(result.ok).toBe(false);
      expect(result.ok ? undefined : result.error).toMatchObject({
        mfaCode: 'flow_cancelled',
      });
    });

    it.each(PASSKEY_FAILURES)(
      'returns to the picker when the passkey chosen there fails (%s), to try again or use another method',
      async (code) => {
        const fake = createFakeController([passkey, authenticatorApp]);
        passkeyAdapter.get.mockClear();
        passkeyAdapter.get.mockRejectedValueOnce(new MfaFlowError(code));

        const { flow, outcome } = await startFlow(
          {
            kind: 'verifyOrEnroll',
            methods: ['passkey', 'totp'],
            verifyWith: ['passkey', 'totp'],
            verifyOnly: true,
          },
          fake.controller,
        );
        expect(flow.getState().step).toMatchObject({ name: 'picker' });

        await act(flow, { type: 'choose', method: 'passkey' });
        expect(flow.getState()).toMatchObject({
          step: { name: 'picker', options: ['passkey', 'totp'] },
          error: code,
          busy: false,
        });

        await act(flow, { type: 'choose', method: 'passkey' });
        expect(passkeyAdapter.get).toHaveBeenCalledTimes(2);
        expect((await outcome).ok).toBe(true);
      },
    );

    it('lets the user switch to another method after the passkey fails on the picker', async () => {
      const fake = createFakeController([passkey, authenticatorApp]);
      passkeyAdapter.get.mockRejectedValueOnce(
        new MfaFlowError('passkey_ceremony_cancelled'),
      );
      const { flow } = await startFlow(
        {
          kind: 'verifyOrEnroll',
          methods: ['passkey', 'totp'],
          verifyWith: ['passkey', 'totp'],
          verifyOnly: true,
        },
        fake.controller,
      );

      await act(flow, { type: 'choose', method: 'passkey' });
      await act(flow, { type: 'choose', method: 'totp' });

      expect(flow.getState()).toMatchObject({
        step: { name: 'otp', method: 'totp' },
        error: undefined,
      });
    });

    describe('back from a code chosen on the picker', () => {
      const CODE_METHODS: ('totp' | 'email_otp')[] = ['totp', 'email_otp'];

      it.each(CODE_METHODS)(
        'returns to the picker from the %s code, without ending the flow',
        async (method) => {
          const fake = createFakeController([activeEmail, authenticatorApp]);
          const { flow, outcome } = await startFlow(
            VERIFY_ONLY,
            fake.controller,
          );
          const settled = jest.fn();
          outcome.then(settled, settled);

          await act(flow, { type: 'choose', method });
          expect(flow.getState()).toMatchObject({
            step: { name: 'otp', purpose: 'verify', method },
            canGoBack: true,
          });

          await act(flow, { type: 'back' });
          expect(flow.getState()).toMatchObject({
            step: {
              name: 'picker',
              purpose: 'verify',
              options: ['totp', 'email_otp'],
            },
            canGoBack: false,
            busy: false,
          });
          await flush();
          expect(settled).not.toHaveBeenCalled();
        },
      );

      it('lets the user choose another method after going back', async () => {
        const fake = createFakeController([activeEmail, authenticatorApp]);
        const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);

        await act(flow, { type: 'choose', method: 'email_otp' });
        await act(flow, { type: 'back' });
        await act(flow, { type: 'choose', method: 'totp' });
        await act(flow, { type: 'submitCode', code: '123456' });

        expect(
          fake.controller.completeCredentialVerification,
        ).toHaveBeenCalledWith(
          expect.objectContaining({
            flowId: 'verify-2',
            proof: { type: 'totp', code: '123456' },
          }),
        );
        expect((await outcome).ok).toBe(true);
      });

      it('returns to the code already sent when the same method is chosen again, without sending another email', async () => {
        const fake = createFakeController([activeEmail, authenticatorApp]);
        const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);

        await act(flow, { type: 'choose', method: 'email_otp' });
        await act(flow, { type: 'back' });
        await act(flow, { type: 'choose', method: 'email_otp' });

        expect(
          fake.controller.beginCredentialVerification,
        ).toHaveBeenCalledTimes(1);
        expect(flow.getState()).toMatchObject({
          step: {
            name: 'otp',
            purpose: 'verify',
            method: 'email_otp',
            email: activeEmail.email,
            codeSent: true,
          },
          canGoBack: true,
        });

        await act(flow, { type: 'submitCode', code: '123456' });
        expect(
          fake.controller.completeCredentialVerification,
        ).toHaveBeenCalledWith(expect.objectContaining({ flowId: 'verify-1' }));
        expect((await outcome).ok).toBe(true);
      });

      it('sends a new code when the one left behind had expired', async () => {
        const fake = createFakeController([activeEmail, authenticatorApp]);
        fake.controller.completeCredentialVerification.mockRejectedValueOnce(
          new MfaError('flow_expired', 'expired'),
        );
        const { flow } = await startFlow(VERIFY_ONLY, fake.controller);

        await act(flow, { type: 'choose', method: 'email_otp' });
        await act(flow, { type: 'submitCode', code: '123456' });
        expect(flow.getState().error).toBe('flow_expired');

        await act(flow, { type: 'back' });
        await act(flow, { type: 'choose', method: 'email_otp' });

        expect(
          fake.controller.beginCredentialVerification,
        ).toHaveBeenCalledTimes(2);
        expect(flow.getState()).toMatchObject({
          step: { name: 'otp', method: 'email_otp', codeSent: true },
          error: undefined,
        });
      });

      it('keeps the authenticator challenge that restarted after expiring', async () => {
        const fake = createFakeController([activeEmail, authenticatorApp]);
        fake.controller.completeCredentialVerification.mockRejectedValueOnce(
          new MfaError('flow_expired', 'expired'),
        );
        const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);

        await act(flow, { type: 'choose', method: 'totp' });
        await act(flow, { type: 'submitCode', code: '123456' });
        expect(flow.getState().error).toBe('flow_expired');
        expect(
          fake.controller.beginCredentialVerification,
        ).toHaveBeenCalledTimes(2);

        await act(flow, { type: 'back' });
        await act(flow, { type: 'choose', method: 'totp' });
        await act(flow, { type: 'submitCode', code: '654321' });

        expect(
          fake.controller.beginCredentialVerification,
        ).toHaveBeenCalledTimes(2);
        expect(
          fake.controller.completeCredentialVerification,
        ).toHaveBeenLastCalledWith(
          expect.objectContaining({ flowId: 'verify-2' }),
        );
        expect((await outcome).ok).toBe(true);
      });

      it('returns to the "confirm it\'s you" picker the same way', async () => {
        const fake = createFakeController([activeEmail, passkey]);
        const { flow } = await startFlow(
          { kind: 'enroll', method: 'totp' },
          fake.controller,
        );
        expect(flow.getState().step).toMatchObject({
          name: 'picker',
          purpose: 'confirm',
        });

        await act(flow, { type: 'choose', method: 'email_otp' });
        await act(flow, { type: 'back' });

        expect(flow.getState().step).toMatchObject({
          name: 'picker',
          purpose: 'confirm',
          options: ['passkey', 'email_otp'],
        });
      });

      it('cannot go back from the code of the only method: leaving it cancels', async () => {
        const fake = createFakeController([providerEmail]);
        const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);
        expect(flow.getState()).toMatchObject({
          step: { name: 'otp', purpose: 'verify' },
          canGoBack: false,
        });

        await act(flow, { type: 'back' });
        expect(flow.getState().step).toMatchObject({ name: 'otp' });

        await act(flow, { type: 'cancel' });
        const result = await outcome;
        expect(result.ok || getMfaErrorCode(result.error)).toBe(
          'flow_cancelled',
        );
      });

      it('goes back from a setup code to its setup, not to an earlier picker', async () => {
        const fake = createFakeController([activeEmail, passkey]);
        const { flow } = await startFlow(
          { kind: 'enroll', method: 'totp' },
          fake.controller,
        );

        await act(flow, { type: 'choose', method: 'email_otp' });
        await act(flow, { type: 'submitCode', code: '123456' });
        expect(flow.getState().step).toMatchObject({ name: 'totpSetup' });

        await act(flow, { type: 'continue' });
        expect(flow.getState()).toMatchObject({
          step: { name: 'otp', purpose: 'setup', method: 'totp' },
          canGoBack: true,
        });
        await act(flow, { type: 'back' });
        expect(flow.getState().step).toMatchObject({ name: 'totpSetup' });
      });
    });

    it('fails instead of setting up when the profile loses its method mid-flow', async () => {
      const fake = createFakeController([providerEmail]);
      fake.controller.completeCredentialVerification.mockImplementationOnce(
        async () => {
          fake.setCredentials([]);
          throw new MfaError('credential_not_enrolled', 'stale');
        },
      );
      const { flow, outcome } = await startFlow(VERIFY_ONLY, fake.controller);

      await act(flow, { type: 'submitCode', code: '123456' });

      expect(flow.getState().step).toStrictEqual({
        name: 'failure',
        code: 'credential_not_enrolled',
        canRetry: false,
      });
      expect(fake.controller.beginCredentialEnrollment).not.toHaveBeenCalled();

      await act(flow, { type: 'dismiss' });
      const result = await outcome;
      expect(result.ok || getMfaErrorCode(result.error)).toBe(
        'credential_not_enrolled',
      );
    });
  });
});

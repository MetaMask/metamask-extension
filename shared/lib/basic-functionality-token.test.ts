import {
  gateOnBasicFunctionality,
  getBasicFunctionalityToken,
} from './basic-functionality-token';

describe('getBasicFunctionalityToken', () => {
  it('returns a token when useExternalServices is true', () => {
    expect(
      getBasicFunctionalityToken({ useExternalServices: true }),
    ).toBeDefined();
  });

  it('returns the same token on every call', () => {
    expect(getBasicFunctionalityToken({ useExternalServices: true })).toBe(
      getBasicFunctionalityToken({ useExternalServices: true }),
    );
  });

  it('returns undefined when useExternalServices is false', () => {
    expect(
      getBasicFunctionalityToken({ useExternalServices: false }),
    ).toBeUndefined();
  });

  it('returns undefined when useExternalServices is undefined', () => {
    expect(getBasicFunctionalityToken({})).toBeUndefined();
    expect(
      getBasicFunctionalityToken({ useExternalServices: undefined }),
    ).toBeUndefined();
  });
});

describe('gateOnBasicFunctionality', () => {
  it('runs with the token while the setting is on', () => {
    const run = jest.fn().mockReturnValue('ran');
    const token = getBasicFunctionalityToken({ useExternalServices: true });

    const gated = gateOnBasicFunctionality(() => token, run, 'off');

    expect(gated()).toBe('ran');
    expect(run).toHaveBeenCalledWith(token);
  });

  it('returns the off value without running while the setting is off', () => {
    const run = jest.fn();

    const gated = gateOnBasicFunctionality(() => undefined, run, 'off');

    expect(gated()).toBe('off');
    expect(run).not.toHaveBeenCalled();
  });

  it('re-reads the token on every call', () => {
    let preferences = { useExternalServices: true };
    const gated = gateOnBasicFunctionality(
      () => getBasicFunctionalityToken(preferences),
      () => 'on',
      'off',
    );

    expect(gated()).toBe('on');
    preferences = { useExternalServices: false };
    expect(gated()).toBe('off');
  });
});

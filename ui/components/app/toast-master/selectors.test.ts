import { StorageWriteErrorType } from '../../../../shared/constants/errors';
import {
  selectIsShieldEndingToastVisible,
  selectIsShieldPausedToastVisible,
  selectStorageWriteErrorType,
} from './selectors';

jest.mock('../../../../shared/lib/shield', () => ({
  getIsShieldSubscriptionPaused: jest.fn(() => false),
  getIsShieldSubscriptionEndingSoon: jest.fn(() => false),
}));

jest.mock('../../../selectors/subscription', () => ({
  getUserSubscriptions: jest.fn(() => ({ subscriptions: [] })),
}));

const { getIsShieldSubscriptionPaused, getIsShieldSubscriptionEndingSoon } =
  jest.requireMock('../../../../shared/lib/shield') as {
    getIsShieldSubscriptionPaused: jest.Mock;
    getIsShieldSubscriptionEndingSoon: jest.Mock;
  };

describe('#selectIsShieldPausedToastVisible', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getIsShieldSubscriptionPaused.mockReturnValue(false);
  });

  it('returns false when the toast preference was already dismissed', () => {
    const result = selectIsShieldPausedToastVisible({
      metamask: {
        shieldPausedToastLastClickedOrClosed: Date.now(),
      },
    });

    expect(result).toBe(false);
    expect(getIsShieldSubscriptionPaused).not.toHaveBeenCalled();
  });

  it('returns false when preference is open but subscription is not paused', () => {
    const result = selectIsShieldPausedToastVisible({
      metamask: {
        shieldPausedToastLastClickedOrClosed: null,
      },
    });

    expect(result).toBe(false);
  });

  it('returns true when preference is open and subscription is paused', () => {
    getIsShieldSubscriptionPaused.mockReturnValue(true);

    const result = selectIsShieldPausedToastVisible({
      metamask: {
        shieldPausedToastLastClickedOrClosed: null,
      },
    });

    expect(result).toBe(true);
  });
});

describe('#selectIsShieldEndingToastVisible', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getIsShieldSubscriptionEndingSoon.mockReturnValue(false);
  });

  it('returns false when the toast preference was already dismissed', () => {
    const result = selectIsShieldEndingToastVisible({
      metamask: {
        shieldEndingToastLastClickedOrClosed: Date.now(),
      },
    });

    expect(result).toBe(false);
    expect(getIsShieldSubscriptionEndingSoon).not.toHaveBeenCalled();
  });

  it('returns false when preference is open but coverage is not ending soon', () => {
    const result = selectIsShieldEndingToastVisible({
      metamask: {
        shieldEndingToastLastClickedOrClosed: null,
      },
    });

    expect(result).toBe(false);
  });

  it('returns true when preference is open and coverage is ending soon', () => {
    getIsShieldSubscriptionEndingSoon.mockReturnValue(true);

    const result = selectIsShieldEndingToastVisible({
      metamask: {
        shieldEndingToastLastClickedOrClosed: null,
      },
    });

    expect(result).toBe(true);
  });
});

describe('#selectStorageWriteErrorType', () => {
  it('returns null when storageWriteErrorType is not set', () => {
    const state = {
      metamask: {},
    };

    const result = selectStorageWriteErrorType(state);

    expect(result).toBeNull();
  });

  it('returns StorageWriteErrorType.Default when storageWriteErrorType is default', () => {
    const state = {
      metamask: {
        storageWriteErrorType: StorageWriteErrorType.Default,
      },
    };

    const result = selectStorageWriteErrorType(state);

    expect(result).toBe(StorageWriteErrorType.Default);
  });

  it('returns StorageWriteErrorType.FileErrorNoSpace when storageWriteErrorType is file-error-no-space', () => {
    const state = {
      metamask: {
        storageWriteErrorType: StorageWriteErrorType.FileErrorNoSpace,
      },
    };

    const result = selectStorageWriteErrorType(state);

    expect(result).toBe(StorageWriteErrorType.FileErrorNoSpace);
  });
});

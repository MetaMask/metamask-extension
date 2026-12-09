/* eslint-disable @typescript-eslint/naming-convention */
import type { PushAnalyticsPayload } from '@metamask/notification-services-controller/push-services';
// Mocha's global `it` type lacks `.each`, so use Jest's typed `it`.
import { it } from '@jest/globals';
import { onPushNotificationClicked } from '.';

jest.mock('../../platforms/extension', () =>
  jest.fn().mockImplementation(() => ({
    getExtensionURL: jest
      .fn()
      .mockReturnValue('chrome-extension://id/home.html'),
  })),
);

const mockOpenWindow = jest.fn().mockResolvedValue(null);

beforeAll(() => {
  Object.assign(globalThis, { clients: { openWindow: mockOpenWindow } });
});

beforeEach(() => {
  mockOpenWindow.mockClear();
});

describe('onPushNotificationClicked', () => {
  const makeEvent = (
    notificationId = 'event-id',
    overrides: Record<string, unknown> = {},
  ): NotificationEvent =>
    ({
      notification: {
        close: jest.fn(),
        data: { notification_id: notificationId },
        ...overrides,
      },
      waitUntil: jest.fn(),
    }) as unknown as NotificationEvent;

  it('uses provided payload notification_id for navigation', async () => {
    const event = makeEvent();
    const payload: PushAnalyticsPayload = {
      notification_id: 'payload-id',
      notification_type: 'wallet_activity',
      notification_subtype: 'eth_received',
    };

    await onPushNotificationClicked(event, payload);

    expect(event.notification.close).toHaveBeenCalled();
    expect(mockOpenWindow).toHaveBeenCalledWith(
      'chrome-extension://id/home.html#notifications/payload-id',
    );
  });

  it('falls back to event.notification.data when no payload given', async () => {
    const event = makeEvent('event-id');

    await onPushNotificationClicked(event);

    expect(event.notification.close).toHaveBeenCalled();
    expect(mockOpenWindow).toHaveBeenCalledWith(
      'chrome-extension://id/home.html#notifications/event-id',
    );
  });

  it('prefers the payload over event.notification.data when both are present', async () => {
    const event = makeEvent('event-id');
    const payload: PushAnalyticsPayload = {
      notification_id: 'payload-id',
      notification_type: 'wallet_activity',
      notification_subtype: 'eth_incoming',
    };

    await onPushNotificationClicked(event, payload);

    expect(mockOpenWindow).toHaveBeenCalledWith(
      'chrome-extension://id/home.html#notifications/payload-id',
    );
  });

  it.each([
    [
      'wallet_activity with chain context',
      {
        notification_id: 'activity-id',
        notification_type: 'wallet_activity',
        notification_subtype: 'eth_received',
        chain_id: 1,
      },
    ],
    [
      'platform notification carrying a deeplink',
      {
        notification_id: 'platform-id',
        notification_type: 'platform_notification',
        notification_subtype: 'announcement',
        deeplink: 'https://metamask.io/announcement',
      },
    ],
    [
      'free-form producer type',
      {
        notification_id: 'custom-id',
        notification_type: 'custom_team_type',
        notification_subtype: '',
      },
    ],
  ] as [string, PushAnalyticsPayload][])(
    'routes %s to the notification detail view for its id',
    async (_label, payload) => {
      const event = makeEvent();

      await onPushNotificationClicked(event, payload);

      // Routing is decided solely by notification_id; the type, subtype,
      // chain_id and deeplink fields do not change the destination.
      expect(mockOpenWindow).toHaveBeenCalledTimes(1);
      expect(mockOpenWindow).toHaveBeenCalledWith(
        `chrome-extension://id/home.html#notifications/${payload.notification_id}`,
      );
    },
  );

  it('passes the openWindow promise to event.waitUntil', async () => {
    const event = makeEvent('event-id');
    const openWindowPromise = Promise.resolve(null);
    mockOpenWindow.mockReturnValueOnce(openWindowPromise);

    await onPushNotificationClicked(event);

    expect(event.waitUntil).toHaveBeenCalledWith(openWindowPromise);
  });

  describe('invalid or malformed payloads', () => {
    it('navigates to an undefined id when the payload omits notification_id', async () => {
      const event = makeEvent('event-id');
      // A producer can omit the id even though the type requires it; assert
      // the current behavior so a regression is visible.
      const malformedPayload = {
        notification_type: 'wallet_activity',
        notification_subtype: 'eth_received',
      } as unknown as PushAnalyticsPayload;

      await onPushNotificationClicked(event, malformedPayload);

      expect(mockOpenWindow).toHaveBeenCalledWith(
        'chrome-extension://id/home.html#notifications/undefined',
      );
    });

    it('closes the notification but does not navigate when neither payload nor event data exist', async () => {
      const event = makeEvent(undefined, { data: undefined });

      await expect(onPushNotificationClicked(event)).rejects.toThrow();

      expect(event.notification.close).toHaveBeenCalled();
      expect(mockOpenWindow).not.toHaveBeenCalled();
    });
  });
});

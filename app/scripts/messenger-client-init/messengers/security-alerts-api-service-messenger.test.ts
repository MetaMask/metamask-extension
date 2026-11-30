import { Messenger } from '@metamask/messenger';
import { getRootMessenger } from '../../lib/messenger';
import { getSecurityAlertsApiServiceMessenger } from './security-alerts-api-service-messenger';

describe('getSecurityAlertsApiServiceMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();

    expect(getSecurityAlertsApiServiceMessenger(messenger)).toBeInstanceOf(
      Messenger,
    );
  });
});

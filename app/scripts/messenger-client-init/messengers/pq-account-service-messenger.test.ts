import { Messenger } from '@metamask/messenger';
import { getRootMessenger } from '../../lib/messenger';
import { getPQAccountServiceMessenger } from './pq-account-service-messenger';

describe('getPQAccountServiceMessenger', () => {
  it('returns a restricted messenger', () => {
    const messenger = getRootMessenger<never, never>();

    expect(getPQAccountServiceMessenger(messenger)).toBeInstanceOf(Messenger);
  });
});

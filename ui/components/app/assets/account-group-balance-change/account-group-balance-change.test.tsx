import React from 'react';
import configureMockStore from 'redux-mock-store';
import mockState from '../../../../../test/data/mock-state.json';
import { renderWithProvider } from '../../../../../test/lib/render-helpers-navigate';
import { getPrivacyMode } from '../../../../selectors';
import { AccountGroupBalanceChange } from './account-group-balance-change';

const mockStore = configureMockStore()(mockState);

jest.mock('../../../../selectors');

describe('AccountGroupBalanceChange', () => {
  const arrange = (privacyMode = false) => {
    jest.mocked(getPrivacyMode).mockReturnValue(privacyMode);
  };

  const renderComponent = () =>
    renderWithProvider(
      <AccountGroupBalanceChange amountChange={200} percentChange={0.1} />,
      mockStore,
    );

  const actAssertTextContent = (props: { value: string; percent: string }) => {
    const { getByTestId } = renderComponent();

    expect(getByTestId('account-group-balance-change-value')).toHaveTextContent(
      props.value,
    );
    expect(
      getByTestId('account-group-balance-change-percentage'),
    ).toHaveTextContent(props.percent);
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders amount and percent when privacyMode is off', () => {
    arrange(false);
    actAssertTextContent({
      value: '+$200.00',
      percent: '(+10.00%)',
    });
  });

  it('renders masked when privacyMode is on', () => {
    arrange(true);
    actAssertTextContent({
      value: '••••••••••',
      percent: '••••••••••',
    });
  });
});

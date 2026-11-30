import {
  Box,
  Text,
  Container,
  Footer,
  Button,
  Input,
} from '@metamask/snaps-sdk/jsx';
import { act, fireEvent, waitFor } from '@testing-library/react';
import { BackgroundColor } from '../../../../helpers/constants/design-system';
import * as backgroundConnection from '../../../../store/background-connection';
import { enLocale as messages } from '../../../../../test/lib/i18n-helpers';
import { renderInterface, MOCK_INTERFACE_ID, MOCK_SNAP_ID } from './test-utils';

jest.mock('../../../../store/background-connection', () => ({
  ...jest.requireActual('../../../../store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

const { submitRequestToBackground } = jest.mocked(backgroundConnection);

describe('SnapUIRenderer', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('renders loading state', () => {
    const { container } = renderInterface(null);

    expect(container.querySelector('.pulse-loader')).toBeVisible();
  });

  it('supports the contentBackgroundColor prop', () => {
    const { container } = renderInterface(
      Container({
        children: [
          Box({ children: Text({ children: 'Hello world!' }) }),
          Footer({ children: Button({ children: 'Foo' }) }),
        ],
      }),
      {
        useFooter: true,
        contentBackgroundColor: BackgroundColor.backgroundDefault,
      },
    );

    expect(
      container.getElementsByClassName(
        'mm-box--background-color-background-default',
      ),
    ).toHaveLength(1);
  });

  it('supports container backgrounds', () => {
    const { container } = renderInterface(
      Container({
        backgroundColor: 'alternative',
        children: [
          Box({ children: Text({ children: 'Hello world!' }) }),
          Footer({ children: Button({ children: 'Foo' }) }),
        ],
      }),
      {
        useFooter: true,
      },
    );

    expect(
      container.getElementsByClassName(
        'mm-box snap-ui-renderer__content mm-box--background-color-background-default',
      ),
    ).toHaveLength(1);
  });

  it('renders footer actions and calls onCancel when canceled', () => {
    const onCancel = jest.fn();
    const { getByRole, getByText } = renderInterface(
      Container({
        children: [
          Box({ children: Text({ children: 'Hello world!' }) }),
          Footer({ children: Button({ children: 'Foo' }) }),
        ],
      }),
      { useFooter: true, onCancel },
    );

    expect(getByText('Hello world!')).toBeVisible();
    expect(getByRole('button', { name: /\bFoo$/u })).toBeVisible();

    fireEvent.click(getByRole('button', { name: messages.cancel.message }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('supports interactive inputs', () => {
    const { getByRole } = renderInterface(
      Box({ children: Input({ name: 'input' }) }),
    );

    const input = getByRole('textbox');
    fireEvent.change(input, { target: { value: 'a' } });

    expect(submitRequestToBackground).toHaveBeenNthCalledWith(
      1,
      'SnapInterfaceController:updateInterfaceState',
      [MOCK_INTERFACE_ID, { input: 'a' }],
    );

    expect(submitRequestToBackground).toHaveBeenNthCalledWith(
      2,
      'SnapController:handleRequest',
      [
        {
          handler: 'onUserInput',
          origin: 'metamask',
          request: {
            jsonrpc: '2.0',
            method: ' ',
            params: {
              event: { name: 'input', type: 'InputChangeEvent', value: 'a' },
              id: MOCK_INTERFACE_ID,
            },
          },
          snapId: MOCK_SNAP_ID,
        },
      ],
    );
  });

  it('prefills interactive inputs with existing state', () => {
    const { getByRole } = renderInterface(
      Box({ children: Input({ name: 'input' }) }),
      { state: { input: 'bar' } },
    );

    expect(getByRole('textbox')).toHaveValue('bar');
  });

  it('re-focuses input after re-render', async () => {
    const { getAllByRole, getByRole, updateInterface } = renderInterface(
      Box({ children: Input({ name: 'input' }) }),
    );

    const input = getByRole('textbox');
    act(() => {
      input.focus();
    });
    expect(input).toHaveFocus();

    await act(async () => {
      updateInterface(
        Box({
          children: [Input({ name: 'input' }), Input({ name: 'input2' })],
        }),
      );
    });

    await waitFor(() => {
      const inputs = getAllByRole('textbox');
      expect(inputs).toHaveLength(2);
      expect(inputs[0]).toHaveFocus();
    });
  });

  it('re-syncs state when the interface changes', async () => {
    const { getAllByRole, updateInterface } = renderInterface(
      Box({ children: Input({ name: 'input' }) }),
    );

    await act(async () => {
      updateInterface(
        Box({
          children: [Input({ name: 'input' }), Input({ name: 'input2' })],
        }),
        { input: 'bar', input2: 'foo' },
      );
    });

    await waitFor(() => {
      const inputsAfterRerender = getAllByRole('textbox');
      expect(inputsAfterRerender).toHaveLength(2);
      expect(inputsAfterRerender[0].value).toStrictEqual('bar');
      expect(inputsAfterRerender[1].value).toStrictEqual('foo');
    });
  });
});

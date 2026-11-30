import { Box, DateTimePicker, Field } from '@metamask/snaps-sdk/jsx';
import { act, fireEvent, screen, within } from '@testing-library/react';
import * as backgroundConnection from '../../../../../store/background-connection';
import { MOCK_INTERFACE_ID, renderInterface } from '../test-utils';

jest.mock('../../../../../store/background-connection', () => ({
  ...jest.requireActual('../../../../../store/background-connection'),
  submitRequestToBackground: jest.fn(),
}));

const { submitRequestToBackground } = jest.mocked(backgroundConnection);

// 2024-01-15 — used by fake timers so "today" is consistent across all tests.
const FIXED_DATE = new Date('2024-01-15T10:00:00.000Z');

describe('SnapUIDateTimePicker', () => {
  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(FIXED_DATE);
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('shows the field label and validation error alongside the picker', async () => {
    renderInterface(
      Field({
        label: 'Select date and time',
        error: 'Choose a future date',
        children: DateTimePicker({ name: 'date-time-picker' }),
      }),
    );
    await screen.findByRole('textbox');

    expect(screen.getByText('Select date and time')).toBeVisible();
    expect(screen.getByText('Choose a future date')).toBeVisible();
  });

  describe('functionality', () => {
    it('open and click OK without interaction → today is committed and shown in input', async () => {
      renderInterface(
        Box({ children: DateTimePicker({ name: 'picker', type: 'date' }) }),
      );
      await screen.findByRole('textbox', { hidden: true });

      act(() => {
        fireEvent.click(screen.getByRole('textbox', { hidden: true }));
      });

      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /ok/iu }));
      });

      expect(submitRequestToBackground).toHaveBeenCalledWith(
        'SnapInterfaceController:updateInterfaceState',
        [MOCK_INTERFACE_ID, { picker: expect.stringMatching(/^2024-01-15/u) }],
      );
      expect(screen.getByRole('textbox', { hidden: true })).toHaveValue(
        '01/15/2024',
      );
    });

    it('open, select a date, click OK → commits the selected date', async () => {
      renderInterface(
        Box({ children: DateTimePicker({ name: 'picker', type: 'date' }) }),
      );
      await screen.findByRole('textbox', { hidden: true });

      act(() => {
        fireEvent.click(screen.getByRole('textbox', { hidden: true }));
      });

      act(() => {
        fireEvent.click(
          within(screen.getByRole('dialog')).getByRole('gridcell', {
            name: '5',
          }),
        );
        fireEvent.click(screen.getByRole('button', { name: /ok/iu }));
      });

      expect(submitRequestToBackground).toHaveBeenCalledWith(
        'SnapInterfaceController:updateInterfaceState',
        [MOCK_INTERFACE_ID, { picker: expect.stringMatching(/^2024-01-05/u) }],
      );
    });

    it('set value, open, clear → clears to null immediately', async () => {
      renderInterface(
        Box({
          children: DateTimePicker({ name: 'picker', type: 'datetime' }),
        }),
        { state: { picker: '2024-01-05T14:30:00.000Z' } },
      );
      await screen.findByRole('textbox', { hidden: true });

      act(() => {
        fireEvent.click(screen.getByRole('textbox', { hidden: true }));
      });

      act(() => {
        fireEvent.click(screen.getByRole('button', { name: /clear/iu }));
      });

      expect(submitRequestToBackground).toHaveBeenCalledWith(
        'SnapInterfaceController:updateInterfaceState',
        [MOCK_INTERFACE_ID, { picker: null }],
      );
    });

    it('set value → input shows formatted date', async () => {
      renderInterface(
        Box({ children: DateTimePicker({ name: 'picker', type: 'date' }) }),
        { state: { picker: '2024-01-05T14:30:00.000Z' } },
      );
      await screen.findByRole('textbox', { hidden: true });

      expect(screen.getByRole('textbox')).toHaveValue('01/05/2024');
    });

    it('discards an unconfirmed date when the picker is reopened', async () => {
      renderInterface(
        Box({ children: DateTimePicker({ name: 'picker', type: 'date' }) }),
      );
      const picker = await screen.findByRole('textbox', { hidden: true });

      act(() => {
        fireEvent.click(picker);
      });
      act(() => {
        fireEvent.click(
          within(screen.getByRole('dialog')).getByRole('gridcell', {
            name: '5',
          }),
        );
        fireEvent.click(screen.getByRole('button', { name: /cancel/iu }));
      });

      expect(submitRequestToBackground).not.toHaveBeenCalledWith(
        'SnapInterfaceController:updateInterfaceState',
        expect.anything(),
      );

      act(() => {
        fireEvent.click(picker);
      });

      expect(
        within(screen.getByRole('dialog')).getByRole('gridcell', {
          name: '15',
          selected: true,
        }),
      ).toBeVisible();
    });
  });
});

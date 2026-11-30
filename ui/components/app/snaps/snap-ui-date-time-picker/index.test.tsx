import { Button, DateTimePicker, Form } from '@metamask/snaps-sdk/jsx';
import { screen } from '@testing-library/react';
import React, { Suspense } from 'react';
import { renderInterface } from '../snap-ui-renderer/test-utils';

describe('Lazy Snap date picker', () => {
  it('keeps the screen visible and hides form actions until the date picker is ready', async () => {
    renderInterface(
      Form({
        name: 'schedule',
        children: [
          DateTimePicker({ name: 'date', type: 'date' }),
          Button({
            name: 'submit',
            type: 'submit',
            children: 'Schedule reminder',
          }),
        ],
      }),
      {
        wrap: (renderer) => (
          <Suspense fallback={null}>
            <h1>Schedule</h1>
            {renderer}
          </Suspense>
        ),
      },
    );

    expect(screen.getByRole('heading', { name: 'Schedule' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Schedule reminder' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Schedule reminder' }),
    ).toBeEnabled();
  });
});

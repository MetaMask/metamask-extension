import { Box, Field, Input, Text } from '@metamask/snaps-sdk/jsx';
import { renderInterface } from '../test-utils';

describe('SnapUIBox', () => {
  it('renders a vertical panel without the horizontal field split class', () => {
    const { container } = renderInterface(
      Box({
        children: Field({
          label: 'Asset',
          children: Input({ name: 'asset', type: 'text' }),
        }),
      }),
    );

    const panel = container.getElementsByClassName(
      'snap-ui-renderer__panel',
    )[0];

    expect(panel).not.toHaveClass(
      '[&_.snap-ui-renderer\\_\\_field]:flex-[1_1_50%]',
    );
    expect(container).toMatchSnapshot();
  });

  it('renders a horizontal panel that splits fields evenly', () => {
    const { container } = renderInterface(
      Box({
        direction: 'horizontal',
        children: [
          Field({
            label: 'Asset',
            children: Input({ name: 'asset', type: 'text' }),
          }),
          Field({
            label: 'Amount',
            children: Input({ name: 'amount', type: 'text' }),
          }),
        ],
      }),
    );

    const panel = container.getElementsByClassName(
      'snap-ui-renderer__panel',
    )[0];

    expect(panel).toHaveClass(
      '[&_.snap-ui-renderer\\_\\_field]:flex-[1_1_50%]',
    );
    const fields = container.getElementsByClassName('snap-ui-renderer__field');
    expect(fields).toHaveLength(2);
    expect(container).toMatchSnapshot();
  });

  it('keeps the split class on a horizontal panel with nested content', () => {
    const { container } = renderInterface(
      Box({
        direction: 'horizontal',
        children: Box({
          children: [
            Field({
              label: 'Asset',
              children: Input({ name: 'asset', type: 'text' }),
            }),
            Text({ children: 'Nested' }),
          ],
        }),
      }),
    );

    const panels = container.getElementsByClassName('snap-ui-renderer__panel');
    expect(panels).toHaveLength(2);
    expect(panels[0]).toHaveClass(
      '[&_.snap-ui-renderer\\_\\_field]:flex-[1_1_50%]',
    );
    expect(panels[1]).not.toHaveClass(
      '[&_.snap-ui-renderer\\_\\_field]:flex-[1_1_50%]',
    );
    expect(container).toMatchSnapshot();
  });
});

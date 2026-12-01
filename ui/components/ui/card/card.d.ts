import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import type { Box } from '@metamask/design-system-react';

export type CardProps = Omit<
  ComponentPropsWithoutRef<typeof Box>,
  'backgroundColor' | 'padding' | 'children'
> & {
  border?: boolean;
  backgroundColor?: string;
  padding?: number | string;
  children: ReactNode;
  className?: string;
};

declare const Card: (props: CardProps) => JSX.Element;
export default Card;

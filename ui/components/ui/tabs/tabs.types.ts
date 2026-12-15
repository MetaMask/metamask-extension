import React from 'react';
import { type BoxProps, type TextProps } from '@metamask/design-system-react';

export type TabProps<TKey extends string = string> = Omit<
  TextProps,
  'children' | 'onClick' | 'ref'
> & {
  /** CSS class name for the tab container */
  className?: string;
  /** HTML id for the tab button element */
  id?: string;
  /** Test id for the tab element */
  'data-testid'?: string;
  /** Whether the tab is currently active (set by parent Tabs component) */
  isActive?: boolean;
  /** Display name for the tab */
  name: React.ReactNode;
  /** Unique key to identify the tab */
  tabKey: TKey;
  /** Click handler called with the tab index (set by parent Tabs component) */
  onClick?: (tabIndex: number) => void;
  /** Mouse enter handler for the underlying tab button */
  onMouseEnter?: React.MouseEventHandler<HTMLButtonElement>;
  /** Tab index in the list (set by parent Tabs component) */
  tabIndex?: number;
  /** Content to render when this tab is active */
  children?: React.ReactNode;
  /** Props to pass to the Text component used for the tab button */
  textProps?: Partial<TextProps>;
  /** Whether the tab is disabled */
  disabled?: boolean;
};

export type TabChild<TKey extends string = string> = {
  props: TabProps<TKey>;
} & React.ReactElement<TabProps<TKey>>;

export type TabsProps<TKey extends string = string> = Omit<
  BoxProps,
  'children' | 'ref'
> & {
  /** Key of the tab that should be active */
  activeTab?: TKey;
  /** Callback called when a tab is clicked */
  onTabClick?: (tabKey: TKey) => void;
  /** Tab components to render */
  children: React.ReactNode;
  /** Props for the tab list wrapper */
  tabListWrapperProps?: Omit<BoxProps, 'children' | 'ref'>;
  /** Props to pass to the tab list container */
  tabListProps?: Omit<BoxProps, 'children' | 'ref'>;
  /** Props to pass to the tab content container */
  tabContentProps?: Omit<BoxProps, 'children' | 'ref'>;
  /** CSS class name for the tabs container */
  className?: string;
  /** Enable transition animation when switching tabs */
  animated?: boolean;
  /** Renders a slot at the end of the tab row */
  hasTabEndSlot?: boolean;
  /** Class name for the row that has the tab list and the end slot */
  tabRowClassName?: string;
};

export type TabsHandle<TKey extends string = string> = {
  /** Get the currently active tab index */
  getActiveTabIndex: () => number;
  /** Set the active tab by key */
  setActiveTabByKey: (tabKey: TKey) => void;
  /** Set the active tab by index */
  setActiveTabByIndex: (index: number) => void;
};

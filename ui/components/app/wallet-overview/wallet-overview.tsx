import React from 'react';
import classnames from 'clsx';

type WalletOverviewProps = {
  balance: React.ReactNode;
  buttons: React.ReactNode;
  /** Rendered under the buttons, at the same width. */
  footer?: React.ReactNode;
  className?: string;
};

const WalletOverview = ({
  balance,
  buttons,
  footer,
  className,
}: WalletOverviewProps) => {
  return (
    <div
      className={classnames(
        'flex min-w-0 w-full flex-1 flex-col items-center justify-between gap-4 wide-layout:items-start',
        className,
      )}
    >
      <div className="flex w-full flex-1 flex-col gap-1 max-[490px]:items-start">
        {balance}
      </div>
      {/* 458px = 490px - 32px */}
      <div className="flex h-full w-full max-w-[458px] self-center wide-layout:max-w-none wide-layout:self-start">
        {buttons}
      </div>
      {footer ? (
        <div className="flex w-full max-w-[458px] self-center wide-layout:max-w-none wide-layout:self-start">
          {footer}
        </div>
      ) : null}
    </div>
  );
};

export default WalletOverview;

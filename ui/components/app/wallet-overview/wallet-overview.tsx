import React from 'react';
import classnames from 'clsx';

type WalletOverviewProps = {
  balance: React.ReactNode;
  buttons: React.ReactNode;
  className?: string;
};

const WalletOverview = ({
  balance,
  buttons,
  className,
}: WalletOverviewProps) => {
  return (
    <div
      className={classnames(
        'flex min-w-0 w-full flex-1 flex-col gap-4 items-start',
        className,
      )}
    >
      <div className="flex w-full flex-1 flex-col gap-1 items-start">
        {balance}
      </div>
      <div className="flex h-full w-full">{buttons}</div>
    </div>
  );
};

export default WalletOverview;

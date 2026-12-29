import React from 'react';
import classnames from 'clsx';

type WalletOverviewProps = {
  balance: React.ReactNode;
  buttons: React.ReactNode;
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
        'flex w-full min-w-0 flex-1 flex-col items-start gap-4',
        className,
      )}
    >
      <div className="flex w-full flex-1 flex-col items-start gap-1">
        {balance}
      </div>
      <div className="flex h-full w-full">{buttons}</div>
      {footer ? <div className="w-full">{footer}</div> : null}
    </div>
  );
};

export default WalletOverview;

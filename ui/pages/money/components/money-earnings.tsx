import React from 'react';
import {
  FontWeight,
  SensitiveText,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { TooltipText } from '../../../components/app/money/tooltip-text';
import { PopoverPosition } from '../../../components/component-library';

const EARNINGS_ROWS = [
  {
    key: 'monthly',
    labelKey: 'monthly',
    tooltipText: 'moneyMonthlyTooltip',
  },
  {
    key: 'lifetime',
    labelKey: 'moneyLifetime',
    tooltipText: 'moneyLifetimeTooltip',
  },
] as const;

type MoneyEarningsProps = {
  monthlyEarnings?: string;
  lifetimeEarnings?: string;
  isMonthlyLoading: boolean;
  isLifetimeLoading: boolean;
  privacyMode?: boolean;
  onMonthlyTooltipOpen?: () => void;
  onLifetimeTooltipOpen?: () => void;
};

export function MoneyEarnings({
  monthlyEarnings,
  lifetimeEarnings,
  isMonthlyLoading,
  isLifetimeLoading,
  privacyMode = false,
  onMonthlyTooltipOpen,
  onLifetimeTooltipOpen,
}: MoneyEarningsProps) {
  const t = useI18nContext();
  const earnings = {
    monthly: monthlyEarnings,
    lifetime: lifetimeEarnings,
  };
  const loading = {
    monthly: isMonthlyLoading,
    lifetime: isLifetimeLoading,
  };
  const onTooltipOpen = {
    monthly: onMonthlyTooltipOpen,
    lifetime: onLifetimeTooltipOpen,
  };

  return (
    <section
      className="px-4 py-3"
      aria-labelledby="money-earnings-heading"
      data-testid="money-earnings"
    >
      <div id="money-earnings-heading">
        <Text variant={TextVariant.HeadingMd} fontWeight={FontWeight.Bold}>
          {t('moneyEarnings')}
        </Text>
      </div>
      <div className="mt-3 flex flex-col gap-4">
        {EARNINGS_ROWS.map(({ key, labelKey, tooltipText }) => {
          if (
            key === 'lifetime' &&
            !loading.lifetime &&
            earnings.lifetime === undefined
          ) {
            return null;
          }

          return (
            <div
              key={key}
              className="flex min-h-6 items-center justify-between gap-4"
              data-testid={`money-earnings-${key}`}
            >
              <TooltipText
                text={t(labelKey)}
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                position={PopoverPosition.Auto}
                onOpen={onTooltipOpen[key]}
              >
                {t(tooltipText)}
              </TooltipText>
              {loading[key] ? (
                <Skeleton
                  className="h-6 w-20"
                  data-testid={`money-earnings-${key}-skeleton`}
                />
              ) : (
                <SensitiveText
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  isHidden={privacyMode}
                  className={
                    !privacyMode && earnings[key]?.startsWith('+')
                      ? 'text-success-default'
                      : undefined
                  }
                  data-testid={`money-earnings-${key}-value`}
                >
                  {earnings[key] ?? '—'}
                </SensitiveText>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

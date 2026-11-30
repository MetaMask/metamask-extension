import React from 'react';
import classnames from 'clsx';
import { type AccountGroupId } from '@metamask/account-api';
import {
  Icon,
  IconName,
  IconSize,
  IconColor,
  Text,
  TextVariant,
  TextColor,
  FontWeight,
} from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';
import { shortenAddress } from '../../../helpers/utils/util';
import { normalizeSafeAddress } from '../../../../shared/lib/multichain/address';
import { MultichainAccountNetworkGroup } from '../multichain-account-network-group';
import { DEFAULT_ADDRESS_DISPLAY_KEY_BY_SCOPE } from '../../../../shared/constants/default-address';
import { useDefaultAddress } from '../hooks/useDefaultAddress';

type Props = {
  groupId: AccountGroupId;
  // Set by MultichainTriggeredAddressRowsList to open its popover.
  style?: React.CSSProperties;
  interestfor?: string;
};

// One button: hovering or focusing it opens the address list, clicking it
// copies the default address when there is one.
export function MultichainAccountNetworkGroupWithCopyIcon({
  groupId,
  ...invokerProps
}: Props) {
  const t = useI18nContext();
  const {
    defaultAddress,
    defaultAddressScope,
    displayDefaultAddress,
    addressCopied,
    handleDefaultAddressClick,
  } = useDefaultAddress(groupId);

  const address = displayDefaultAddress ? defaultAddress : null;
  let visibleText = '';
  let ariaLabel = t('openMultichainAccountAddressMenu');
  if (address) {
    visibleText = addressCopied
      ? `${t(DEFAULT_ADDRESS_DISPLAY_KEY_BY_SCOPE[defaultAddressScope])} ${t('addressCopied').toLowerCase()}`
      : shortenAddress(normalizeSafeAddress(address));
    // Starts with the visible text so voice control users can say it.
    ariaLabel = addressCopied
      ? visibleText
      : `${visibleText}, ${t('copyAddress')}`;
  }

  return (
    <>
      <button
        type="button"
        {...invokerProps}
        onClick={address ? handleDefaultAddressClick : undefined}
        className={classnames(
          'flex h-6 flex-row items-center gap-1 rounded-lg border-0 p-1',
          addressCopied
            ? 'bg-success-muted'
            : 'bg-background-muted hover:bg-muted-hover',
          { 'cursor-default': !address },
        )}
        aria-label={ariaLabel}
        data-testid="network-group-with-copy-icon"
      >
        <MultichainAccountNetworkGroup groupId={groupId} limit={4} />
        {address && (
          <Text
            ellipsis
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={
              addressCopied
                ? TextColor.SuccessDefault
                : TextColor.TextAlternative
            }
            className="flex-1"
            data-testid="default-address-container"
          >
            {visibleText}
          </Text>
        )}
        <Icon
          name={addressCopied ? IconName.CopySuccess : IconName.Copy}
          size={IconSize.Sm}
          color={
            addressCopied ? IconColor.SuccessDefault : IconColor.IconAlternative
          }
        />
      </button>
      <span className="sr-only" role="status">
        {addressCopied ? t('addressCopied') : null}
      </span>
    </>
  );
}

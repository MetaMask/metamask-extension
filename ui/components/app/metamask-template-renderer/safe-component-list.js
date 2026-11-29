import React from 'react';
import PropTypes from 'prop-types';
import ConfirmationNetworkSwitch from '../../../pages/confirmations/confirmation/components/confirmation-network-switch';
import {
  AvatarIcon,
  BannerAlert,
  Box,
  FormTextField,
  Text,
} from '../../component-library';
import { Display } from '../../../helpers/constants/design-system';
import { AccountListItem } from '../../multichain/account-list-item';
import ActionableMessage from '../../ui/actionable-message/actionable-message';
import Button from '../../ui/button';
import Chip from '../../ui/chip';
import DefinitionList from '../../ui/definition-list';
import Preloader from '../../ui/icon/preloader';
import OriginPill from '../../ui/origin-pill/origin-pill';
import Popover from '../../ui/popover';
import Spinner from '../../ui/spinner';
import TextField from '../../ui/text-field';
import TextArea from '../../ui/textarea/textarea';
import Tooltip from '../../ui/tooltip/tooltip';
import TruncatedDefinitionList from '../../ui/truncated-definition-list';
import Typography from '../../ui/typography';
import UrlIcon from '../../ui/url-icon';
import {
  ConfirmInfoRow,
  ConfirmInfoRowAddress,
  ConfirmInfoRowValueDouble,
} from '../confirm/info/row';
import { Copyable } from '../snaps/copyable';
import { SnapDelineator } from '../snaps/snap-delineator';
import { SnapUIAddress } from '../snaps/snap-ui-address';
import { SnapUIAvatar } from '../snaps/snap-ui-avatar';
import { SnapUIBanner } from '../snaps/snap-ui-banner';
import { SnapUIButton } from '../snaps/snap-ui-button';
import { SnapUICard } from '../snaps/snap-ui-card';
import { SnapUICheckbox } from '../snaps/snap-ui-checkbox';
import { SnapUIDropdown } from '../snaps/snap-ui-dropdown';
import { SnapUIFileInput } from '../snaps/snap-ui-file-input';
import { SnapUIFooterButton } from '../snaps/snap-ui-footer-button';
import { SnapUIForm } from '../snaps/snap-ui-form';
import { SnapUIIcon } from '../snaps/snap-ui-icon';
import { SnapUIImage } from '../snaps/snap-ui-image';
import { SnapUIInput } from '../snaps/snap-ui-input';
import { SnapUILink } from '../snaps/snap-ui-link';
import { SnapUIAddressInput } from '../snaps/snap-ui-address-input';
import { SnapUIMarkdown } from '../snaps/snap-ui-markdown';
import { SnapUIRadioGroup } from '../snaps/snap-ui-radio-group';
import { SnapUISelector } from '../snaps/snap-ui-selector';
import { SnapUITooltip } from '../snaps/snap-ui-tooltip';
import { SnapUIAssetSelector } from '../snaps/snap-ui-asset-selector';
import { SnapUIAccountSelector } from '../snaps/snap-ui-account-selector';
import { SnapUIDateTimePicker } from '../snaps/snap-ui-date-time-picker';
import { SnapAccountErrorMessage } from '../../../pages/confirmations/components/snap-account-error-message';
import { SnapAccountSuccessMessage } from '../../../pages/confirmations/components/snap-account-success-message';
import { CreateSnapAccount } from '../../../pages/create-snap-account';
import {
  RemoveSnapAccount,
  SnapAccountCard,
} from '../../../pages/remove-snap-account';
import { SnapAccountRedirect } from '../../../pages/snap-account-redirect';
import SnapAuthorshipHeader from '../snaps/snap-authorship-header';
import MetaMaskTranslation from '../metamask-translation/metamask-translation';
import { Skeleton } from '../../component-library/skeleton';
import { DefiReferralConsent } from '../../../pages/core/defi-referral-consent';
import { HyperliquidDepositPrompt } from '../hyperliquid-deposit-prompt/hyperliquid-deposit-prompt';
import { Delineator } from '../../ui/delineator';

// Template-based UI (Snap interfaces and confirmation templates) was written
// against the deprecated `ui/box`, which automatically applied `display: flex`
// whenever `alignItems` or `justifyContent` was provided without an explicit
// `display`. The design-system Box does not do this, so alignment props would
// be silently ignored on block containers. Restore that behavior for rendered
// templates.
const TemplateBox = ({ display, alignItems, justifyContent, ...props }) => (
  <Box
    display={display ?? ((alignItems || justifyContent) && Display.Flex)}
    alignItems={alignItems}
    justifyContent={justifyContent}
    {...props}
  />
);

TemplateBox.propTypes = {
  display: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.arrayOf(PropTypes.string),
  ]),
  alignItems: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.arrayOf(PropTypes.string),
  ]),
  justifyContent: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.arrayOf(PropTypes.string),
  ]),
};

export const safeComponentList = {
  a: 'a',
  AccountListItem,
  ActionableMessage,
  AvatarIcon,
  b: 'b',
  BannerAlert,
  Box: TemplateBox,
  Button,
  Chip,
  ConfirmationNetworkSwitch,
  ConfirmInfoRow,
  ConfirmInfoRowAddress,
  ConfirmInfoRowValueDouble,
  Copyable,
  DefiReferralConsent,
  DefinitionList,
  div: 'div',
  FormTextField,
  HyperliquidDepositPrompt,
  i: 'i',
  OriginPill,
  p: 'p',
  Popover,
  Preloader,
  SnapDelineator,
  SnapUIAccountSelector,
  SnapUIAddress,
  SnapUIAvatar,
  SnapUIBanner,
  SnapUIButton,
  SnapUICard,
  SnapUICheckbox,
  SnapUIDropdown,
  SnapUIFileInput,
  SnapUIForm,
  SnapUIFooterButton,
  SnapUIIcon,
  SnapUIImage,
  SnapUIInput,
  SnapUIAddressInput,
  SnapUILink,
  SnapUIMarkdown,
  SnapUIRadioGroup,
  SnapUISelector,
  SnapUITooltip,
  SnapUIAssetSelector,
  SnapUIDateTimePicker,
  span: 'span',
  Spinner,
  Skeleton,
  Text,
  TextArea,
  TextField,
  Tooltip,
  TruncatedDefinitionList,
  Typography,
  UrlIcon,
  CreateSnapAccount,
  RemoveSnapAccount,
  SnapAccountCard,
  SnapAccountErrorMessage,
  SnapAccountRedirect,
  SnapAccountSuccessMessage,
  SnapAuthorshipHeader,
  MetaMaskTranslation,
  Delineator,
};

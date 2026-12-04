import React, { useContext, useState } from 'react';
import PropTypes from 'prop-types';
import {
  AvatarToken,
  AvatarTokenSize,
  Box,
  BoxAlignItems,
  BoxBackgroundColor,
  BoxBorderColor,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonBaseSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react';
import { I18nContext } from '../../../contexts/i18n';
import PermissionsConnectFooter from '../../../components/app/permissions-connect-footer';

export default function PermissionsRedirect({ subjectMetadata }) {
  const t = useContext(I18nContext);
  const [lastValidSubjectMetadata, setLastValidSubjectMetadata] = useState(() =>
    subjectMetadata?.origin ? subjectMetadata : null,
  );

  // While this redirecting screen is showing, the subject metadata will become invalidated
  // for that reason we cache the last seen valid subject metadata and show that.
  if (subjectMetadata?.origin && subjectMetadata !== lastValidSubjectMetadata) {
    setLastValidSubjectMetadata(subjectMetadata);
  }

  const displaySubjectMetadata = subjectMetadata?.origin
    ? subjectMetadata
    : (lastValidSubjectMetadata ?? subjectMetadata);

  return (
    <Box
      className="flex h-full w-full"
      flexDirection={BoxFlexDirection.Column}
      justifyContent={BoxJustifyContent.Between}
    >
      <Box
        className="flex h-full w-full rounded-sm"
        flexDirection={BoxFlexDirection.Column}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        backgroundColor={BoxBackgroundColor.BackgroundDefault}
        borderColor={BoxBorderColor.BorderMuted}
        borderWidth={1}
        boxShadow="var(--shadow-size-lg) var(--color-shadow-default)"
      >
        <Box className="flex" marginBottom={4}>
          <Text variant={TextVariant.HeadingMd}>{t('connecting')}</Text>
        </Box>
        <Box
          className="flex rounded-full"
          backgroundColor={BoxBackgroundColor.InfoMuted}
          padding={2}
        >
          <AvatarToken
            src={displaySubjectMetadata.iconUrl}
            name={displaySubjectMetadata.name}
            size={AvatarTokenSize.Lg}
          />
          <Box
            className="flex"
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Center}
            paddingLeft={4}
            paddingRight={4}
          >
            <Icon
              name={IconName.Confirmation}
              size={IconSize.Xl}
              color={IconColor.InfoDefault}
            />
          </Box>
          <AvatarToken
            src="/images/logo/metamask-fox.svg"
            size={AvatarTokenSize.Lg}
            name="metamask-fox"
          />
        </Box>
      </Box>
      <Box backgroundColor={BoxBackgroundColor.BackgroundDefault} padding={4}>
        <Box className="flex" flexDirection={BoxFlexDirection.Column}>
          <PermissionsConnectFooter />
          <Box
            className="flex w-full"
            paddingTop={4}
            justifyContent={BoxJustifyContent.Center}
            alignItems={BoxAlignItems.Center}
          >
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonBaseSize.Lg}
              className="mr-2"
              isFullWidth
              isDisabled
            >
              {t('back')}
            </Button>
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonBaseSize.Lg}
              className="ml-2"
              isFullWidth
              isDisabled
              isLoading
            />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

PermissionsRedirect.propTypes = {
  subjectMetadata: PropTypes.shape({
    extensionId: PropTypes.string,
    iconUrl: PropTypes.string,
    subjectType: PropTypes.string,
    name: PropTypes.string.isRequired,
    origin: PropTypes.string.isRequired,
  }),
};

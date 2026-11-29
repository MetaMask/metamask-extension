import React, { PureComponent } from 'react';
import ReactDOM from 'react-dom';
import PropTypes from 'prop-types';
import classnames from 'clsx';
import { Box } from '@metamask/design-system-react';
import { useI18nContext } from '../../../hooks/useI18nContext';
import {
  Color,
  TextVariant,
  Size,
  IconColor,
  TextAlign,
  BLOCK_SIZES,
} from '../../../helpers/constants/design-system';

import {
  ButtonIcon,
  Icon,
  IconName,
  IconSize,
  Text,
} from '../../component-library';

// Use directional base padding so call-site `px-*` overrides (e.g. connected-accounts) merge correctly.
const defaultHeaderClassName =
  'pt-6 px-6 pb-6 sm:p-4 md:p-4 flex flex-col bg-default rounded-xl';

const defaultContentClassName =
  'flex flex-col justify-start items-stretch rounded-xl';

const defaultFooterClassName = 'flex justify-between p-4 sm:p-6 md:p-6';

/**
 * @deprecated The `<Popover>` component has been deprecated in favor of the new `<Modal>` component from the component-library.
 * Please update your code to use the new `<Modal>` component instead, which can be found at ui/components/component-library/modal/modal.tsx.
 * You can find documentation for the new Modal component in the MetaMask Storybook:
 * {@link https://metamask.github.io/metamask-storybook/?path=/docs/components-componentlibrary-modal--docs}
 * If you would like to help with the replacement of the old Modal component, please submit a pull request against this GitHub issue:
 * {@link https://github.com/MetaMask/metamask-extension/issues/19555}
 */

const Popover = ({
  title,
  subtitle = '',
  children,
  footer,
  footerClassName,
  onBack,
  onClose,
  onScroll,
  className,
  contentClassName,
  showArrow,
  CustomBackground,
  popoverRef,
  showScrollDown,
  onScrollDownButtonClick,
  centerTitle,
  wrapTitle,
  headerProps = {},
  contentProps = {},
  footerProps = {},
}) => {
  const t = useI18nContext();
  const showHeader = title || onBack || subtitle || onClose;
  const { className: headerPropsClassName, ...restHeaderProps } = headerProps;
  const { className: contentPropsClassName, ...restContentProps } =
    contentProps;
  const { className: footerPropsClassName, ...restFooterProps } = footerProps;

  const Header = () => (
    <Box
      className={classnames(
        'popover-header',
        defaultHeaderClassName,
        headerPropsClassName,
      )}
      {...restHeaderProps}
    >
      <Box
        className={classnames(
          'popover-header__title',
          'flex items-center mb-2',
          {
            'popover-header__title--center': centerTitle,
            'justify-between': !centerTitle,
          },
        )}
      >
        {onBack && (
          <ButtonIcon
            iconName={IconName.ArrowLeft}
            ariaLabel={t('back')}
            onClick={onBack}
            color={Color.iconDefault}
            size={Size.SM}
          />
        )}
        {!onBack && centerTitle && <div className="size-6" />}
        <Text
          textAlign={centerTitle ? TextAlign.Center : TextAlign.Start}
          className={classnames('flex-1', {
            'popover-header__title-wrap': wrapTitle,
          })}
          ellipsis
          variant={TextVariant.headingSm}
          as="h2"
          width={BLOCK_SIZES.FULL}
        >
          {title}
        </Text>
        {onClose ? (
          <ButtonIcon
            iconName={IconName.Close}
            ariaLabel={t('close')}
            data-testid="popover-close"
            onClick={onClose}
            size={Size.SM}
          />
        ) : (
          <div className="size-6" />
        )}
      </Box>
      {subtitle ? <Text variant={TextVariant.bodySm}>{subtitle}</Text> : null}
    </Box>
  );

  return (
    <div className="popover-container">
      {CustomBackground ? (
        <CustomBackground onClose={onClose} />
      ) : (
        <div className="popover-bg" onClick={onClose} />
      )}
      <section
        className={classnames('popover-wrap', className)}
        ref={popoverRef}
      >
        {showArrow ? <div className="popover-arrow" /> : null}
        {showHeader && <Header />}
        {children ? (
          <Box
            className={classnames(
              'popover-content',
              defaultContentClassName,
              contentClassName,
              contentPropsClassName,
            )}
            onScroll={onScroll}
            {...restContentProps}
          >
            {children}
          </Box>
        ) : null}
        {showScrollDown ? (
          <Box
            className="popover-scroll-button flex items-center justify-center border border-default bg-default text-icon-default"
            onClick={onScrollDownButtonClick}
            style={{ bottom: footer ? '140px' : '12px' }}
            data-testid="popover-scroll-button"
          >
            <Icon
              name={IconName.ArrowDown}
              color={IconColor.primaryDefault}
              size={IconSize.Md}
              aria-label={t('scrollDown')}
            />
          </Box>
        ) : null}
        {footer ? (
          <Box
            className={classnames(
              'popover-footer',
              defaultFooterClassName,
              footerClassName,
              footerPropsClassName,
            )}
            {...restFooterProps}
          >
            {footer}
          </Box>
        ) : null}
      </section>
    </div>
  );
};

Popover.propTypes = {
  /**
   * Avoid wrapping title
   */
  wrapTitle: PropTypes.bool,
  /**
   * Show title of the popover
   */
  title: PropTypes.node,
  /**
   * Show subtitle label on popover
   */
  subtitle: PropTypes.string,
  /**
   * Show children content could be react child or text
   */
  children: PropTypes.node,
  /**
   * Show footer content could be react child or text
   */
  footer: PropTypes.node,
  /**
   * Add custom CSS class for footer
   */
  footerClassName: PropTypes.string,
  /**
   * onBack handler
   */
  onBack: PropTypes.func,
  /**
   * onClose handler
   */
  onClose: PropTypes.func,
  /**
   * onScroll handler
   */
  onScroll: PropTypes.func,
  CustomBackground: PropTypes.func,
  /**
   * Add custom CSS class for content
   */
  contentClassName: PropTypes.string,
  /**
   * Add custom CSS class
   */
  className: PropTypes.string,
  /**
   * Check if component would show arror
   */
  showArrow: PropTypes.bool,
  /**
   * The ref of the popover-wrap element
   */
  popoverRef: PropTypes.shape({
    current: PropTypes.instanceOf(window.Element),
  }),
  /**
   * Show title of the popover
   */
  showScrollDown: PropTypes.bool,
  /**
   * ScrollDown handler
   */
  onScrollDownButtonClick: PropTypes.func,
  /**
   * Check if use centered title
   */
  centerTitle: PropTypes.bool,
  /**
   * Box props for the header
   */
  headerProps: PropTypes.object,
  /**
   * Box props for the content
   */
  contentProps: PropTypes.object,
  /**
   * Box props for the footer
   */
  footerProps: PropTypes.object,
};

/**
 * @deprecated The `<Popover>` component has been deprecated in favor of the new `<Modal>` component from the component-library.
 * Please update your code to use the new `<Modal>` component instead, which can be found at ui/components/component-library/modal/modal.tsx.
 * You can find documentation for the new Modal component in the MetaMask Storybook:
 * {@link https://metamask.github.io/metamask-storybook/?path=/docs/components-componentlibrary-modal--docs}
 * If you would like to help with the replacement of the old Modal component, please submit a pull request against this GitHub issue:
 * {@link https://github.com/MetaMask/metamask-extension/issues/19555}
 */
export default class PopoverPortal extends PureComponent {
  static propTypes = Popover.propTypes;

  rootNode = document.getElementById('popover-content');

  instanceNode = document.createElement('div');

  componentDidMount() {
    if (!this.rootNode) {
      return;
    }

    this.rootNode.appendChild(this.instanceNode);
  }

  componentWillUnmount() {
    if (!this.rootNode) {
      return;
    }

    this.rootNode.removeChild(this.instanceNode);
  }

  render() {
    const children = <Popover {...this.props} />;
    return this.rootNode
      ? ReactDOM.createPortal(children, this.instanceNode)
      : children;
  }
}

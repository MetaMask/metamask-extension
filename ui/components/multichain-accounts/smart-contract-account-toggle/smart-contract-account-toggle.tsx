import React, { useCallback, useEffect, useState } from 'react';
import { Hex } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { TransactionMeta } from '@metamask/transaction-controller';
import {
  Box,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react';
import { useEIP7702Account } from '../../../pages/confirmations/hooks/useEIP7702Account';
import { useBatchAuthorizationRequests } from '../../../pages/confirmations/hooks/useBatchAuthorizationRequests';

import ToggleButton from '../../ui/toggle-button';
import { EIP7702NetworkConfiguration } from '../../../pages/confirmations/hooks/useEIP7702Networks';
import { CONFIRM_TRANSACTION_ROUTE } from '../../../helpers/constants/routes';
import { unconfirmedTransactionsListSelector } from '../../../selectors';
import { setRedirectAfterDefaultPage } from '../../../ducks/history/history';
import {
  setToggleState,
  selectToggleState,
} from '../../../ducks/smart-accounts/smart-accounts';
import type { MetaMaskReduxState } from '../../../store/store';
import { useDispatch } from '../../../store/hooks';

type SmartContractAccountToggleProps = {
  networkConfig: EIP7702NetworkConfiguration;
  address: Hex;
  returnToPage?: string;
};

export const SmartContractAccountToggle = ({
  networkConfig,
  address,
  returnToPage,
}: SmartContractAccountToggleProps) => {
  const { name, isSupported, upgradeContractAddress, chainIdHex } =
    networkConfig;
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const unconfirmedTransactions = useSelector(
    unconfirmedTransactionsListSelector,
  );

  // Get toggleState from Redux
  const toggleState = useSelector((state: MetaMaskReduxState) =>
    selectToggleState(state, address, chainIdHex),
  );

  const { downgradeAccount, upgradeAccount, isUpgraded } = useEIP7702Account({
    chainId: chainIdHex,
    onRedirect: () => null,
  });

  const [addressSupportSmartAccount, setAddressSupportSmartAccount] =
    useState(isSupported);

  const { hasPendingRequests } = useBatchAuthorizationRequests(
    address,
    chainIdHex,
  );

  const [hasUserInteracted, setHasUserInteracted] = useState(false);

  // Use toggleState as primary source, fallback to actual account state
  const toggleValue = toggleState ?? addressSupportSmartAccount;

  // Keep toggle disabled when user has pending intent OR when there are pending requests
  const isToggleDisabled = hasPendingRequests || hasUserInteracted;

  // Check account state on mount and when transactions complete
  useEffect(() => {
    if (!hasPendingRequests) {
      const checkUpgradeStatus = async () => {
        try {
          const upgraded = await isUpgraded(address);
          setAddressSupportSmartAccount(upgraded);
        } catch (error) {
          setAddressSupportSmartAccount(isSupported);
        }
      };
      checkUpgradeStatus();
    }
  }, [hasPendingRequests, isUpgraded, address, isSupported]);

  // Separate effect for mismatch detection when toggleState changes
  // Only runs when safe to check (no pending requests, user not actively clicking)
  useEffect(() => {
    if (!hasPendingRequests && toggleState !== null && !hasUserInteracted) {
      const checkMismatch = async () => {
        try {
          const upgraded = await isUpgraded(address);

          // If user intent doesn't match blockchain reality, clear the intent
          if (toggleState !== upgraded) {
            dispatch(
              setToggleState({
                address,
                chainId: chainIdHex,
                value: null,
              }),
            );
          }
        } catch (error) {
          // If we can't check, assume no mismatch to avoid clearing valid user intent
        }
      };
      checkMismatch();
    }
  }, [
    toggleState,
    hasPendingRequests,
    hasUserInteracted,
    isUpgraded,
    address,
    dispatch,
    chainIdHex,
  ]);

  const findAndRedirectToTransaction = useCallback(() => {
    const matchingTransactions = unconfirmedTransactions.filter(
      (tx: TransactionMeta) =>
        tx.txParams?.from === address && tx.chainId === chainIdHex,
    );

    if (matchingTransactions.length > 0) {
      const latestTransaction = matchingTransactions.sort(
        (a: TransactionMeta, b: TransactionMeta) => b.time - a.time,
      )[0];

      if (returnToPage) {
        const redirectPath =
          returnToPage === '/account-details'
            ? `${returnToPage}/${address}`
            : returnToPage;
        dispatch(setRedirectAfterDefaultPage({ path: redirectPath, address }));
      }

      navigate(`${CONFIRM_TRANSACTION_ROUTE}/${latestTransaction.id}`);
      return true;
    }
    return false;
  }, [
    unconfirmedTransactions,
    address,
    chainIdHex,
    navigate,
    returnToPage,
    dispatch,
  ]);

  // Monitor for transactions when toggleState is set
  useEffect(() => {
    if (hasPendingRequests) {
      const found = findAndRedirectToTransaction();

      // If no transaction is found, reset after timeout
      if (!found) {
        const timeoutId = setTimeout(() => {
          dispatch(
            setToggleState({
              address,
              chainId: chainIdHex,
              value: null,
            }),
          );
        }, 5000); // 5 second timeout

        return () => clearTimeout(timeoutId);
      }
    }
    return undefined;
  }, [
    hasPendingRequests,
    findAndRedirectToTransaction,
    dispatch,
    address,
    chainIdHex,
  ]);

  const onSwitch = useCallback(async () => {
    // Immediately update the pending toggle state to show user's action
    dispatch(
      setToggleState({
        address,
        chainId: chainIdHex,
        value: !toggleValue,
      }),
    );

    setHasUserInteracted(true);

    try {
      // Dispatch the transaction
      if (toggleValue) {
        await downgradeAccount(address);
      } else if (upgradeContractAddress) {
        await upgradeAccount(address, upgradeContractAddress);
      }
    } catch (error) {
      // Reset toggleState on error
      dispatch(
        setToggleState({
          address,
          chainId: chainIdHex,
          value: null,
        }),
      );
    }
  }, [
    address,
    chainIdHex,
    downgradeAccount,
    toggleValue,
    upgradeAccount,
    upgradeContractAddress,
    dispatch,
  ]);

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      justifyContent={BoxJustifyContent.Between}
      marginTop={4}
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
      >
        {name}
      </Text>
      <Box data-testid={`smart-account-toggle-${chainIdHex}`}>
        <ToggleButton
          value={toggleValue}
          onToggle={onSwitch}
          disabled={isToggleDisabled}
        />
      </Box>
    </Box>
  );
};

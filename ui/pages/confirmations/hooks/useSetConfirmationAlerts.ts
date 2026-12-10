import { useEffect } from 'react';

import {
  clearAlerts,
  updateAlerts,
} from '../../../ducks/confirm-alerts/confirm-alerts';
import { useConfirmContext } from '../context/confirm';
import { useDispatch } from '../../../store/hooks';
import useConfirmationAlerts from './useConfirmationAlerts';
import { useIsMaxTokenFeePending } from './send/useIsMaxTokenFeePending';

const NO_ALERTS: ReturnType<typeof useConfirmationAlerts> = [];

const useSetConfirmationAlerts = () => {
  const dispatch = useDispatch();
  const { currentConfirmation } = useConfirmContext();
  const confirmationAlerts = useConfirmationAlerts();
  const ownerId = currentConfirmation?.id as string;

  // A max token send is still settling its amount, so alerts computed from
  // the full balance (such as insufficient funds for gas) would be stale.
  const isMaxTokenFeePending = useIsMaxTokenFeePending();
  const alerts = isMaxTokenFeePending ? NO_ALERTS : confirmationAlerts;

  useEffect(() => {
    dispatch(updateAlerts(ownerId, alerts));
  }, [alerts, ownerId]);

  useEffect(() => {
    return () => {
      dispatch(clearAlerts(ownerId));
    };
  }, [ownerId]);
};

export default useSetConfirmationAlerts;

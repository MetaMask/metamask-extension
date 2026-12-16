import { useMemo } from 'react';

import {
  isOrderSignatureRequest,
  isPermitSignatureRequest,
  isSignatureTransactionType,
} from '../utils';
import {
  getPermitTokenId,
  parsePermitTypedData,
} from '../utils/permit-typed-data';
import { SignatureRequestType } from '../types/confirm';
import { TokenStandard } from '../../../../shared/constants/transaction';
import { MESSAGE_TYPE } from '../../../../shared/constants/app';
import { TypedSignSignaturePrimaryTypes } from '../constants';

export const useTypedSignSignatureInfo = (
  confirmation: SignatureRequestType,
) => {
  const primaryType = useMemo(() => {
    if (
      !confirmation ||
      !isSignatureTransactionType(confirmation) ||
      confirmation?.type !== MESSAGE_TYPE.ETH_SIGN_TYPED_DATA
    ) {
      return undefined;
    }
    if (isPermitSignatureRequest(confirmation)) {
      return TypedSignSignaturePrimaryTypes.PERMIT;
    } else if (isOrderSignatureRequest(confirmation)) {
      return TypedSignSignaturePrimaryTypes.ORDER;
    }
    return undefined;
  }, [confirmation]);

  const tokenStandard = useMemo(() => {
    if (primaryType !== TypedSignSignaturePrimaryTypes.PERMIT) {
      return undefined;
    }

    const permit = parsePermitTypedData(
      confirmation?.msgParams?.data as string,
    );

    return permit && getPermitTokenId(permit) !== undefined
      ? TokenStandard.ERC721
      : undefined;
  }, [confirmation, primaryType]);

  return {
    primaryType: primaryType as keyof typeof TypedSignSignaturePrimaryTypes,
    tokenStandard,
  };
};

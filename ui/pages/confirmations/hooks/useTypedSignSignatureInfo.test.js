import { renderHook } from '@testing-library/react';

import { TokenStandard } from '../../../../shared/constants/transaction';
import {
  permitNFTSignatureMsg,
  permitSignatureMsgWithUnsignedFields,
  permitWitnessTransferFromWithTokenIdSignatureMsg,
} from '../../../../test/data/confirmations/typed_sign';
import { unapprovedPersonalSignMsg } from '../../../../test/data/confirmations/personal_sign';
import { TypedSignSignaturePrimaryTypes } from '../constants';
import { useTypedSignSignatureInfo } from './useTypedSignSignatureInfo';

describe('useTypedSignSignatureInfo', () => {
  it('should return details for primaty type and token standard', () => {
    const { result } = renderHook(() =>
      useTypedSignSignatureInfo(permitNFTSignatureMsg),
    );
    expect(result.current.primaryType).toStrictEqual(
      TypedSignSignaturePrimaryTypes.PERMIT,
    );
    expect(result.current.tokenStandard).toStrictEqual(TokenStandard.ERC721);
  });

  it('ignores an unsigned tokenId when detecting the token standard', () => {
    const { result } = renderHook(() =>
      useTypedSignSignatureInfo(permitSignatureMsgWithUnsignedFields),
    );

    expect(result.current.primaryType).toStrictEqual(
      TypedSignSignaturePrimaryTypes.PERMIT,
    );
    expect(result.current.tokenStandard).toBeUndefined();
  });

  it('does not report an NFT token standard for a Permit2 transfer with a tokenId field', () => {
    const { result } = renderHook(() =>
      useTypedSignSignatureInfo(
        permitWitnessTransferFromWithTokenIdSignatureMsg,
      ),
    );

    expect(result.current.primaryType).toStrictEqual(
      TypedSignSignaturePrimaryTypes.PERMIT,
    );
    expect(result.current.tokenStandard).toBeUndefined();
  });

  it('should return empty object if confirmation is not typed sign', () => {
    const { result } = renderHook(() =>
      useTypedSignSignatureInfo(unapprovedPersonalSignMsg),
    );
    expect(result.current.primaryType).toBeUndefined();
    expect(result.current.tokenStandard).toBeUndefined();
  });
});

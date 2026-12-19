import { isEqual } from 'lodash';
import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { getAssetDetails } from '../../../helpers/utils/token-util';
import { selectKnownErc20Details } from '../utils/known-token-details';
import {
  hideLoadingIndication,
  showLoadingIndication,
} from '../../../store/actions';
import { usePrevious } from '../../../hooks/usePrevious';
import { selectNftsByChainId } from '../../../selectors';
import { useDispatch } from '../../../store/hooks';

export function useAssetDetails(
  tokenAddress,
  userAddress,
  transactionData,
  chainId,
) {
  const isMounted = useRef(false);
  const dispatch = useDispatch();

  // state selectors
  const nfts = useSelector((state) => selectNftsByChainId(state, chainId));
  const knownTokenDetails = useSelector(
    (state) =>
      selectKnownErc20Details(state, tokenAddress, userAddress, chainId),
    isEqual,
  );

  // in-hook state
  const [currentAsset, setCurrentAsset] = useState(null);

  // previous state checkers
  const prevTokenAddress = usePrevious(tokenAddress);
  const prevUserAddress = usePrevious(userAddress);
  const prevTransactionData = usePrevious(transactionData);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!tokenAddress && !userAddress && !transactionData) {
      return;
    }

    async function getAndSetAssetDetails() {
      dispatch(showLoadingIndication());
      try {
        const assetDetails = await getAssetDetails(
          tokenAddress,
          userAddress,
          transactionData,
          nfts,
          chainId,
          knownTokenDetails,
        );
        if (isMounted.current) {
          setCurrentAsset(assetDetails);
        }
      } catch (e) {
        console.warn('Unable to set asset details', {
          error: e,
          transactionData,
        });
      }
      dispatch(hideLoadingIndication());
    }
    if (
      tokenAddress !== prevTokenAddress ||
      userAddress !== prevUserAddress ||
      transactionData !== prevTransactionData
    ) {
      getAndSetAssetDetails();
    }
  }, [
    chainId,
    dispatch,
    prevTokenAddress,
    prevTransactionData,
    prevUserAddress,
    tokenAddress,
    userAddress,
    transactionData,
    nfts,
    knownTokenDetails,
  ]);

  if (!tokenAddress && !userAddress && !transactionData) {
    return {};
  }

  if (currentAsset) {
    const {
      standard,
      symbol,
      image,
      name,
      balance,
      tokenId,
      toAddress,
      tokenAmount,
      decimals,
      tokenURI,
    } = currentAsset;

    return {
      toAddress,
      tokenId,
      decimals,
      tokenAmount,
      assetAddress: tokenAddress,
      assetStandard: standard,
      tokenSymbol: symbol ?? '',
      tokenImage: image,
      userBalance: balance,
      assetName: name,
      tokenURI,
    };
  }

  return {};
}

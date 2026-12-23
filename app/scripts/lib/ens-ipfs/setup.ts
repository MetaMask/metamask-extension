import type { Hex } from '@metamask/byte-utils';
import base32Encode from 'base32-encode';
import base64 from 'base64-js';
import browser from 'webextension-polyfill';

import type { BasicFunctionalityToken } from '../../../../shared/lib/basic-functionality-token';
import getFetchWithTimeout from '../../../../shared/lib/fetch-with-timeout';
import resolveEnsToIpfsContentId, { type EthProvider } from './resolver';

const fetchWithTimeout = getFetchWithTimeout();

const supportedTopLevelDomains = ['eth'];

/**
 * Checks whether the user's IPFS gateway has the resolved content.
 *
 * @param _token - Proof that Basic Functionality is on; the gateway is an
 * external host.
 * @param resolvedUrl - The gateway URL to check.
 * @returns The gateway's response to a HEAD request.
 */
export async function headIpfsGateway(
  _token: BasicFunctionalityToken,
  resolvedUrl: string,
) {
  return await fetchWithTimeout(resolvedUrl, { method: 'HEAD' });
}

export default function setupEnsIpfsResolver({
  provider,
  getCurrentChainId,
  getIpfsGateway,
  getUseAddressBarEnsResolution,
  readBasicFunctionalityToken,
}: {
  provider: EthProvider;
  getCurrentChainId: () => Hex;
  getIpfsGateway: () => string;
  getUseAddressBarEnsResolution: () => boolean;
  readBasicFunctionalityToken: () => BasicFunctionalityToken | undefined;
}) {
  // install listener
  const urlPatterns = supportedTopLevelDomains.map((tld) => `*://*.${tld}/*`);
  browser.webRequest.onErrorOccurred.addListener(webRequestDidFail, {
    urls: urlPatterns,
    types: ['main_frame'],
  });

  // return api object
  return {
    // uninstall listener
    remove() {
      browser.webRequest.onErrorOccurred.removeListener(webRequestDidFail);
    },
  };

  async function webRequestDidFail(
    details: browser.WebRequest.OnErrorOccurredDetailsType,
  ) {
    const { tabId, url } = details;
    // ignore requests that are not associated with tabs
    // only attempt ENS resolution on mainnet
    if (
      (tabId === -1 || getCurrentChainId() !== '0x1') &&
      // E2E tests use a chain other than 0x1, so for testing,
      // allow the request to pass through
      !process.env.IN_TEST
    ) {
      return;
    }
    // parse ens name
    const { hostname: name, pathname, search, hash: fragment } = new URL(url);
    const domainParts = name.split('.');
    const topLevelDomain = domainParts[domainParts.length - 1];
    // if unsupported TLD, abort
    if (!supportedTopLevelDomains.includes(topLevelDomain)) {
      return;
    }
    // otherwise attempt resolve
    // Read per request: the setting can change between navigations.
    attemptResolve({
      tabId,
      name,
      pathname,
      search,
      fragment,
      basicFunctionalityToken: readBasicFunctionalityToken(),
    });
  }

  async function attemptResolve({
    tabId,
    name,
    pathname,
    search,
    fragment,
    basicFunctionalityToken,
  }: {
    tabId: number;
    name: string;
    pathname: string;
    search: string;
    fragment: string;
    basicFunctionalityToken: BasicFunctionalityToken | undefined;
  }) {
    const ipfsGateway = getIpfsGateway();
    const useAddressBarEnsResolution = getUseAddressBarEnsResolution();

    const ensSiteUrl = `https://app.ens.domains/name/${name}`;

    // If we're testing ENS domain resolution support,
    // we assume the ENS domains URL
    if (process.env.IN_TEST) {
      if (useAddressBarEnsResolution || ipfsGateway) {
        await browser.tabs.update(tabId, { url: ensSiteUrl });
      }
      return;
    }

    // We cannot show this if useAddressBarEnsResolution is off, or if an IPFS
    // result would be dropped below because Basic Functionality is off...
    if (
      useAddressBarEnsResolution &&
      ipfsGateway &&
      basicFunctionalityToken !== undefined
    ) {
      await browser.tabs.update(tabId, { url: 'loading.html' });
    }

    let url: string | null = ensSiteUrl;

    try {
      const { type, hash } = await resolveEnsToIpfsContentId({
        provider,
        name,
      });
      if (type === 'ipfs-ns' || type === 'ipns-ns') {
        // If the ENS is via IPFS and that setting is disabled, or Basic
        // Functionality is off, do not resolve the ENS
        if (ipfsGateway === '' || basicFunctionalityToken === undefined) {
          url = null;
          return;
        }
        const resolvedUrl = `https://${hash}.${type.slice(
          0,
          4,
        )}.${ipfsGateway}${pathname}${search || ''}${fragment || ''}`;
        try {
          // check if ipfs gateway has result
          const response = await headIpfsGateway(
            basicFunctionalityToken,
            resolvedUrl,
          );
          if (response.status === 200) {
            url = resolvedUrl;
          }
        } catch (err) {
          console.warn(err);
        }
      } else if (type === 'swarm-ns') {
        url = `https://swarm-gateways.net/bzz:/${hash}${pathname}${
          search || ''
        }${fragment || ''}`;
      } else if (type === 'onion' || type === 'onion3') {
        url = `http://${hash}.onion${pathname}${search || ''}${fragment || ''}`;
      } else if (type === 'zeronet') {
        url = `http://127.0.0.1:43110/${hash}${pathname}${search || ''}${
          fragment || ''
        }`;
      } else if (type === 'skynet-ns') {
        const padded = hash.padEnd(hash.length + 4 - (hash.length % 4), '=');
        const decoded = base64.toByteArray(padded);

        const options = { padding: false };
        const base32EncodedSkylink = base32Encode(
          decoded,
          'RFC4648-HEX',
          options,
        ).toLowerCase();
        url = `https://${base32EncodedSkylink}.siasky.net${pathname}${
          search || ''
        }${fragment || ''}`;
      }
    } catch (err) {
      console.warn(err);
    } finally {
      // Only forward to destination URL if a URL exists and
      // useAddressBarEnsResolution is properly
      if (
        url &&
        (useAddressBarEnsResolution ||
          (!useAddressBarEnsResolution && url !== ensSiteUrl))
      ) {
        await browser.tabs.update(tabId, { url });
      }
    }
  }
}

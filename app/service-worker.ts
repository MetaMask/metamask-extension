// This file is used only for manifest version 3

import './scripts/load/bootstrap';
import { APP_INIT_LIVENESS_METHOD } from '../shared/constants/ui-initialization';
import { ExtensionLazyListener } from './scripts/lib/extension-lazy-listener/extension-lazy-listener';
import {
  createPortQueue,
  isPortDisconnectedError,
} from './scripts/lib/startup/port-queue';
import type { StartupPortHandler } from './scripts/lib/startup/port-queue';

const { chrome } = globalThis;

const SAVE_TIMESTAMP_INTERVAL_MS = 2 * 1000;

function saveTimestamp() {
  const timestamp = new Date().toISOString();

  chrome.storage.session.set({ timestamp });
}

// Save the timestamp immediately and then every `SAVE_TIMESTAMP_INTERVAL_MS`.
// This keeps the service worker alive.
saveTimestamp();
setInterval(saveTimestamp, SAVE_TIMESTAMP_INTERVAL_MS);

// this needs to be run early so we can begin listening to these browser events
// as soon as possible
const lazyListener = new ExtensionLazyListener(chrome, {
  runtime: ['onInstalled'],
});

// Set the lazy listener on globalThis.stateHooks so that other bundles can
// access it.
globalThis.stateHooks.lazyListener = lazyListener;
const startupPorts = createPortQueue<StartupPortHandler>(console.error);
globalThis.stateHooks.startupPorts = startupPorts;

let runImportScriptsInitiated = false;

async function runImportScripts() {
  // Bail if we've already run importScripts
  if (runImportScriptsInitiated) {
    return;
  }
  runImportScriptsInitiated = true;

  const startImportScriptsTime = performance.now();

  await import('./scripts/background');

  const endImportScriptsTime = performance.now();

  // for performance metrics/reference
  console.log(
    `importScripts completed in ${
      (endImportScriptsTime - startImportScriptsTime) / 1000
    } seconds`,
  );
}

// Ref: https://stackoverflow.com/questions/66406672/chrome-extension-mv3-modularize-service-worker-js-file
self.addEventListener('install', runImportScripts);

// listen for connection events from other contexts, and respond to liveness
// checks, and ping them to let them know we're listening.
chrome.runtime.onConnect.addListener((port) => {
  console.log(
    'MetaMask service worker: Received connection from port',
    port.name,
  );
  try {
    port.postMessage({
      data: {
        method: APP_INIT_LIVENESS_METHOD,
      },
      name: 'app-init-liveness',
    });
    startupPorts.enqueue(port, (connect) => connect(port));
  } catch (e) {
    if (!isPortDisconnectedError(e)) {
      console.error(e);
    }
  }
});
chrome.runtime.onConnectExternal.addListener((port) => {
  startupPorts.enqueue(port, (connect) => connect(port, true));
});

/*
 * If the service worker is stopped and restarted, then the 'install' event will not occur
 * and the chrome.runtime.onMessage will only occur if it was a message that restarted the
 * the service worker. To ensure that runImportScripts is called, we need to call it in module
 * scope as below. To avoid having `runImportScripts()` called before installation, we only
 * call it if the serviceWorker state is 'activated'. More on service worker states here:
 * https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorker/state. Testing also shows
 * that whenever the already installed service worker is stopped and then restarted, the state
 * is 'activated'.
 */
// @ts-expect-error - typescript doesn't know about this
if (self.serviceWorker.state === 'activated') {
  runImportScripts();
}

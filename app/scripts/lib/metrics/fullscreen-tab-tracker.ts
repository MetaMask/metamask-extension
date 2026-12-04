export type FullscreenTabTracker = {
  /**
   * Records a newly connected fullscreen UI port for the given tab.
   *
   * @param tabId - The id of the tab that owns the port.
   * @returns A function to call when that port closes. It removes the tab
   * only when no other port is still connected for it.
   */
  trackPort: (tabId: number) => () => void;
};

/**
 * Creates a tracker that keeps `openMetamaskTabsIDs` in sync with the
 * fullscreen UI ports that are actually connected. A tab stays marked as open
 * until every port it connected has closed.
 *
 * @param openMetamaskTabsIDs - The shared map of open fullscreen tab ids.
 * @returns The fullscreen tab tracker.
 */
export function createFullscreenTabTracker(
  openMetamaskTabsIDs: Record<number, true>,
): FullscreenTabTracker {
  const portCounts: Record<number, number> = {};

  const trackPort = (tabId: number) => {
    portCounts[tabId] = (portCounts[tabId] ?? 0) + 1;
    openMetamaskTabsIDs[tabId] = true;

    let hasClosed = false;
    return () => {
      if (hasClosed) {
        return;
      }
      hasClosed = true;
      portCounts[tabId] -= 1;
      if (portCounts[tabId] <= 0) {
        delete portCounts[tabId];
        delete openMetamaskTabsIDs[tabId];
      }
    };
  };

  return { trackPort };
}

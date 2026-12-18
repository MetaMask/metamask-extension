import { useCallback } from 'react';
import {
  type AppReviewBlocker,
  type AppReviewControllerState,
  type AppReviewPromptOutcome,
  type EligibleReviewPrompt,
} from '@metamask-previews/app-review-controller';
import type { Json } from '@metamask/utils';
import {
  submitRequestToBackground,
  subscribeToMessengerEvent,
} from '../store/background-connection';

/**
 * Hook for interacting with AppReviewController from the UI layer.
 * Supports UI-only blockers, prompt claim lifecycle, and competing-prompt mutual exclusion.
 */
export function useAppReview() {
  const recordBlocker = useCallback(
    async (blocker: AppReviewBlocker): Promise<void> => {
      try {
        await submitRequestToBackground('AppReviewController:recordBlocker', [
          blocker,
        ]);
      } catch {
        // Non-blocking
      }
    },
    [],
  );

  const claimPromptSlot = useCallback(
    async (
      onboardingDate?: number | null,
    ): Promise<EligibleReviewPrompt | null> => {
      try {
        return await submitRequestToBackground<EligibleReviewPrompt | null>(
          'AppReviewController:claimPromptSlot',
          [onboardingDate],
        );
      } catch {
        return null;
      }
    },
    [],
  );

  const releasePromptSlot = useCallback(async (): Promise<void> => {
    try {
      await submitRequestToBackground(
        'AppReviewController:releasePromptSlot',
        [],
      );
    } catch {
      // Non-blocking
    }
  }, []);

  const recordPromptShown = useCallback(async (): Promise<void> => {
    try {
      await submitRequestToBackground(
        'AppReviewController:recordPromptShown',
        [],
      );
    } catch {
      // Non-blocking
    }
  }, []);

  const recordPromptOutcome = useCallback(
    async (outcome: AppReviewPromptOutcome): Promise<void> => {
      try {
        await submitRequestToBackground(
          'AppReviewController:recordPromptOutcome',
          [outcome],
        );
      } catch {
        // Non-blocking
      }
    },
    [],
  );

  const claimCompetingPromptSlot = useCallback(
    async (promptId: string): Promise<boolean> => {
      try {
        const result = await submitRequestToBackground<boolean>(
          'AppReviewController:claimCompetingPromptSlot',
          [promptId],
        );
        return result ?? true;
      } catch {
        return true;
      }
    },
    [],
  );

  const releaseCompetingPromptSlot = useCallback(
    async (promptId: string): Promise<void> => {
      try {
        await submitRequestToBackground(
          'AppReviewController:releaseCompetingPromptSlot',
          [promptId],
        );
      } catch {
        // Non-blocking
      }
    },
    [],
  );

  const recordCompetingPromptShown = useCallback(
    async (promptId: string): Promise<void> => {
      try {
        await submitRequestToBackground(
          'AppReviewController:recordCompetingPromptShown',
          [promptId],
        );
      } catch {
        // Non-blocking
      }
    },
    [],
  );

  const subscribeToStateChange = useCallback(
    async (
      listener: (state: AppReviewControllerState) => void,
    ): Promise<() => Promise<void>> => {
      try {
        return await subscribeToMessengerEvent<[Json]>(
          'AppReviewController:stateChange',
          ([state]) => {
            listener(state as AppReviewControllerState);
          },
        );
      } catch {
        return async () => undefined;
      }
    },
    [],
  );

  return {
    recordBlocker,
    claimPromptSlot,
    releasePromptSlot,
    recordPromptShown,
    recordPromptOutcome,
    claimCompetingPromptSlot,
    releaseCompetingPromptSlot,
    recordCompetingPromptShown,
    subscribeToStateChange,
  };
}

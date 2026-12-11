import { useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';

export interface OptimisticActionOptions<TState, TPayload, TResult = any> {
  currentState: TState;
  updateLocalState: (newState: TState) => void;
  optimisticTransform: (prev: TState, payload: TPayload) => TState;
  serverMutation: (payload: TPayload) => Promise<TResult>;
  onSuccess?: (result: TResult, payload: TPayload) => void;
  onError?: (error: any, rollbackState: TState, payload: TPayload) => void;
  successMessage?: string | ((result: TResult) => string);
  errorMessage?: string | ((error: any) => string);
  silentToast?: boolean;
}

/**
 * Pure deterministic optimistic transition helper with automatic rollback.
 */
export async function executeOptimisticTransition<TState, TPayload, TResult = any>(
  options: Omit<OptimisticActionOptions<TState, TPayload, TResult>, 'successMessage' | 'errorMessage' | 'silentToast'>,
  payload: TPayload
): Promise<{ success: boolean; data?: TResult; error?: any; rolledBack: boolean }> {
  const previousState = options.currentState;
  const optimisticState = options.optimisticTransform(previousState, payload);
  options.updateLocalState(optimisticState);

  try {
    const result = await options.serverMutation(payload);
    if (options.onSuccess) {
      options.onSuccess(result, payload);
    }
    return { success: true, data: result, rolledBack: false };
  } catch (err: any) {
    options.updateLocalState(previousState);
    if (options.onError) {
      options.onError(err, previousState, payload);
    }
    return { success: false, error: err, rolledBack: true };
  }
}

/**
 * Enterprise hook for executing optimistic state updates with automatic
 * rollback, toast feedback, and duplicate invocation prevention.
 */
export function useOptimisticAction<TState, TPayload, TResult = any>() {
  const [isMutating, setIsMutating] = useState(false);
  const isExecutingRef = useRef(false);

  const execute = useCallback(
    async (
      options: OptimisticActionOptions<TState, TPayload, TResult>,
      payload: TPayload
    ): Promise<{ success: boolean; data?: TResult; error?: any }> => {
      if (isExecutingRef.current) {
        return { success: false, error: new Error('Action already in progress') };
      }

      isExecutingRef.current = true;
      setIsMutating(true);

      try {
        const outcome = await executeOptimisticTransition(
          {
            currentState: options.currentState,
            updateLocalState: options.updateLocalState,
            optimisticTransform: options.optimisticTransform,
            serverMutation: options.serverMutation,
            onSuccess: options.onSuccess,
            onError: options.onError,
          },
          payload
        );

        if (outcome.success) {
          if (!options.silentToast && options.successMessage) {
            const msg =
              typeof options.successMessage === 'function'
                ? options.successMessage(outcome.data as TResult)
                : options.successMessage;
            toast.success(msg);
          }
          return { success: true, data: outcome.data };
        }

        if (!options.silentToast) {
          const errorMsg =
            typeof options.errorMessage === 'function'
              ? options.errorMessage(outcome.error)
              : options.errorMessage || outcome.error?.message || 'Action failed. Rolling back changes.';
          toast.error(errorMsg);
        }
        return { success: false, error: outcome.error };
      } finally {
        isExecutingRef.current = false;
        setIsMutating(false);
      }
    },
    []
  );

  return {
    execute,
    isMutating,
  };
}

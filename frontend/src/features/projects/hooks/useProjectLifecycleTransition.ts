import { useCallback, useState } from "react";
import {
  type ProjectLifecycleTransitionResult,
  transitionProjectLifecycle,
} from "../api/projectsApi";
import type { ProjectLifecycleStatus } from "../types";

export type LifecycleTransitionState = {
  submitting: boolean;
  error: string | null;
  result: ProjectLifecycleTransitionResult | null;
};

export function useProjectLifecycleTransition(
  projectId: string | undefined,
  history: { retry: () => void } | undefined,
) {
  const [state, setState] = useState<LifecycleTransitionState>({
    submitting: false,
    error: null,
    result: null,
  });

  const submit = useCallback(
    async (input: { status: ProjectLifecycleStatus; reason?: string }) => {
      if (!projectId) {
        return null;
      }
      setState({ submitting: true, error: null, result: null });
      try {
        const result = await transitionProjectLifecycle(projectId, input.status, input.reason);
        setState({ submitting: false, error: null, result });
        history?.retry();
        return result;
      } catch (cause) {
        setState({
          submitting: false,
          error: cause instanceof Error ? cause.message : "The lifecycle transition was rejected.",
          result: null,
        });
        return null;
      }
    },
    [projectId, history],
  );

  const clear = useCallback(() => {
    setState({ submitting: false, error: null, result: null });
  }, []);

  return { ...state, submit, clear };
}

import { useCallback } from "react";
import { useAsyncResource } from "../../shared/useAsyncResource";
import { listContracts } from "../api/contractsApi";

export function useContracts(projectId: string | undefined, enabled = true) {
  const loader = useCallback(async () => {
    if (!projectId) return [];
    const contracts = await listContracts();
    return contracts.filter((contract) => contract.projectId === projectId);
  }, [projectId]);
  return useAsyncResource(loader, Boolean(projectId) && enabled);
}
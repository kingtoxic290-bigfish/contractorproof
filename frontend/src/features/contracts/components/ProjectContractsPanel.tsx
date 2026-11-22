import { useMemo, useState } from "react";
import { Card } from "../../../components/ui/Card";
import { formatTimestamp } from "../../../utils/format";
import { queryErrorMessage } from "../../shared/query";
import { QueryPanel } from "../../shared/QueryPanel";
import { createContract, createContractVersion, listContractVersions } from "../api/contractsApi";
import { useContracts } from "../hooks/useContracts";
import type { PublicContract, PublicContractVersion } from "../types";

export function ProjectContractsPanel({
  projectId,
  projectName,
  contractorId,
  contractorName,
  clientName,
  canCreate,
}: {
  projectId: string;
  projectName: string;
  contractorId: string;
  contractorName: string;
  clientName: string;
  canCreate: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const contracts = useContracts(projectId, isExpanded);
  const [createdContract, setCreatedContract] = useState<PublicContract | null>(null);
  const [creating, setCreating] = useState(false);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [requestedVersions, setRequestedVersions] = useState<Record<string, PublicContractVersion[]>>({});
  const [draftContents, setDraftContents] = useState<Record<string, string>>({});
  const [creatingVersionId, setCreatingVersionId] = useState<string | null>(null);
  const records = createdContract
    ? [createdContract, ...(contracts.data ?? []).filter((item) => item.id !== createdContract.id)]
    : contracts.data ?? [];

  const canonicalContractText = useMemo(
    () => `Contract reference: ${projectName}\nProject: ${projectName}\nClient: ${clientName}\nContractor: ${contractorName}\nStatus: DRAFT`,
    [clientName, contractorName, projectName],
  );

  async function loadVersions(contractId: string) {
    const versions = await listContractVersions(contractId);
    setRequestedVersions((current) => ({ ...current, [contractId]: versions }));
    return versions;
  }

  async function onCreate() {
    setCreating(true);
    setCreateError(null);
    try {
      const contract = await createContract({ projectId, contractorId });
      setCreatedContract(contract);
    } catch (error) {
      setCreateError(queryErrorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Card
      title="Digital contract"
      description="A foundational record connecting this client, assigned contractor, and project."
      className="mt-5"
      actions={canCreate ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsExpanded((expanded) => !expanded)}
            className="inline-flex items-center rounded-md border border-stone-300 px-3.5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            {isExpanded ? "Hide contracts" : "View contracts"}
          </button>
          <button
            type="button"
            onClick={() => void onCreate()}
            disabled={creating}
            className="inline-flex items-center rounded-md bg-ms-primary px-3.5 py-2 text-sm font-semibold text-white hover:bg-ms-primary-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            {creating ? "Creating..." : "Create contract"}
          </button>
        </div>
      ) : null}
    >
      {createError ? <p className="mb-3 text-sm text-red-800" role="alert">{createError}</p> : null}
      {createdContract && !isExpanded ? (
        <p className="text-sm text-stone-700">Created contract {createdContract.reference}.</p>
      ) : null}
      {isExpanded ? <QueryPanel
        status={contracts.status}
        error={contracts.error}
        onRetry={() => void contracts.retry()}
        loadingMessage="Loading contract records..."
        emptyTitle="No digital contract recorded."
        emptyDescription={canCreate ? "Creating a contract is optional and does not change the project workflow." : "No contract record is available for this project."}
      >
        <ul className="space-y-4">
          {records.map((contract) => {
            const created = formatTimestamp(contract.createdAt);
            const updated = formatTimestamp(contract.updatedAt);
            const versions = requestedVersions[contract.id] ?? [];
            const latest = versions[versions.length - 1];
            return (
              <li key={contract.id} className="border-t border-stone-200 pt-4 first:border-0 first:pt-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Contract reference</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-stone-900">{contract.reference}</p>
                  </div>
                  <span className="rounded-md border border-stone-300 px-2 py-1 text-xs font-semibold text-stone-700">
                    {contract.status}
                  </span>
                </div>
                <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-stone-500">Project</dt><dd className="font-medium text-stone-900">{contract.projectName || projectName}</dd></div>
                  <div><dt className="text-stone-500">Client</dt><dd className="font-medium text-stone-900">{contract.clientName || clientName}</dd></div>
                  <div><dt className="text-stone-500">Contractor</dt><dd className="font-medium text-stone-900">{contract.contractorName || contractorName}</dd></div>
                  <div><dt className="text-stone-500">Created</dt><dd className="font-medium text-stone-900">{created ? <time dateTime={created.dateTime}>{created.text}</time> : "Not available"}</dd></div>
                  <div><dt className="text-stone-500">Updated</dt><dd className="font-medium text-stone-900">{updated ? <time dateTime={updated.dateTime}>{updated.text}</time> : "Not available"}</dd></div>
                </dl>

                <div className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Current version</p>
                      <p className="mt-1 text-sm font-medium text-stone-900">
                        {latest ? `Version ${latest.versionNumber}` : "No version snapshot yet"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadVersions(contract.id)}
                      className="text-sm font-semibold text-ms-primary underline underline-offset-2"
                    >
                      {versions.length ? "Refresh history" : "Load history"}
                    </button>
                  </div>
                  {latest ? (
                    <div className="mt-3 space-y-2 text-sm text-stone-700">
                      <p><span className="font-semibold text-stone-900">Hash:</span> {latest.contentHash}</p>
                      <p><span className="font-semibold text-stone-900">Created:</span> {formatTimestamp(latest.createdAt)?.text ?? latest.createdAt}</p>
                      {latest.createdByName ? <p><span className="font-semibold text-stone-900">Creator:</span> {latest.createdByName}</p> : null}
                    </div>
                  ) : null}
                  {versions.length ? (
                    <ul className="mt-3 space-y-2 border-t border-stone-200 pt-3 text-sm text-stone-700">
                      {versions.map((version) => (
                        <li key={version.id} className="rounded border border-stone-200 bg-white p-2">
                          <p className="font-semibold text-stone-900">Version {version.versionNumber}</p>
                          <p className="mt-1 break-all">SHA-256: {version.contentHash}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                {canCreate ? (
                  <div className="mt-4 rounded-md border border-stone-200 bg-white p-3">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-stone-500">Create a new contract version</label>
                    <textarea
                      value={draftContents[contract.id] ?? canonicalContractText}
                      onChange={(event) => setDraftContents((current) => ({ ...current, [contract.id]: event.target.value }))}
                      className="mt-2 min-h-24 w-full rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-ms-primary focus:outline-none"
                    />
                    {versionError ? <p className="mt-2 text-sm text-red-800">{versionError}</p> : null}
                    <button
                      type="button"
                      onClick={async () => {
                        setCreatingVersionId(contract.id);
                        setVersionError(null);
                        try {
                          const version = await createContractVersion(contract.id, draftContents[contract.id] ?? canonicalContractText);
                          setRequestedVersions((current) => ({
                            ...current,
                            [contract.id]: [...(current[contract.id] ?? []), version],
                          }));
                        } catch (error) {
                          setVersionError(queryErrorMessage(error));
                        } finally {
                          setCreatingVersionId(null);
                        }
                      }}
                      disabled={creatingVersionId === contract.id}
                      className="mt-3 inline-flex items-center rounded-md bg-ms-primary px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {creatingVersionId === contract.id ? "Creating version..." : "Create version"}
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </QueryPanel> : null}
      {!canCreate && !isExpanded ? (
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="text-sm font-semibold text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          View contracts
        </button>
      ) : null}
    </Card>
  );
}
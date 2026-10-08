import type { PublicVerificationProof } from "../types";

/** Displays only proof metadata returned alongside this verification result. */
export function BlockchainProof({ proof }: { proof: PublicVerificationProof | null }) {
  const state = !proof
    ? "No proof"
    : proof.txHash && proof.blockNumber != null && proof.blockNumber > 0
      ? "Confirmed"
      : "Pending";

  return (
    <div className="rounded-md border border-stone-200 bg-stone-50 px-3 py-3">
      <h3 className="text-lg font-semibold text-stone-900">Blockchain proof</h3>
      <p className="mt-1 text-lg font-semibold text-stone-900">Status: {state}</p>
      <p className="mt-2 text-sm text-stone-600">
        {state === "No proof"
          ? "A blockchain proof is not currently available for this verification."
          : state === "Confirmed"
            ? "ContractorProof recorded the verified evidence fingerprint on the blockchain. This provides a tamper-evident integrity record; it does not establish that the underlying claim is true."
            : "The blockchain proof is awaiting confirmation. The integrity result and human decision remain separate records."}
      </p>
      {proof ? (
        <details className="mt-3 border-t border-stone-200 pt-3">
          <summary className="cursor-pointer text-sm font-medium text-stone-700">Technical &amp; Audit Details</summary>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wide text-stone-500">Event</dt>
            <dd className="mt-1 break-words text-stone-800">{proof.eventType}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wide text-stone-500">Transaction hash</dt>
            <dd className="mt-1 break-all font-mono text-sm text-stone-800">
              {proof.txHash ?? "Not provided"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wide text-stone-500">Block number</dt>
            <dd className="mt-1 text-stone-800">{proof.blockNumber ?? "Not confirmed"}</dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-stone-500">Anchored evidence hash</dt>
            <dd className="mt-1 break-all font-mono text-sm text-stone-800">
              {proof.evidenceHash ?? "Not provided"}
            </dd>
          </div>
          </dl>
        </details>
      ) : null}
    </div>
  );
}

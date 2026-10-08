import { verificationTone } from "../../../components/ui/statusTone";
import { cn } from "../../../utils/cn";

/**
 * Renders one of the four backend verification states.
 *
 * The state name is always visible as text and paired with an icon, so it is
 * never communicated by colour alone. The wording is the backend's state and is
 * never renamed.
 */
export function VerificationStatus({ status }: { status: string }) {
  const { tone, icon: Icon, meaning } = verificationTone(status);
  const friendlyLabel = status === "PENDING" || status === "UNAVAILABLE" ? "Pending or unavailable" : status;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-lg font-bold",
        tone,
      )}
      title={meaning}
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
      <span>{status}</span>
      {status === "PENDING" || status === "UNAVAILABLE" ? (
        <span className="sr-only">{friendlyLabel}</span>
      ) : null}
    </span>
  );
}

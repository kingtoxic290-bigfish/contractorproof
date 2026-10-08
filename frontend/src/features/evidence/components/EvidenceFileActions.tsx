import { useState } from "react";
import { Download, Eye } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { getEvidenceFile } from "../api/evidenceApi";

export function EvidenceFileActions({
  evidenceId,
  fileName,
}: {
  evidenceId: string;
  fileName: string;
}) {
  const [busy, setBusy] = useState<"view" | "download" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function viewEvidence() {
    const preview = window.open("about:blank", "_blank");
    if (!preview) {
      setError("Allow pop-ups to view this evidence in a new tab.");
      return;
    }
    preview.opener = null;
    setBusy("view");
    setError(null);
    try {
      const blob = await getEvidenceFile(evidenceId, "inline");
      const url = URL.createObjectURL(blob);
      preview.location.replace(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      preview.close();
      setError(cause instanceof Error ? cause.message : "Evidence could not be opened.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadEvidence() {
    setBusy("download");
    setError(null);
    try {
      const blob = await getEvidenceFile(evidenceId, "attachment");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Evidence could not be downloaded.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap gap-3">
      <Button type="button" disabled={busy !== null} onClick={() => void viewEvidence()}>
        <Eye className="h-4 w-4" aria-hidden="true" />
        {busy === "view" ? "Opening evidence..." : "View Evidence"}
      </Button>
      <Button type="button" variant="secondary" disabled={busy !== null} onClick={() => void downloadEvidence()}>
        <Download className="h-4 w-4" aria-hidden="true" />
        {busy === "download" ? "Downloading..." : "Download Evidence"}
      </Button>
      {error ? <p role="alert" className="w-full text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
import { useRef, useState } from "react";
import { uploadEvidence } from "../../evidence/api/evidenceApi";
import { siteOpsApi } from "../api/siteOperationsApi";

export type AttachedLink = { evidenceId: string; fileName?: string };

export function EvidenceAttach({ projectId, onAttached, label = "Attach evidence" }: { projectId: string; onAttached: (links: AttachedLink[]) => void; label?: string }) {
  const fileRef = useRef<HTMLInputElement|null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");

  const upload = async (files: FileList | null) => {
    if (!files || !projectId) return;
    setBusy(true); setError(""); setStatus("Resolving project evidence target…");
    try {
      const target = (await siteOpsApi.evidenceTarget(projectId)).data.target;
      const links: AttachedLink[] = [];
      for (const file of Array.from(files)) {
        setStatus(`Uploading ${file.name}…`);
        const ev = await uploadEvidence({ milestoneId: target.milestoneId, file });
        links.push({ evidenceId: ev.id, fileName: ev.fileName || file.name });
      }
      setStatus(`Attached ${links.length} file(s).`);
      onAttached(links);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e:any) {
      setError(String(e?.message || e)); setStatus("");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt" capture="environment" className="text-xs" onChange={e=>void upload(e.target.files)} disabled={busy} />
        <span className="text-xs text-stone-600">{label} (existing evidence storage; ownership validated)</span>
      </div>
      {busy ? <div className="text-blue-700">⏳ {status}</div> : null}
      {!busy && status ? <div className="text-green-700">✓ {status}</div> : null}
      {error ? <div className="text-red-600">Upload failed: {error}</div> : null}
    </div>
  );
}

interface EvidenceThumbProps {
  evidenceId: string;
  fileName?: string | null;
}

export function EvidenceThumb({ evidenceId, fileName }: EvidenceThumbProps) {
  const [err, setErr] = useState("");
  const open = async () => {
    try {
      const { getEvidenceFile } = await import("../../evidence/api/evidenceApi");
      const blob = await getEvidenceFile(evidenceId, "inline");
      const u = URL.createObjectURL(blob); window.open(u, "_blank", "noopener,noreferrer");
    } catch (e:any) { setErr(String(e?.message||e)); }
  };
  return <span className="inline-flex items-center gap-1 mr-2"><button type="button" className="underline text-blue-700" onClick={()=>void open()}>{fileName||evidenceId.slice(0,8)}</button>{err?<span className="text-red-600 text-xs">{err}</span>:null}</span>;
}

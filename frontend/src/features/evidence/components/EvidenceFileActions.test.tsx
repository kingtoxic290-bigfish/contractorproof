import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEvidenceFile } from "../api/evidenceApi";
import { EvidenceFileActions } from "./EvidenceFileActions";

vi.mock("../api/evidenceApi", () => ({
  getEvidenceFile: vi.fn(),
}));

describe("EvidenceFileActions", () => {
  const objectUrl = "blob:contractorproof-evidence";
  let replacePreview: ReturnType<typeof vi.fn>;
  let closePreview: ReturnType<typeof vi.fn>;
  let anchorClick: ReturnType<typeof vi.fn>;
  let createObjectUrl: ReturnType<typeof vi.fn>;
  let downloadedName: string | undefined;

  beforeEach(() => {
    vi.mocked(getEvidenceFile).mockReset();
    vi.mocked(getEvidenceFile).mockResolvedValue(new Blob(["stored evidence bytes"]));
    replacePreview = vi.fn();
    closePreview = vi.fn();
    createObjectUrl = vi.fn(() => objectUrl);
    anchorClick = vi.fn(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });
    downloadedName = undefined;
    vi.spyOn(window, "open").mockReturnValue({
      opener: null,
      location: { replace: replacePreview },
      close: closePreview,
    } as unknown as Window);
    vi.stubGlobal("URL", {
      createObjectURL: createObjectUrl,
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(anchorClick);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens the authorized evidence bytes in a new tab for browser preview", async () => {
    const user = userEvent.setup();
    render(<EvidenceFileActions evidenceId="evidence-1" fileName="site.jpg" />);

    await user.click(screen.getByRole("button", { name: "View Evidence" }));

    expect(getEvidenceFile).toHaveBeenCalledWith("evidence-1", "inline");
    expect(replacePreview).toHaveBeenCalledWith(objectUrl);
  });

  it("downloads the authorized evidence bytes using the original filename", async () => {
    const user = userEvent.setup();
    render(<EvidenceFileActions evidenceId="evidence-1" fileName="site.jpg" />);

    await user.click(screen.getByRole("button", { name: "Download Evidence" }));

    expect(getEvidenceFile).toHaveBeenCalledWith("evidence-1", "attachment");
    expect(anchorClick).toHaveBeenCalledOnce();
    expect(downloadedName).toBe("site.jpg");
  });
});
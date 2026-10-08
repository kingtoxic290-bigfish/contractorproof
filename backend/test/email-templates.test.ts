import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { emailTemplates } from "../src/services/notifications/templates";

describe("N4 email templates", () => {
  const baseUrl = "http://localhost:5173";

  beforeAll(() => {
    process.env.FRONTEND_URL = baseUrl;
  });

  afterAll(() => {
    delete process.env.FRONTEND_URL;
  });

  it("renders invitation created email", () => {
    const result = emailTemplates.invitationCreated({
      recipientName: "Test Contractor",
      projectName: "Test Project",
      clientName: "Test Client",
      contractorName: "Test Contractor",
      invitationUrl: `${baseUrl}/invitations/token123/accept`,
      expiresAt: "2026-10-08T12:00:00Z",
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("Test Project");
    expect(result.html).toContain("Test Client");
    expect(result.html).toContain("Test Contractor");
    expect(result.html).toContain("Review Invitation");
    expect(result.html).toContain("invitations/token123/accept");
    expect(result.html).not.toContain("password");
    expect(result.html).not.toContain("JWT");
    expect(result.html).not.toContain("bearer");
    expect(result.text).toContain("Test Project");
    expect(result.text).toContain("Review invitation:");
    expect(result.text).not.toContain("password");
    expect(result.text).not.toContain("JWT");
    expect(result.text).not.toContain("bearer");
  });

  it("renders invitation accepted email", () => {
    const result = emailTemplates.invitationAccepted({
      recipientName: "Test Client",
      contractorName: "Test Contractor",
      projectName: "Test Project",
      projectUrl: `${baseUrl}/projects/proj-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("Test Contractor");
    expect(result.html).toContain("Test Project");
    expect(result.html).toContain("View Project");
    expect(result.html).toContain("projects/proj-123");
    expect(result.html).not.toContain("password");
    expect(result.text).toContain("Test Project");
    expect(result.text).toContain("projects/proj-123");
  });

  it("renders invitation rejected email", () => {
    const result = emailTemplates.invitationRejected({
      recipientName: "Test Client",
      contractorName: "Test Contractor",
      projectName: "Test Project",
      projectUrl: `${baseUrl}/projects/proj-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("Test Contractor");
    expect(result.html).toContain("rejected");
    expect(result.html).toContain("View Project");
    expect(result.html).not.toContain("password");
    expect(result.text).toContain("rejected");
  });

  it("renders evidence submitted email", () => {
    const result = emailTemplates.evidenceSubmitted({
      recipientName: "Test Client",
      fileName: "evidence.pdf",
      milestoneName: "Milestone 1",
      projectName: "Test Project",
      milestoneUrl: `${baseUrl}/milestones/mil-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("evidence.pdf");
    expect(result.html).toContain("Milestone 1");
    expect(result.html).toContain("Test Project");
    expect(result.html).toContain("Review Evidence");
    expect(result.html).toContain("milestones/mil-123");
    expect(result.html).not.toMatch(/password|token|jwt|bearer/i);
    expect(result.text).toContain("evidence.pdf");
    expect(result.text).not.toMatch(/password|token|jwt|bearer/i);
  });

  it("renders evidence approved email", () => {
    const result = emailTemplates.evidenceApproved({
      recipientName: "Test Contractor",
      milestoneName: "Milestone 1",
      projectName: "Test Project",
      milestoneUrl: `${baseUrl}/milestones/mil-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("approved");
    expect(result.html).toContain("View Milestone");
    expect(result.html).not.toMatch(/password|token|jwt|bearer/i);
    expect(result.text).toContain("approved");
  });

  it("renders evidence correction required email", () => {
    const result = emailTemplates.evidenceCorrectionRequired({
      recipientName: "Test Contractor",
      fileName: "evidence.pdf",
      milestoneName: "Milestone 1",
      projectName: "Test Project",
      milestoneUrl: `${baseUrl}/milestones/mil-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("requires correction");
    expect(result.html).toContain("evidence.pdf");
    expect(result.html).toContain("View Milestone");
    expect(result.html).not.toMatch(/password|token|jwt|bearer/i);
    expect(result.text).toContain("requires correction");
  });

  it("renders milestone verified email", () => {
    const result = emailTemplates.milestoneVerified({
      recipientName: "Test Contractor",
      milestoneName: "Milestone 1",
      projectName: "Test Project",
      milestoneUrl: `${baseUrl}/milestones/mil-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("verified");
    expect(result.html).toContain("View Milestone");
    expect(result.html).not.toMatch(/password|token|jwt|bearer/i);
    expect(result.text).toContain("verified");
  });

  it("renders milestone rejected email", () => {
    const result = emailTemplates.milestoneRejected({
      recipientName: "Test Contractor",
      milestoneName: "Milestone 1",
      projectName: "Test Project",
      milestoneUrl: `${baseUrl}/milestones/mil-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("requires correction");
    expect(result.html).toContain("View Milestone");
    expect(result.html).not.toMatch(/password|token|jwt|bearer/i);
    expect(result.text).toContain("requires correction");
  });

  it("renders project completed email", () => {
    const result = emailTemplates.projectCompleted({
      recipientName: "Test Client",
      projectName: "Test Project",
      projectUrl: `${baseUrl}/projects/proj-123`,
    });

    expect(result.subject).toContain("Test Project");
    expect(result.html).toContain("completed");
    expect(result.html).toContain("View Project");
    expect(result.html).toContain("projects/proj-123");
    expect(result.html).not.toMatch(/password|token|jwt|bearer/i);
    expect(result.text).toContain("completed");
  });

  it("uses configured frontend URL for deep links", () => {
    process.env.FRONTEND_URL = "https://contractorproof.example.com";
    const result = emailTemplates.projectCompleted({
      recipientName: "Test Client",
      projectName: "Test Project",
      projectUrl: "https://contractorproof.example.com/projects/proj-123",
    });

    expect(result.html).toContain("https://contractorproof.example.com/projects/proj-123");
    expect(result.text).toContain("https://contractorproof.example.com/projects/proj-123");
    delete process.env.FRONTEND_URL;
  });

  it("does not expose raw invitation tokens outside the invitation URL", () => {
    const result = emailTemplates.invitationCreated({
      recipientName: "Test Contractor",
      projectName: "Test Project",
      clientName: "Test Client",
      contractorName: "Test Contractor",
      invitationUrl: `${baseUrl}/invitations/safe-token/accept`,
      expiresAt: "2026-10-08T12:00:00Z",
    });

    const urlMatch = result.html.match(/href="([^"]+)"/);
    const href = urlMatch ? urlMatch[1] : "";
    expect(href).toContain("safe-token");
    expect(result.html).toContain("safe-token");
    const bodyText = result.html.replace(/href="[^"]+"/g, "");
    expect(bodyText).not.toContain("safe-token");
    expect(result.text).toContain("Review invitation:");
  });
});

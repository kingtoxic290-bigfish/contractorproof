import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "../services/api/auth";
import { loadDashboard } from "../pages/dashboardApi";
import { renderApp, seedSession } from "./renderApp";
import { buildCrumbs } from "../components/navigation/Breadcrumbs";
import { visibleNavItems } from "../components/navigation/navConfig";
import { i18n } from "../i18n";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../pages/dashboardApi", () => ({
  loadDashboard: vi.fn(),
}));

vi.mock("../services/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/api/client")>();
  return {
    ...actual,
    getHealth: vi.fn().mockResolvedValue({ status: "ok", service: "contractorproof-api" }),
  };
});

describe("navigation", () => {
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem("contractorproof-language", "en");
    await i18n.changeLanguage("en");
    seedSession();
    vi.mocked(loadDashboard).mockResolvedValue([]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await i18n.changeLanguage("en");
    localStorage.clear();
  });

  it("links the milestone breadcrumb back to milestone detail on its review route", () => {
    const crumbs = buildCrumbs("/milestones/22222222-2222-4222-8222-222222222222/review");

    expect(crumbs[1]).toMatchObject({
      label: "Milestone",
      to: "/milestones/22222222-2222-4222-8222-222222222222",
    });
    expect(crumbs[2]).toMatchObject({ label: "Review Evidence" });
  });

  it("renders application navigation for an authenticated auditor", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-2",
      email: "auditor@example.com",
      fullName: "Demo Auditor",
      role: "AUDITOR",
    });

    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Operations Dashboard" })).toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Application" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /^Home$/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.getAllByRole("link", { name: /Project History/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Audit trail/i })).not.toBeInTheDocument();
  });

  it("hides audit navigation for a contractor", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-1",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });

    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Contractor Work Dashboard" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Audit trail/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Home$/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: /^Projects$/i })).toBeInTheDocument();
    expect(visibleNavItems("CONTRACTOR").find((item) => item.to === "/passports")?.label).toBe("Project History");
    expect(screen.queryByRole("link", { name: /Create Project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Contractors/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Verification/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Variations/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Corrections|Disputes/i })).not.toBeInTheDocument();
  });

  it("shows English and Kiswahili client navigation and persists explicit switches", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Project Management Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Home$/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.getAllByRole("link", { name: /Create Project/i })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Find a Contractor" })).toHaveAttribute("href", "/contractors");
    expect(screen.getByRole("link", { name: /Project History/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Projects" })).toBeInTheDocument();

    const selector = screen.getByRole("combobox", { name: "Select language" });
    const user = userEvent.setup();
    await user.selectOptions(selector, "sw");
    expect(await screen.findByRole("link", { name: "Nyumbani" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashibodi" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Miradi" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tafuta Mkandarasi" })).toBeInTheDocument();
    expect(localStorage.getItem("contractorproof-language")).toBe("sw");

    await user.selectOptions(selector, "en");
    expect(await screen.findByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(localStorage.getItem("contractorproof-language")).toBe("en");
  });

  it.each(["AUDITOR", "PROCUREMENT_OFFICER"] as const)("allows %s to reach project history", async (role) => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "reviewer-1",
      email: "reviewer@example.com",
      fullName: "Internal Reviewer",
      role,
    });

    renderApp("/passports");

    expect(await screen.findByRole("heading", { name: "Project Passports" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Home$/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: /Project History/i })).toBeInTheDocument();
  });

  it.each(["/verify", "/public/verify"])(
    "does not render an anonymous verification page for removed route %s",
    async (path) => {
      vi.mocked(authApi.me).mockResolvedValue({
        id: "user-3",
        email: "client@example.com",
        fullName: "Demo Client",
        role: "CLIENT",
      });
      renderApp(path);

      expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "ContractorProof Verification" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Public verification" })).not.toBeInTheDocument();
    },
  );
});

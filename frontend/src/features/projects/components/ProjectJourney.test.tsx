import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProjectJourney, projectJourneySteps } from "./ProjectJourney";

describe("project journey presentation", () => {
  it("shows milestone work as current while milestones remain unverified", () => {
    const steps = projectJourneySteps("IN_PROGRESS", { total: 2, allVerified: false });
    render(<ProjectJourney steps={steps} />);

    expect(screen.getByRole("listitem", { name: "Current: Milestone work and evidence" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "Next: Execution completion" })).toBeInTheDocument();
  });

  it("keeps verified milestones distinct from execution completion and final review", () => {
    const steps = projectJourneySteps("IN_PROGRESS", { total: 2, allVerified: true });
    render(<ProjectJourney steps={steps} />);
    const journey = screen.getByRole("region", { name: "Project journey" });

    expect(within(journey).getByRole("listitem", { name: "Completed: Milestone work and evidence" })).toBeInTheDocument();
    expect(within(journey).getByRole("listitem", { name: "Current: Execution completion" })).toBeInTheDocument();
    expect(within(journey).getByRole("listitem", { name: "Next: Final review" })).toBeInTheDocument();
  });

  it("shows completion as the current step during final review and completed afterward", () => {
    const readiness = { total: 1, allVerified: true };
    const finalReview = projectJourneySteps("UNDER_FINAL_REVIEW", readiness);
    const completed = projectJourneySteps("COMPLETED", readiness);

    expect(finalReview.find((step) => step.label === "Project completed")?.state).toBe("current");
    expect(completed.find((step) => step.label === "Project completed")?.state).toBe("complete");
  });
});
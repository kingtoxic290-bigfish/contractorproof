import type { ProjectLifecycleStatus } from "../types";

export type ProjectJourneyStep = {
  label: string;
  state: "complete" | "current" | "next" | "upcoming";
};

const STATE_MARKERS: Record<ProjectJourneyStep["state"], string> = {
  complete: "✓",
  current: "●",
  next: "→",
  upcoming: "○",
};

/** Maps recorded state to journey labels only; it does not authorize or perform transitions. */
export function projectJourneySteps(
  lifecycleStatus: ProjectLifecycleStatus,
  readiness: { total: number; allVerified: boolean },
): ProjectJourneyStep[] {
  const laterLifecycle = lifecycleStatus === "EXECUTION_COMPLETE" ||
    lifecycleStatus === "UNDER_FINAL_REVIEW" || lifecycleStatus === "COMPLETED";
  const executionRecorded = lifecycleStatus === "EXECUTION_COMPLETE" ||
    lifecycleStatus === "UNDER_FINAL_REVIEW" || lifecycleStatus === "COMPLETED";
  const finalReviewRecorded = lifecycleStatus === "UNDER_FINAL_REVIEW" || lifecycleStatus === "COMPLETED";

  const steps: ProjectJourneyStep[] = [
    { label: "Project and contractor set up", state: "complete" },
    {
      label: "Project started",
      state: lifecycleStatus === "CREATED" ? "current" : "complete",
    },
    {
      label: "Milestone work and evidence",
      state: readiness.allVerified || laterLifecycle
        ? "complete"
        : lifecycleStatus === "IN_PROGRESS" && readiness.total > 0
          ? "current"
          : "upcoming",
    },
    {
      label: "Execution completion",
      state: executionRecorded
        ? "complete"
        : lifecycleStatus === "IN_PROGRESS" && readiness.allVerified
          ? "current"
          : "upcoming",
    },
    {
      label: "Final review",
      state: finalReviewRecorded
        ? "complete"
        : lifecycleStatus === "EXECUTION_COMPLETE"
          ? "current"
          : "upcoming",
    },
    {
      label: "Project completed",
      state: lifecycleStatus === "COMPLETED"
        ? "complete"
        : lifecycleStatus === "UNDER_FINAL_REVIEW"
          ? "current"
          : "upcoming",
    },
  ];

  const currentIndex = steps.findIndex((step) => step.state === "current");
  const nextIndex = steps.findIndex((step, index) => index > currentIndex && step.state === "upcoming");
  if (nextIndex >= 0) steps[nextIndex] = { ...steps[nextIndex], state: "next" };
  return steps;
}

export function ProjectJourney({ steps }: { steps: ProjectJourneyStep[] }) {
  return (
    <section aria-label="Project journey" className="border-b border-stone-200 pb-4">
      <h2 className="text-sm font-semibold text-stone-900">Project journey</h2>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((step) => (
          <li
            key={step.label}
            aria-label={`${step.state === "complete" ? "Completed" : step.state === "current" ? "Current" : step.state === "next" ? "Next" : "Upcoming"}: ${step.label}`}
            className="flex min-w-0 items-center gap-3 border-t border-stone-200 py-2"
          >
            <span
              aria-hidden="true"
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                step.state === "complete"
                  ? "border-ms-primary bg-ms-primary-soft text-ms-primary"
                  : step.state === "current"
                    ? "border-ms-primary bg-ms-primary-soft text-ms-primary"
                    : step.state === "next"
                      ? "border-stone-400 bg-white text-stone-700"
                      : "border-stone-300 bg-stone-50 text-stone-500"
              }`}
            >
              {STATE_MARKERS[step.state]}
            </span>
            <span className="min-w-0 text-sm text-stone-800">{step.label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
import { FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ApiError } from "../../../services/api/errors";
import { createMilestone } from "../api/milestonesApi";

function normalizeError(error: unknown, t: any): string {
  if (error instanceof ApiError) {
    return error.message || t("milestones.serverRejectedMilestone", "The server rejected this milestone.");
  }
  return error instanceof Error ? error.message : t("milestones.serverRejectedMilestone", "The server rejected this milestone.");
}

export function MilestoneCreatePage() {
  const { t } = useTranslation();
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!projectId) {
      setError(t("milestones.projectIdentifierRequired"));
      return;
    }

    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("milestones.milestoneNameRequired"));
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await createMilestone(projectId, {
        name: trimmed,
        description: description.trim() || undefined,
      });
      navigate(`/projects/${encodeURIComponent(projectId)}`);
    } catch (caught) {
      setError(normalizeError(caught, t));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={t("milestones.newMilestone")}
        description={t("milestones.addMilestoneToProject")}
      />

      <div className="flex items-center justify-between gap-3">
        <Link
          to={projectId ? `/projects/${encodeURIComponent(projectId)}` : "/projects"}
          className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          {t("milestones.backToProject")}
        </Link>
      </div>

      <Card
        title={t("milestones.createMilestone")}
        description={t("milestones.provideNameAndDescription")}
      >
        <form className="grid gap-4" onSubmit={onSubmit} noValidate>
          <label className="block text-sm" htmlFor="milestone-name">
            <span className="mb-1 block font-medium text-stone-800">{t("milestones.milestoneName")}</span>
            <input
              id="milestone-name"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error === t("milestones.milestoneNameRequired")) {
                  setError(null);
                }
              }}
              className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
              aria-invalid={Boolean(error && !name.trim())}
              required
            />
          </label>

          <label className="block text-sm" htmlFor="milestone-description">
            <span className="mb-1 block font-medium text-stone-800">{t("milestones.description")}</span>
            <textarea
              id="milestone-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="min-h-[120px] w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            />
          </label>

          {error ? (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : null}

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={submitting}>
              {submitting ? t("milestones.creating") : t("milestones.createMilestoneBtn")}
            </Button>
          </div>
        </form>
      </Card>
    </section>
  );
}

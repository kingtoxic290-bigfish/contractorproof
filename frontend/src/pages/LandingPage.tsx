import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Construction,
  FileCheck2,
  Flag,
  Hash,
  Menu,
  Search,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { BrandLogoHorizontal } from "../components/brand";
import "./landing-page.css";

/**
 * Public landing page.
 *
 * This page explains one thing: how a client finds a contractor by CRB
 * registration number, reviews the Contractor Passport, assigns a project, and
 * then keeps a verifiable record of what happened during execution.
 *
 * It states only what the product actually does. There are no ratings, scores,
 * rankings or recommendations anywhere on this page, and nothing here claims
 * that a cryptographic proof establishes that construction work was truthful.
 * Verification results are the four factual states the system records.
 *
 * Every outbound link points at a route this application already serves:
 * `/login`, `/verify`, and `/contractors` (the existing CRB discovery screen).
 * No landing-page behaviour calls an endpoint that the application does not
 * already use.
 */

const CLIENT_STEPS = [
  {
    number: "01",
    title: "landing.find",
    text: "landing.enterCrbNumber",
  },
  {
    number: "02",
    title: "landing.reviewPassport",
    text: "landing.reviewPassport",
  },
  {
    number: "03",
    title: "landing.assignProject",
    text: "landing.assignProject",
  },
  {
    number: "04",
    title: "landing.verifyExecution",
    text: "landing.verifyExecution",
  },
];

/**
 * What a project goes through, in the order the application records it.
 *
 * The last stage is the point of the whole record: earlier entries stay visible
 * after a correction or a dispute is resolved.
 */
const EXECUTION_STAGES = [
  { label: "landing.projectCreated", note: "landing.clientCreatesProject" },
  { label: "landing.milestone", note: "landing.agreedStagesRecorded" },
  { label: "landing.evidence", note: "landing.contractorDocumentsWork" },
  { label: "landing.inspectionReview", note: "landing.authorisedReviewerCompares" },
  { label: "landing.approval", note: "landing.clientRecordsDecision" },
  { label: "landing.correctionDispute", note: "landing.disagreementRaised" },
  { label: "landing.resolution", note: "landing.outcomeRecorded" },
  { label: "landing.completion", note: "landing.executionClosed" },
  { label: "landing.historicalRecord", note: "landing.projectPassportKeeps" },
];

/**
 * The proof pipeline. Documents stay in controlled storage; only proofs of
 * those documents are anchored.
 */
const PROOF_STAGES = [
  "landing.evidence",
  "landing.sha256Hash",
  "landing.authorisedVerification",
  "landing.blockchainProof",
  "landing.verification",
];

const VERIFICATION_STATES = [
  {
    name: "MATCH",
    detail: "verification.status.MATCH",
    tone: "positive",
  },
  {
    name: "MISMATCH",
    detail: "verification.status.MISMATCH",
    tone: "negative",
  },
  {
    name: "PENDING",
    detail: "verification.status.PENDING",
    tone: "neutral",
  },
  {
    name: "UNAVAILABLE",
    detail: "verification.status.UNAVAILABLE",
    tone: "neutral",
  },
];

const CLIENT_ACTIONS = [
  { title: "landing.discover", text: "landing.findContractorCrb" },
  { title: "landing.review", text: "landing.viewContractorPassport" },
  { title: "landing.assign", text: "landing.createAssignProjects" },
  { title: "landing.verify", text: "landing.trackMilestonesEvidence" },
];

const CONTRACTOR_ACTIONS = [
  "landing.assignedProjects",
  "landing.milestoneEvidence",
  "landing.verificationHistory",
  "landing.projectPassport",
];

const PASSPORT_SAMPLE_PROJECTS = [
  "landing.roadRehabilitation",
  "landing.buildingConstruction",
  "landing.waterInfrastructure",
];

const NAV_LINKS = [
  { href: "#passport", label: "landing.contractorPassport" },
  { href: "#how-it-works", label: "landing.howItWorks" },
  { href: "#verification", label: "landing.verification" },
];

/**
 * Photographs supplied for the page, mapped to the section each one supports.
 *
 * Filenames carry the spaces and parentheses they were pasted with, so the
 * paths are percent-encoded to match what the browser requests. The hero is not
 * listed here: it is a background layer set through `--lp-hero-image` in the
 * stylesheet.
 *
 * These are illustrations of work the surrounding copy already describes. They
 * deliberately carry no caption, because a caption would assert something about
 * the photograph that the page cannot verify.
 */
const SECTION_IMAGES = {
  discovery: {
    src: "/images/Pasted%20image.png",
    alt: "Contractor discovery and site review",
  },
  execution: {
    src: "/images/Pasted%20image%20(4).png",
    alt: "Project execution and site works",
  },
  evidence: {
    src: "/images/Pasted%20image%20(3).png",
    alt: "Site evidence recorded during inspection",
  },
} as const;

/**
 * A section that fades in once it enters the viewport.
 *
 * Renders visible by default. The hidden starting state is only applied once
 * the browser reports that it supports IntersectionObserver and that the visitor
 * has not asked for reduced motion, so content is never trapped behind an
 * effect that may not run.
 */
function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(false);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      return;
    }
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    setWaiting(true);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setWaiting(false);
            observer.disconnect();
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.04 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`${waiting ? "lp-reveal-pending" : ""} ${className}`.trim()}>
      {children}
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="lp-eyebrow">{children}</p>;
}

function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="lp-heading">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="lp-title">{title}</h2>
      {children ? <p className="lp-lede">{children}</p> : null}
    </div>
  );
}

function SampleTag() {
  return (
    <p className="lp-sample-tag">
      <span aria-hidden="true">Sample record</span>
      <span className="sr-only">Illustrative interface using sample data</span>
    </p>
  );
}

/**
 * A photograph supporting a section. Lazy-loaded because every instance sits
 * below the hero, and constrained so it can never widen the page.
 */
function SectionImage({
  image,
  size = "wide",
}: {
  image: { src: string; alt: string };
  size?: "wide" | "compact";
}) {
  return (
    <figure className={`lp-figure lp-figure-${size}`}>
      <img src={image.src} alt={image.alt} loading="lazy" decoding="async" />
    </figure>
  );
}

/**
 * Shape of a Contractor Passport entry, shown so a visitor knows what they will
 * be reading. Every value is illustrative.
 */
function PassportPreview() {
  const totals = [
    { label: "Projects", value: "12" },
    { label: "Completed milestones", value: "48" },
    { label: "Verified evidence", value: "126" },
  ];

  return (
    <figure className="lp-card lp-passport">
      <SampleTag />
      <div className="lp-passport-head">
        <p className="lp-passport-name">ABC Builders Ltd</p>
        <dl className="lp-passport-identity">
          <div>
            <dt>CRB Registration</dt>
            <dd className="font-mono">CRB/1234/2024</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>Verified record</dd>
          </div>
        </dl>
      </div>

      <dl className="lp-passport-totals">
        {totals.map((total) => (
          <div key={total.label}>
            <dt>{total.label}</dt>
            <dd>{total.value}</dd>
          </div>
        ))}
      </dl>

      <div className="lp-passport-history">
        <p className="lp-subhead">Recent project history</p>
        <ul>
          {PASSPORT_SAMPLE_PROJECTS.map((project) => (
            <li key={project}>
              <Construction aria-hidden="true" />
              {project}
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

export function LandingPage() {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const closeMenu = () => setMenuOpen(false);

  useDocumentTitle("common.pageTitles.home");

  return (
    <div className="lp-root">
      <a className="lp-skip" href="#main-content">
        {t("common.skipToContent")}
      </a>

      <header className="lp-header">
        <div className="lp-shell lp-header-inner">
          <a className="lp-brand" href="#top" onClick={closeMenu}>
            <BrandLogoHorizontal variant="horizontal" size="sm" showTagline={false} />
          </a>

          <button
            type="button"
            className="lp-menu-toggle"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            aria-controls="landing-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>

          <nav
            id="landing-navigation"
            className={`lp-nav${menuOpen ? " is-open" : ""}`}
            aria-label="Main navigation"
          >
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} onClick={closeMenu}>
                {t(link.label)}
              </a>
            ))}
            <Link className="lp-nav-signin" to="/login" onClick={closeMenu}>
              {t("common.signIn")}
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content">
        {/* Hero. The photograph layer sits behind a dark overlay so the text
            keeps its contrast whether or not an image has been supplied. */}
        <section className="lp-hero" id="top">
          <div className="lp-hero-media" aria-hidden="true" />
          <div className="lp-shell lp-hero-inner">
            <p className="lp-hero-eyebrow">
              <Construction aria-hidden="true" />
              {t("landing.eyebrow")}
            </p>
            <h1 className="lp-hero-title">
              {t("landing.heroTitle")}
            </h1>
            <p className="lp-hero-lede">
              {t("landing.heroLede")}
            </p>
            <div className="lp-hero-actions">
              <a className="lp-btn lp-btn-primary" href="#find">
                {t("landing.searchContractor")}
              </a>
              <Link className="lp-btn lp-btn-ghost-light" to="/login">
                {t("common.signIn")}
              </Link>
            </div>
            <p className="lp-hero-note">
              {t("landing.recordsHistoryNoRating")}
            </p>
          </div>
        </section>

        {/* The client's first action. */}
        <section className="lp-section" id="find">
          <div className="lp-shell">
            <SectionHeading eyebrow={t("landing.startHere")} title={t("landing.findContractor")}>
              {t("landing.searchExistingRecords")}
            </SectionHeading>

            <div className="lp-find">
              <form
                className="lp-find-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  // Hand off to the existing authenticated search page. No
                  // contractor lookup or CRB verification is performed here.
                  const entered = new FormData(event.currentTarget).get("contractorSearch");
                  const search = typeof entered === "string" ? entered.trim() : "";
                  navigate(search ? `/contractors?q=${encodeURIComponent(search)}` : "/contractors");
                }}
              >
                <label className="lp-field" htmlFor="contractor-search">
                  <span>{t("landing.contractorNameOrCrb")}</span>
                  <span className="lp-input-row">
                    <span className="lp-input-prefix" aria-hidden="true">
                      <Hash />
                    </span>
                    <input
                      id="contractor-search"
                      name="contractorSearch"
                      type="text"
                      inputMode="text"
                      autoComplete="off"
                      placeholder={t("landing.findPlaceholder")}
                      required
                    />
                    <button type="submit" className="lp-btn lp-btn-primary lp-btn-submit">
                      <Search aria-hidden="true" />
                      {t("landing.searchContractor")}
                    </button>
                  </span>
                </label>
              </form>

              <ol className="lp-find-path">
                {[t("landing.nameOrCrbNumber"), t("landing.contractorPassport"), t("landing.inviteContractor"), t("landing.projectWorkflow")].map(
                  (stage, index) => (
                    <li key={stage}>
                      <span className="lp-find-index">{index + 1}</span>
                      {stage}
                    </li>
                  ),
                )}
              </ol>

              <p className="lp-find-note">
                {t("landing.discoveryRunsInside")}
              </p>
            </div>

            <SectionImage image={SECTION_IMAGES.discovery} />
          </div>
        </section>

        <section className="lp-section lp-section-alt" id="passport">
          <div className="lp-shell">
            <SectionHeading eyebrow={t("landing.beforeYouAssign")} title={t("landing.contractorPassport")}>
              {t("landing.singleEvolvingRecord")}
            </SectionHeading>

            <div className="lp-split">
              <div className="lp-split-copy">
                <p>
                  {t("landing.passportWhatClientReads")}
                </p>
                <ul className="lp-checks">
                  <li>
                    <Check aria-hidden="true" />
                    {t("landing.recordedCrbRegistration")}
                  </li>
                  <li>
                    <Check aria-hidden="true" />
                    {t("landing.projectMilestoneStatusCounts")}
                  </li>
                  <li>
                    <Check aria-hidden="true" />
                    {t("landing.evidenceCorrectionsDisputes")}
                  </li>
                  <li>
                    <Check aria-hidden="true" />
                    {t("landing.blockchainProofCounts")}
                  </li>
                </ul>
                <p className="lp-split-note">
                  {t("landing.recordsHistoryNoBest")}
                </p>
                <Link className="lp-btn lp-btn-outline" to="/contractors">
                  {t("landing.viewContractorPassport")}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              <PassportPreview />
            </div>
          </div>
        </section>

        <section className="lp-section" id="how-it-works">
          <div className="lp-shell">
            <SectionHeading eyebrow={t("landing.clientWorkflow")} title={t("landing.fromDiscoveryToHistory")}>
              {t("landing.fourStepsOrder")}
            </SectionHeading>

            <ol className="lp-steps">
              {CLIENT_STEPS.map((step) => (
                <li key={step.number} className="lp-step">
                  <span className="lp-step-number">{step.number}</span>
                  <h3 className="lp-step-title">{t(step.title)}</h3>
                  <p className="lp-step-text">{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-section lp-section-alt" id="execution">
          <div className="lp-shell">
            <SectionHeading eyebrow={t("landing.duringExecution")} title={t("landing.followProjectStartToFinish")}>
              {t("landing.historyEvolvesWithoutReplacing")}
            </SectionHeading>

            <SectionImage image={SECTION_IMAGES.execution} />

            <ol className="lp-rail">
              {EXECUTION_STAGES.map((stage) => (
                <li key={stage.label} className="lp-rail-item">
                  <span className="lp-rail-dot" aria-hidden="true" />
                  <span className="lp-rail-label">{t(stage.label)}</span>
                  <span className="lp-rail-note">{stage.note}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-section" id="proof">
          <div className="lp-shell">
            <div className="lp-split lp-split-proof">
              <div className="lp-split-copy">
                <SectionHeading eyebrow={t("landing.integrityLayer")} title={t("landing.blockchainProvidesProofLayer")}>
                  {t("landing.documentsRemainControlled")}
                </SectionHeading>
                <p className="lp-principle">
                  {t("landing.blockchainProvesRecordedEvidence")}
                </p>
              </div>

              <figure className="lp-card lp-pipeline">
                <SampleTag />
                <p className="lp-subhead">{t("landing.proofPipeline")}</p>
                <ol className="lp-flow">
                  {PROOF_STAGES.map((stage) => (
                    <li key={stage}>{t(stage)}</li>
                  ))}
                </ol>

                <div className="lp-sample-evidence">
                  <p className="lp-sample-file">
                    <FileCheck2 aria-hidden="true" />
                    Foundation Inspection Report.pdf
                  </p>
                  <dl>
                    <div>
                      <dt>SHA-256</dt>
                      <dd className="font-mono">8f3a&hellip;91c2</dd>
                    </div>
                    <div>
                      <dt>Verification</dt>
                      <dd className="lp-state lp-state-positive">{t("verification.status.MATCH")}</dd>
                    </div>
                    <div>
                      <dt>Blockchain</dt>
                      <dd>{t("landing.confirmed")}</dd>
                    </div>
                  </dl>
                </div>
              </figure>
            </div>

            <SectionImage image={SECTION_IMAGES.evidence} size="compact" />
          </div>
        </section>

        <section className="lp-section lp-section-alt" id="verification">
          <div className="lp-shell">
            <SectionHeading eyebrow={t("landing.whatResultMeans")} title={t("landing.verificationAnswersFactualQuestion")}>
              {t("landing.doesEvidenceMatchPreviouslyRecorded")}
            </SectionHeading>

            <ul className="lp-states">
              {VERIFICATION_STATES.map((state) => (
                <li key={state.name} className={`lp-state-row lp-tone-${state.tone}`}>
                  <span className="lp-state-name">{state.name}</span>
                  <span className="lp-state-detail">{t(state.detail)}</span>
                </li>
              ))}
            </ul>

            <p className="lp-find-note">
              {t("landing.resultsDescribeComparison")}
            </p>
          </div>
        </section>

        <section className="lp-section" id="clients">
          <div className="lp-shell">
            <SectionHeading eyebrow={t("landing.whoDoesWhat")} title={t("landing.builtForClientsManagingRealProjects")}>
              {t("landing.clientOwnsProjectCreation")}
            </SectionHeading>

            <dl className="lp-actions">
              {CLIENT_ACTIONS.map((action) => (
                <div key={action.title} className="lp-action">
                  <dt>{t(action.title)}</dt>
                  <dd>{t(action.text)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="lp-section lp-section-alt" id="contractors">
          <div className="lp-shell">
            <div className="lp-split">
              <div className="lp-split-copy">
                <SectionHeading eyebrow={t("landing.forContractors")} title={t("landing.giveCompletedWorkVerifiableHistory")}>
                  {t("landing.contractorsReceiveAssignedProjects")}
                </SectionHeading>
                <ul className="lp-checks">
                  <li>
                    <Flag aria-hidden="true" />
                    {t("landing.workArrivesAsAssignedProject")}
                  </li>
                  <li>
                    <Check aria-hidden="true" />
                    {t("landing.evidenceRecordedAgainstMilestone")}
                  </li>
                </ul>
              </div>

              <ul className="lp-list-panel">
                {CONTRACTOR_ACTIONS.map((item) => (
                  <li key={item}>
                    <Check aria-hidden="true" />
                    {t(item)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-section" id="public-proof">
          <div className="lp-shell">
            <div className="lp-split">
              <figure className="lp-card lp-proof-card">
                <SampleTag />
                <dl>
                  <div>
                    <dt>{t("landing.verificationReference")}</dt>
                    <dd className="font-mono">CP-VER-2026-000184</dd>
                  </div>
                  <div>
                    <dt>{t("landing.status")}</dt>
                    <dd className="lp-state lp-state-positive">{t("verification.status.MATCH")}</dd>
                  </div>
                  <div>
                    <dt>{t("landing.proof")}</dt>
                    <dd>{t("landing.confirmed")}</dd>
                  </div>
                  <div>
                    <dt>{t("landing.block")}</dt>
                    <dd className="font-mono">#184293</dd>
                  </div>
                </dl>
              </figure>

              <div className="lp-split-copy">
                <SectionHeading eyebrow={t("landing.publicCheck")} title={t("landing.verifyAProof")}>
                  {t("landing.verifyRecordedProofWithoutOpening")}
                </SectionHeading>
                <p>
                  {t("landing.anyoneHoldingRecordedProof")}
                </p>
                <Link className="lp-btn lp-btn-outline" to="/verify">
                  {t("landing.verifyAProof")}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-cta">
          <div className="lp-shell lp-cta-inner">
            <Reveal>
              <h2 className="lp-cta-title">
                {t("landing.ctaTitle")}
              </h2>
              <p className="lp-cta-lede">
                {t("landing.ctaLede")}
              </p>
              <div className="lp-hero-actions">
                <a className="lp-btn lp-btn-primary" href="#find">
                  {t("landing.searchContractor")}
                </a>
                <Link className="lp-btn lp-btn-ghost-light" to="/login">
                  {t("common.signIn")}
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-shell lp-footer-inner">
          <p className="lp-footer-brand">
            <BrandLogoHorizontal variant="horizontal" size="sm" showTagline={false} />
          </p>
          <nav className="lp-footer-nav" aria-label="Footer navigation">
            <a href="#passport" onClick={closeMenu}>
              {t("landing.contractorPassport")}
            </a>
            <a href="#how-it-works" onClick={closeMenu}>
              {t("landing.howItWorks")}
            </a>
            <Link to="/verify">{t("landing.verification")}</Link>
            <Link to="/login">{t("common.signIn")}</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

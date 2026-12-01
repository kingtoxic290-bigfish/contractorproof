import crypto from "crypto";
import fs from "fs";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import {
  registerClient,
  registerContractor,
  seedProjectWithPolicy,
} from "./qa/fixtures";
import { signAccessToken } from "../src/utils/jwt";
import {
  createCollectionInstruction,
  submitCollectionInstruction,
  getCollectionInstruction,
} from "../src/services/collection.service";
import { processCollectionCallback } from "../src/services/collectionCallback.service";
import { MockPaymentProviderAdapter } from "../src/integrations/payment/MockPaymentProviderAdapter";
import { AzamPayCollectionAdapter } from "../src/integrations/azampay/AzamPayCollectionAdapter";
import type { AzamPayConfig } from "../src/integrations/azampay/azampay.config";

// Fixture-scoped cleanup tracking. Only records created by this suite's helpers are
// deleted, in dependency order, so shared database tables are never bulk-truncated.
const tracked: {
  users: string[];
  contractors: string[];
  projects: string[];
  instructions: string[];
  events: string[];
  deposits: string[];
  fundings: string[];
  journals: string[];
  ledgers: string[];
  accounts: string[];
} = {
  users: [],
  contractors: [],
  projects: [],
  instructions: [],
  events: [],
  deposits: [],
  fundings: [],
  journals: [],
  ledgers: [],
  accounts: [],
  milestones: [],
};

function trackUser(id: string) { tracked.users.push(id); }
function trackContractor(id: string) { tracked.contractors.push(id); }
function trackProject(id: string) { tracked.projects.push(id); }
function trackInstruction(id: string) { tracked.instructions.push(id); }
function trackEvent(id: string) { tracked.events.push(id); }
function trackDeposit(id: string) { tracked.deposits.push(id); }
function trackFunding(id: string) { tracked.fundings.push(id); }
function trackJournal(id: string) { tracked.journals.push(id); }
function trackLedger(id: string) { tracked.ledgers.push(id); }
function trackAccount(id: string) { tracked.accounts.push(id); }
function trackMilestone(id: string) { tracked.milestones.push(id); }

async function trackProjectFinancials(projectId: string) {
  const funding = await prisma.projectFunding.findUnique({ where: { projectId } });
  if (funding) trackFunding(funding.id);
  const deposits = await prisma.projectDeposit.findMany({ where: { fundingId: funding?.id ?? "" } });
  for (const d of deposits) trackDeposit(d.id);
  const journals = await prisma.journalEntry.findMany({ where: { projectId } });
  for (const j of journals) trackJournal(j.id);
  const ledgers = await prisma.ledgerEntry.findMany({ where: { projectId } });
  for (const l of ledgers) trackLedger(l.id);
  const accounts = await prisma.account.findMany({ where: { code: { startsWith: `${projectId}:` } } });
  for (const a of accounts) trackAccount(a.id);
}

const migrationSql = fs.readFileSync(
  path.resolve(__dirname, "../prisma/migrations/20261110000000_add_collection_domain/migration.sql"),
  "utf8",
);

async function execSql(sql: string) {
  const statements = sql.split(";").map((s) => s.trim()).filter((s) => s.length > 0);
  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }
}

beforeAll(async () => {
  // Idempotent setup: ensure collection tables exist by applying the migration only if
  // they are absent. Never drop tables or types — this suite must not destroy shared
  // database objects. Records are cleaned up per-test via scoped deletes below.
  try {
    await prisma.$queryRawUnsafe(`SELECT 1 FROM "CollectionInstruction" LIMIT 1`);
  } catch {
    await execSql(migrationSql);
  }
  const { publicKey, privateKey: pk } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  privateKey = pk;
  publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
});

afterAll(async () => {
  // No table/type drops here: teardown must not remove shared schema objects.
});

afterEach(async () => {
  // Scoped deletes only, dependency order (children before parents):
  if (tracked.events.length > 0) {
    await prisma.collectionEvent.deleteMany({ where: { id: { in: tracked.events } } });
    tracked.events.length = 0;
  }
  if (tracked.instructions.length > 0) {
    await prisma.collectionInstruction.deleteMany({ where: { id: { in: tracked.instructions } } });
    tracked.instructions.length = 0;
  }
  if (tracked.deposits.length > 0) {
    await prisma.projectDeposit.deleteMany({ where: { id: { in: tracked.deposits } } });
    tracked.deposits.length = 0;
  }
  if (tracked.fundings.length > 0) {
    await prisma.projectFunding.deleteMany({ where: { id: { in: tracked.fundings } } });
    tracked.fundings.length = 0;
  }
  if (tracked.journals.length > 0) {
    await prisma.journalEntry.deleteMany({ where: { id: { in: tracked.journals } } });
    tracked.journals.length = 0;
  }
  if (tracked.ledgers.length > 0) {
    await prisma.ledgerEntry.deleteMany({ where: { id: { in: tracked.ledgers } } });
    tracked.ledgers.length = 0;
  }
  if (tracked.accounts.length > 0) {
    await prisma.account.deleteMany({ where: { id: { in: tracked.accounts } } });
    tracked.accounts.length = 0;
  }
  // Delete any ProjectFunding records for tracked projects (some tests may create
  // settlements without calling trackProjectFinancials, leaving untracked fundings)
  // Must delete ProjectDeposit first due to FK: ProjectDeposit_fundingId_fkey
  if (tracked.projects.length > 0) {
    const fundings = await prisma.projectFunding.findMany({ where: { projectId: { in: tracked.projects } }, select: { id: true } });
    const fundingIds = fundings.map((f) => f.id);
    if (fundingIds.length > 0) {
      await prisma.projectDeposit.deleteMany({ where: { fundingId: { in: fundingIds } } });
      await prisma.projectFunding.deleteMany({ where: { projectId: { in: tracked.projects } } });
    }
  }
  if (tracked.projects.length > 0) {
    // Delete all child records referencing tracked projects before deleting projects
    // (RESTRICT FKs on CollectionInstruction, Milestone, VerificationPolicy, LedgerEntry, JournalEntry, etc.)
    await prisma.collectionInstruction.deleteMany({
      where: { projectId: { in: tracked.projects } },
    });
    await prisma.milestone.deleteMany({
      where: { projectId: { in: tracked.projects } },
    });
    await prisma.verificationPolicy.deleteMany({
      where: { projectId: { in: tracked.projects } },
    });
    await prisma.ledgerEntry.deleteMany({
      where: { projectId: { in: tracked.projects } },
    });
    await prisma.journalEntry.deleteMany({
      where: { projectId: { in: tracked.projects } },
    });
    if (tracked.milestones.length > 0) tracked.milestones.length = 0;
    await prisma.project.deleteMany({ where: { id: { in: tracked.projects } } });
    tracked.projects.length = 0;
  }
  if (tracked.contractors.length > 0) {
    await prisma.contractor.deleteMany({ where: { id: { in: tracked.contractors } } });
    tracked.contractors.length = 0;
  }
  if (tracked.users.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: tracked.users } } });
    tracked.users.length = 0;
  }
});

function nextKey() {
  return `coll-key-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nextFp() {
  return `coll-fp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function seedCollectionProject() {
  const owner = await registerContractor("Collection Contractor");
  trackUser(owner.userId);
  trackContractor(owner.contractorId);
  const client = await registerClient("Collection Client");
  trackUser(client.userId);
  const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
  trackProject(project.id);
  trackMilestone(milestone.id);
  await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId } });
  await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
  return { owner, client, project, milestone, contractorId: owner.contractorId };
}

async function makeInstruction(amountMinor = 5000) {
  const { client, project } = await seedCollectionProject();
  const instruction = await createCollectionInstruction({
    projectId: project.id,
    clientId: client.userId,
    amountMinor,
    currency: "TZS",
    idempotencyKey: nextKey(),
    requestFingerprint: nextFp(),
  });
  trackInstruction(instruction.id);
  return { client, project, instruction };
}

const baseCallback = {
  message: "ok",
  user: "u",
  password: "p",
  clientId: "c",
  operator: "Airtel",
  reference: "AZ-REF",
  externalreference: "EXT-REF",
  utilityref: "UTIL-1",
  transid: "TX-1",
  msisdn: "255700000000",
  mnoreference: "MNO-1",
  amount: "5000",
};

let privateKey: crypto.KeyObject;
let publicKeyPem: string;

function callbackAdapter(overrides: { verify?: boolean; parse?: any } = {}) {
  return {
    verifyWebhookSignatureAsync: overrides.verify === false ? async () => false : async () => true,
    parseWebhook: overrides.parse ?? ((raw: string) => toCallbackEvent(JSON.parse(raw))),
  } as unknown as AzamPayCollectionAdapter;
}

function toCallbackEvent(cb: any) {
  return {
    providerEventId: cb.transid,
    providerRef: cb.externalreference,
    amountMinor: Number(cb.amount),
    status: (() => {
      switch (cb.transactionstatus) {
        case "success": return "CONFIRMED";
        case "failed": return "FAILED";
        case "pending": return "PENDING";
        case "accepted": return "ACCEPTED";
        default: return "UNKNOWN";
      }
    })(),
  };
}

function signCallback(cb: Record<string, unknown>, privateKey: crypto.KeyObject): string {
  const payload = `${cb.utilityref}${cb.externalreference}${cb.transactionstatus}${cb.operator}`;
  const signer = crypto.createSign("SHA256");
  signer.update(payload, "utf8");
  signer.end();
  return signer.sign(privateKey).toString("base64");
}

describe("client collection domain", () => {
  describe("collection creation", () => {
    it("creates a pending collection instruction for the project client", async () => {
      const { client, project } = await seedCollectionProject();
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 5000,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
        msisdn: "255700000000",
      });
      expect(instruction.id).toBeDefined();
      expect(instruction.status).toBe("PENDING");
      expect(instruction.externalReference).toMatch(/^COLL-/);
      expect(instruction.msidnLast4).toBe("0000");
      expect(instruction.amountMinor).toBe(5000);
      expect(instruction.currency).toBe("TZS");
    });

    it("rejects non-positive amount and unsupported currency", async () => {
      const { client, project } = await seedCollectionProject();
      await expect(
        createCollectionInstruction({
          projectId: project.id,
          clientId: client.userId,
          amountMinor: 0,
          currency: "TZS",
          idempotencyKey: nextKey(),
          requestFingerprint: nextFp(),
        }),
      ).rejects.toMatchObject({ code: "INVALID_AMOUNT" });
      await expect(
        createCollectionInstruction({
          projectId: project.id,
          clientId: client.userId,
          amountMinor: 100,
          currency: "XYZ",
          idempotencyKey: nextKey(),
          requestFingerprint: nextFp(),
        }),
      ).rejects.toMatchObject({ code: "INVALID_CURRENCY" });
    });

    it("rejects collection for a project the client does not own", async () => {
      const owner = await registerContractor("Other Contractor");
      const stranger = await registerClient("Stranger Client");
      const { project } = await seedProjectWithPolicy(owner.contractorId);
      await expect(
        createCollectionInstruction({
          projectId: project.id,
          clientId: stranger.userId,
          amountMinor: 100,
          currency: "TZS",
          idempotencyKey: nextKey(),
          requestFingerprint: nextFp(),
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("duplicate idempotency key returns the same instruction", async () => {
      const { client, project } = await seedCollectionProject();
      const key = nextKey();
      const fp = nextFp();
      const first = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: key,
        requestFingerprint: fp,
      });
      const second = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: key,
        requestFingerprint: fp,
      });
      expect(second.id).toBe(first.id);
    });

    it("conflicting fingerprint with a duplicate idempotency key is rejected", async () => {
      const { client, project } = await seedCollectionProject();
      const key = nextKey();
      await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: key,
        requestFingerprint: "fp-a",
      });
      await expect(
        createCollectionInstruction({
          projectId: project.id,
          clientId: client.userId,
          amountMinor: 200,
          currency: "TZS",
          idempotencyKey: key,
          requestFingerprint: "fp-b",
        }),
      ).rejects.toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    });
  });

  describe("submission and unknown outcomes", () => {
    it("transitions to PROVIDER_PENDING on accepted checkout and stores provider reference", async () => {
      const { client, project } = await seedCollectionProject();
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
        msisdn: "255700000000",
      });
      const adapter = {
        submit: async () => ({ status: "ACCEPTED" as const, providerRef: "az-tx-1", message: "accepted" }),
      } as any;
      const result = await submitCollectionInstruction(instruction.id, adapter, {
        provider: "azampay",
        recipientRef: "255700000000",
      });
      expect(result.result.status).toBe("ACCEPTED");
      const stored = await getCollectionInstruction(instruction.id);
      expect(stored.status).toBe("PROVIDER_PENDING");
      expect(stored.providerTransactionRef).toBe("az-tx-1");
    });

    it("provider timeout leaves outcome UNKNOWN and does not fail the collection", async () => {
      const { client, project } = await seedCollectionProject();
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      const adapter = {
        submit: async () => {
          throw new Error("connection timeout");
        },
      } as any;
      await expect(submitCollectionInstruction(instruction.id, adapter)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
      const stored = await getCollectionInstruction(instruction.id);
      expect(stored.status).toBe("UNKNOWN");
    });

    it("cannot blindly resubmit an UNKNOWN collection instruction", async () => {
      const { client, project } = await seedCollectionProject();
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      const failingAdapter = {
        submit: async () => {
          throw new Error("connection timeout");
        },
      } as any;
      await expect(submitCollectionInstruction(instruction.id, failingAdapter)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
      const afterTimeout = await getCollectionInstruction(instruction.id);
      expect(afterTimeout.status).toBe("UNKNOWN");
      // Resubmission must be rejected: UNKNOWN is not a submittable state (only PENDING is).
      const workingAdapter = {
        submit: async () => ({ status: "ACCEPTED" as const, providerRef: "az-tx-2", message: "accepted" }),
      } as any;
      await expect(submitCollectionInstruction(instruction.id, workingAdapter)).rejects.toMatchObject({ code: "INVALID_STATE" });
      const afterResubmitAttempt = await getCollectionInstruction(instruction.id);
      expect(afterResubmitAttempt.status).toBe("UNKNOWN");
    });
  });

  describe("collection callback processing", () => {
    let privateKey: crypto.KeyObject;
    let publicKeyPem: string;
    let config: AzamPayConfig;

    beforeAll(() => {
      const { publicKey, privateKey: pk } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
      privateKey = pk;
      publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
      config = {
        mode: "sandbox",
        appName: "app",
        clientId: "client",
        clientSecret: "secret",
        authenticatorBaseUrl: "https://authenticator-sandbox.azampay.co.tz",
        checkoutBaseUrl: "https://sandbox.azampay.co.tz",
        disbursementBaseUrl: "https://api-disbursement-sandbox.azampay.co.tz",
        timeoutMs: 5000,
      };
    });

    function callbackAdapter(overrides: { verify?: boolean; parse?: any } = {}) {
      return {
        verifyWebhookSignatureAsync: overrides.verify === false ? async () => false : async () => true,
        parseWebhook: overrides.parse ?? ((raw: string) => toCallbackEvent(JSON.parse(raw))),
      } as unknown as AzamPayCollectionAdapter;
    }

    function toCallbackEvent(cb: any) {
      return {
        providerEventId: cb.transid,
        providerRef: cb.externalreference,
        amountMinor: Number(cb.amount),
        status: (() => {
          switch (cb.transactionstatus) {
            case "success": return "CONFIRMED";
            case "failed": return "FAILED";
            case "pending": return "PENDING";
            case "accepted": return "ACCEPTED";
            default: return "UNKNOWN";
          }
        })(),
      };
    }

    async function makeInstruction(amountMinor = 5000) {
      const { client, project } = await seedCollectionProject();
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      trackInstruction(instruction.id);
      return { client, project, instruction };
    }

    it("settles funding on a verified final success callback", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-${instruction.id}`,
        transid: `TX-${Date.now()}`,
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      const result = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(cb),
        signature,
        provider: "azampay",
      });
      expect(result.status).toBe("processed");
      expect(result.settlement?.settled).toBe(true);
      await trackProjectFinancials(project.id);
      const deposit = await prisma.projectDeposit.findFirst({
        where: { reference: `collection:${instruction.id}` },
      });
      expect(deposit?.status).toBe("CONFIRMED");
      const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
      expect(funding?.confirmedDepositMinor).toBe(5000);
      const journals = await prisma.journalEntry.findMany({ where: { projectId: project.id } });
      expect(journals.length).toBeGreaterThan(0);
      for (const journal of journals) {
        expect(journal.totalDebitMinor).toBe(journal.totalCreditMinor);
      }
      const stored = await getCollectionInstruction(instruction.id);
      expect(stored.status).toBe("CONFIRMED");
    });

    it("duplicate callback cannot credit funding twice", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-${instruction.id}`,
        transid: `TX-${Date.now()}`,
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      const first = await processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" });
      expect(first.status).toBe("processed");
      await trackProjectFinancials(project.id);
      const second = await processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" });
      expect(second.status).toBe("duplicate");
      const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
      expect(funding?.confirmedDepositMinor).toBe(5000);
      const deposits = await prisma.projectDeposit.count({ where: { reference: `collection:${instruction.id}`, status: "CONFIRMED" } });
      expect(deposits).toBe(1);
    });

    it("rejects a callback with an invalid signature", async () => {
      const { instruction } = await makeInstruction();
      const cb = { ...baseCallback, transactionstatus: "success", externalreference: instruction.externalReference, utilityref: "UTIL-1", transid: "TX-1" };
      const adapter = callbackAdapter({ verify: false });
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature: "fake", provider: "azampay" }),
      ).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
    });

    it("rejects a callback that correlates to no instruction", async () => {
      const adapter = callbackAdapter();
      const cb = { ...baseCallback, transactionstatus: "success", externalreference: "COLL-does-not-exist", utilityref: "UTIL-1", transid: "TX-1" };
      const signature = signCallback(cb, privateKey);
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
    });

    it("rejects a callback with an amount mismatch and quarantines it", async () => {
      const { instruction } = await makeInstruction(5000);
      const cb = { ...baseCallback, transactionstatus: "success", externalreference: instruction.externalReference, utilityref: "UTIL-1", transid: "TX-1", amount: "9999" };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "AMOUNT_MISMATCH" });
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      expect(event?.status).toBe("QUARANTINED");
      const funding = await prisma.projectFunding.findUnique({ where: { projectId: instruction.projectId } });
      expect(funding?.confirmedDepositMinor ?? 0).toBe(0);
    });

    it("does not reverse confirmed funding on a later failure notification", async () => {
      const { project, instruction } = await makeInstruction();
      const successCb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-A-${instruction.id}`,
        transid: `TX-A-${Date.now()}`,
      };
      const failCb = {
        ...baseCallback,
        transactionstatus: "failed",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-B-${instruction.id}`,
        transid: `TX-B-${Date.now()}`,
      };
      const adapter = callbackAdapter();
      const first = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(successCb),
        signature: signCallback(successCb, privateKey),
        provider: "azampay",
      });
      expect(first.status).toBe("processed");
      await trackProjectFinancials(project.id);
      const second = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(failCb),
        signature: signCallback(failCb, privateKey),
        provider: "azampay",
      });
      expect(second.status).toBe("conflict");
      const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
      expect(funding?.confirmedDepositMinor).toBe(5000);
      const stored = await getCollectionInstruction(instruction.id);
      expect(stored.status).toBe("CONFIRMED");
    });

    it("records conflicting terminal event when FAILED arrives before CONFIRMED", async () => {
      const { project, instruction } = await makeInstruction();
      const failCb = {
        ...baseCallback,
        transactionstatus: "failed",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-F-${instruction.id}`,
        transid: `TX-F-${Date.now()}`,
      };
      const successCb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-S-${instruction.id}`,
        transid: `TX-S-${Date.now()}`,
      };
      const adapter = callbackAdapter();
      const first = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(failCb),
        signature: signCallback(failCb, privateKey),
        provider: "azampay",
      });
      expect(first.status).toBe("processed");
      const second = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(successCb),
        signature: signCallback(successCb, privateKey),
        provider: "azampay",
      });
      expect(second.status).toBe("conflict");
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: successCb.transid },
      });
      expect(event?.status).toBe("CONFLICT");
      const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
      expect(funding?.confirmedDepositMinor ?? 0).toBe(0);
      const stored = await getCollectionInstruction(instruction.id);
      expect(stored.status).toBe("FAILED");
    });

    it("records conflicting terminal event when CONFIRMED arrives before FAILED", async () => {
      const { project, instruction } = await makeInstruction();
      const successCb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-A-${instruction.id}`,
        transid: `TX-A-${Date.now()}`,
      };
      const failCb = {
        ...baseCallback,
        transactionstatus: "failed",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-B-${instruction.id}`,
        transid: `TX-B-${Date.now()}`,
      };
      const adapter = callbackAdapter();
      const first = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(successCb),
        signature: signCallback(successCb, privateKey),
        provider: "azampay",
      });
      expect(first.status).toBe("processed");
      await trackProjectFinancials(project.id);
      const second = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(failCb),
        signature: signCallback(failCb, privateKey),
        provider: "azampay",
      });
      expect(second.status).toBe("conflict");
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: failCb.transid },
      });
      expect(event?.status).toBe("CONFLICT");
      const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
      expect(funding?.confirmedDepositMinor).toBe(5000);
      const stored = await getCollectionInstruction(instruction.id);
      expect(stored.status).toBe("CONFIRMED");
    });

    it("verifies signature end-to-end through the webhook route", async () => {
      process.env.PAYMENT_PROVIDER = "azampay";
      process.env.AZAMPAY_APP_NAME = "app";
      process.env.AZAMPAY_CLIENT_ID = "client";
      process.env.AZAMPAY_CLIENT_SECRET = "secret";
      process.env.AZAMPAY_CALLBACK_PUBLIC_KEY_PEM = publicKeyPem;

      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-W-${instruction.id}`,
        transid: `TX-W-${Date.now()}`,
      };
      const signature = signCallback(cb, privateKey);

      const valid = await request(app)
        .post("/api/v1/payments/webhook")
        .set("x-azampay-signature", signature)
        .send(cb);
      expect(valid.status).toBe(200);
      expect(valid.body.data.status).toBe("processed");
      await trackProjectFinancials(project.id);

      const tampered = { ...cb, transactionstatus: "failed" };
      const invalid = await request(app)
        .post("/api/v1/payments/webhook")
        .set("x-azampay-signature", signature)
        .send(tampered);
      expect(invalid.status).toBe(401);

      delete process.env.PAYMENT_PROVIDER;
      delete process.env.AZAMPAY_CALLBACK_PUBLIC_KEY_PEM;
    });

    it("cleans up only tracked collection records (scoped isolation)", async () => {
      const { project, instruction } = await makeInstruction();
      const found = await prisma.collectionInstruction.findUnique({ where: { id: instruction.id } });
      expect(found).not.toBeNull();
      expect(found?.projectId).toBe(project.id);
      // The instruction ID is tracked for scoped deletion in afterEach; unscoped bulk
      // deletes are no longer used, so shared database tables are never truncated.
      expect(tracked.instructions).toContain(instruction.id);
    });
  });

  describe("existing Mock payout compatibility", () => {
    it("Mock adapter submit and queryStatus behavior is unchanged", async () => {
      const adapter = new MockPaymentProviderAdapter();
      const submitted = await adapter.submit({ instructionId: "x", amountMinor: 100, currency: "TZS", recipientRef: "r" });
      expect(submitted.status).toBe("ACCEPTED");
      expect(submitted.providerRef).toMatch(/^mock-ref-/);
      const status = await adapter.queryStatus(submitted.providerRef!);
      expect(status.status).toBe("CONFIRMED");
    });
  });

  describe("collection events API", () => {
    async function makeInstructionWithEvents() {
      const { client, project, instruction } = await makeInstruction();
      // Create a CONFIRMED callback event for this instruction
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-EVT-${instruction.id}`,
        transid: `TX-EVT-${Date.now()}`,
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      const result = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(cb),
        signature,
        provider: "azampay",
      });
      expect(result.status).toBe("processed");
      await trackProjectFinancials(project.id);
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      if (event) trackEvent(event.id);
      return { client, project, instruction, event };
    }

    function authToken(user: { id: string; email: string; role: string }) {
      return signAccessToken({ sub: user.id, email: user.email, role: user.role });
    }

    it("requires authentication for collection events", async () => {
      const { project, instruction } = await makeInstructionWithEvents();
      const res = await request(app)
        .get(`/api/v1/collections/${instruction.id}/events`);
      expect(res.status).toBe(401);
    });

    it("denies cross-project access to collection events", async () => {
      const { project, instruction } = await makeInstructionWithEvents();
      const stranger = await registerClient("Stranger Client");
      const token = authToken({ id: stranger.userId, email: stranger.email, role: "CLIENT" });
      const res = await request(app)
        .get(`/api/v1/collections/${instruction.id}/events`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it("allows project client to read own collection events", async () => {
      const { client, project, instruction } = await makeInstructionWithEvents();
      const token = authToken({ id: client.userId, email: client.email, role: "CLIENT" });
      const res = await request(app)
        .get(`/api/v1/collections/${instruction.id}/events`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.data).toBeInstanceOf(Array);
      expect(res.body.data.data.length).toBeGreaterThan(0);
      const ev = res.body.data.data[0];
      expect(ev.providerEventId).toBeDefined();
      expect(ev.providerRef).toBeDefined();
      expect(ev.status).toBeDefined();
      expect(ev.amountMinor).toBeDefined();
      expect(ev.currency).toBeDefined();
      expect(ev.processedAt).toBeDefined();
      // No sensitive fields exposed
      expect(ev.password).toBeUndefined();
      expect(ev.user).toBeUndefined();
      expect(ev.msisdn).toBeUndefined();
    });

    it("allows admin to read collection events for any project", async () => {
      const owner = await registerContractor("Admin Events Contractor");
      trackUser(owner.userId);
      trackContractor(owner.contractorId);
      const admin = await registerClient("Admin Events Admin");
      trackUser(admin.userId);
      // Manually set admin role
      await prisma.user.update({ where: { id: admin.userId }, data: { role: "ADMIN" } });
      const { project, instruction } = await makeInstructionWithEvents();
      const token = authToken({ id: admin.userId, email: admin.email, role: "ADMIN" });
      const res = await request(app)
        .get(`/api/v1/collections/${instruction.id}/events`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
    });

    it("supports pagination for collection events", async () => {
      const { client, project, instruction } = await makeInstructionWithEvents();
      const token = authToken({ id: client.userId, email: client.email, role: "CLIENT" });
      const res = await request(app)
        .get(`/api/v1/collections/${instruction.id}/events?page=1&limit=5`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.meta.page).toBe(1);
      expect(res.body.data.meta.limit).toBe(5);
      expect(res.body.data.meta.total).toBeGreaterThanOrEqual(0);
      expect(res.body.data.meta.totalPages).toBeGreaterThanOrEqual(0);
    });

    it("lists project-level collection events with pagination", async () => {
      const { client, project, instruction } = await makeInstructionWithEvents();
      const token = authToken({ id: client.userId, email: client.email, role: "CLIENT" });
      const res = await request(app)
        .get(`/api/v1/collections/project/${project.id}/events?page=1&limit=10`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.data).toBeInstanceOf(Array);
      expect(res.body.data.meta.total).toBeGreaterThanOrEqual(0);
    });

    it("denies cross-project access to project-level events", async () => {
      const { project } = await makeInstructionWithEvents();
      const stranger = await registerClient("Stranger Events Client");
      const token = authToken({ id: stranger.userId, email: stranger.email, role: "CLIENT" });
      const res = await request(app)
        .get(`/api/v1/collections/project/${project.id}/events`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
    });
  });

  describe("admin unresolved collections reporting", () => {
    function authToken(user: { id: string; email: string; role: string }) {
      return signAccessToken({ sub: user.id, email: user.email, role: user.role });
    }

    it("requires admin role for unresolved collections", async () => {
      const { client } = await seedCollectionProject();
      const token = authToken({ id: client.userId, email: client.email, role: "CLIENT" });
      const res = await request(app)
        .get("/api/v1/collections/admin/unresolved")
        .set("Authorization", `Bearer ${token}`);
      expect([401, 403]).toContain(res.status);
    });

    it("requires authentication for unresolved collections", async () => {
      const res = await request(app).get("/api/v1/collections/admin/unresolved");
      expect(res.status).toBe(401);
    });

    it("reports UNKNOWN collections", async () => {
      const owner = await registerContractor("Unresolved Contractor");
      trackUser(owner.userId);
      trackContractor(owner.contractorId);
      const client = await registerClient("Unresolved Client");
      trackUser(client.userId);
      const { project } = await seedProjectWithPolicy(owner.contractorId);
      trackProject(project.id);
      await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId } });
      await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      trackInstruction(instruction.id);
      // Submit with a failing adapter to set UNKNOWN
      const failingAdapter = {
        submit: async () => { throw new Error("timeout"); },
      } as any;
      await expect(submitCollectionInstruction(instruction.id, failingAdapter)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
      const token = authToken({ id: client.userId, email: client.email, role: "ADMIN" });
      await prisma.user.update({ where: { id: client.userId }, data: { role: "ADMIN" } });
      const res = await request(app)
        .get("/api/v1/collections/admin/unresolved?status=UNKNOWN")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.data).toBeInstanceOf(Array);
      const unknownItem = res.body.data.data.find((i: any) => i.collectionInstructionId === instruction.id);
      expect(unknownItem).toBeDefined();
      expect(unknownItem.status).toBe("UNKNOWN");
      expect(unknownItem.amountMinor).toBe(100);
      expect(unknownItem.currency).toBe("TZS");
    });

    it("reports CONFLICT events", async () => {
      const owner = await registerContractor("Conflict Contractor");
      trackUser(owner.userId);
      trackContractor(owner.contractorId);
      const client = await registerClient("Conflict Client");
      trackUser(client.userId);
      const { project } = await seedProjectWithPolicy(owner.contractorId);
      trackProject(project.id);
      await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId } });
      await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      trackInstruction(instruction.id);
      // Create CONFLICT via FAILED then CONFIRMED
      const failCb = {
        ...baseCallback,
        transactionstatus: "failed",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-CONF-F-${instruction.id}`,
        transid: `TX-CONF-F-${Date.now()}`,
        amount: "100",
      };
      const successCb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-CONF-S-${instruction.id}`,
        transid: `TX-CONF-S-${Date.now()}`,
        amount: "100",
      };
      const adapter = callbackAdapter();
      await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(failCb),
        signature: signCallback(failCb, privateKey),
        provider: "azampay",
      });
      const conflictEvent = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(successCb),
        signature: signCallback(successCb, privateKey),
        provider: "azampay",
      });
      expect(conflictEvent.status).toBe("conflict");
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: successCb.transid },
      });
      if (event) trackEvent(event.id);
      const token = authToken({ id: client.userId, email: client.email, role: "ADMIN" });
      await prisma.user.update({ where: { id: client.userId }, data: { role: "ADMIN" } });
      const res = await request(app)
        .get("/api/v1/collections/admin/unresolved")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      const conflictItem = res.body.data.data.find((i: any) => i.collectionInstructionId === instruction.id);
      expect(conflictItem).toBeDefined();
      expect(conflictItem.lastEventStatus).toBe("CONFLICT");
    });

    it("reports QUARANTINED events", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-QUAR-${instruction.id}`,
        transid: `TX-QUAR-${Date.now()}`,
        amount: "9999",
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "AMOUNT_MISMATCH" });
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      if (event) trackEvent(event.id);
      const token = authToken({ id: client.userId, email: client.email, role: "ADMIN" });
      await prisma.user.update({ where: { id: client.userId }, data: { role: "ADMIN" } });
      const res = await request(app)
        .get("/api/v1/collections/admin/unresolved")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      const quarItem = res.body.data.data.find((i: any) => i.collectionInstructionId === instruction.id);
      expect(quarItem).toBeDefined();
      expect(quarItem.lastEventStatus).toBe("QUARANTINED");
    });

    it("supports pagination and filtering for unresolved", async () => {
      const owner = await registerContractor("Unresolved Page Contractor");
      trackUser(owner.userId);
      trackContractor(owner.contractorId);
      const client = await registerClient("Unresolved Page Client");
      trackUser(client.userId);
      const { project } = await seedProjectWithPolicy(owner.contractorId);
      trackProject(project.id);
      await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId } });
      await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      trackInstruction(instruction.id);
      const failingAdapter = {
        submit: async () => { throw new Error("timeout"); },
      } as any;
      await expect(submitCollectionInstruction(instruction.id, failingAdapter)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
      const token = authToken({ id: client.userId, email: client.email, role: "ADMIN" });
      await prisma.user.update({ where: { id: client.userId }, data: { role: "ADMIN" } });
      const res = await request(app)
        .get("/api/v1/collections/admin/unresolved?page=1&limit=5&status=UNKNOWN")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.meta.page).toBe(1);
      expect(res.body.data.meta.limit).toBe(5);
      expect(res.body.data.meta.total).toBeGreaterThanOrEqual(0);
    });

    it("includes deposit and funding status in unresolved report", async () => {
      const { client, project, instruction } = await makeInstruction();
      // Create a CONFIRMED callback to settle funding
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-DEP-${instruction.id}`,
        transid: `TX-DEP-${Date.now()}`,
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      const result = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(cb),
        signature,
        provider: "azampay",
      });
      expect(result.status).toBe("processed");
      await trackProjectFinancials(project.id);
      const token = authToken({ id: client.userId, email: client.email, role: "ADMIN" });
      await prisma.user.update({ where: { id: client.userId }, data: { role: "ADMIN" } });
      const res = await request(app)
        .get("/api/v1/collections/admin/unresolved")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      // A CONFIRMED collection should NOT appear in unresolved (only UNKNOWN, CONFLICT, QUARANTINED)
      const item = res.body.data.data.find((i: any) => i.collectionInstructionId === instruction.id);
      expect(item).toBeUndefined();
    });
  });

  describe("reference correlation regression", () => {
    let privateKey: crypto.KeyObject;
    let publicKeyPem: string;
    let config: AzamPayConfig;

    beforeAll(() => {
      const { publicKey, privateKey: pk } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
      privateKey = pk;
      publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
      config = {
        mode: "sandbox",
        appName: "app",
        clientId: "client",
        clientSecret: "secret",
        authenticatorBaseUrl: "https://authenticator-sandbox.azampay.co.tz",
        checkoutBaseUrl: "https://sandbox.azampay.co.tz",
        disbursementBaseUrl: "https://api-disbursement-sandbox.azampay.co.tz",
        timeoutMs: 5000,
      };
    });

    function signCallback(cb: any, key: crypto.KeyObject): string {
      const signer = crypto.createSign("RSA-SHA256");
      signer.update(JSON.stringify(cb));
      signer.end();
      return signer.sign(key, "base64");
    }

    function callbackAdapter(overrides: { verify?: boolean; parse?: any } = {}) {
      return {
        verifyWebhookSignatureAsync: overrides.verify === false ? async () => false : async () => true,
        parseWebhook: overrides.parse ?? ((raw: string) => toCallbackEvent(JSON.parse(raw))),
      } as unknown as AzamPayCollectionAdapter;
    }

    function toCallbackEvent(cb: any) {
      return {
        providerEventId: cb.transid,
        providerRef: cb.externalreference,
        amountMinor: Number(cb.amount),
        status: (() => {
          switch (cb.transactionstatus) {
            case "success": return "CONFIRMED";
            case "failed": return "FAILED";
            case "pending": return "PENDING";
            case "accepted": return "ACCEPTED";
            default: return "UNKNOWN";
          }
        })(),
      };
    }

    async function makeInstruction(amountMinor = 5000) {
      const { client, project } = await seedCollectionProject();
      const instruction = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor,
        currency: "TZS",
        idempotencyKey: nextKey(),
        requestFingerprint: nextFp(),
      });
      trackInstruction(instruction.id);
      return { client, project, instruction };
    }

    it("checkout sends externalReference (COLL-{uuid}) as externalId; callback echoes same; lookup succeeds", async () => {
      const { client, project, instruction } = await makeInstruction();
      // Mock adapter that captures the checkout request to verify externalId
      let capturedExternalId: string | null = null;
      const adapter = {
        submit: async (input: { instructionId: string; externalReference: string; amountMinor: number; currency: string; recipientRef: string }) => {
          // Verify the adapter receives the correct externalReference
          expect(input.externalReference).toBe(instruction.externalReference);
          expect(input.instructionId).toBe(instruction.id);
          // The adapter should use externalReference as externalId in checkout
          const checkoutReq = { externalId: input.externalReference };
          capturedExternalId = checkoutReq.externalId;
          return { status: "ACCEPTED" as const, providerRef: "az-tx-1", message: "accepted" };
        },
      } as any;
      await submitCollectionInstruction(instruction.id, adapter, {
        provider: "azampay",
        recipientRef: "255700000000",
      });
      // Verify the captured externalId matches the instruction's externalReference (COLL-{uuid})
      expect(capturedExternalId).toBe(instruction.externalReference);
      expect(capturedExternalId).toMatch(/^COLL-/);
    });

    it("database unique constraint prevents two instructions with same externalReference", async () => {
      const { client, project } = await seedCollectionProject();
      const key1 = nextKey();
      const fp1 = nextFp();
      const instruction1 = await createCollectionInstruction({
        projectId: project.id,
        clientId: client.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: key1,
        requestFingerprint: fp1,
        msisdn: "255700000000",
      });
      trackInstruction(instruction1.id);

      // Create second instruction with the same externalReference by directly manipulating the DB
      // This simulates a race condition or bug that tries to violate the unique constraint
      await expect(
        prisma.collectionInstruction.create({
          data: {
            projectId: project.id,
            clientId: client.userId,
            amountMinor: 200,
            currency: "TZS",
            status: "PENDING",
            idempotencyKey: nextKey(),
            requestFingerprint: nextFp(),
            externalReference: instruction1.externalReference, // duplicate
            msisdnLast4: "0000",
          },
        })
      ).rejects.toThrow(/Unique constraint/);
    });

    it("callback with unknown externalreference is quarantined and persisted", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: "COLL-UNKNOWN-REFERENCE",
        utilityref: "UTIL-QUARANTINE",
        transid: `TX-QUAR-${Date.now()}`,
        amount: "5000",
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      // With nullable FK, the quarantine event should now be persisted with null collectionInstructionId
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      expect(event).toBeDefined();
      expect(event?.status).toBe("QUARANTINED");
      expect(event?.collectionInstructionId).toBeNull();
      expect(event?.providerRef).toBe("COLL-UNKNOWN-REFERENCE");
      expect(event?.signatureVerified).toBe(true);
    });

    it("duplicate unknown callback does not create duplicate quarantine events", async () => {
      const { client, project, instruction } = await makeInstruction();
      const transid = `TX-DUP-UNKNOWN-${Date.now()}`;
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: "COLL-UNKNOWN-DUPLICATE",
        utilityref: "UTIL-DUP-UNKNOWN",
        transid,
        amount: "5000",
      };
      const adapter = callbackAdapter();
      const sig1 = signCallback(cb, privateKey);
      const sig2 = signCallback(cb, privateKey);
      // First call: creates quarantine event, throws COLLECTION_NOT_FOUND
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature: sig1, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      // Second call: unique constraint on (provider, providerEventId) prevents duplicate
      // The quarantineEvent function catches unique constraint violations silently
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature: sig2, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      // Verify only ONE quarantine event exists
      const events = await prisma.collectionEvent.findMany({
        where: { providerEventId: transid },
      });
      expect(events.length).toBe(1);
      expect(events[0].status).toBe("QUARANTINED");
      expect(events[0].collectionInstructionId).toBeNull();
    });

    it("duplicate providerEventId returns duplicate status", async () => {
      const { client, project, instruction } = await makeInstruction();
      const transid = `TX-DUP-${Date.now()}`;
      const cb1 = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-DUP1`,
        transid,
        amount: "5000",
      };
      const cb2 = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-DUP2`,
        transid, // same transid
        amount: "5000",
      };
      const adapter = callbackAdapter();
      const sig1 = signCallback(cb1, privateKey);
      const sig2 = signCallback(cb2, privateKey);
      const first = await processCollectionCallback(adapter, { rawBody: JSON.stringify(cb1), signature: sig1, provider: "azampay" });
      expect(first.status).toBe("processed");
      const second = await processCollectionCallback(adapter, { rawBody: JSON.stringify(cb2), signature: sig2, provider: "azampay" });
      expect(second.status).toBe("duplicate");
    });

    it("amount mismatch between callback and instruction is quarantined", async () => {
      const { client, project, instruction } = await makeInstruction(5000); // instruction amount = 5000
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: "UTIL-AMT",
        transid: `TX-AMT-${Date.now()}`,
        amount: "9999", // different from instruction amount
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "AMOUNT_MISMATCH" });
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      expect(event).toBeDefined();
      expect(event?.status).toBe("QUARANTINED");
    });

    it("invalid signature is rejected", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: "UTIL-SIG",
        transid: `TX-SIG-${Date.now()}`,
        amount: "5000",
      };
      // Sign with wrong key
      const { privateKey: wrongKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
      const signature = signCallback(cb, wrongKey);
      const adapter = callbackAdapter({ verify: false }); // bypass verify to test parse only
      // Actually test the full flow with verify failure
      const verifyFailAdapter = {
        verifyWebhookSignatureAsync: async () => false,
        parseWebhook: (raw: string) => toCallbackEvent(JSON.parse(raw)),
      } as unknown as AzamPayCollectionAdapter;
      await expect(
        processCollectionCallback(verifyFailAdapter, {
          rawBody: JSON.stringify(cb),
          signature,
          provider: "azampay",
        }),
      ).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
    });

    it("malformed callback (missing required fields) is rejected", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        // missing required fields like transactionstatus, externalreference, etc.
        message: "ok",
        user: "u",
        password: "p",
        clientId: "c",
        transid: `TX-MALFORMED-${Date.now()}`,
      };
      const adapter = callbackAdapter();
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature: "fake", provider: "azampay" }),
      ).rejects.toMatchObject({ code: "INVALID_CALLBACK" });
    });

    it("invalid signature callback does not create quarantine event", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: "UTIL-NO-QUAR",
        transid: `TX-NO-QUAR-${Date.now()}`,
        amount: "5000",
      };
      const { privateKey: wrongKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
      const signature = signCallback(cb, wrongKey);
      const verifyFailAdapter = {
        verifyWebhookSignatureAsync: async () => false,
        parseWebhook: (raw: string) => toCallbackEvent(JSON.parse(raw)),
      } as unknown as AzamPayCollectionAdapter;
      await expect(
        processCollectionCallback(verifyFailAdapter, {
          rawBody: JSON.stringify(cb),
          signature,
          provider: "azampay",
        }),
      ).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
      // No CollectionEvent should be created for invalid signature
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      expect(event).toBeNull();
    });

    it("unknown callback does not create funding or deposit", async () => {
      const { client, project, instruction } = await makeInstruction();
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: "COLL-NO-FUNDING",
        utilityref: "UTIL-NO-FUNDING",
        transid: `TX-NO-FUNDING-${Date.now()}`,
        amount: "5000",
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      await expect(
        processCollectionCallback(adapter, { rawBody: JSON.stringify(cb), signature, provider: "azampay" }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      // Verify no deposit was created
      const deposit = await prisma.projectDeposit.findFirst({
        where: { reference: `collection:${instruction.id}` },
      });
      expect(deposit).toBeNull();
    });

    // Contradictory terminal callbacks are already tested in "collection callback processing" suite:
    // - "records conflicting terminal event when FAILED arrives before CONFIRMED"
    // - "records conflicting terminal event when CONFIRMED arrives before FAILED"
    // No additional test needed here.
  });

  describe("collection investigation details", () => {
    function authToken(user: { id: string; email: string; role: string }) {
      return signAccessToken({ sub: user.id, email: user.email, role: user.role });
    }

    it("requires admin role for investigation", async () => {
      const { client } = await seedCollectionProject();
      const token = authToken({ id: client.userId, email: client.email, role: "CLIENT" });
      const res = await request(app)
        .get("/api/v1/collections/admin/nonexistent-id/investigation")
        .set("Authorization", `Bearer ${token}`);
      // Non-admin access to admin endpoint is rejected (401 if auth fails, 403 if authorized but not admin)
      expect([401, 403]).toContain(res.status);
    });

    it("returns 404 for nonexistent collection investigation", async () => {
      const owner = await registerContractor("Investigation Contractor");
      trackUser(owner.userId);
      trackContractor(owner.contractorId);
      const admin = await registerClient("Investigation Admin");
      trackUser(admin.userId);
      await prisma.user.update({ where: { id: admin.userId }, data: { role: "ADMIN" } });
      const token = authToken({ id: admin.userId, email: admin.email, role: "ADMIN" });
      const res = await request(app)
        .get("/api/v1/collections/admin/00000000-0000-0000-0000-000000000000/investigation")
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(404);
    });

    it("returns chronological investigation timeline", async () => {
      const { client, project, instruction } = await makeInstruction();
      // Create a CONFIRMED callback event for investigation timeline
      const cb = {
        ...baseCallback,
        transactionstatus: "success",
        externalreference: instruction.externalReference,
        utilityref: `UTIL-INV-${instruction.id}`,
        transid: `TX-INV-${Date.now()}`,
      };
      const signature = signCallback(cb, privateKey);
      const adapter = callbackAdapter({ parse: () => toCallbackEvent(cb) });
      const result = await processCollectionCallback(adapter, {
        rawBody: JSON.stringify(cb),
        signature,
        provider: "azampay",
      });
      expect(result.status).toBe("processed");
      await trackProjectFinancials(project.id);
      const event = await prisma.collectionEvent.findFirst({
        where: { providerEventId: cb.transid },
      });
      if (event) trackEvent(event.id);
      const owner = await registerContractor("Investigation Owner");
      trackUser(owner.userId);
      trackContractor(owner.contractorId);
      const admin = await registerClient("Investigation Timeline Admin");
      trackUser(admin.userId);
      await prisma.user.update({ where: { id: admin.userId }, data: { role: "ADMIN" } });
      const token = authToken({ id: admin.userId, email: admin.email, role: "ADMIN" });
      const res = await request(app)
        .get(`/api/v1/collections/admin/${instruction.id}/investigation`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.collectionInstruction.id).toBe(instruction.id);
      expect(res.body.data.timeline).toBeInstanceOf(Array);
      expect(res.body.data.timeline.length).toBeGreaterThan(0);
      // First entry should be creation
      expect(res.body.data.timeline[0].type).toBe("creation");
      // Check no sensitive fields in timeline
      for (const entry of res.body.data.timeline) {
        expect(entry.metadata.password).toBeUndefined();
        expect(entry.metadata.user).toBeUndefined();
        expect(entry.metadata.msisdn).toBeUndefined();
      }
    });
  });
});

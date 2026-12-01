import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import http from "http";
import { createGateway } from "../../src/gateway/webhook-gateway";

interface RecordedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

let backendServer: http.Server;
let backendPort: number;
let gatewayServer: http.Server;
let gatewayPort: number;
const recorded: RecordedRequest[] = [];

let backendStatus = 200;
let backendBody = '{"status":"ok"}';
let backendDelay = 0;
let backendFail = false;
let backendPrematureClose = false;
let base: string;

beforeAll(async () => {
  backendServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      recorded.push({
        method: req.method ?? "",
        url: req.url ?? "",
        headers: req.headers,
        body: Buffer.concat(chunks),
      });
      if (backendFail) {
        res.writeHead(502).end("backend down");
        return;
      }
      setTimeout(() => {
        res.writeHead(backendStatus, { "content-type": "application/json" });
        res.end(backendBody);
      }, backendDelay);
    });
    req.on("close", () => {
      if (!res.writableEnded) {
        backendPrematureClose = true;
      }
    });
  });
  await new Promise<void>((resolve) => backendServer.listen(0, "127.0.0.1", resolve));
  backendPort = (backendServer.address() as { port: number }).port;

  gatewayServer = createGateway({
    backendTarget: `http://127.0.0.1:${backendPort}`,
  });
  await new Promise<void>((resolve) => gatewayServer.listen(0, "127.0.0.1", resolve));
  gatewayPort = (gatewayServer.address() as { port: number }).port;

  base = `http://127.0.0.1:${gatewayPort}`;

  // Verify backend is directly reachable
  await new Promise<void>((resolve) => {
    const probe = http.request(
      `http://127.0.0.1:${backendPort}${PATH}`,
      { method: "POST" },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          resolve();
        });
      },
    );
    probe.on("error", (_e) => {
      resolve();
    });
    probe.end("probe");
  });
  recorded.length = 0;
});

afterAll(async () => {
  await new Promise<void>((resolve) => gatewayServer.close(() => resolve()));
  await new Promise<void>((resolve) => backendServer.close(() => resolve()));
});

afterEach(() => {
  recorded.length = 0;
  backendStatus = 200;
  backendBody = '{"status":"ok"}';
  backendDelay = 0;
  backendFail = false;
  backendPrematureClose = false;
});

const PATH = "/api/v1/payments/webhook";
const validBody = JSON.stringify({ eventId: "evt-1", providerRef: "ref-1", status: "CONFIRMED", amountMinor: 100 });

describe("webhook gateway - permitted requests", () => {
  it("P1 forwards valid POST with correct headers and body", async () => {
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .set("x-azampay-signature", "sig-123")
      .send(validBody);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(recorded).toHaveLength(1);
    expect(recorded[0].method).toBe("POST");
    expect(recorded[0].url).toBe("/api/v1/payments/webhook");
    expect(recorded[0].headers["content-type"]).toBe("application/json");
    expect(recorded[0].headers["x-azampay-signature"]).toBe("sig-123");
    expect(recorded[0].body.toString("utf8")).toBe(validBody);
    expect(recorded[0].headers["authorization"]).toBeUndefined();
    expect(recorded[0].headers["cookie"]).toBeUndefined();
  });

  it("P2 forwards malformed JSON unchanged", async () => {
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .send("{not valid json");
    expect(res.status).toBe(200);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].body.toString("utf8")).toBe("{not valid json");
  });

  it("P3 forwards empty body", async () => {
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .send("");
    expect(res.status).toBe(200);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].body.length).toBe(0);
  });

  it("P4 forwards body exactly 2 MB", async () => {
    const bigBody = "x".repeat(2 * 1024 * 1024);
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .send(bigBody);
    expect(res.status).toBe(200);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].body.length).toBe(2 * 1024 * 1024);
    expect(recorded[0].body.toString("utf8")).toBe(bigBody);
  });

  it("P5 drops client-controlled headers", async () => {
    await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .set("x-azampay-signature", "sig")
      .set("authorization", "Bearer token")
      .set("cookie", "session=abc")
      .set("x-forwarded-for", "1.2.3.4")
      .set("apikey", "secret-key")
      .send(validBody);

    expect(recorded).toHaveLength(1);
    const headers = recorded[0].headers;
    expect(headers["authorization"]).toBeUndefined();
    expect(headers["cookie"]).toBeUndefined();
    expect(headers["x-forwarded-for"]).toBeUndefined();
    expect(headers["apikey"]).toBeUndefined();
    expect(headers["content-type"]).toBe("application/json");
    expect(headers["x-azampay-signature"]).toBe("sig");
  });

  it("P6 echoes backend status and body", async () => {
    backendStatus = 401;
    backendBody = '{"error":"invalid signature"}';
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .send(validBody);
    expect(res.status).toBe(401);
    expect(res.text).toBe('{"error":"invalid signature"}');
  });

  it("P7 handles concurrent burst within limit", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(base).post(PATH).set("content-type", "application/json").send(validBody),
      ),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(recorded).toHaveLength(8);
  });

  it("P13 no content-type still forwards", async () => {
    const res = await request(base).post(PATH).send(validBody);
    expect(res.status).toBe(200);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].body.toString("utf8")).toBe(validBody);
  });

  it("P14 logs never leak body, signature or credentials", async () => {
    const secret = "DUMMY_LOG_SECRET_DO_NOT_LEAK";
    const signature = "DUMMY_LOG_SIGNATURE_DO_NOT_LEAK";
    const body = JSON.stringify({ secretField: "DUMMY_LOG_BODY_DO_NOT_LEAK", eventId: "evt-1" });

    const logs: string[] = [];
    const origLog = console.log;
    const origError = console.error;
    console.log = (...args: unknown[]) => logs.push(String(args.join(" ")));
    console.error = (...args: unknown[]) => logs.push(String(args.join(" ")));

    try {
      await request(base)
        .post(PATH)
        .set("content-type", "application/json")
        .set("x-azampay-signature", signature)
        .set("authorization", `Bearer ${secret}`)
        .set("cookie", `session=${secret}`)
        .send(body);

      const allLogs = logs.join("\n");
      expect(allLogs).not.toContain(secret);
      expect(allLogs).not.toContain(signature);
      expect(allLogs).not.toContain(body);
      expect(allLogs).not.toContain("DUMMY_LOG_BODY_DO_NOT_LEAK");
    } finally {
      console.log = origLog;
      console.error = origError;
    }
  });
});

describe("webhook gateway - rejected requests", () => {
  it("R1 returns 405 for GET on webhook path", async () => {
    const res = await request(base).get(PATH);
    expect(res.status).toBe(405);
    expect(res.headers["allow"]).toBe("POST");
    expect(recorded).toHaveLength(0);
  });

  it("R2 returns 405 for PUT/PATCH/DELETE on webhook path", async () => {
    for (const method of ["put", "patch", "delete"] as const) {
      const res = await request(base)[method](PATH);
      expect(res.status).toBe(405);
      expect(res.headers["allow"]).toBe("POST");
      expect(recorded).toHaveLength(0);
    }
  });

  it("R3 returns 404 for other paths", async () => {
    const res = await request(base).get("/health");
    expect(res.status).toBe(404);
    const res2 = await request(base).post("/api/v1/payments");
    expect(res2.status).toBe(404);
    const res3 = await request(base).post("/foo");
    expect(res3.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R4 trailing slash returns 404", async () => {
    const res = await request(base).post(`${PATH}/`);
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R5 query string returns 404", async () => {
    const res = await request(base).post(`${PATH}?x=1`);
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R6 percent-encoded separator returns 404", async () => {
    const res = await request(base).post(`${PATH}%2F`);
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R7 percent-encoded backslash returns 404", async () => {
    const res = await request(base).post(`${PATH}%5c`);
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R8 dot segment returns 404", async () => {
    const res = await request(base).post("/api/v1/./payments/webhook");
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R9 dot-dot segment returns 404", async () => {
    const res = await request(base).post("/api/v1/payments/../payments/webhook");
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R10 repeated slashes return 404", async () => {
    const res = await request(base).post("/api/v1//payments/webhook");
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R11 encoded dot-dot returns 404", async () => {
    const res = await request(base).post("/api/v1/payments/%2e%2e/webhook");
    expect(res.status).toBe(404);
    expect(recorded).toHaveLength(0);
  });

  it("R12 oversized body returns 413 and does not reach backend", async () => {
    const bigBody = "x".repeat(2 * 1024 * 1024 + 1);
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .send(bigBody);
    expect(res.status).toBe(413);
    expect(recorded).toHaveLength(0);
  });
});

describe("webhook gateway - resilience", () => {
  it("P9 backend timeout returns 504", async () => {
    backendDelay = 11_000;
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .send(validBody);
    expect(res.status).toBe(504);
  }, 20000);

  it("P10 backend unreachable returns 502", async () => {
    const badGateway = createGateway({
      backendTarget: "http://127.0.0.1:1",
    });
    await new Promise<void>((resolve) => badGateway.listen(0, "127.0.0.1", resolve));
    const badPort = (badGateway.address() as { port: number }).port;
    const res = await request(`http://127.0.0.1:${badPort}`)
      .post(PATH)
      .set("content-type", "application/json")
      .timeout(10000)
      .send(validBody);
    expect(res.status).toBe(502);
    await new Promise<void>((resolve) => badGateway.close(() => resolve()));
  });

  it("P8 client disconnect does not hang gateway", async () => {
    backendDelay = 60_000;
    await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .timeout(100)
      .send(validBody)
      .catch(() => undefined);
    await new Promise((r) => setTimeout(r, 200));
    backendDelay = 0;
    const res = await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .timeout(10000)
      .send(validBody);
    expect(res.status).toBe(200);
  }, 15000);

  it("P15 client disconnect aborts the upstream backend request", async () => {
    backendDelay = 30_000;
    await request(base)
      .post(PATH)
      .set("content-type", "application/json")
      .timeout(50)
      .send(validBody)
      .catch(() => undefined);
    await new Promise((r) => setTimeout(r, 400));
    expect(backendPrematureClose).toBe(true);
  }, 15000);
});

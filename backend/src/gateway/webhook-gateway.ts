import express from "express";
import http from "http";
import { pipeline } from "stream";

const BACKEND_TARGET = "http://127.0.0.1:4000";
const BACKEND_PATH = "/api/v1/payments/webhook";
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 4001;
const BODY_LIMIT = 2 * 1024 * 1024;
const MAX_CONCURRENT = 8;
const CLIENT_TIMEOUT_MS = 30_000;
const BACKEND_TIMEOUT_MS = 10_000;

export interface GatewayOptions {
  backendTarget?: string;
}

let inFlight = 0;

const validatePath = (
  rawUrl: string,
): { ok: true; pathname: string } | { ok: false; status: number } => {
  if (rawUrl.includes("?")) {
    return { ok: false, status: 404 };
  }

  if (
    rawUrl.includes("%2F") ||
    rawUrl.includes("%2f") ||
    rawUrl.includes("%5C") ||
    rawUrl.includes("\\")
  ) {
    return { ok: false, status: 404 };
  }

  if (rawUrl.includes("//")) {
    return { ok: false, status: 404 };
  }

  if (rawUrl.includes("/.") || rawUrl.includes("/..")) {
    return { ok: false, status: 404 };
  }

  if (rawUrl.length > 1 && rawUrl.endsWith("/")) {
    return { ok: false, status: 404 };
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawUrl);
  } catch {
    return { ok: false, status: 404 };
  }

  const segments = decoded.split("/");
  for (const seg of segments) {
    if (seg === "." || seg === "..") {
      return { ok: false, status: 404 };
    }
  }

  if (decoded !== BACKEND_PATH) {
    return { ok: false, status: 404 };
  }

  return { ok: true, pathname: decoded };
};

export function createGateway(opts?: GatewayOptions): http.Server {
  const backendTarget = opts?.backendTarget ?? BACKEND_TARGET;

  const app = express();

  app.use((req, res, next) => {
    const result = validatePath(req.url);
    if (!result.ok) {
      res.status(result.status).send(String(result.status));
      return;
    }
    next();
  });

  app.use((req, res, next) => {
    if (req.method !== "POST") {
      res.set("Allow", "POST");
      res.status(405).send("Method Not Allowed");
      return;
    }
    next();
  });

  app.use(express.raw({ type: "*/*", limit: BODY_LIMIT }));

  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && err.type === "entity.too.large") {
      res.status(413).send("Payload Too Large");
      return;
    }
    next(err);
  });

  app.use((req: express.Request, res: express.Response) => {
    const body = req.body as Buffer;
    forwardToBackend(backendTarget, req, res, body);
  });

  const server = http.createServer(app);

  server.on("connection", (socket) => {
    socket.setTimeout(CLIENT_TIMEOUT_MS);
  });

  return server;
}

function forwardToBackend(
  backendTarget: string,
  req: express.Request,
  res: express.Response,
  body: Buffer,
): void {
  if (inFlight >= MAX_CONCURRENT) {
    res.set("Retry-After", "1");
    res.status(429).send("Too Many Requests");
    return;
  }
  inFlight++;

  let settled = false;
  let finished = false;
  let backendTimedOut = false;

  const settle = () => {
    if (!settled) {
      settled = true;
      inFlight--;
    }
  };

  const finish = () => {
    if (!finished) {
      finished = true;
      settle();
    }
  };

  const backendReq = http.request(
    backendTarget + BACKEND_PATH,
    { method: "POST", agent: false },
    (backendRes) => {
      res.statusCode = backendRes.statusCode ?? 500;
      const ct = backendRes.headers["content-type"];
      if (ct) res.set("content-type", Array.isArray(ct) ? ct.join(", ") : String(ct));
      pipeline(backendRes, res, (err) => {
        if (err) {
          finish();
          return;
        }
        finish();
      });
    },
  );

  const contentType = req.headers["content-type"];
  if (contentType) {
    backendReq.setHeader(
      "content-type",
      Array.isArray(contentType) ? contentType.join(", ") : String(contentType),
    );
  }
  const signature = req.headers["x-azampay-signature"];
  if (signature) {
    backendReq.setHeader(
      "x-azampay-signature",
      Array.isArray(signature) ? signature.join(", ") : String(signature),
    );
  }

  backendReq.setTimeout(BACKEND_TIMEOUT_MS, () => {
    backendTimedOut = true;
    backendReq.destroy(new Error("backend timeout"));
  });

  backendReq.on("error", () => {
    if (finished || res.headersSent) {
      finish();
      return;
    }
    if (backendTimedOut) {
      res.status(504).send("Gateway Timeout");
    } else {
      res.status(502).send("Bad Gateway");
    }
    finish();
  });

  req.on("aborted", () => {
    backendReq.destroy();
    finish();
  });

  res.on("finish", finish);

  res.on("close", () => {
    if (!finished) {
      backendReq.destroy();
    }
    finish();
  });

  backendReq.end(body);
}

if (require.main === module) {
  createGateway().listen(DEFAULT_PORT, DEFAULT_HOST, () => {
    console.log(`Webhook gateway listening on http://${DEFAULT_HOST}:${DEFAULT_PORT}`);
  });
}

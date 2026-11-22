import type { IncomingMessage, ServerResponse } from "http";
import { createApiApp } from "../src/server/app.ts";

let cachedApp: ReturnType<typeof createApiApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default function handler(
  req: IncomingMessage & { body?: unknown; _body?: boolean; readableEnded?: boolean },
  res: ServerResponse
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    res.once("finish", done);
    res.once("close", done);
    res.once("error", done);

    try {
      if (req.body !== undefined && req.readableEnded) {
        req._body = true;
      }
      const app = getApp();
      app(req as any, res as any);
    } catch (err: any) {
      console.error("Serverless API entrypoint error:", err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(
          JSON.stringify({
            error: err?.message || "Serverless API initialization failed.",
          })
        );
      } else {
        res.end();
      }
      done();
    }
  });
}

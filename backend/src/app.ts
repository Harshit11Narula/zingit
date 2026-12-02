import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import pino from "pino";
import { pinoHttp } from "pino-http";
import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { authRouter } from "./routes/auth.js";
import { companyRouter } from "./routes/company.js";
import { catalogRouter } from "./routes/catalog.js";
import { walletRouter } from "./routes/wallet.js";
import { requestsRouter } from "./routes/requests.js";
import { adminRouter } from "./routes/admin.js";
import { devRouter } from "./routes/dev.js";
import { webhookRouter } from "./routes/webhooks.js";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(",") ?? true,
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        (req as Request).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === "/health" },
    }),
  );

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_MAX) || 600,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use("/api", apiLimiter);

  app.get("/health", (_req, res) => {
    res.json({ ok: true, app: "VoucherX", segment: "b2b" });
  });

  // Public + narrowly-scoped routers first so their paths never hit the
  // auth-guarded catch-all requests router mounted at /api below.
  app.use("/api/auth", authRouter);
  app.use("/api/webhooks", webhookRouter);
  app.use("/api/dev", devRouter);
  app.use("/api/company", companyRouter);
  app.use("/api/brands", catalogRouter);
  app.use("/api/wallet", walletRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", requestsRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      res.status(409).json({ error: "conflict" });
      return;
    }
    logger.error({ err }, "unhandled_error");
    res.status(500).json({ error: "internal_error" });
  });

  return app;
}

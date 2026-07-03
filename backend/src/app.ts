import { Elysia } from "elysia";
import { env } from "./env";
import { logger } from "./lib/logger";
import { prisma } from "./lib/prisma";
import { handleError, ok } from "./lib/response";
import { customerRoutes } from "./routes/customers";
import { presetRoutes } from "./routes/presets";
import { bankAccountRoutes } from "./routes/bank-accounts";
import { billPlanRoutes } from "./routes/bill-plans";
import { installmentRoutes } from "./routes/installments";
import { lineRoutes } from "./routes/line";
import { jobRoutes } from "./routes/jobs";
import { adminSubmissionRoutes } from "./routes/admin-submissions";
import { authRoutes } from "./routes/auth";
import { platformRoutes } from "./routes/platform";
import { settingsRoutes } from "./routes/settings";
import { reportRoutes } from "./routes/reports";
import { logRoutes } from "./routes/logs";
import { senderRoutes } from "./routes/senders";
import { groupRoutes } from "./routes/groups";
import { lineOaRoutes } from "./routes/line-oa";
import { liffRoutes } from "./routes/liff";

export const app = new Elysia({ aot: false })
  .onError(handleError)
  // Request id + access log. The id is returned in x-request-id so users can quote it in reports.
  .onRequest(({ request, set, store }: any) => {
    store.reqId = crypto.randomUUID();
    store.reqStart = performance.now();
    set.headers["x-request-id"] = store.reqId;
  })
  .onAfterResponse(({ request, set, store }: any) => {
    const path = new URL(request.url).pathname;
    if (path === "/health") return; // don't drown logs in orchestrator probes
    logger.info(
      { reqId: store.reqId, method: request.method, path, status: set.status ?? 200, ms: Math.round(performance.now() - store.reqStart) },
      "request"
    );
  })
  .get("/health", async () => {
    // DB ping so orchestrators mark the instance unhealthy when Postgres is unreachable.
    await prisma.$queryRaw`SELECT 1`;
    return ok({ status: "up", tz: env.tz });
  })
  .use(lineRoutes) // before others: has its own raw-body parser
  .use(authRoutes)
  .use(platformRoutes)
  .use(settingsRoutes)
  .use(reportRoutes)
  .use(logRoutes)
  .use(senderRoutes)
  .use(groupRoutes)
  .use(lineOaRoutes)
  .use(liffRoutes)
  .use(customerRoutes)
  .use(presetRoutes)
  .use(bankAccountRoutes)
  .use(billPlanRoutes)
  .use(installmentRoutes)
  .use(jobRoutes)
  .use(adminSubmissionRoutes);

// Only listen when run directly (tests import `app` without binding a port).
if (import.meta.main) {
  app.listen(env.port);
  logger.info(`listening on http://localhost:${env.port} (${env.tz})`);
  const { startScheduler } = await import("./scheduler");
  startScheduler();

  // Graceful shutdown: stop accepting requests, then close DB connections.
  const shutdown = async (signal: string) => {
    logger.info({ signal }, "shutting down");
    await app.stop();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

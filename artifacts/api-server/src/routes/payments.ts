import { Router, type IRouter } from "express";
import { and, eq, gt } from "drizzle-orm";
import { createHash } from "node:crypto";
import { db, membershipsTable, restaurantsTable, sessionsTable } from "@workspace/db";

const router: IRouter = Router();

router.get("/workspace/payment-settings", async (req, res): Promise<void> => {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [session] = await db.select({ userId: sessionsTable.userId })
    .from(sessionsTable)
    .where(and(eq(sessionsTable.tokenHash, tokenHash), gt(sessionsTable.expiresAt, new Date())))
    .limit(1);
  if (!session) {
    res.status(401).json({ error: "Session expired or invalid." });
    return;
  }

  const [membership] = await db.select({ restaurantId: membershipsTable.restaurantId })
    .from(membershipsTable)
    .where(eq(membershipsTable.userId, session.userId))
    .limit(1);
  if (!membership) {
    res.status(403).json({ error: "No restaurant workspace is assigned to this account." });
    return;
  }

  const platformCredentialsPresent = Boolean(
    process.env.MOYASAR_PLATFORM_API_KEY && process.env.MOYASAR_WEBHOOK_SECRET,
  );
  res.setHeader("Cache-Control", "no-store");
  res.json({
    provider: "Moyasar",
    mode: "marketplace",
    status: platformCredentialsPresent ? "awaiting_merchant_onboarding" : "awaiting_platform_credentials",
    canAcceptPayments: false,
    message: platformCredentialsPresent
      ? "بيانات المنصة موجودة، لكن تفعيل التاجر وربط التسويات والتحقق من إشعارات الدفع لم يكتمل بعد."
      : "يلزم اعتماد Moyasar لحساب المنصة وإضافة مفاتيح Platform API وWebhook السرية في إعدادات الخادم. لم يتم تفعيل الدفع الحقيقي.",
  });
});

export default router;
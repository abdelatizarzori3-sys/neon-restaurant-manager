import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { createHash } from "node:crypto";
import {
  db, restaurantsTable, restaurantSubscriptionsTable, sessionsTable,
  subscriptionPlansTable, usersTable,
} from "@workspace/db";

const router: IRouter = Router();
const planUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  monthlyPrice: z.number().finite().min(0).max(100000).optional(),
  active: z.boolean().optional(),
  limits: z.record(z.string(), z.number().int().min(0).max(100000)).optional(),
  features: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
}).strict();

async function requirePlatformAdmin(req: Request, res: Response) {
  const authorization = req.header("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return null;
  }
  const digest = createHash("sha256").update(token).digest("hex");
  const [session] = await db.select({ userId: sessionsTable.userId })
    .from(sessionsTable)
    .where(and(eq(sessionsTable.tokenHash, digest), gt(sessionsTable.expiresAt, new Date())))
    .limit(1);
  if (!session) {
    res.status(401).json({ error: "Session expired or invalid." });
    return null;
  }
  const [user] = await db.select({ id: usersTable.id, email: usersTable.email })
    .from(usersTable).where(eq(usersTable.id, session.userId)).limit(1);
  const allowed = new Set((process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean));
  if (!user || !allowed.has(user.email.toLowerCase())) {
    res.status(403).json({ error: "Platform administrator access is not enabled for this account." });
    return null;
  }
  return user;
}

router.get("/platform/overview", async (req, res): Promise<void> => {
  const admin = await requirePlatformAdmin(req, res);
  if (!admin) return;
  const [restaurants, plans, subscriptions] = await Promise.all([
    db.select({ id: restaurantsTable.id, name: restaurantsTable.name, slug: restaurantsTable.slug, createdAt: restaurantsTable.createdAt }).from(restaurantsTable),
    db.select().from(subscriptionPlansTable),
    db.select({
      id: restaurantSubscriptionsTable.id,
      restaurantId: restaurantSubscriptionsTable.restaurantId,
      planId: restaurantSubscriptionsTable.planId,
      status: restaurantSubscriptionsTable.status,
      startsAt: restaurantSubscriptionsTable.startsAt,
      endsAt: restaurantSubscriptionsTable.endsAt,
      restaurantName: restaurantsTable.name,
      planName: subscriptionPlansTable.name,
    }).from(restaurantSubscriptionsTable)
      .innerJoin(restaurantsTable, eq(restaurantSubscriptionsTable.restaurantId, restaurantsTable.id))
      .innerJoin(subscriptionPlansTable, eq(restaurantSubscriptionsTable.planId, subscriptionPlansTable.id)),
  ]);
  res.json({
    metrics: {
      restaurants: restaurants.length,
      activeSubscriptions: subscriptions.filter(item => item.status === "active").length,
      trialingSubscriptions: subscriptions.filter(item => item.status === "trialing").length,
      plans: plans.length,
    },
    restaurants,
    subscriptions,
  });
});

router.get("/platform/plans", async (req, res): Promise<void> => {
  const admin = await requirePlatformAdmin(req, res);
  if (!admin) return;
  const plans = await db.select().from(subscriptionPlansTable);
  res.json({ plans });
});

router.patch("/platform/plans/:id", async (req, res): Promise<void> => {
  const admin = await requirePlatformAdmin(req, res);
  if (!admin) return;
  const id = z.string().uuid().safeParse(req.params.id);
  const parsed = planUpdateSchema.safeParse(req.body);
  if (!id.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    res.status(400).json({ error: "A valid plan ID and at least one valid field are required." });
    return;
  }
  const { monthlyPrice, ...planFields } = parsed.data;
  const [plan] = await db.update(subscriptionPlansTable)
    .set({
      ...planFields,
      ...(monthlyPrice === undefined ? {} : { monthlyPrice: String(monthlyPrice) }),
      updatedAt: new Date(),
    })
    .where(eq(subscriptionPlansTable.id, id.data))
    .returning();
  if (!plan) {
    res.status(404).json({ error: "Subscription plan not found." });
    return;
  }
  res.json({ plan });
});

export default router;

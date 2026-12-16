import { Router, type IRouter } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, menuItemsTable, orderItemsTable, ordersTable, restaurantsTable } from "@workspace/db";

const router: IRouter = Router();
const checkoutSchema = z.object({
  customerName: z.string().trim().min(2).max(100),
  customerPhone: z.string().trim().min(8).max(20).regex(/^\\+?[0-9][0-9\\s()-]{7,18}$/),
  fulfillmentType: z.enum(["delivery", "pickup"]),
  deliveryAddress: z.string().trim().max(500).optional().default(""),
  customerNotes: z.string().trim().max(500).optional().default(""),
  items: z.array(z.object({
    menuItemId: z.string().uuid(),
    quantity: z.number().int().min(1).max(50),
  })).min(1).max(40),
}).superRefine((value, ctx) => {
  if (value.fulfillmentType === "delivery" && value.deliveryAddress.length < 5) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryAddress"], message: "Delivery address is required." });
  }
});

const checkoutWindows = new Map<string, { startedAt: number; count: number }>();
function allowCheckout(ip: string, now: number): boolean {
  const current = checkoutWindows.get(ip);
  if (!current || now - current.startedAt >= 60_000) {
    checkoutWindows.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= 8) return false;
  current.count += 1;
  return true;
}



router.post("/store/:slug/orders", async (_req, res): Promise<void> => {
  res.status(503).json({
    error: "الدفع الإلكتروني المسبق غير مفعّل لهذا المطعم بعد. لم يتم إنشاء أي طلب أو تحصيل أي مبلغ.",
    code: "PREPAID_CHECKOUT_NOT_CONFIGURED",
  });
  return;
  const slug = String(_req.params.slug ?? "").trim().toLowerCase();
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) {
    res.status(400).json({ error: "Invalid restaurant link." });
    return;
  }
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (!allowCheckout(ip, Date.now())) {
    res.status(429).json({ error: "Too many order attempts. Please wait a minute and try again." });
    return;
  }
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please check your contact details and order items.", details: parsed.error.flatten() });
    return;
  }
  const input = parsed.data;
  const [restaurant] = await db.select({
    id: restaurantsTable.id,
    currency: restaurantsTable.currency,
  }).from(restaurantsTable).where(eq(restaurantsTable.slug, slug)).limit(1);
  if (!restaurant) {
    res.status(404).json({ error: "This restaurant page could not be found." });
    return;
  }

  const quantities = new Map<string, number>();
  for (const item of input.items) {
    quantities.set(item.menuItemId, (quantities.get(item.menuItemId) ?? 0) + item.quantity);
  }
  const ids = [...quantities.keys()];
  const menu = await db.select({
    id: menuItemsTable.id,
    name: menuItemsTable.name,
    price: menuItemsTable.price,
    available: menuItemsTable.available,
  }).from(menuItemsTable).where(and(
    eq(menuItemsTable.restaurantId, restaurant.id),
    inArray(menuItemsTable.id, ids),
  ));
  if (menu.length !== ids.length || menu.some(item => !item.available)) {
    res.status(409).json({ error: "One or more selected items are no longer available. Refresh the menu and try again." });
    return;
  }

  const itemSnapshots = menu.map(item => ({
    menuItemId: item.id,
    nameSnapshot: item.name,
    quantity: quantities.get(item.id) ?? 0,
    unitPrice: String(item.price),
  }));
  const total = itemSnapshots.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
  const orderNumber = `WEB-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;

  const created = await db.transaction(async tx => {
    const [order] = await tx.insert(ordersTable).values({
      restaurantId: restaurant.id,
      orderNumber,
      source: "online",
      status: "new",
      total: total.toFixed(2),
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      deliveryAddress: input.fulfillmentType === "delivery" ? input.deliveryAddress : null,
      fulfillmentType: input.fulfillmentType,
      customerNotes: input.customerNotes || null,
    }).returning({ id: ordersTable.id, orderNumber: ordersTable.orderNumber, status: ordersTable.status, total: ordersTable.total });
    await tx.insert(orderItemsTable).values(itemSnapshots.map(item => ({
      orderId: order.id,
      menuItemId: item.menuItemId,
      nameSnapshot: item.nameSnapshot,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })));
    return order;
  });

  res.status(201).json({
    ok: true,
    order: {
      id: created.id,
      number: created.orderNumber,
      status: created.status,
      total: Number(created.total),
      currency: restaurant.currency,
    },
  });
});

router.get("/store/:slug", async (req, res): Promise<void> => {
  const slug = String(req.params.slug ?? "").trim().toLowerCase();
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) {
    res.status(400).json({ error: "Invalid restaurant link." });
    return;
  }
  const [restaurant] = await db.select({
    id: restaurantsTable.id,
    name: restaurantsTable.name,
    slug: restaurantsTable.slug,
    currency: restaurantsTable.currency,
  }).from(restaurantsTable).where(eq(restaurantsTable.slug, slug)).limit(1);
  if (!restaurant) {
    res.status(404).json({ error: "This restaurant page could not be found." });
    return;
  }
  const menu = await db.select({
    id: menuItemsTable.id,
    name: menuItemsTable.name,
    category: menuItemsTable.category,
    description: menuItemsTable.description,
    price: menuItemsTable.price,
    available: menuItemsTable.available,
  }).from(menuItemsTable).where(eq(menuItemsTable.restaurantId, restaurant.id));
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
  res.json({
    restaurant: { name: restaurant.name, slug: restaurant.slug, currency: restaurant.currency },
    menu: menu.filter(item => item.available).map(({ available: _available, ...item }) => ({ ...item, price: Number(item.price) })),
    payment: {
      required: true,
      available: false,
      provider: "Moyasar",
      message: "الدفع الإلكتروني لهذا المطعم لم يُفعّل بعد. لن يتم إرسال الطلب قبل إتمام الدفع الآمن.",
    },
  });
});

export default router;

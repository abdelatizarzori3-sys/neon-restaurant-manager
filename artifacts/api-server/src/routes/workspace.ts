import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  db, expensesTable, inventoryItemsTable, membershipsTable, menuItemsTable,
  orderItemsTable, ordersTable, restaurantsTable, sessionsTable,
} from "@workspace/db";
import { createHash } from "node:crypto";

const router: IRouter = Router();
const idSchema = z.string().uuid();
const menuSchema = z.object({
  id: idSchema, name: z.string().trim().min(1).max(160), category: z.string().trim().min(1).max(100),
  description: z.string().max(2000).default(""), price: z.number().finite().min(0), available: z.boolean(),
});
const orderItemSchema = z.object({
  menuItemId: idSchema.nullable(), name: z.string().min(1).max(160),
  quantity: z.number().int().positive().max(10000), price: z.number().finite().min(0),
});
const orderSchema = z.object({
  id: idSchema, number: z.string().min(1).max(40), source: z.string().min(1).max(40),
  status: z.enum(["new", "preparing", "ready", "completed"]), total: z.number().finite().min(0),
  createdAt: z.string().datetime(), items: z.array(orderItemSchema).max(500),
});
const stockSchema = z.object({
  id: idSchema, name: z.string().trim().min(1).max(160), quantity: z.number().finite().min(0),
  unit: z.string().trim().min(1).max(40), minQuantity: z.number().finite().min(0),
  cost: z.number().finite().min(0),
});
const expenseSchema = z.object({
  id: idSchema, title: z.string().trim().min(1).max(180), category: z.string().trim().min(1).max(100),
  amount: z.number().finite().min(0), date: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/),
});
const syncSchema = z.object({
  menu: z.array(menuSchema).max(2000).default([]),
  orders: z.array(orderSchema).max(5000).default([]),
  stock: z.array(stockSchema).max(2000).default([]),
  expenses: z.array(expenseSchema).max(10000).default([]),
  currency: z.enum(["SAR", "AED", "USD", "EUR", "EGP"]).optional(),
  deleted: z.object({
    menu: z.array(idSchema).max(2000).default([]),
    orders: z.array(idSchema).max(5000).default([]),
    stock: z.array(idSchema).max(2000).default([]),
    expenses: z.array(idSchema).max(10000).default([]),
  }).default({}),
});

async function getContext(req: Request, res: Response) {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return null;
  }
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [session] = await db.select({ userId: sessionsTable.userId })
    .from(sessionsTable)
    .where(and(eq(sessionsTable.tokenHash, tokenHash), gt(sessionsTable.expiresAt, new Date())))
    .limit(1);
  if (!session) {
    res.status(401).json({ error: "Session expired or invalid." });
    return null;
  }
  const [membership] = await db.select({
    restaurantId: membershipsTable.restaurantId,
    role: membershipsTable.role,
    name: restaurantsTable.name,
    slug: restaurantsTable.slug,
    currency: restaurantsTable.currency,
  }).from(membershipsTable)
    .innerJoin(restaurantsTable, eq(membershipsTable.restaurantId, restaurantsTable.id))
    .where(eq(membershipsTable.userId, session.userId))
    .limit(1);
  if (!membership) {
    res.status(403).json({ error: "No restaurant workspace is assigned to this account." });
    return null;
  }
  return { userId: session.userId, ...membership };
}

router.get("/workspace", async (req, res): Promise<void> => {
  const context = await getContext(req, res);
  if (!context) return;
  const restaurantId = context.restaurantId;
  const [menuRows, orderRows, stockRows, expenseRows] = await Promise.all([
    db.select().from(menuItemsTable).where(eq(menuItemsTable.restaurantId, restaurantId)),
    db.select().from(ordersTable).where(eq(ordersTable.restaurantId, restaurantId)),
    db.select().from(inventoryItemsTable).where(eq(inventoryItemsTable.restaurantId, restaurantId)),
    db.select().from(expensesTable).where(eq(expensesTable.restaurantId, restaurantId)),
  ]);
  const orderIds = orderRows.map(order => order.id);
  const itemRows = orderIds.length
    ? await db.select().from(orderItemsTable).where(inArray(orderItemsTable.orderId, orderIds))
    : [];
  const itemsByOrder = new Map<string, typeof itemRows>();
  for (const item of itemRows) {
    const bucket = itemsByOrder.get(item.orderId) ?? [];
    bucket.push(item);
    itemsByOrder.set(item.orderId, bucket);
  }
  res.json({
    restaurant: { id: restaurantId, name: context.name, slug: context.slug, currency: context.currency, role: context.role },
    menu: menuRows.map(row => ({ id: row.id, name: row.name, category: row.category, description: row.description, price: Number(row.price), available: row.available })),
    orders: orderRows.map(row => ({
      id: row.id, number: row.orderNumber, source: row.source, status: row.status,
      total: Number(row.total), createdAt: row.createdAt.toISOString(),
      customerName: row.customerName, customerPhone: row.customerPhone,
      deliveryAddress: row.deliveryAddress, fulfillmentType: row.fulfillmentType,
      customerNotes: row.customerNotes,
      items: (itemsByOrder.get(row.id) ?? []).map(item => ({ menuItemId: item.menuItemId, name: item.nameSnapshot, quantity: item.quantity, price: Number(item.unitPrice) })),
    })),
    stock: stockRows.map(row => ({ id: row.id, name: row.name, quantity: Number(row.quantity), unit: row.unit, minQuantity: Number(row.minimumQuantity), cost: Number(row.unitCost) })),
    expenses: expenseRows.map(row => ({ id: row.id, title: row.title, category: row.category, amount: Number(row.amount), date: String(row.expenseDate).slice(0, 10) })),
  });
});

router.put("/workspace/sync", async (req, res): Promise<void> => {
  const context = await getContext(req, res);
  if (!context) return;
  const parsed = syncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid workspace update.", details: parsed.error.flatten() });
    return;
  }
  const { menu, orders, stock, expenses, deleted, currency } = parsed.data;
  const restaurantId = context.restaurantId;
  await db.transaction(async tx => {
    if (currency) await tx.update(restaurantsTable).set({ currency, updatedAt: new Date() }).where(eq(restaurantsTable.id, restaurantId));
    const menuIdsUsedByOrders = [...new Set(orders.flatMap(order => order.items.map(item => item.menuItemId).filter((id): id is string => Boolean(id))))];
    const incomingMenuIds = new Set(menu.map(item => item.id));
    const existingMenuIds = menuIdsUsedByOrders.filter(id => !incomingMenuIds.has(id));
    if (existingMenuIds.length) {
      const ownedMenu = await tx.select({ id: menuItemsTable.id }).from(menuItemsTable)
        .where(and(eq(menuItemsTable.restaurantId, restaurantId), inArray(menuItemsTable.id, existingMenuIds)));
      if (ownedMenu.length !== existingMenuIds.length) {
        throw new Error("An order references a menu item outside this restaurant.");
      }
    }
    const [existingMenu, existingOrders, existingStock, existingExpenses] = await Promise.all([
      menu.length ? tx.select({ id: menuItemsTable.id, restaurantId: menuItemsTable.restaurantId }).from(menuItemsTable).where(inArray(menuItemsTable.id, menu.map(item => item.id))) : [],
      orders.length ? tx.select({ id: ordersTable.id, restaurantId: ordersTable.restaurantId }).from(ordersTable).where(inArray(ordersTable.id, orders.map(item => item.id))) : [],
      stock.length ? tx.select({ id: inventoryItemsTable.id, restaurantId: inventoryItemsTable.restaurantId }).from(inventoryItemsTable).where(inArray(inventoryItemsTable.id, stock.map(item => item.id))) : [],
      expenses.length ? tx.select({ id: expensesTable.id, restaurantId: expensesTable.restaurantId }).from(expensesTable).where(inArray(expensesTable.id, expenses.map(item => item.id))) : [],
    ]);
    const hasForeignRecord = [...existingMenu, ...existingOrders, ...existingStock, ...existingExpenses]
      .some(row => row.restaurantId !== restaurantId);
    if (hasForeignRecord) throw new Error("Workspace identifier belongs to another restaurant.");
    for (const item of menu) {
      await tx.insert(menuItemsTable).values({
        id: item.id, restaurantId, name: item.name, category: item.category,
        description: item.description, price: String(item.price), available: item.available,
      }).onConflictDoUpdate({
        target: menuItemsTable.id,
        set: { name: item.name, category: item.category, description: item.description, price: String(item.price), available: item.available, updatedAt: new Date() },
      });
    }

    for (const order of orders) {
      await tx.insert(ordersTable).values({
        id: order.id, restaurantId, orderNumber: order.number, source: order.source,
        status: order.status, total: String(order.total), createdBy: context.userId,
        createdAt: new Date(order.createdAt),
      }).onConflictDoUpdate({
        target: ordersTable.id,
        set: { orderNumber: order.number, source: order.source, status: order.status, total: String(order.total), updatedAt: new Date() },
      });
      await tx.delete(orderItemsTable).where(eq(orderItemsTable.orderId, order.id));
      if (order.items.length) {
        await tx.insert(orderItemsTable).values(order.items.map(item => ({
          orderId: order.id, menuItemId: item.menuItemId, nameSnapshot: item.name,
          quantity: item.quantity, unitPrice: String(item.price),
        })));
      }
    }

    for (const item of stock) {
      await tx.insert(inventoryItemsTable).values({
        id: item.id, restaurantId, name: item.name, quantity: String(item.quantity),
        unit: item.unit, minimumQuantity: String(item.minQuantity), unitCost: String(item.cost),
      }).onConflictDoUpdate({
        target: inventoryItemsTable.id,
        set: { name: item.name, quantity: String(item.quantity), unit: item.unit, minimumQuantity: String(item.minQuantity), unitCost: String(item.cost), updatedAt: new Date() },
      });
    }

    for (const item of expenses) {
      await tx.insert(expensesTable).values({
        id: item.id, restaurantId, title: item.title, category: item.category,
        amount: String(item.amount), expenseDate: item.date, createdBy: context.userId,
      }).onConflictDoUpdate({
        target: expensesTable.id,
        set: { title: item.title, category: item.category, amount: String(item.amount), expenseDate: item.date, updatedAt: new Date() },
      });
    }

    if (deleted.menu.length) await tx.delete(menuItemsTable).where(and(eq(menuItemsTable.restaurantId, restaurantId), inArray(menuItemsTable.id, deleted.menu)));
    if (deleted.orders.length) await tx.delete(ordersTable).where(and(eq(ordersTable.restaurantId, restaurantId), inArray(ordersTable.id, deleted.orders)));
    if (deleted.stock.length) await tx.delete(inventoryItemsTable).where(and(eq(inventoryItemsTable.restaurantId, restaurantId), inArray(inventoryItemsTable.id, deleted.stock)));
    if (deleted.expenses.length) await tx.delete(expensesTable).where(and(eq(expensesTable.restaurantId, restaurantId), inArray(expensesTable.id, deleted.expenses)));
  });
  res.json({ ok: true, restaurantId, saved: { menu: menu.length, orders: orders.length, stock: stock.length, expenses: expenses.length } });
});

export default router;

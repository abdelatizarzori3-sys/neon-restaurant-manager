import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, menuItemsTable, restaurantsTable } from "@workspace/db";

const router: IRouter = Router();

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
  });
});

export default router;

import { Router, type IRouter } from "express";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, membershipsTable, restaurantsTable, sessionsTable, usersTable } from "@workspace/db";

const router: IRouter = Router();
function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}
const SESSION_DAYS = 30;

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
  restaurantName: z.string().trim().min(2).max(120),
});
const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) return false;
  const actual = (await scryptAsync(password, salt, 64)) as Buffer;
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function issueSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessionsTable).values({ userId, tokenHash: digest(token), expiresAt });
  return token;
}

router.post("/auth/register", async (req, res): Promise<void> => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please provide a valid name, email, password (at least 10 characters), and restaurant name." });
    return;
  }

  const { fullName, restaurantName, password } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const passwordHash = await hashPassword(password);
  const slugBase = restaurantName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "restaurant";
  const slug = `${slugBase}-${randomBytes(4).toString("hex")}`;

  try {
    const created = await db.transaction(async (tx) => {
      const [user] = await tx.insert(usersTable).values({ email, fullName, passwordHash }).returning({
        id: usersTable.id, email: usersTable.email, fullName: usersTable.fullName,
      });
      const [restaurant] = await tx.insert(restaurantsTable).values({ name: restaurantName, slug }).returning({
        id: restaurantsTable.id, name: restaurantsTable.name, currency: restaurantsTable.currency,
      });
      await tx.insert(membershipsTable).values({ userId: user.id, restaurantId: restaurant.id, role: "owner" });
      return { user, restaurant };
    });
    const token = await issueSession(created.user.id);
    res.status(201).json({ token, tokenType: "Bearer", expiresIn: SESSION_DAYS * 86400, user: created.user, restaurant: created.restaurant });
  } catch (error) {
    const pgError = error as { code?: string };
    if (pgError.code === "23505") {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    req.log.error({ err: error }, "Account registration failed");
    res.status(500).json({ error: "Could not create the account." });
  }
});

router.post("/auth/login", async (req, res): Promise<void> => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid email or password." });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, parsed.data.email.toLowerCase())).limit(1);
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }
  const [membership] = await db.select({
    id: restaurantsTable.id, name: restaurantsTable.name, currency: restaurantsTable.currency,
    role: membershipsTable.role,
  }).from(membershipsTable)
    .innerJoin(restaurantsTable, eq(membershipsTable.restaurantId, restaurantsTable.id))
    .where(eq(membershipsTable.userId, user.id)).limit(1);
  if (!membership) {
    res.status(403).json({ error: "No restaurant workspace is assigned to this account." });
    return;
  }
  const token = await issueSession(user.id);
  res.json({
    token, tokenType: "Bearer", expiresIn: SESSION_DAYS * 86400,
    user: { id: user.id, email: user.email, fullName: user.fullName },
    restaurant: { id: membership.id, name: membership.name, currency: membership.currency, role: membership.role },
  });
});

router.get("/auth/me", async (req, res): Promise<void> => {
  const authorization = req.header("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const [session] = await db.select({
    userId: sessionsTable.userId,
  }).from(sessionsTable)
    .where(and(eq(sessionsTable.tokenHash, digest(token)), gt(sessionsTable.expiresAt, new Date())))
    .limit(1);
  if (!session) {
    res.status(401).json({ error: "Session expired or invalid." });
    return;
  }
  const [user] = await db.select({
    id: usersTable.id, email: usersTable.email, fullName: usersTable.fullName,
  }).from(usersTable).where(eq(usersTable.id, session.userId)).limit(1);
  if (!user) {
    res.status(401).json({ error: "Session expired or invalid." });
    return;
  }
  const memberships = await db.select({
    id: restaurantsTable.id, name: restaurantsTable.name, currency: restaurantsTable.currency,
    role: membershipsTable.role,
  }).from(membershipsTable)
    .innerJoin(restaurantsTable, eq(membershipsTable.restaurantId, restaurantsTable.id))
    .where(eq(membershipsTable.userId, user.id));
  res.json({ user, restaurants: memberships });
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  const authorization = req.header("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (token) await db.delete(sessionsTable).where(eq(sessionsTable.tokenHash, digest(token)));
  res.status(204).end();
});

export default router;

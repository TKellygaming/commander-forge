import type { Express, NextFunction, Request, Response } from "express";
import session from "express-session";
import createMemoryStore from "memorystore";
import connectPgSimple from "connect-pg-simple";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { randomBytes, scrypt, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { storage } from "./storage";
import type { PublicUser, User } from "@shared/schema";

declare global {
  namespace Express {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface User extends PublicUser {}
  }
}

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const KEY_LENGTH = 64;

/** Hashes a password with a random 16-byte salt using Node's scrypt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH);
  return "scrypt$" + salt.toString("hex") + "$" + hash.toString("hex");
}

/** Constant-time comparison of a password with a stored scrypt hash. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// A fixed dummy hash so unknown usernames take as long as wrong passwords.
let dummyHash: Promise<string> | null = null;

export function toPublicUser(user: Pick<User, "id" | "username">): PublicUser {
  return { id: user.id, username: user.username };
}

function createSessionStore() {
  if (process.env.DATABASE_URL) {
    const PgStore = connectPgSimple(session);
    return new PgStore({
      conString: process.env.DATABASE_URL,
      tableName: "user_sessions",
      createTableIfMissing: true,
    });
  }
  const MemoryStore = createMemoryStore(session);
  return new MemoryStore({ checkPeriod: 24 * 60 * 60 * 1000 });
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[auth] SESSION_SECRET is missing or shorter than 16 characters. Using a random secret; every restart will sign users out. Set SESSION_SECRET in production.",
    );
  }
  return randomBytes(32).toString("hex");
}

export function setupAuth(app: Express) {
  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction) app.set("trust proxy", 1);

  app.use(
    session({
      name: "cf.sid",
      secret: getSessionSecret(),
      store: createSessionStore(),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        // "auto" = Secure cookie whenever the request came in over HTTPS.
        secure: isProduction ? "auto" : false,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      },
    }),
  );
  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        const user = await storage.getUserByUsername(username.trim().toLowerCase());
        if (!user) {
          dummyHash ??= hashPassword("commander-forge-dummy-password");
          await verifyPassword(password, await dummyHash);
          return done(null, false);
        }
        const ok = await verifyPassword(password, user.password);
        return ok ? done(null, toPublicUser(user)) : done(null, false);
      } catch (error) {
        return done(error);
      }
    }),
  );

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user ? toPublicUser(user) : false);
    } catch (error) {
      done(error);
    }
  });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated() && req.user) return next();
  return res.status(401).json({ error: "Please sign in to continue." });
}

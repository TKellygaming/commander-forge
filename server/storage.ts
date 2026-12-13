import {
  type User,
  type InsertUser,
  type Deck,
  type InsertDeck,
  users,
  decks,
} from "@shared/schema";
import { randomUUID } from "crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, desc, eq } from "drizzle-orm";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  getDecks(userId: string): Promise<Deck[]>;
  getDeck(id: string, userId: string): Promise<Deck | undefined>;
  createDeck(userId: string, deck: InsertDeck): Promise<Deck>;
  updateDeck(id: string, userId: string, deck: InsertDeck): Promise<Deck | undefined>;
  deleteDeck(id: string, userId: string): Promise<boolean>;
}

/** In-memory fallback used when DATABASE_URL isn't set (data resets on restart). */
export class MemStorage implements IStorage {
  private users = new Map<string, User>();
  private decks = new Map<string, Deck>();

  async getUser(id: string) {
    return this.users.get(id);
  }

  async getUserByUsername(username: string) {
    const wanted = username.toLowerCase();
    return Array.from(this.users.values()).find((user) => user.username === wanted);
  }

  async createUser(insertUser: InsertUser) {
    const user: User = {
      id: randomUUID(),
      username: insertUser.username.toLowerCase(),
      password: insertUser.password,
      createdAt: new Date(),
    };
    this.users.set(user.id, user);
    return user;
  }

  async getDecks(userId: string) {
    return Array.from(this.decks.values())
      .filter((deck) => deck.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async getDeck(id: string, userId: string) {
    const deck = this.decks.get(id);
    return deck && deck.userId === userId ? deck : undefined;
  }

  async createDeck(userId: string, insertDeck: InsertDeck) {
    const now = new Date();
    const deck: Deck = {
      ...insertDeck,
      id: randomUUID(),
      userId,
      checkedCards: insertDeck.checkedCards ?? {},
      createdAt: now,
      updatedAt: now,
    };
    this.decks.set(deck.id, deck);
    return deck;
  }

  async updateDeck(id: string, userId: string, data: InsertDeck) {
    const existing = await this.getDeck(id, userId);
    if (!existing) return undefined;
    const updated: Deck = {
      ...existing,
      ...data,
      id: existing.id,
      userId: existing.userId,
      updatedAt: new Date(),
    };
    this.decks.set(id, updated);
    return updated;
  }

  async deleteDeck(id: string, userId: string) {
    const existing = await this.getDeck(id, userId);
    return existing ? this.decks.delete(id) : false;
  }
}

export class DatabaseStorage implements IStorage {
  private db: ReturnType<typeof drizzle>;

  constructor(connectionString: string) {
    this.db = drizzle(postgres(connectionString));
  }

  async getUser(id: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string) {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.username, username.toLowerCase()));
    return user;
  }

  async createUser(insertUser: InsertUser) {
    const [user] = await this.db
      .insert(users)
      .values({ username: insertUser.username.toLowerCase(), password: insertUser.password })
      .returning();
    return user;
  }

  async getDecks(userId: string) {
    return this.db
      .select()
      .from(decks)
      .where(eq(decks.userId, userId))
      .orderBy(desc(decks.updatedAt));
  }

  async getDeck(id: string, userId: string) {
    const [deck] = await this.db
      .select()
      .from(decks)
      .where(and(eq(decks.id, id), eq(decks.userId, userId)));
    return deck;
  }

  async createDeck(userId: string, insertDeck: InsertDeck) {
    const [deck] = await this.db
      .insert(decks)
      .values({ ...insertDeck, userId })
      .returning();
    return deck;
  }

  async updateDeck(id: string, userId: string, data: InsertDeck) {
    const [deck] = await this.db
      .update(decks)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(decks.id, id), eq(decks.userId, userId)))
      .returning();
    return deck;
  }

  async deleteDeck(id: string, userId: string) {
    const result = await this.db
      .delete(decks)
      .where(and(eq(decks.id, id), eq(decks.userId, userId)))
      .returning({ id: decks.id });
    return result.length > 0;
  }
}

export const storage: IStorage = process.env.DATABASE_URL
  ? new DatabaseStorage(process.env.DATABASE_URL)
  : new MemStorage();

if (!process.env.DATABASE_URL) {
  console.warn(
    "[storage] DATABASE_URL is not set – using in-memory storage. Accounts and decks will be lost on restart.",
  );
}

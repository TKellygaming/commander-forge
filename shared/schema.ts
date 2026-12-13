import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  varchar,
  integer,
  jsonb,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  // Stored as "scrypt$<saltHex>$<hashHex>" – never plaintext.
  password: text("password").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = { username: string; password: string };
export type PublicUser = { id: string; username: string };

export const credentialsSchema = z.object({
  username: z
    .string({ required_error: "Username is required" })
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(32, "Username must be at most 32 characters")
    .regex(/^[a-zA-Z0-9_.-]+$/, "Use only letters, numbers, dots, dashes and underscores")
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: "Password is required" })
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});
export type Credentials = z.infer<typeof credentialsSchema>;

// ---------------------------------------------------------------------------
// Deck cards (stored as JSON inside a deck row)
// ---------------------------------------------------------------------------

export const COLOR_CODES = ["W", "U", "B", "R", "G"] as const;
export const colorSchema = z.enum(COLOR_CODES);

const optionalUrl = z.string().url().max(1000).optional();

export const deckCardSchema = z.object({
  name: z.string().trim().min(1).max(200),
  /** Name to use with retailers (front face for double-faced cards). */
  buyName: z.string().max(200).optional(),
  scryfallId: z.string().max(64).optional(),
  quantity: z.number().int().min(1).max(99).default(1),
  set: z.string().max(12).default(""),
  typeLine: z.string().max(300).default(""),
  manaCost: z.string().max(120).default(""),
  cmc: z.number().min(0).max(1_000_000).default(0),
  colorIdentity: z.array(colorSchema).max(5).default([]),
  priceUsd: z.number().min(0).nullable().default(null),
  priceEur: z.number().min(0).nullable().default(null),
  image: z.string().max(1000).optional(),
  purchaseUris: z
    .object({
      tcgplayer: optionalUrl,
      cardmarket: optionalUrl,
      cardhoarder: optionalUrl,
    })
    .optional(),
  gameChanger: z.boolean().default(false),
  oracleText: z.string().max(4000).default(""),
  /** Basic lands and "any number of cards named ..." cards. */
  multipleAllowed: z.boolean().default(false),
});

export type DeckCard = z.infer<typeof deckCardSchema>;

// ---------------------------------------------------------------------------
// Decks
// ---------------------------------------------------------------------------

export const decks = pgTable(
  "decks",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: varchar("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    commanderId: text("commander_id").notNull(),
    commanderName: text("commander_name").notNull(),
    commanderImage: text("commander_image").notNull(),
    commanderColors: jsonb("commander_colors").$type<string[]>().notNull(),
    bracketLevel: integer("bracket_level").notNull(),
    cards: jsonb("cards").$type<DeckCard[]>().notNull(),
    checkedCards: jsonb("checked_cards")
      .$type<Record<string, boolean>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("decks_user_id_idx").on(table.userId)],
);

export type Deck = typeof decks.$inferSelect;

export const MAX_DECK_CARDS = 99; // plus the commander = 100

const deckFieldsSchema = z.object({
  name: z.string().trim().min(1, "Deck name is required").max(100),
  commanderId: z.string().trim().min(1).max(64),
  commanderName: z.string().trim().min(1).max(200),
  commanderImage: z.string().max(1000).default(""),
  commanderColors: z.array(colorSchema).max(5),
  bracketLevel: z.number().int().min(1).max(5),
  cards: z.array(deckCardSchema).max(150),
  checkedCards: z.record(z.string().max(200), z.boolean()).default({}),
});

/** Validates the color identity, singleton and size rules of a full deck. */
function refineDeck(
  deck: z.infer<typeof deckFieldsSchema>,
  ctx: z.RefinementCtx,
) {
  const allowed = new Set<string>(deck.commanderColors);
  const seen = new Set<string>();
  let total = 0;
  deck.cards.forEach((card, index) => {
    total += card.quantity;
    const offColor = card.colorIdentity.filter((color) => !allowed.has(color));
    if (offColor.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cards", index],
        message: card.name + " is outside the commander's color identity",
      });
    }
    const key = card.name.toLowerCase();
    if (seen.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cards", index],
        message: card.name + " is listed more than once",
      });
    }
    seen.add(key);
    if (card.quantity > 1 && !card.multipleAllowed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cards", index],
        message: "Commander is a singleton format: only one copy of " + card.name + " is allowed",
      });
    }
  });
  if (total > MAX_DECK_CARDS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["cards"],
      message: "A Commander deck has 99 cards plus the commander (got " + total + ")",
    });
  }
}

/** Body accepted by POST /api/decks (userId comes from the session). */
export const insertDeckSchema = deckFieldsSchema.superRefine(refineDeck);
export type InsertDeck = z.infer<typeof insertDeckSchema>;

/** Body accepted by PATCH /api/decks/:id (any subset of fields). */
export const updateDeckSchema = deckFieldsSchema.partial().strict();
export type UpdateDeck = z.infer<typeof updateDeckSchema>;

/** Re-validates a deck after a PATCH has been merged into it. */
export const fullDeckSchema = insertDeckSchema;

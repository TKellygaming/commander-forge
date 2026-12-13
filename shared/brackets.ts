import type { DeckCard } from "./schema";

/**
 * Official Wizards of the Coast Commander Brackets (beta).
 * Source: https://magic.wizards.com/en/formats/commander (checked Dec 2026).
 * Each bracket is measured on: Game Changers, mass land denial, extra turns and
 * two-card infinite combos.
 */
export interface BracketDefinition {
  level: 1 | 2 | 3 | 4 | 5;
  name: string;
  summary: string;
  /** Maximum Game Changers expected, or null for unlimited. */
  maxGameChangers: number | null;
  massLandDenial: boolean;
  extraTurns: "none" | "few" | "any";
  twoCardCombos: "none" | "late-game" | "any";
}

export const BRACKETS: BracketDefinition[] = [
  {
    level: 1,
    name: "Exhibition",
    summary:
      "Theme over power. Show off a wild idea; winning is secondary. No Game Changers, mass land denial, extra turns or two-card combos.",
    maxGameChangers: 0,
    massLandDenial: false,
    extraTurns: "none",
    twoCardCombos: "none",
  },
  {
    level: 2,
    name: "Core",
    summary:
      "The average modern precon-style experience. No Game Changers, no mass land denial, no two-card infinite combos, extra turns only in low numbers and not chained.",
    maxGameChangers: 0,
    massLandDenial: false,
    extraTurns: "few",
    twoCardCombos: "none",
  },
  {
    level: 3,
    name: "Upgraded",
    summary:
      "Beyond the strength of a typical precon. Up to three Game Changers, no mass land denial, no early-game two-card infinite combos, extra turns not chained.",
    maxGameChangers: 3,
    massLandDenial: false,
    extraTurns: "few",
    twoCardCombos: "late-game",
  },
  {
    level: 4,
    name: "Optimized",
    summary:
      "High power with no restrictions beyond the banned list. Lethal, consistent and fast; Game Changers, combos and land denial are all fair game.",
    maxGameChangers: null,
    massLandDenial: true,
    extraTurns: "any",
    twoCardCombos: "any",
  },
  {
    level: 5,
    name: "cEDH",
    summary:
      "Competitive Commander: the strongest possible deck built for a tournament-style metagame. No restrictions beyond the banned list.",
    maxGameChangers: null,
    massLandDenial: true,
    extraTurns: "any",
    twoCardCombos: "any",
  },
];

export function getBracket(level: number): BracketDefinition {
  return BRACKETS.find((bracket) => bracket.level === level) ?? BRACKETS[2];
}

/**
 * Official Game Changers list as published by WotC and mirrored by Scryfall
 * (is:gamechanger), last synced Dec 2026. Live Scryfall data (card.game_changer)
 * is preferred at runtime; this list is the offline fallback.
 */
export const GAME_CHANGERS = new Set<string>([
  "Ad Nauseam",
  "Ancient Tomb",
  "Aura Shards",
  "Biorhythm",
  "Bolas's Citadel",
  "Braids, Cabal Minion",
  "Chrome Mox",
  "Coalition Victory",
  "Consecrated Sphinx",
  "Crop Rotation",
  "Cyclonic Rift",
  "Demonic Tutor",
  "Drannith Magistrate",
  "Enlightened Tutor",
  "Farewell",
  "Field of the Dead",
  "Fierce Guardianship",
  "Force of Will",
  "Gaea's Cradle",
  "Gamble",
  "Gifts Ungiven",
  "Glacial Chasm",
  "Grand Arbiter Augustin IV",
  "Grim Monolith",
  "Humility",
  "Imperial Seal",
  "Intuition",
  "Jeska's Will",
  "Lion's Eye Diamond",
  "Mana Vault",
  "Mishra's Workshop",
  "Mox Diamond",
  "Mystical Tutor",
  "Narset, Parter of Veils",
  "Natural Order",
  "Necropotence",
  "Notion Thief",
  "Opposition Agent",
  "Orcish Bowmasters",
  "Panoptic Mirror",
  "Rhystic Study",
  "Seedborn Muse",
  "Serra's Sanctum",
  "Smothering Tithe",
  "Survival of the Fittest",
  "Teferi's Protection",
  "Tergrid, God of Fright // Tergrid's Lantern",
  "Thassa's Oracle",
  "The One Ring",
  "The Tabernacle at Pendrell Vale",
  "Underworld Breach",
  "Vampiric Tutor",
  "Worldly Tutor",
]);

/**
 * Mass land denial: cards that destroy, exile or bounce many lands, or keep
 * many lands from untapping or producing colored mana. Maintained list; the
 * oracle-text checks below catch most new printings too.
 */
export const MASS_LAND_DENIAL = new Set<string>([
  "Acid Rain",
  "Apocalypse",
  "Armageddon",
  "Back to Basics",
  "Bearer of the Heavens",
  "Blood Moon",
  "Boil",
  "Boiling Seas",
  "Boom // Bust",
  "Burning of Xinye",
  "Catastrophe",
  "Cataclysm",
  "Contamination",
  "Death Cloud",
  "Decree of Annihilation",
  "Desolation Angel",
  "Destructive Force",
  "Devastation",
  "Epicenter",
  "Fall of the Thran",
  "Flashfires",
  "Global Ruin",
  "Hokori, Dust Drinker",
  "Impending Disaster",
  "Infernal Darkness",
  "Jokulhaups",
  "Keldon Firebombers",
  "Magus of the Moon",
  "Myojin of Infinite Rage",
  "Numot, the Devastator",
  "Obliterate",
  "Ravages of War",
  "Raiding Party",
  "Rising Waters",
  "Ruination",
  "Static Orb",
  "Sunder",
  "Thoughts of Ruin",
  "Tsunami",
  "Upheaval",
  "Wake of Destruction",
  "Wildfire",
  "Winter Moon",
  "Winter Orb",
  "Worldfire",
  "Worldpurge",
]);

const MLD_TEXT = [
  /destroy all lands/i,
  /destroy all (?:forests|islands|swamps|mountains|plains)/i,
  /exile all lands/i,
  /return all lands to their owners'? hands/i,
  /each player sacrifices (?:all|(?:\w+ )?lands)/i,
  /nonbasic lands are mountains/i,
  /lands don't untap during/i,
];

export function isGameChanger(card: Pick<DeckCard, "name" | "gameChanger">): boolean {
  return Boolean(card.gameChanger) || GAME_CHANGERS.has(card.name);
}

export function isMassLandDenial(card: Pick<DeckCard, "name" | "oracleText">): boolean {
  if (MASS_LAND_DENIAL.has(card.name)) return true;
  return MLD_TEXT.some((pattern) => pattern.test(card.oracleText ?? ""));
}

export function isExtraTurn(card: Pick<DeckCard, "oracleText">): boolean {
  return /\btakes? (?:an|one|two|three|x|that many|\d+) extra turns?\b/i.test(
    card.oracleText ?? "",
  );
}

export function isTutor(card: Pick<DeckCard, "oracleText" | "typeLine">): boolean {
  const text = card.oracleText ?? "";
  const match = /search(?:es)? (?:your|their) library for ([^.]*)/i.exec(text);
  if (!match) return false;
  const target = match[1].toLowerCase();
  // Land ramp (Cultivate, fetch lands, Rampant Growth…) isn't tutoring.
  if (/^(?:a|an|up to \w+|two|three|x|any number of)?\s*(?:basic )?(?:land|forest|island|swamp|mountain|plains|snow land)/.test(target)) {
    return false;
  }
  if (/basic land cards?/.test(target) && !/ or (?:a|an) (?!basic|land)/.test(target)) return false;
  return true;
}

export interface TwoCardCombo {
  id: string;
  cards: string[];
  outcomes: string[];
  bracketTag: string | null;
  manaValueNeeded: number | null;
}

export type IssueSeverity = "error" | "warning" | "info";
export interface BracketIssue {
  severity: IssueSeverity;
  title: string;
  detail: string;
  cards?: string[];
}

export interface BracketReport {
  bracket: BracketDefinition;
  gameChangers: string[];
  massLandDenial: string[];
  extraTurns: string[];
  tutors: string[];
  twoCardCombos: TwoCardCombo[];
  /** Lowest bracket whose guidelines the deck fits. */
  minimumBracket: number;
  issues: BracketIssue[];
}

function names(cards: { name: string }[]): string[] {
  return Array.from(new Set(cards.map((card) => card.name)));
}

/**
 * Checks a deck (commander + 99) against the selected bracket's guidelines.
 * Brackets also depend on intent and play patterns, so this is a guide for the
 * pregame conversation – not a verdict.
 */
export function analyzeBracket(
  allCards: DeckCard[],
  level: number,
  combos: TwoCardCombo[] = [],
): BracketReport {
  const bracket = getBracket(level);
  const gameChangers = names(allCards.filter(isGameChanger));
  const massLandDenial = names(allCards.filter(isMassLandDenial));
  const extraTurns = names(allCards.filter(isExtraTurn));
  const tutors = names(allCards.filter(isTutor));
  const issues: BracketIssue[] = [];

  // Lowest bracket the deck fits.
  let minimumBracket = 1;
  if (extraTurns.length > 0) minimumBracket = Math.max(minimumBracket, 2);
  if (gameChangers.length > 0 || combos.length > 0 || extraTurns.length > 3) {
    minimumBracket = Math.max(minimumBracket, 3);
  }
  if (gameChangers.length > 3 || massLandDenial.length > 0) {
    minimumBracket = Math.max(minimumBracket, 4);
  }

  if (bracket.maxGameChangers !== null && gameChangers.length > bracket.maxGameChangers) {
    issues.push({
      severity: "error",
      title:
        bracket.maxGameChangers === 0
          ? "Game Changers aren't allowed in Bracket " + bracket.level
          : "Too many Game Changers (" + gameChangers.length + "/" + bracket.maxGameChangers + ")",
      detail:
        bracket.maxGameChangers === 0
          ? "Brackets 1 and 2 exclude every card on the official Game Changers list."
          : "Bracket 3 allows up to three Game Changers.",
      cards: gameChangers,
    });
  }

  if (!bracket.massLandDenial && massLandDenial.length > 0) {
    issues.push({
      severity: "error",
      title: "Mass land denial isn't expected in Bracket " + bracket.level,
      detail: "Cards that destroy, exile or lock down many lands belong in Bracket 4 or 5.",
      cards: massLandDenial,
    });
  }

  if (bracket.extraTurns === "none" && extraTurns.length > 0) {
    issues.push({
      severity: "error",
      title: "Extra turn cards in an Exhibition deck",
      detail: "Bracket 1 decks shouldn't take extra turns.",
      cards: extraTurns,
    });
  } else if (bracket.extraTurns === "few" && extraTurns.length > 0) {
    issues.push({
      severity: extraTurns.length > 3 ? "error" : "warning",
      title:
        extraTurns.length > 3
          ? "Lots of extra turn cards (" + extraTurns.length + ")"
          : "Extra turns: keep them few and never chained",
      detail:
        "Bracket " + bracket.level + " expects extra turns in low quantities and not chained or looped.",
      cards: extraTurns,
    });
  }

  if (combos.length > 0) {
    if (bracket.twoCardCombos === "none") {
      issues.push({
        severity: "error",
        title: "Two-card infinite combos aren't allowed in Bracket " + bracket.level,
        detail: "Detected with Commander Spellbook. Brackets 1 and 2 shouldn't contain two-card infinite combos.",
        cards: names(combos.flatMap((combo) => combo.cards.map((name) => ({ name })))),
      });
    } else if (bracket.twoCardCombos === "late-game") {
      issues.push({
        severity: "warning",
        title: "Two-card infinite combos detected",
        detail:
          "Bracket 3 allows them only late in the game (roughly turn 6+). Make sure these can't be assembled early, e.g. with tutors.",
        cards: names(combos.flatMap((combo) => combo.cards.map((name) => ({ name })))),
      });
    }
  }

  if (tutors.length > 0 && bracket.level <= 3) {
    issues.push({
      severity: "info",
      title: tutors.length + " tutor" + (tutors.length === 1 ? "" : "s"),
      detail:
        "Tutors make games more consistent and repetitive. Lower brackets expect only a few — mention them in the pregame conversation.",
      cards: tutors,
    });
  }

  if (minimumBracket < bracket.level && bracket.level <= 3) {
    issues.push({
      severity: "info",
      title: "This list also fits Bracket " + minimumBracket,
      detail: "Based on the official barometers, nothing here requires Bracket " + bracket.level + ".",
    });
  }

  return {
    bracket,
    gameChangers,
    massLandDenial,
    extraTurns,
    tutors,
    twoCardCombos: combos,
    minimumBracket,
    issues,
  };
}

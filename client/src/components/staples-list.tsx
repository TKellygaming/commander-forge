import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Check, Star, Zap, Shield, Sparkles, Plus, BookOpen, Map as MapIcon, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { GAME_CHANGERS, getBracket } from "@shared/brackets";
import { fitsColorIdentity } from "@shared/cards";

interface StaplesListProps {
  bracketLevel: number;
  commanderColors: string[];
  deckNames: Set<string>;
  pendingNames: Set<string>;
  onAdd: (names: string[]) => void;
}

type Category = "Ramp" | "Draw" | "Interaction" | "Tutor" | "WinCon" | "Land";

interface StapleCard {
  name: string;
  type: Category;
  /** Lowest bracket where the card is a sensible suggestion. */
  minBracket: number;
  /** Color identity (empty = colorless). */
  identity: string[];
}

// Suggestions only; real data (price, legality, CMC) is fetched from Scryfall when added.
const STAPLES: StapleCard[] = [
  // Ramp
  { name: "Sol Ring", type: "Ramp", minBracket: 1, identity: [] },
  { name: "Arcane Signet", type: "Ramp", minBracket: 1, identity: [] },
  { name: "Fellwar Stone", type: "Ramp", minBracket: 1, identity: [] },
  { name: "Mind Stone", type: "Ramp", minBracket: 1, identity: [] },
  { name: "Thought Vessel", type: "Ramp", minBracket: 2, identity: [] },
  { name: "Chrome Mox", type: "Ramp", minBracket: 4, identity: [] },
  { name: "Mana Vault", type: "Ramp", minBracket: 4, identity: [] },
  { name: "Grim Monolith", type: "Ramp", minBracket: 4, identity: [] },
  { name: "Mox Diamond", type: "Ramp", minBracket: 4, identity: [] },
  { name: "Rampant Growth", type: "Ramp", minBracket: 1, identity: ["G"] },
  { name: "Cultivate", type: "Ramp", minBracket: 1, identity: ["G"] },
  { name: "Kodama's Reach", type: "Ramp", minBracket: 1, identity: ["G"] },
  { name: "Nature's Lore", type: "Ramp", minBracket: 2, identity: ["G"] },
  { name: "Three Visits", type: "Ramp", minBracket: 2, identity: ["G"] },
  { name: "Smothering Tithe", type: "Ramp", minBracket: 3, identity: ["W"] },
  // Card draw
  { name: "Phyrexian Arena", type: "Draw", minBracket: 1, identity: ["B"] },
  { name: "Guardian Project", type: "Draw", minBracket: 2, identity: ["G"] },
  { name: "Skullclamp", type: "Draw", minBracket: 2, identity: [] },
  { name: "Esper Sentinel", type: "Draw", minBracket: 3, identity: ["W"] },
  { name: "Mystic Remora", type: "Draw", minBracket: 3, identity: ["U"] },
  { name: "Sylvan Library", type: "Draw", minBracket: 3, identity: ["G"] },
  { name: "Rhystic Study", type: "Draw", minBracket: 3, identity: ["U"] },
  { name: "The One Ring", type: "Draw", minBracket: 4, identity: [] },
  // Interaction
  { name: "Swords to Plowshares", type: "Interaction", minBracket: 1, identity: ["W"] },
  { name: "Path to Exile", type: "Interaction", minBracket: 1, identity: ["W"] },
  { name: "Generous Gift", type: "Interaction", minBracket: 2, identity: ["W"] },
  { name: "Teferi's Protection", type: "Interaction", minBracket: 3, identity: ["W"] },
  { name: "Counterspell", type: "Interaction", minBracket: 1, identity: ["U"] },
  { name: "Arcane Denial", type: "Interaction", minBracket: 2, identity: ["U"] },
  { name: "Swan Song", type: "Interaction", minBracket: 3, identity: ["U"] },
  { name: "Cyclonic Rift", type: "Interaction", minBracket: 3, identity: ["U"] },
  { name: "Fierce Guardianship", type: "Interaction", minBracket: 3, identity: ["U"] },
  { name: "Force of Will", type: "Interaction", minBracket: 4, identity: ["U"] },
  { name: "Feed the Swarm", type: "Interaction", minBracket: 1, identity: ["B"] },
  { name: "Toxic Deluge", type: "Interaction", minBracket: 3, identity: ["B"] },
  { name: "Deadly Rollick", type: "Interaction", minBracket: 3, identity: ["B"] },
  { name: "Orcish Bowmasters", type: "Interaction", minBracket: 4, identity: ["B"] },
  { name: "Chaos Warp", type: "Interaction", minBracket: 1, identity: ["R"] },
  { name: "Blasphemous Act", type: "Interaction", minBracket: 1, identity: ["R"] },
  { name: "Abrade", type: "Interaction", minBracket: 2, identity: ["R"] },
  { name: "Deflecting Swat", type: "Interaction", minBracket: 3, identity: ["R"] },
  { name: "Beast Within", type: "Interaction", minBracket: 1, identity: ["G"] },
  { name: "Nature's Claim", type: "Interaction", minBracket: 1, identity: ["G"] },
  { name: "Heroic Intervention", type: "Interaction", minBracket: 2, identity: ["G"] },
  // Tutors
  { name: "Diabolic Intent", type: "Tutor", minBracket: 3, identity: ["B"] },
  { name: "Demonic Tutor", type: "Tutor", minBracket: 3, identity: ["B"] },
  { name: "Mystical Tutor", type: "Tutor", minBracket: 3, identity: ["U"] },
  { name: "Enlightened Tutor", type: "Tutor", minBracket: 3, identity: ["W"] },
  { name: "Worldly Tutor", type: "Tutor", minBracket: 3, identity: ["G"] },
  { name: "Vampiric Tutor", type: "Tutor", minBracket: 4, identity: ["B"] },
  { name: "Gamble", type: "Tutor", minBracket: 4, identity: ["R"] },
  { name: "Imperial Seal", type: "Tutor", minBracket: 5, identity: ["B"] },
  // Win conditions
  { name: "Exsanguinate", type: "WinCon", minBracket: 2, identity: ["B"] },
  { name: "Craterhoof Behemoth", type: "WinCon", minBracket: 3, identity: ["G"] },
  { name: "Thassa's Oracle", type: "WinCon", minBracket: 4, identity: ["U"] },
  { name: "Demonic Consultation", type: "WinCon", minBracket: 4, identity: ["B"] },
  { name: "Underworld Breach", type: "WinCon", minBracket: 4, identity: ["R"] },
  { name: "Ad Nauseam", type: "WinCon", minBracket: 5, identity: ["B"] },
  // Lands
  { name: "Command Tower", type: "Land", minBracket: 1, identity: [] },
  { name: "Exotic Orchard", type: "Land", minBracket: 1, identity: [] },
  { name: "Path of Ancestry", type: "Land", minBracket: 1, identity: [] },
  { name: "Reliquary Tower", type: "Land", minBracket: 1, identity: [] },
  { name: "Bojuka Bog", type: "Land", minBracket: 2, identity: ["B"] },
  { name: "War Room", type: "Land", minBracket: 2, identity: [] },
  { name: "Ancient Tomb", type: "Land", minBracket: 4, identity: [] },
  { name: "Gaea's Cradle", type: "Land", minBracket: 5, identity: ["G"] },
];

const CATEGORIES: Record<Category, { icon: typeof Zap; color: string }> = {
  Ramp: { icon: Zap, color: "text-yellow-400" },
  Draw: { icon: BookOpen, color: "text-cyan-300" },
  Interaction: { icon: Shield, color: "text-blue-400" },
  Tutor: { icon: Star, color: "text-purple-400" },
  WinCon: { icon: Sparkles, color: "text-red-400" },
  Land: { icon: MapIcon, color: "text-green-400" },
};

export function StaplesList({ bracketLevel, commanderColors, deckNames, pendingNames, onAdd }: StaplesListProps) {
  const bracket = getBracket(bracketLevel);
  const staples = useMemo(
    () =>
      STAPLES.filter((card) => {
        if (card.minBracket > bracketLevel) return false;
        // Brackets 1–2 exclude Game Changers entirely.
        if (bracket.maxGameChangers === 0 && GAME_CHANGERS.has(card.name)) return false;
        return fitsColorIdentity(card.identity, commanderColors);
      }).sort((a, b) => a.minBracket - b.minBracket || a.name.localeCompare(b.name)),
    [bracketLevel, bracket.maxGameChangers, commanderColors],
  );

  const missingNames = staples.filter((card) => !deckNames.has(card.name.toLowerCase())).map((card) => card.name);

  return (
    <div className="mt-12 w-full">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Star className="h-5 w-5 text-primary" />
          <h3 className="font-display text-xl font-semibold">
            Suggested Staples for Bracket {bracketLevel}: {bracket.name}
          </h3>
        </div>
        {bracket.maxGameChangers === 3 && (
          <span className="text-xs text-amber-200/80">
            <Sparkles className="mr-1 inline h-3 w-3" /> marks Game Changers — Bracket 3 allows up to three.
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(CATEGORIES) as Category[]).map((cat) => {
          const cards = staples.filter((card) => card.type === cat);
          if (cards.length === 0) return null;
          const Icon = CATEGORIES[cat].icon;
          const missingInCat = cards.filter((card) => !deckNames.has(card.name.toLowerCase())).map((card) => card.name);
          return (
            <motion.div
              key={cat}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col overflow-hidden rounded-xl border border-white/5 bg-card/30"
            >
              <div className="flex items-center justify-between border-b border-white/5 bg-white/5 p-3">
                <div className="flex items-center gap-2 font-semibold">
                  <Icon className={"h-4 w-4 " + CATEGORIES[cat].color} />
                  {cat === "WinCon" ? "Win Conditions" : cat}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="border-white/10 bg-black/20 text-xs">{cards.length} Cards</Badge>
                  {missingInCat.length > 0 && (
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onAdd(missingInCat)}>
                      Add all
                    </Button>
                  )}
                </div>
              </div>

              <ScrollArea className="h-[200px] p-3">
                <div className="space-y-1">
                  {cards.map((card) => {
                    const inDeck = deckNames.has(card.name.toLowerCase());
                    const pending = pendingNames.has(card.name.toLowerCase());
                    const isGc = GAME_CHANGERS.has(card.name);
                    return (
                      <div key={card.name} className="flex items-center justify-between rounded-lg p-2 transition-colors hover:bg-white/5">
                        <div className="flex items-center gap-2">
                          {isGc && <Sparkles aria-label="Game Changer" className="h-3 w-3 text-amber-300" />}
                          <span className={"text-sm " + (inDeck ? "text-muted-foreground" : "text-foreground/80")}>{card.name}</span>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 hover:bg-primary/20 hover:text-primary"
                          disabled={inDeck || pending}
                          aria-label={inDeck ? card.name + " is in your deck" : "Add " + card.name}
                          onClick={() => onAdd([card.name])}
                        >
                          {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : inDeck ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            </motion.div>
          );
        })}
      </div>
      {missingNames.length === 0 && staples.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">All suggested staples are in your deck.</p>
      )}
    </div>
  );
}

import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { Droplet } from "lucide-react";
import type { DeckCard } from "@shared/schema";
import { isLand } from "@shared/cards";

interface ManaDistributionProps {
  commanderColors: string[];
  bracketLevel: number;
  cards: DeckCard[];
}

const COLOR_MAP: Record<string, string> = { W: "#f0f2c0", U: "#b3ceea", B: "#a69f9d", R: "#eb9f82", G: "#c4d3ca" };
const NAME_MAP: Record<string, string> = { W: "Plains", U: "Islands", B: "Swamps", R: "Mountains", G: "Forests" };

/** Counts colored mana symbols in the nonland cards' mana costs. */
function countPips(cards: DeckCard[], colors: string[]): Record<string, number> {
  const pips: Record<string, number> = Object.fromEntries(colors.map((color) => [color, 0]));
  for (const card of cards) {
    if (isLand(card)) continue;
    const symbols = card.manaCost.match(/\{[^}]+\}/g) ?? [];
    for (const symbol of symbols) {
      for (const color of colors) {
        if (symbol.includes(color)) pips[color] += card.quantity;
      }
    }
  }
  return pips;
}

export function ManaDistribution({ commanderColors, bracketLevel, cards }: ManaDistributionProps) {
  const colors = useMemo(() => "WUBRG".split("").filter((color) => commanderColors.includes(color)), [commanderColors]);
  const pips = useMemo(() => countPips(cards, colors), [cards, colors]);
  const totalPips = Object.values(pips).reduce((sum, value) => sum + value, 0);
  const landsInDeck = cards.filter(isLand).reduce((sum, card) => sum + card.quantity, 0);

  const data = useMemo(() => {
    if (colors.length === 0) return [{ name: "Colorless", value: 100, color: "#cbd5e1", code: "C" }];
    return colors.map((color) => ({
      name: NAME_MAP[color],
      // Fall back to an even split until the deck has colored spells.
      value: totalPips > 0 ? Math.round((pips[color] / totalPips) * 1000) / 10 : Math.round(1000 / colors.length) / 10,
      color: COLOR_MAP[color],
      code: color,
    }));
  }, [colors, pips, totalPips]);

  // Guideline: slower brackets want more lands; fast mana lets higher brackets run fewer.
  const totalLands = 38 - (bracketLevel - 1) * 2;
  const landCounts = data.map((entry) => ({ ...entry, count: Math.round((entry.value / 100) * totalLands) }));

  return (
    <div className="mt-12 w-full">
      <div className="mb-6 flex items-center gap-2">
        <Droplet className="h-5 w-5 text-primary" />
        <h3 className="font-display text-xl font-semibold">Mana Base</h3>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card className="flex flex-col items-center justify-center border-white/5 bg-card/40 p-6 md:col-span-1">
          <h4 className="mb-4 text-sm font-medium text-muted-foreground">
            {totalPips > 0 ? "Color pips in your spells (" + totalPips + ")" : "Color distribution (even split)"}
          </h4>
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value" stroke="none">
                  {data.map((entry, index) => (
                    <Cell key={"cell-" + index} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number) => value + "%"}
                  contentStyle={{ backgroundColor: "#1a1a1a", border: "1px solid #333" }}
                  itemStyle={{ color: "#fff" }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="border-white/5 bg-card/40 p-6 md:col-span-2">
          <h4 className="mb-1 text-sm font-medium text-muted-foreground">
            Suggested land count: {totalLands} · in your deck now: {landsInDeck}
          </h4>
          <p className="mb-4 text-xs text-muted-foreground">Split by your spells' color requirements.</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {landCounts.map((land) => (
              <div key={land.name} className="flex items-center gap-3 rounded-lg border border-white/5 bg-white/5 p-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full shadow-inner" style={{ backgroundColor: land.color }}>
                  <span className="text-xs font-bold text-black/70">{land.code}</span>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold">{land.count}</div>
                  <div className="text-xs text-muted-foreground">{land.name}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded border border-primary/10 bg-primary/5 p-3 text-xs text-muted-foreground">
            <span className="font-semibold text-primary">Tip:</span> Count dual and utility lands toward this total.
            Higher bracket decks often run a few fewer lands thanks to fast mana.
          </div>
        </Card>
      </div>
    </div>
  );
}

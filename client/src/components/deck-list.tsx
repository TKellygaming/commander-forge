import { useMemo } from "react";
import { Minus, Plus, Trash2, Sparkles, Layers } from "lucide-react";
import type { DeckCard } from "@shared/schema";
import { CARD_TYPE_ORDER, primaryType } from "@shared/cards";
import { isGameChanger } from "@shared/brackets";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatUsd } from "@/lib/deck-utils";

interface DeckListProps {
  cards: DeckCard[];
  deckFull: boolean;
  onRemove: (name: string) => void;
  onQuantity: (name: string, quantity: number) => void;
}

export function DeckList({ cards, deckFull, onRemove, onQuantity }: DeckListProps) {
  const groups = useMemo(() => {
    const byType = new Map<string, DeckCard[]>();
    for (const card of cards) {
      const type = primaryType(card);
      byType.set(type, [...(byType.get(type) ?? []), card]);
    }
    return [...CARD_TYPE_ORDER, "Other"]
      .filter((type) => byType.has(type))
      .map((type) => ({
        type,
        cards: byType.get(type)!.sort((a, b) => a.cmc - b.cmc || a.name.localeCompare(b.name)),
        count: byType.get(type)!.reduce((sum, card) => sum + card.quantity, 0),
      }));
  }, [cards]);

  if (cards.length === 0) {
    return (
      <div className="flex h-full min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-muted-foreground">
        <Layers className="mb-2 h-6 w-6" />
        Your 99 is empty. Search for cards, or add staples and combos below.
      </div>
    );
  }

  return (
    <ScrollArea className="h-[420px] rounded-xl border border-white/[0.07] bg-black/15">
      <div className="space-y-4 p-4">
        {groups.map((group) => (
          <section key={group.type}>
            <h5 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {group.type} ({group.count})
            </h5>
            <ul className="divide-y divide-white/5">
              {group.cards.map((card) => (
                <li key={card.name} className="group flex items-center gap-2 py-1.5 text-sm">
                  <span className="w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">{card.quantity}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {card.name}
                    {isGameChanger(card) && (
                      <Sparkles aria-label="Game Changer" className="ml-1 inline h-3 w-3 text-amber-300" />
                    )}
                  </span>
                  <span className="hidden w-20 shrink-0 truncate text-right font-mono text-[11px] text-muted-foreground sm:block">
                    {card.manaCost}
                  </span>
                  <span className="w-16 shrink-0 text-right font-mono text-xs text-muted-foreground">
                    {card.priceUsd !== null ? formatUsd(card.priceUsd * card.quantity) : "—"}
                  </span>
                  {card.multipleAllowed && (
                    <span className="flex shrink-0 items-center">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        aria-label={"One fewer " + card.name}
                        onClick={() => (card.quantity > 1 ? onQuantity(card.name, card.quantity - 1) : onRemove(card.name))}
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        aria-label={"One more " + card.name}
                        disabled={deckFull}
                        onClick={() => onQuantity(card.name, card.quantity + 1)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </span>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 shrink-0 hover:text-destructive"
                    aria-label={"Remove " + card.name}
                    onClick={() => onRemove(card.name)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ScrollArea>
  );
}

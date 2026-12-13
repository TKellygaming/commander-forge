import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Loader2, Plus, Check, Sparkles } from "lucide-react";
import type { LookupCard } from "@shared/cards";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatUsd } from "@/lib/deck-utils";

interface CardSearchProps {
  commanderColors: string[];
  deckNames: Set<string>;
  deckFull: boolean;
  onAdd: (card: LookupCard) => void;
}

interface SearchResponse {
  total: number;
  hasMore: boolean;
  cards: LookupCard[];
}

/** Real Scryfall search limited to Commander-legal cards in the commander's colors. */
export function CardSearch({ commanderColors, deckNames, deckFull, onAdd }: CardSearchProps) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const colorKey = "WUBRG".split("").filter((color) => commanderColors.includes(color)).join("");

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 450);
    return () => clearTimeout(timer);
  }, [input]);

  const search = useQuery<SearchResponse>({
    queryKey: ["card-search", query, colorKey],
    enabled: query.length >= 2,
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ q: query, colors: colorKey });
      const res = await fetch("/api/cards/search?" + params.toString(), { signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Search failed");
      return body as SearchResponse;
    },
  });

  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/15 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Search className="h-4 w-4 text-primary" />
        <h4 className="font-display font-semibold">Add any card</h4>
        <span className="text-xs text-muted-foreground">
          Commander-legal cards in your colors, from Scryfall
        </span>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder='Card name or Scryfall syntax, e.g. "draw a card" t:creature'
          aria-label="Search cards to add"
          maxLength={100}
          className="h-10 border-white/10 bg-black/20 pl-9"
          data-testid="input-card-search"
        />
        {search.isFetching && (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-primary" />
        )}
      </div>

      {query.length >= 2 && (
        <div className="mt-3">
          {search.isError ? (
            <p role="alert" className="text-sm text-red-300">{(search.error as Error).message}</p>
          ) : search.data && search.data.cards.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Commander-legal cards in your colors match that search.</p>
          ) : search.data ? (
            <>
              <p className="mb-2 text-xs text-muted-foreground">
                {search.data.total.toLocaleString()} result{search.data.total === 1 ? "" : "s"}
                {search.data.total > search.data.cards.length && " · showing the most popular " + search.data.cards.length}
              </p>
              <ScrollArea className="h-[280px] pr-2">
                <ul className="divide-y divide-white/5">
                  {search.data.cards.map((card) => {
                    const inDeck = deckNames.has(card.name.toLowerCase());
                    return (
                      <li key={card.scryfallId ?? card.name} className="flex items-center gap-3 py-2">
                        {card.artCrop ? (
                          <img src={card.artCrop} alt="" loading="lazy" className="h-9 w-12 shrink-0 rounded object-cover" />
                        ) : (
                          <div className="h-9 w-12 shrink-0 rounded bg-white/5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-medium">{card.name}</span>
                            {card.gameChanger && (
                              <Badge className="h-4 border-amber-300/30 bg-amber-300/10 px-1.5 text-[10px] text-amber-200 hover:bg-amber-300/10">
                                <Sparkles className="mr-0.5 h-2.5 w-2.5" /> Game Changer
                              </Badge>
                            )}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            {card.typeLine} {card.manaCost && "· " + card.manaCost}
                          </div>
                        </div>
                        <span className="w-16 shrink-0 text-right font-mono text-xs text-muted-foreground">
                          {card.priceUsd !== null ? formatUsd(card.priceUsd) : "—"}
                        </span>
                        <Button
                          size="sm"
                          variant={inDeck ? "ghost" : "outline"}
                          className="h-8 w-20 shrink-0 border-white/10"
                          disabled={inDeck || (deckFull && !card.multipleAllowed)}
                          onClick={() => onAdd(card)}
                          aria-label={inDeck ? card.name + " is in your deck" : "Add " + card.name}
                        >
                          {inDeck ? <Check className="mr-1 h-3.5 w-3.5" /> : <Plus className="mr-1 h-3.5 w-3.5" />}
                          {inDeck ? "Added" : "Add"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </ScrollArea>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

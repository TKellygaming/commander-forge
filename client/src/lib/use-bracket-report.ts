import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { DeckCard } from "@shared/schema";
import { analyzeBracket, type TwoCardCombo } from "@shared/brackets";
import { apiRequest } from "@/lib/queryClient";

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Bracket analysis of the real deck, including Commander Spellbook combo detection. */
export function useBracketReport(commander: DeckCard | null, cards: DeckCard[], level: number) {
  const cardKey = useMemo(() => cards.map((card) => card.name).sort().join("\n"), [cards]);
  const debouncedKey = useDebounced(cardKey, 1200);
  const commanderName = commander?.name ?? null;

  const comboQuery = useQuery<{ twoCardInfinite: TwoCardCombo[] }>({
    queryKey: ["combos-in-deck", commanderName, debouncedKey],
    enabled: Boolean(commanderName) && debouncedKey.length > 0,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/combos/in-deck", {
        commander: commanderName,
        cards: debouncedKey.split("\n"),
      });
      return res.json();
    },
  });

  const combos = cardKey.length > 0 ? comboQuery.data?.twoCardInfinite ?? [] : [];
  const report = useMemo(
    () => analyzeBracket(commander ? [commander, ...cards] : cards, level, combos),
    [commander, cards, level, combos],
  );

  return {
    report,
    combosLoading: comboQuery.isFetching || cardKey !== debouncedKey,
    combosError: comboQuery.error as Error | null,
  };
}

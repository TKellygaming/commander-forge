import { useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Nav } from "@/components/nav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { BracketReport } from "@/components/bracket-report";
import { Loader2, ScanLine, ShieldCheck } from "lucide-react";
import type { DeckCard } from "@shared/schema";
import { BRACKETS, analyzeBracket, type BracketReport as Report, type TwoCardCombo } from "@shared/brackets";
import { toDeckCard, type LookupCard } from "@shared/cards";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

/** Parses "1 Sol Ring", "1x Sol Ring (CMM) 410", "Sol Ring" and skips comments/headers. */
export function parseDecklist(text: string): { name: string; quantity: number }[] {
  const result = new Map<string, { name: string; quantity: number }>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("//") || line.startsWith("#") || /^(deck|commander|sideboard|maybeboard)\s*:?$/i.test(line)) continue;
    const match = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\([A-Za-z0-9]{2,6}\)\s*[\w-]*)?(?:\s+\*F\*)?$/.exec(line);
    if (!match) continue;
    const name = match[2].trim();
    const quantity = Math.max(1, Math.min(99, Number(match[1] ?? 1)));
    const key = name.toLowerCase();
    const existing = result.get(key);
    result.set(key, { name, quantity: (existing?.quantity ?? 0) + quantity });
  }
  return Array.from(result.values()).slice(0, 250);
}

export default function MetaStats() {
  const [decklist, setDecklist] = useState("");
  const [commanderName, setCommanderName] = useState("");
  const [level, setLevel] = useState(3);
  const [result, setResult] = useState<{ cards: DeckCard[]; combos: TwoCardCombo[]; notFound: string[]; comboError: string | null } | null>(null);

  const analyze = useMutation({
    mutationFn: async () => {
      const parsed = parseDecklist(decklist);
      const names = [...parsed.map((entry) => entry.name)];
      if (commanderName.trim()) names.push(commanderName.trim());
      if (names.length === 0) throw new Error("Paste at least one card.");
      const res = await apiRequest("POST", "/api/cards/lookup", { names: Array.from(new Set(names)) });
      const body = (await res.json()) as { cards: LookupCard[]; notFound: string[] };
      const quantities = new Map(parsed.map((entry) => [entry.name.toLowerCase(), entry.quantity]));
      const cards = body.cards.map((card) => ({ ...toDeckCard(card), quantity: quantities.get(card.name.toLowerCase()) ?? 1 }));
      let combos: TwoCardCombo[] = [];
      let comboError: string | null = null;
      if (commanderName.trim()) {
        try {
          const comboRes = await apiRequest("POST", "/api/combos/in-deck", {
            commander: commanderName.trim(),
            cards: parsed.map((entry) => entry.name).slice(0, 150),
          });
          combos = ((await comboRes.json()) as { twoCardInfinite: TwoCardCombo[] }).twoCardInfinite;
        } catch (error) {
          comboError = (error as Error).message;
        }
      } else {
        comboError = "Add your commander's name to check for two-card combos.";
      }
      return { cards, combos, notFound: body.notFound, comboError };
    },
    onSuccess: setResult,
  });

  const report: Report | null = result ? analyzeBracket(result.cards, level, result.combos) : null;

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary/20">
      <Nav />

      <main className="container mx-auto px-4 py-24">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <h1 className="mb-4 font-display text-4xl font-bold text-white text-glow sm:text-5xl">Bracket Check</h1>
          <p className="text-lg text-muted-foreground">
            Paste any decklist to check it against the official Commander Brackets — Game Changers, mass land denial,
            extra turns, tutors and two-card infinite combos — using real card data.
          </p>
        </div>

        <Card className="mx-auto max-w-3xl space-y-4 border-white/5 bg-card/40 p-6">
          <div className="space-y-2">
            <Label htmlFor="analyzer-commander">Commander</Label>
            <Input id="analyzer-commander" value={commanderName} onChange={(event) => setCommanderName(event.target.value)} placeholder="e.g. Atraxa, Praetors' Voice" maxLength={200} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="analyzer-list">Decklist</Label>
            <Textarea
              id="analyzer-list"
              value={decklist}
              onChange={(event) => setDecklist(event.target.value)}
              placeholder={"1 Sol Ring\n1 Arcane Signet\n1 Rhystic Study\n..."}
              className="min-h-[220px] font-mono text-sm"
              data-testid="input-decklist"
            />
            <p className="text-xs text-muted-foreground">
              One card per line. Exports from Moxfield, Archidekt and MTGO work. Have the cards in your hand? Use the{" "}
              <Link href="/scanner" className="text-secondary underline underline-offset-2">Card Scanner</Link> to read them with your camera.
            </p>
          </div>
          <div className="space-y-2">
            <span className="text-sm font-medium">Target bracket</span>
            <div role="radiogroup" aria-label="Target bracket" className="flex flex-wrap gap-2">
              {BRACKETS.map((bracket) => (
                <button
                  key={bracket.level}
                  type="button"
                  role="radio"
                  aria-checked={level === bracket.level}
                  onClick={() => setLevel(bracket.level)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm transition-colors",
                    level === bracket.level ? "border-primary bg-primary/20 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {bracket.level}: {bracket.name}
                </button>
              ))}
            </div>
          </div>
          <Button onClick={() => analyze.mutate()} disabled={analyze.isPending || !decklist.trim()} className="w-full bg-primary hover:bg-primary/90" data-testid="button-analyze">
            {analyze.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
            {analyze.isPending ? "Checking cards…" : "Check Bracket"}
          </Button>
          {analyze.isError && <p role="alert" className="text-sm text-red-300">{(analyze.error as Error).message}</p>}
        </Card>

        {result && report && (
          <div className="mx-auto mt-8 max-w-3xl space-y-3">
            <BracketReport report={report} hasCards={result.cards.length > 0} />
            <p className="text-xs text-muted-foreground">
              <ScanLine className="mr-1 inline h-3 w-3" />
              Recognised {result.cards.length} card{result.cards.length === 1 ? "" : "s"} on Scryfall.
              {result.notFound.length > 0 && " Not found: " + result.notFound.join(", ") + "."}
              {result.comboError && " " + result.comboError}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { Layers, Gauge, DollarSign, Sparkles, Save, Loader2, FilePlus2, LogIn } from "lucide-react";
import type { Deck, DeckCard } from "@shared/schema";
import { MAX_DECK_CARDS } from "@shared/schema";
import { cardCount, fitsColorIdentity, isLand, toDeckCard, type LookupCard } from "@shared/cards";
import { Nav } from "@/components/nav";
import { Hero } from "@/components/hero";
import { CommanderPicker } from "@/components/commander-picker";
import { PowerBracket } from "@/components/power-bracket";
import { BracketReport } from "@/components/bracket-report";
import { CardSearch } from "@/components/card-search";
import { DeckList } from "@/components/deck-list";
import { MarketplaceLinks } from "@/components/marketplace-links";
import { StaplesList } from "@/components/staples-list";
import { ShoppingList } from "@/components/shopping-list";
import { ManaDistribution } from "@/components/mana-distribution";
import { ComboSuggestions } from "@/components/combo-suggestions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { ApiError, apiRequest } from "@/lib/queryClient";
import { useBracketReport } from "@/lib/use-bracket-report";
import {
  type CommanderSelection,
  buildShoppingItems,
  clearDraft,
  formatUsd,
  loadDraft,
  saveDraft,
  sumPrice,
} from "@/lib/deck-utils";

interface LookupResponse {
  cards: LookupCard[];
  notFound: string[];
}

async function lookupCards(names: string[]): Promise<LookupResponse> {
  const res = await apiRequest("POST", "/api/cards/lookup", { names });
  return res.json();
}

export default function Home({ deckId }: { deckId?: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { user, isLoading: authLoading, requireAuth, openAuth } = useAuth();

  const [name, setName] = useState("");
  const [commander, setCommander] = useState<CommanderSelection | null>(null);
  const [bracketLevel, setBracketLevel] = useState(3);
  const [cards, setCards] = useState<DeckCard[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);
  const [pendingNames, setPendingNames] = useState<Set<string>>(new Set());
  const [checklistSaving, setChecklistSaving] = useState(false);
  const initialized = useRef(false);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  const checklistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------------
  // Load: a saved deck (/deck/:id) or the local draft (/)
  // ---------------------------------------------------------------------------
  const deckQuery = useQuery<Deck>({
    queryKey: ["/api/decks", deckId],
    enabled: Boolean(deckId && user),
  });

  useEffect(() => {
    if (deckId || initialized.current) return;
    const draft = loadDraft();
    if (draft) {
      setName(draft.name);
      setCommander(draft.commander);
      setBracketLevel(draft.bracketLevel);
      setCards(draft.cards);
      setChecked(draft.checkedCards ?? {});
    }
    initialized.current = true;
  }, [deckId]);

  useEffect(() => {
    const deck = deckQuery.data;
    if (!deckId || !deck || initialized.current) return;
    initialized.current = true;
    setName(deck.name);
    setCommander({
      id: deck.commanderId,
      name: deck.commanderName,
      image: deck.commanderImage,
      colors: deck.commanderColors,
    });
    setBracketLevel(deck.bracketLevel);
    setCards(deck.cards);
    setChecked(deck.checkedCards ?? {});
    setDirty(false);
    // Refresh prices/links with today's Scryfall data (quantities are kept).
    if (deck.cards.length > 0) {
      lookupCards(deck.cards.map((card) => card.name))
        .then(({ cards: fresh }) => {
          const byName = new Map(fresh.map((card) => [card.name.toLowerCase(), card]));
          setCards((current) =>
            current.map((card) => {
              const latest = byName.get(card.name.toLowerCase());
              return latest
                ? { ...card, priceUsd: latest.priceUsd, priceEur: latest.priceEur, purchaseUris: latest.purchaseUris, gameChanger: latest.gameChanger }
                : card;
            }),
          );
        })
        .catch(() => undefined);
    }
  }, [deckId, deckQuery.data]);

  // Persist unsaved drafts on this device.
  useEffect(() => {
    if (deckId || !initialized.current) return;
    saveDraft({ version: 1, name, commander, bracketLevel, cards, checkedCards: checked });
  }, [deckId, name, commander, bracketLevel, cards, checked]);

  // Full commander card (price, purchase links, Game Changer status).
  const commanderQuery = useQuery<DeckCard | null>({
    queryKey: ["commander-card", commander?.name],
    enabled: Boolean(commander?.name),
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { cards: found } = await lookupCards([commander!.name]);
      return found[0] ? toDeckCard(found[0]) : null;
    },
  });
  const commanderCard = commander ? commanderQuery.data ?? null : null;

  // ---------------------------------------------------------------------------
  // Derived deck data
  // ---------------------------------------------------------------------------
  const colors = commander?.colors ?? [];
  // Always enforce the commander's color identity – what you see is what's saved.
  const legalCards = useMemo(
    () => (commander ? cards.filter((card) => fitsColorIdentity(card.colorIdentity, colors)) : cards),
    [cards, commander, colors],
  );
  const deckNames = useMemo(() => new Set(legalCards.map((card) => card.name.toLowerCase())), [legalCards]);
  const count = cardCount(legalCards);
  const deckFull = count >= MAX_DECK_CARDS;
  const nonlands = legalCards.filter((card) => !isLand(card));
  const nonlandCount = cardCount(nonlands);
  const avgMv = nonlandCount ? nonlands.reduce((sum, card) => sum + card.cmc * card.quantity, 0) / nonlandCount : 0;
  const items = useMemo(() => buildShoppingItems(commanderCard, legalCards), [commanderCard, legalCards]);
  const totalPrice = sumPrice(items);
  const missing = items.filter((item) => !checked[item.name]);
  const { report, combosLoading, combosError } = useBracketReport(commanderCard, legalCards, bracketLevel);
  const deckName = name.trim() || (commander ? commander.name + " Deck" : "Untitled Deck");

  // ---------------------------------------------------------------------------
  // Editing
  // ---------------------------------------------------------------------------
  const markDirty = () => setDirty(true);

  const handleCommander = (next: CommanderSelection | null) => {
    setCommander(next);
    markDirty();
    if (!next) return;
    const offColor = cards.filter((card) => !fitsColorIdentity(card.colorIdentity, next.colors));
    if (offColor.length > 0) {
      setCards((current) => current.filter((card) => fitsColorIdentity(card.colorIdentity, next.colors)));
      toast({
        title: "Removed " + offColor.length + " off-color card" + (offColor.length === 1 ? "" : "s"),
        description: offColor.slice(0, 5).map((card) => card.name).join(", ") + (offColor.length > 5 ? "…" : ""),
      });
    }
  };

  /** Adds cards after checking legality, color identity, singleton and the 99-card limit. */
  const addCards = (incoming: LookupCard[]) => {
    if (!commander) return;
    const next = [...cardsRef.current];
    const added: string[] = [];
    const skipped: string[] = [];
    let total = cardCount(next);
    for (const card of incoming) {
      const exists = next.some((existing) => existing.name.toLowerCase() === card.name.toLowerCase());
      if (exists) continue;
      if (card.name === commander.name) {
        skipped.push(card.name + " (it's your commander)");
      } else if (!card.legalInCommander) {
        skipped.push(card.name + " (not legal in Commander)");
      } else if (!fitsColorIdentity(card.colorIdentity, commander.colors)) {
        skipped.push(card.name + " (outside your colors)");
      } else if (total >= MAX_DECK_CARDS) {
        skipped.push(card.name + " (deck is full)");
      } else {
        next.push(toDeckCard(card));
        total += 1;
        added.push(card.name);
      }
    }
    if (added.length) {
      cardsRef.current = next;
      setCards(next);
      markDirty();
    }
    if (added.length || skipped.length) {
      toast({
        title: added.length ? "Added " + (added.length === 1 ? added[0] : added.length + " cards") : "Nothing added",
        description: skipped.length ? "Skipped: " + skipped.join(", ") : undefined,
        variant: added.length ? "default" : "destructive",
      });
    }
  };

  const addByName = async (names: string[]) => {
    const wanted = names.filter((cardName) => !deckNames.has(cardName.toLowerCase()));
    if (!wanted.length) return;
    setPendingNames((current) => new Set(Array.from(current).concat(wanted.map((n) => n.toLowerCase()))));
    try {
      const { cards: found, notFound } = await lookupCards(wanted);
      addCards(found);
      if (notFound.length) {
        toast({ title: "Not found on Scryfall", description: notFound.join(", "), variant: "destructive" });
      }
    } catch (error) {
      toast({ title: "Couldn't add cards", description: (error as Error).message, variant: "destructive" });
    } finally {
      setPendingNames((current) => {
        const next = new Set(current);
        wanted.forEach((n) => next.delete(n.toLowerCase()));
        return next;
      });
    }
  };

  const removeCard = (cardName: string) => {
    setCards((current) => current.filter((card) => card.name !== cardName));
    markDirty();
  };

  const setQuantity = (cardName: string, quantity: number) => {
    setCards((current) =>
      current.map((card) =>
        card.name === cardName && card.multipleAllowed
          ? { ...card, quantity: Math.max(1, Math.min(quantity, card.quantity + (MAX_DECK_CARDS - cardCount(current)))) }
          : card,
      ),
    );
    markDirty();
  };

  // ---------------------------------------------------------------------------
  // Checklist persistence
  // ---------------------------------------------------------------------------
  const persistChecklist = (next: Record<string, boolean>) => {
    if (!deckId || !user) return;
    if (checklistTimer.current) clearTimeout(checklistTimer.current);
    setChecklistSaving(true);
    checklistTimer.current = setTimeout(async () => {
      try {
        const res = await apiRequest("PATCH", "/api/decks/" + deckId, { checkedCards: next });
        const saved = (await res.json()) as Deck;
        queryClient.setQueryData(["/api/decks", deckId], saved);
        queryClient.invalidateQueries({ queryKey: ["/api/decks"], exact: true });
      } catch (error) {
        toast({ title: "Checklist not saved", description: (error as Error).message, variant: "destructive" });
      } finally {
        setChecklistSaving(false);
      }
    }, 400);
  };

  const toggleChecked = (cardName: string) => {
    const next = { ...checkedRef.current };
    if (next[cardName]) delete next[cardName];
    else next[cardName] = true;
    checkedRef.current = next;
    setChecked(next);
    persistChecklist(next);
  };

  useEffect(
    () => () => {
      if (checklistTimer.current) clearTimeout(checklistTimer.current);
    },
    [],
  );

  // ---------------------------------------------------------------------------
  // Save
  // ---------------------------------------------------------------------------
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!commander) throw new Error("Choose a commander first.");
      const validNames = new Set(items.map((item) => item.name));
      const body = {
        name: deckName,
        commanderId: commander.id,
        commanderName: commander.name,
        commanderImage: commander.image,
        commanderColors: commander.colors,
        bracketLevel,
        cards: legalCards,
        checkedCards: Object.fromEntries(Object.entries(checked).filter(([key, value]) => value && validNames.has(key))),
      };
      const res = deckId
        ? await apiRequest("PATCH", "/api/decks/" + deckId, body)
        : await apiRequest("POST", "/api/decks", body);
      return (await res.json()) as Deck;
    },
    onSuccess: (deck) => {
      queryClient.setQueryData(["/api/decks", deck.id], deck);
      queryClient.invalidateQueries({ queryKey: ["/api/decks"], exact: true });
      setDirty(false);
      toast({ title: deckId ? "Changes saved" : "Deck saved!", description: deck.name + " is in My Decks." });
      if (!deckId) {
        clearDraft();
        setLocation("/deck/" + deck.id);
      }
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.status === 401) {
        openAuth("login", "Your session expired. Sign in again to save.");
        return;
      }
      toast({ title: "Couldn't save deck", description: error.message, variant: "destructive" });
    },
  });

  const handleSave = () => requireAuth(() => saveMutation.mutate(), "Sign in or create a free account to save this deck.");

  const startNewDeck = () => {
    clearDraft();
    if (deckId) {
      setLocation("/");
    } else {
      setName("");
      setCommander(null);
      setCards([]);
      setChecked({});
      setBracketLevel(3);
      setDirty(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  if (deckId && !authLoading && !user) {
    return (
      <Shell>
        <div className="py-16 text-center">
          <h2 className="mb-2 font-display text-2xl">Sign in to open this deck</h2>
          <p className="mb-6 text-muted-foreground">Saved decks are private to your account.</p>
          <Button onClick={() => openAuth("login")}>
            <LogIn className="mr-2 h-4 w-4" /> Sign in
          </Button>
        </div>
      </Shell>
    );
  }

  if (deckId && (deckQuery.isLoading || authLoading)) {
    return (
      <Shell>
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </Shell>
    );
  }

  if (deckId && deckQuery.isError) {
    return (
      <Shell>
        <div className="py-16 text-center">
          <h2 className="mb-2 font-display text-2xl">Deck not found</h2>
          <p className="mb-6 text-muted-foreground">It may have been deleted, or it belongs to another account.</p>
          <Button onClick={() => setLocation("/decks")}>Back to My Decks</Button>
        </div>
      </Shell>
    );
  }

  const gcMax = report.bracket.maxGameChangers;

  return (
    <Shell>
      <CommanderPicker selected={commander} onSelect={handleCommander} />

      <ComboSuggestions
        commanderName={commander?.name ?? null}
        commanderColors={colors}
        deckNames={deckNames}
        onAddCards={commander ? (names) => void addByName(names) : undefined}
      />

      <div className="my-5 border-t border-white/5" />

      {commander && (
        <div className="mx-auto mb-8 flex max-w-5xl flex-col gap-3 px-4 sm:flex-row sm:items-center">
          <label htmlFor="deck-name" className="text-sm text-muted-foreground">Deck name</label>
          <Input
            id="deck-name"
            value={name}
            placeholder={commander.name + " Deck"}
            maxLength={100}
            onChange={(event) => {
              setName(event.target.value);
              markDirty();
            }}
            className="h-10 flex-1 border-white/10 bg-black/20"
            data-testid="input-deck-name"
          />
          <Button variant="ghost" size="sm" onClick={startNewDeck} className="text-muted-foreground">
            <FilePlus2 className="mr-1.5 h-4 w-4" /> New deck
          </Button>
        </div>
      )}

      <PowerBracket
        level={bracketLevel}
        setLevel={(level) => {
          setBracketLevel(level);
          markDirty();
        }}
      />

      <motion.div layout className="mt-2 grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={<Layers className="h-5 w-5 text-blue-400" />}
          label="Cards"
          value={count + " / " + MAX_DECK_CARDS}
          desc={commander ? "+ " + commander.name.split(",")[0] : "+ your commander"}
        />
        <StatCard
          icon={<Gauge className="h-5 w-5 text-yellow-400" />}
          label="Avg. Mana Value"
          value={nonlandCount ? avgMv.toFixed(2) : "—"}
          desc={nonlandCount + " nonland cards"}
        />
        <StatCard
          icon={<DollarSign className="h-5 w-5 text-green-400" />}
          label="Est. Price"
          value={formatUsd(totalPrice)}
          desc="Scryfall USD, incl. commander"
        />
        <StatCard
          icon={<Sparkles className="h-5 w-5 text-amber-300" />}
          label="Game Changers"
          value={report.gameChangers.length + (gcMax === null ? "" : " / " + gcMax)}
          desc={gcMax === null ? "Unlimited in this bracket" : "Allowed in Bracket " + bracketLevel}
        />
      </motion.div>

      <div className="mt-6">
        <BracketReport report={report} combosLoading={combosLoading} combosError={combosError} hasCards={legalCards.length > 0} />
      </div>

      {commander ? (
        <>
          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CardSearch commanderColors={colors} deckNames={deckNames} deckFull={deckFull} onAdd={(card) => addCards([card])} />
            <div>
              <h4 className="mb-3 font-display font-semibold">Your 99 ({count} / {MAX_DECK_CARDS})</h4>
              <DeckList cards={legalCards} deckFull={deckFull} onRemove={removeCard} onQuantity={setQuantity} />
            </div>
          </div>

          <div className="my-8 border-t border-white/5" />
          <StaplesList
            bracketLevel={bracketLevel}
            commanderColors={colors}
            deckNames={deckNames}
            pendingNames={pendingNames}
            onAdd={(names) => void addByName(names)}
          />

          <ManaDistribution bracketLevel={bracketLevel} commanderColors={colors} cards={legalCards} />

          <ShoppingList
            deckName={deckName}
            items={items}
            checked={checked}
            onToggle={toggleChecked}
            saveStatus={deckId && user ? (checklistSaving ? "saving" : "account") : "local"}
          />

          <div className="my-8 border-t border-white/5" />
          <MarketplaceLinks missing={missing} />
        </>
      ) : (
        <p className="mt-10 text-center text-sm text-muted-foreground">
          Choose a commander to start building, checking brackets and shopping.
        </p>
      )}

      <div className="mt-8 flex flex-col items-center gap-2">
        <Button
          size="lg"
          className="gap-2 rounded-full bg-primary px-8 py-5 font-display text-base tracking-wide text-white shadow-lg shadow-primary/25 hover:bg-primary/90 sm:px-12 sm:text-lg"
          disabled={!commander || saveMutation.isPending || (Boolean(deckId) && !dirty)}
          onClick={handleSave}
          data-testid="button-save-deck"
        >
          {saveMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
          {saveMutation.isPending
            ? "Saving..."
            : !commander
              ? "Select Commander to Begin"
              : deckId
                ? dirty
                  ? "Save Changes"
                  : "All Changes Saved"
                : user
                  ? "Save Deck"
                  : "Sign in to Save Deck"}
        </Button>
        {!deckId && commander && (
          <p className="text-xs text-muted-foreground">Your draft is kept on this device until you save it.</p>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground selection:bg-primary/20">
      <Nav />
      <Hero />
      <main className="container relative z-20 mx-auto -mt-7 px-3 pb-12 sm:px-4 sm:pb-16">
        <div className="glass-panel rounded-2xl p-4 shadow-2xl shadow-black/50 sm:p-6">{children}</div>
      </main>
    </div>
  );
}

function StatCard({ icon, label, value, desc }: { icon: React.ReactNode; label: string; value: string; desc: string }) {
  return (
    <Card className="flex flex-col items-center border-white/5 bg-card/40 p-4 text-center transition-colors hover:bg-white/5 sm:p-6">
      <div className="mb-3 rounded-full bg-white/5 p-3">{icon}</div>
      <div className="mb-1 font-display text-xl font-bold sm:text-2xl">{value}</div>
      <div className="mb-1 text-sm font-medium text-foreground/80">{label}</div>
      <div className="truncate text-xs text-muted-foreground">{desc}</div>
    </Card>
  );
}

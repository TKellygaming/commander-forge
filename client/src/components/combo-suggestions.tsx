import { FormEvent, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ExternalLink,
  Infinity as InfinityIcon,
  LoaderCircle,
  Plus,
  Search,
} from "lucide-react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const PAGE_SIZE = 24;

interface ComboCard {
  name: string;
  quantity: number;
  mustBeCommander: boolean;
}

interface ComboOutcome {
  name: string;
  quantity: number;
}

interface ComboVariant {
  id: string;
  identity: string;
  cards: ComboCard[];
  outcomes: ComboOutcome[];
  setupRequirements: string[];
  steps: string;
  popularity: number | null;
  variantCount: number;
}

interface ComboPage {
  count: number | null;
  offset: number;
  limit: number;
  hasNext: boolean;
  hasPrevious: boolean;
  results: ComboVariant[];
}

interface ComboSuggestionsProps {
  commanderName: string | null;
  commanderColors: string[];
  /** Lower-cased names of the cards already in the deck. */
  deckNames?: Set<string>;
  onAddCards?: (names: string[]) => void;
}

const COLOR_NAMES: Record<string, string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
};

export function ComboSuggestions({
  commanderName,
  commanderColors,
  deckNames,
  onAddCards,
}: ComboSuggestionsProps) {
  const [enabled, setEnabled] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  const colorKey = useMemo(
    () => "WUBRG".split("").filter((color) => commanderColors.includes(color)).join(""),
    [commanderColors],
  );
  useEffect(() => {
    setOffset(0);
    setSearchInput("");
    setSubmittedSearch("");
    setEnabled(Boolean(commanderName));
  }, [commanderName, colorKey]);

  const queryKey = useMemo(
    () => ["commander-infinite-combos", commanderName, colorKey, submittedSearch, offset],
    [commanderName, colorKey, submittedSearch, offset],
  );

  const comboQuery = useQuery<ComboPage>({
    queryKey,
    enabled: enabled && Boolean(commanderName),
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        colors: colorKey,
        commanderName: commanderName ?? "",
        offset: String(offset),
      });
      if (submittedSearch) params.set("search", submittedSearch);

      const response = await fetch(`/api/combos?${params.toString()}`, { signal });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      } & Partial<ComboPage>;
      if (!response.ok) {
        throw new Error(result.error ?? "The combo catalog could not be loaded.");
      }
      return result as ComboPage;
    },
  });

  const colorIdentity = colorKey.toLowerCase() || "c";
  const sourceQuery = [
    `ci<=${colorIdentity}`,
    "result:infinite",
    "legal:commander",
    `(-is:commander OR commander:"${escapeSearchPhrase(commanderName ?? "")}")`,
    submittedSearch
      ? `card:"${escapeSearchPhrase(submittedSearch)}"`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const sourceUrl = `https://commanderspellbook.com/search/?q=${encodeURIComponent(sourceQuery)}`;

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOffset(0);
    setSubmittedSearch(searchInput.trim().replace(/\s+/g, " "));
  };

  const clearSearch = () => {
    setSearchInput("");
    setSubmittedSearch("");
    setOffset(0);
  };

  return (
    <section
      aria-labelledby="combo-suggestions-title"
      className="mx-auto mt-5 w-full max-w-5xl overflow-hidden rounded-xl border border-amber-200/15 bg-[linear-gradient(125deg,rgba(173,132,65,0.08),rgba(20,31,35,0.2)_42%,rgba(23,27,35,0.3))]"
    >
      <button
        type="button"
        aria-expanded={Boolean(commanderName && enabled)}
        aria-controls="combo-suggestions-content"
        aria-label={
          enabled
            ? "Collapse infinite combo suggestions"
            : commanderName
              ? `Expand infinite combo suggestions for ${commanderName}`
              : "Select a commander to enable infinite combo suggestions"
        }
        disabled={!commanderName}
        onClick={() => setEnabled((current) => !current)}
        className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-white/[0.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-200/60 disabled:cursor-default sm:p-4"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-200/15 bg-amber-200/[0.07] text-amber-200">
          <InfinityIcon aria-hidden="true" className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span
              id="combo-suggestions-title"
              role="heading"
              aria-level={2}
              className="font-display text-base font-semibold tracking-tight sm:text-lg"
            >
                Infinite combos
            </span>
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Color-legal suggestions for your commander.
          </span>
        </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-5 w-5 shrink-0 text-amber-100/70 transition-transform ${enabled ? "rotate-180" : ""}`}
          />
      </button>
      {!commanderName && (
        <p className="border-t border-white/[0.06] px-4 py-2.5 text-xs text-muted-foreground">
          Choose a commander to enable combo suggestions.
        </p>
      )}

      <div id="combo-suggestions-content" hidden={!enabled || !commanderName}>
        {enabled && commanderName ? (
          <motion.div
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto w-full max-w-5xl border-t border-white/[0.06] px-4 pb-4 pt-3 sm:px-5 sm:pb-5"
            aria-busy={comboQuery.isFetching}
          >
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-foreground/75">
              Infinite combo suggestions for{" "}
              <span className="font-medium text-foreground">{commanderName}</span>
              {comboQuery.data?.count !== null &&
                comboQuery.data?.count !== undefined && (
                  <span className="text-muted-foreground">
                    {" "}· {comboQuery.data.count.toLocaleString()} combos
                  </span>
                )}
            </p>
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-amber-100/75 underline-offset-4 hover:text-amber-100 hover:underline"
            >
              Open in Commander Spellbook
              <ExternalLink aria-hidden="true" className="h-3 w-3" />
            </a>
          </div>

          <form
            onSubmit={handleSearch}
            className="mb-4 flex flex-col gap-2 sm:flex-row"
            role="search"
          >
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                maxLength={80}
                placeholder="Search for a card in the combo"
                aria-label="Search infinite combos by card name"
                className="h-10 border-white/10 bg-black/20 pl-9"
              />
            </div>
            <Button type="submit" variant="outline" className="h-10">
              Search cards
            </Button>
            {submittedSearch && (
              <Button
                type="button"
                variant="ghost"
                className="h-10"
                onClick={clearSearch}
              >
                Clear
              </Button>
            )}
          </form>

          {comboQuery.isPending ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-white/[0.07] bg-black/10 px-4 py-12 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              Loading Commander Spellbook results…
            </div>
          ) : comboQuery.isError ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 rounded-xl border border-red-300/15 bg-red-950/15 px-4 py-8 text-center"
            >
              <AlertCircle aria-hidden="true" className="h-5 w-5 text-red-300" />
              <p className="text-sm text-foreground/80">
                {comboQuery.error.message}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void comboQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : comboQuery.data?.results.length ? (
            <>
              <ol
                aria-label={`Infinite combos for ${commanderName}`}
                className="mx-auto grid w-full max-w-4xl list-none gap-3"
              >
                {comboQuery.data.results.map((combo, index) => (
                  <motion.li
                    key={combo.id}
                    className="min-w-0"
                    initial={{ opacity: 0, y: 7 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(index * 0.02, 0.2) }}
                  >
                    <ComboCard combo={combo} deckNames={deckNames} onAddCards={onAddCards} />
                  </motion.li>
                ))}
              </ol>

              <div className="mt-5 flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-4 sm:flex-row">
                <p className="text-xs text-muted-foreground">
                  Showing {offset + 1}–{offset + comboQuery.data.results.length}
                  {comboQuery.data.count !== null &&
                    ` of ${comboQuery.data.count.toLocaleString()}`}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!comboQuery.data.hasPrevious || comboQuery.isFetching}
                    onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
                  >
                    <ArrowLeft aria-hidden="true" className="mr-1 h-4 w-4" />
                    Previous
                  </Button>
                  <span className="min-w-16 text-center text-xs text-muted-foreground">
                    Page {Math.floor(offset / PAGE_SIZE) + 1}
                    {comboQuery.data.count !== null &&
                      ` of ${Math.max(1, Math.ceil(comboQuery.data.count / PAGE_SIZE)).toLocaleString()}`}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!comboQuery.data.hasNext || comboQuery.isFetching}
                    onClick={() => setOffset((current) => current + PAGE_SIZE)}
                  >
                    Next
                    <ArrowRight aria-hidden="true" className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/10 px-5 py-8 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.05] text-muted-foreground">
                <Search aria-hidden="true" className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-semibold">
                No matching combos found
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
                {submittedSearch
                  ? `No catalogued combo with ${submittedSearch} matched this color identity. Clear the card search to see all results.`
                  : "The catalog has no Commander-legal infinite combos listed for this color identity yet."}
              </p>
            </div>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground/75">
            Combo data and descriptions are provided by{" "}
            <a
              href="https://commanderspellbook.com/"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Commander Spellbook
            </a>
            . Its catalog is community-curated and may not contain every possible interaction.
          </p>
          </motion.div>
        ) : null}
      </div>
    </section>
  );
}

function ComboCard({
  combo,
  deckNames,
  onAddCards,
}: {
  combo: ComboVariant;
  deckNames?: Set<string>;
  onAddCards?: (names: string[]) => void;
}) {
  const identityColors = combo.identity === "C" ? [] : Array.from(combo.identity);
  const missingPieces = combo.cards
    .filter((card) => !card.mustBeCommander && !deckNames?.has(card.name.toLowerCase()))
    .map((card) => card.name);

  return (
    <Card className="h-full w-full min-w-0 max-w-full border-white/[0.07] bg-black/15 p-4 transition-colors hover:border-amber-100/20 hover:bg-black/20 sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-display text-base font-semibold [overflow-wrap:anywhere]">
            {combo.cards.map((card) => card.name).join(" + ") || `Combo ${combo.id}`}
          </h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {combo.cards.map((card, index) => (
              <Badge
                key={`${card.name}-${index}`}
                variant="outline"
                className="max-w-full whitespace-normal break-words border-white/10 bg-white/[0.035] text-[11px] font-normal text-foreground/75 [overflow-wrap:anywhere]"
              >
                {card.quantity > 1 && `${card.quantity}× `}
                {card.name}
                {card.mustBeCommander && " · Commander"}
              </Badge>
            ))}
          </div>
        </div>
        <div
          className="flex shrink-0 items-center gap-1"
          aria-label={`Combo color identity: ${
            identityColors.map((color) => COLOR_NAMES[color] ?? color).join(", ") ||
            "Colorless"
          }`}
        >
          {identityColors.length ? (
            identityColors.map((color) => (
              <span
                key={color}
                aria-hidden="true"
                title={COLOR_NAMES[color] ?? color}
                className="h-2.5 w-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: manaColor(color) }}
              />
            ))
          ) : (
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              C
            </span>
          )}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {combo.outcomes.map((outcome, index) => (
          <Badge
            key={`${outcome.name}-${index}`}
            className="max-w-full whitespace-normal break-words border border-emerald-200/10 bg-emerald-200/[0.07] text-[10px] font-medium text-emerald-100/80 hover:bg-emerald-200/[0.07] [overflow-wrap:anywhere]"
          >
            {outcome.quantity > 1 && `${outcome.quantity}× `}
            {outcome.name}
          </Badge>
        ))}
      </div>

      {combo.setupRequirements.length > 0 && (
        <div className="mb-3 rounded-lg bg-white/[0.035] px-3 py-2.5">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-100/65">
            Setup
          </p>
          <ul className="space-y-1 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {combo.setupRequirements.map((requirement, index) => (
              <li key={`${requirement}-${index}`} className="break-words">{requirement}</li>
            ))}
          </ul>
        </div>
      )}

      <details className="group border-t border-white/[0.06] pt-3">
        <summary className="cursor-pointer text-xs font-medium text-amber-100/75 marker:text-amber-100/50 hover:text-amber-100">
          View combo steps
        </summary>
        <p className="mt-2 max-w-full whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {combo.steps || "No step-by-step description is available for this entry."}
        </p>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground/75">
        {combo.variantCount > 1 && <span>{combo.variantCount} variants</span>}
        {combo.popularity !== null && (
          <span>{combo.popularity.toLocaleString()} EDHREC decks</span>
        )}
        <span>Spellbook ID: {combo.id}</span>
      </div>

      {onAddCards && (
        <div className="mt-3 border-t border-white/[0.06] pt-3">
          {missingPieces.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 border-amber-200/20 text-xs hover:bg-amber-200/10"
              onClick={() => onAddCards(missingPieces)}
            >
              <Plus aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
              Add {missingPieces.length === combo.cards.length ? "combo" : missingPieces.length + " missing piece" + (missingPieces.length === 1 ? "" : "s")} to deck
            </Button>
          ) : (
            <span className="text-xs text-emerald-200/80">All pieces are in your deck.</span>
          )}
        </div>
      )}
    </Card>
  );
}

function manaColor(color: string): string {
  const colors: Record<string, string> = {
    W: "#e8dfc8",
    U: "#7199bb",
    B: "#665c69",
    R: "#be6e59",
    G: "#73936d",
  };
  return colors[color] ?? "#aaa99c";
}

function escapeSearchPhrase(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

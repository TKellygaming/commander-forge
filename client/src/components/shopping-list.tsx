import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { ShoppingBag, Download, Copy, Check, ExternalLink, Cloud, HardDrive, Loader2, Crown } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  type ShoppingItem,
  copyText,
  downloadTextFile,
  formatUsd,
  safeFilename,
  sumPrice,
  tcgplayerMassEntryUrl,
  toDecklistLines,
} from "@/lib/deck-utils";

interface ShoppingListProps {
  deckName: string;
  items: ShoppingItem[];
  checked: Record<string, boolean>;
  onToggle: (name: string) => void;
  saveStatus: "account" | "saving" | "local";
}

export function ShoppingList({ deckName, items, checked, onToggle, saveStatus }: ShoppingListProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const acquiredCount = items.reduce((sum, item) => sum + (checked[item.name] ? item.quantity : 0), 0);
  const progressPercent = totalCount === 0 ? 0 : Math.round((acquiredCount / totalCount) * 100);
  const missing = items.filter((item) => !checked[item.name]);
  const totalCost = sumPrice(items);
  const remainingCost = sumPrice(missing);
  const unpriced = missing.filter((item) => item.priceUsd === null).length;

  const handleCopy = async () => {
    const ok = await copyText(toDecklistLines(missing).join("\n"));
    if (!ok) {
      toast({ title: "Couldn't copy", description: "Your browser blocked clipboard access. Use Export instead.", variant: "destructive" });
      return;
    }
    setCopied(true);
    toast({ title: "Missing cards copied", description: missing.length + " unchecked cards are on your clipboard." });
    setTimeout(() => setCopied(false), 2000);
  };

  const exportList = (onlyMissing: boolean) => {
    const list = onlyMissing ? missing : items;
    const commander = list.filter((item) => item.isCommander);
    const rest = list.filter((item) => !item.isCommander);
    const text = [
      "// " + deckName + (onlyMissing ? " — missing cards" : ""),
      ...(commander.length ? ["// Commander", ...toDecklistLines(commander), ""] : []),
      ...(rest.length ? [onlyMissing ? "// Still needed" : "// Deck", ...toDecklistLines(rest)] : []),
      "",
    ].join("\n");
    downloadTextFile(safeFilename(deckName) + (onlyMissing ? "-missing" : "") + ".txt", text);
  };

  const buyMissing = () => {
    if (missing.length === 0) {
      toast({ title: "Nothing to buy", description: "Every card on the list is checked off." });
      return;
    }
    window.open(tcgplayerMassEntryUrl(missing), "_blank", "noopener,noreferrer");
  };

  return (
    <div className="mb-12 mt-16 w-full">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-primary" />
          <div>
            <h3 className="font-display text-xl font-semibold">Shopping Checklist</h3>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              Check off cards you own.
              {saveStatus === "account" && (<><Cloud className="h-3.5 w-3.5" /> Saved to your account</>)}
              {saveStatus === "saving" && (<><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>)}
              {saveStatus === "local" && (<><HardDrive className="h-3.5 w-3.5" /> Saved on this device</>)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleCopy} disabled={missing.length === 0}>
            {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
            {copied ? "Copied" : "Copy Missing"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportList(false)} disabled={items.length === 0} data-testid="button-export-deck">
            <Download className="mr-2 h-4 w-4" /> Export .txt
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportList(true)} disabled={missing.length === 0} data-testid="button-export-missing">
            <Download className="mr-2 h-4 w-4" /> Missing .txt
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="border-white/5 bg-card/40 p-4">
            <div className="mb-2 flex justify-between text-sm">
              <span className="text-muted-foreground">Collection Progress</span>
              <span className="font-medium text-primary" data-testid="text-progress">
                {acquiredCount} / {totalCount} cards · {progressPercent}%
              </span>
            </div>
            <Progress value={progressPercent} className="h-2 bg-white/5" aria-label={"Collection " + progressPercent + "% complete"} />
          </Card>

          <Card className="overflow-hidden border-white/5 bg-card/40">
            <div className="flex justify-between border-b border-white/5 bg-white/5 p-4 text-sm font-medium text-muted-foreground">
              <span>Card Name</span>
              <div className="flex gap-6 pr-4 sm:gap-10">
                <span className="hidden sm:inline">Set</span>
                <span>Price</span>
                <span>Buy</span>
              </div>
            </div>
            <ScrollArea className="h-[400px]">
              {items.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">Add cards to your deck to build the checklist.</p>
              ) : (
                <div className="divide-y divide-white/5">
                  {items.map((item, idx) => {
                    const isChecked = !!checked[item.name];
                    const id = "shopping-item-" + idx;
                    return (
                      <div
                        key={item.name}
                        className={"group flex items-center justify-between gap-2 p-3 transition-colors " + (isChecked ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-white/5")}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Checkbox
                            id={id}
                            checked={isChecked}
                            onCheckedChange={() => onToggle(item.name)}
                            className="border-white/20 data-[state=checked]:border-primary data-[state=checked]:bg-primary"
                          />
                          <label
                            htmlFor={id}
                            className={"cursor-pointer truncate text-sm font-medium transition-all " + (isChecked ? "text-muted-foreground line-through" : "text-foreground")}
                          >
                            {item.quantity > 1 && item.quantity + "× "}
                            {item.name}
                            {item.isCommander && <Crown aria-label="Commander" className="ml-1.5 inline h-3.5 w-3.5 text-amber-300" />}
                          </label>
                        </div>
                        <div className={"flex shrink-0 items-center gap-4 pr-2 text-sm transition-opacity sm:gap-8 " + (isChecked ? "opacity-50" : "")}>
                          <span className="hidden w-12 rounded bg-white/5 py-1 text-center font-mono text-xs uppercase text-muted-foreground sm:inline">
                            {item.set || "—"}
                          </span>
                          <span className="w-16 text-right font-mono text-foreground">
                            {item.priceUsd !== null ? formatUsd(item.priceUsd * item.quantity) : "—"}
                          </span>
                          <span className="flex w-14 justify-end gap-1">
                            {item.purchaseUris?.tcgplayer && (
                              <a href={item.purchaseUris.tcgplayer} target="_blank" rel="noopener noreferrer" title={"Buy " + item.name + " on TCGplayer"} className="rounded px-1 text-[10px] font-bold text-orange-400 hover:bg-white/10">TCG</a>
                            )}
                            {item.purchaseUris?.cardmarket && (
                              <a href={item.purchaseUris.cardmarket} target="_blank" rel="noopener noreferrer" title={"Buy " + item.name + " on Cardmarket"} className="rounded px-1 text-[10px] font-bold text-blue-300 hover:bg-white/10">CM</a>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-primary/20 bg-primary/5 p-6">
            <h4 className="mb-4 font-display text-lg font-semibold">Remaining Cost</h4>
            <div className="mb-2 flex items-end justify-between">
              <span className="text-muted-foreground">To Complete</span>
              <span className="font-mono text-2xl font-bold" data-testid="text-remaining-cost">{formatUsd(remainingCost)}</span>
            </div>
            <div className="mb-2 flex items-end justify-between text-xs text-muted-foreground">
              <span>Total Deck Value</span>
              <span>{formatUsd(totalCost)}</span>
            </div>
            {unpriced > 0 && (
              <p className="text-xs text-muted-foreground">{unpriced} card{unpriced === 1 ? " has" : "s have"} no current USD price.</p>
            )}
            <div className="my-4 h-px bg-primary/20" />
            <Button
              className="w-full bg-primary text-white shadow-lg shadow-primary/20 hover:bg-primary/90"
              onClick={buyMissing}
              disabled={missing.length === 0}
              data-testid="button-buy-missing"
            >
              Buy {missing.length} Missing Card{missing.length === 1 ? "" : "s"} <ExternalLink className="ml-2 h-4 w-4" />
            </Button>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Opens TCGplayer Mass Entry pre-filled with only your unchecked cards.
            </p>
          </Card>

          <Card className="border-white/5 bg-card/40 p-6">
            <h4 className="mb-2 font-semibold">Shopping Tips</h4>
            <ul className="list-disc space-y-2 pl-4 text-sm text-muted-foreground">
              <li>Prices are Scryfall's daily market prices (cheapest printing) and change often.</li>
              <li>Consider "Played" condition to save ~20%.</li>
              <li>Check your local game store for common staples first.</li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

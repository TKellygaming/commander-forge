import { ExternalLink, ShoppingCart, ClipboardCopy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import {
  type ShoppingItem,
  CARDMARKET_WANTS_URL,
  cardKingdomBuilderUrl,
  copyText,
  formatEur,
  formatUsd,
  sumPrice,
  sumPriceEur,
  tcgplayerMassEntryUrl,
  toDecklistLines,
} from "@/lib/deck-utils";

interface MarketplaceLinksProps {
  /** Cards that are not checked off yet. */
  missing: ShoppingItem[];
}

export function MarketplaceLinks({ missing }: MarketplaceLinksProps) {
  const { toast } = useToast();
  const count = missing.reduce((sum, item) => sum + item.quantity, 0);
  const usd = sumPrice(missing);
  const eur = sumPriceEur(missing);

  const openCardmarket = async () => {
    const ok = await copyText(toDecklistLines(missing).join("\n"));
    window.open(CARDMARKET_WANTS_URL, "_blank", "noopener,noreferrer");
    toast({
      title: ok ? "Decklist copied for Cardmarket" : "Couldn't copy automatically",
      description: ok
        ? "On Cardmarket, create a Wants list, choose \"Add Deck List\" and paste."
        : "Use \"Missing .txt\" in the checklist, then import it on Cardmarket's Wants page.",
    });
  };

  const stores = [
    {
      name: "TCGplayer",
      logo: "TCG",
      color: "text-orange-500",
      badge: "Mass Entry cart",
      price: formatUsd(usd),
      priceNote: "Scryfall's TCGplayer market price",
      action: (
        <a href={tcgplayerMassEntryUrl(missing)} target="_blank" rel="noopener noreferrer">
          Buy {count} missing <ExternalLink className="ml-1.5 h-3 w-3" />
        </a>
      ),
    },
    {
      name: "Card Kingdom",
      logo: "CK",
      color: "text-blue-500",
      badge: "Deck builder import",
      price: "See cart",
      priceNote: "Card Kingdom prices shown at checkout",
      action: (
        <a href={cardKingdomBuilderUrl(missing)} target="_blank" rel="noopener noreferrer">
          Buy {count} missing <ExternalLink className="ml-1.5 h-3 w-3" />
        </a>
      ),
    },
    {
      name: "Cardmarket",
      logo: "CM",
      color: "text-blue-400",
      badge: "Wants list (EU)",
      price: formatEur(eur),
      priceNote: "Scryfall's Cardmarket trend price",
      action: null,
    },
  ];

  return (
    <div className="mt-8 w-full">
      <div className="mb-6 flex items-center gap-2">
        <ShoppingCart className="h-5 w-5 text-primary" />
        <h3 className="font-display text-xl font-semibold">Where to Buy</h3>
        <span className="text-sm text-muted-foreground">· {count} card{count === 1 ? "" : "s"} still needed</span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {stores.map((store, idx) => (
          <motion.div key={store.name} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.1 }}>
            <Card className="flex h-full flex-col justify-between border-white/5 bg-card/40 p-4 transition-all duration-300 hover:border-primary/30 hover:bg-white/5">
              <div className="mb-4 flex items-center gap-3">
                <div className={"flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-background font-bold " + store.color}>
                  {store.logo}
                </div>
                <div>
                  <div className="font-semibold">{store.name}</div>
                  <div className="text-xs text-muted-foreground">{store.badge}</div>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <div>
                  <div className="mb-0.5 text-xs text-muted-foreground">{store.priceNote}</div>
                  <div className="font-mono text-2xl font-bold text-foreground">{store.price}</div>
                </div>
                {count === 0 ? (
                  <Button size="sm" variant="ghost" disabled className="h-8 text-xs">Nothing missing</Button>
                ) : store.action ? (
                  <Button asChild size="sm" variant="outline" className="h-8 border-white/10 text-xs hover:border-primary/50 hover:bg-primary/10 hover:text-primary">
                    {store.action}
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" className="h-8 border-white/10 text-xs hover:border-primary/50 hover:bg-primary/10 hover:text-primary" onClick={openCardmarket}>
                    <ClipboardCopy className="mr-1.5 h-3 w-3" /> Copy list & open
                  </Button>
                )}
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="mt-4 rounded-lg border border-primary/10 bg-primary/5 p-3 text-center text-xs text-muted-foreground">
        Only unchecked cards are sent to each store. Prices come from Scryfall and are estimates — the store's cart is final.
      </div>
    </div>
  );
}

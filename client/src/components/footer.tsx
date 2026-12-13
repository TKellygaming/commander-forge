import { Link } from "wouter";

export function Footer() {
  return (
    <footer className="border-t border-white/[0.07] bg-background/80">
      <div className="container mx-auto space-y-3 px-4 py-8 text-xs leading-relaxed text-muted-foreground sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="font-display font-semibold text-foreground">Commander Forge</span>
          <Link href="/privacy" className="hover:text-foreground hover:underline" data-testid="link-privacy">
            Privacy Policy
          </Link>
          <a href="https://scryfall.com" target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            Card data: Scryfall
          </a>
          <a href="https://commanderspellbook.com" target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            Combos: Commander Spellbook
          </a>
        </div>
        <p>
          Commander Forge is unofficial Fan Content permitted under the{" "}
          <a
            href="https://company.wizards.com/en/legal/fancontentpolicy"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            Fan Content Policy
          </a>
          . Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast.
          ©Wizards of the Coast LLC.
        </p>
        <p>
          Card images, prices and data are provided by{" "}
          <a href="https://scryfall.com" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
            Scryfall
          </a>
          . Commander Forge is not produced by or endorsed by Scryfall. Prices are estimates and may differ from the
          retailer's checkout price.
        </p>
      </div>
    </footer>
  );
}

import { Nav } from "@/components/nav";
import { Card } from "@/components/ui/card";

const LAST_UPDATED = "December 13, 2026";

export default function Privacy() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Nav />
      <main className="container mx-auto max-w-3xl px-4 py-24">
        <h1 className="mb-2 font-display text-4xl font-bold text-white">Privacy Policy</h1>
        <p className="mb-8 text-sm text-muted-foreground">Last updated {LAST_UPDATED}</p>
        <Card className="space-y-6 border-white/5 bg-card/40 p-6 text-sm leading-relaxed text-foreground/85">
          <section>
            <h2 className="mb-2 font-display text-xl font-semibold">What we collect</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Account details:</strong> your username and a salted, one-way hash of your password. We never
                store your password itself.
              </li>
              <li>
                <strong>Your decks:</strong> deck names, commanders, card lists, chosen bracket and which cards you've
                checked off.
              </li>
              <li>
                <strong>A session cookie</strong> that keeps you signed in. We don't use advertising or tracking cookies.
              </li>
              <li>
                <strong>Card Scanner:</strong> camera images and photos are read inside your browser and are never
                uploaded or stored. Only the card name that was read is sent to our server to look the card up on
                Scryfall. Your scanned-cards list stays in your browser's session storage.
              </li>
              <li>
                <strong>On your device:</strong> unsaved drafts are kept in your browser's local storage until you save
                or clear them.
              </li>
            </ul>
          </section>
          <section>
            <h2 className="mb-2 font-display text-xl font-semibold">How we use it</h2>
            <p>
              Only to run Commander Forge: signing you in, saving your decks and checklist progress. We don't sell or
              share your personal data.
            </p>
          </section>
          <section>
            <h2 className="mb-2 font-display text-xl font-semibold">Third-party services</h2>
            <p>
              Card searches and prices are looked up on{" "}
              <a className="underline" href="https://scryfall.com/docs/privacy" target="_blank" rel="noreferrer">Scryfall</a>{" "}
              and combo data on{" "}
              <a className="underline" href="https://commanderspellbook.com" target="_blank" rel="noreferrer">Commander Spellbook</a>
              ; these requests contain card names, not your account details. Card images load from Scryfall's servers.
              When you click a store button (TCGplayer, Card Kingdom, Cardmarket) you leave Commander Forge and that
              store's privacy policy applies.
            </p>
          </section>
          <section>
            <h2 className="mb-2 font-display text-xl font-semibold">Your choices</h2>
            <p>
              You can delete any deck at any time from My Decks. To delete your account and all of its data, contact the
              app's operator and we'll remove it.
            </p>
          </section>
          <section>
            <h2 className="mb-2 font-display text-xl font-semibold">Children</h2>
            <p>Commander Forge isn't directed at children under 13 and we don't knowingly collect their data.</p>
          </section>
        </Card>
      </main>
    </div>
  );
}

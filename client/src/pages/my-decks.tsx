import { Nav } from "@/components/nav";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Trash2, Plus, Loader2, FolderOpen, LogIn } from "lucide-react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import type { Deck } from "@shared/schema";
import { getBracket } from "@shared/brackets";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";

function completion(deck: Deck): number {
  const names = [deck.commanderName, ...deck.cards.map((card) => card.name)];
  const quantities = [1, ...deck.cards.map((card) => card.quantity ?? 1)];
  const total = quantities.reduce((sum, value) => sum + value, 0);
  const owned = names.reduce((sum, name, index) => sum + (deck.checkedCards?.[name] ? quantities[index] : 0), 0);
  return total ? Math.round((owned / total) * 100) : 0;
}

export default function MyDecks() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { user, isLoading: authLoading, openAuth } = useAuth();
  const [toDelete, setToDelete] = useState<Deck | null>(null);

  const { data: decks = [], isLoading, isError, error } = useQuery<Deck[]>({
    queryKey: ["/api/decks"],
    enabled: Boolean(user),
  });

  const deleteDeckMutation = useMutation({
    mutationFn: async (deckId: string) => {
      await apiRequest("DELETE", "/api/decks/" + deckId);
      return deckId;
    },
    onSuccess: (deckId) => {
      queryClient.invalidateQueries({ queryKey: ["/api/decks"], exact: true });
      queryClient.removeQueries({ queryKey: ["/api/decks", deckId] });
      toast({ title: "Deck deleted", description: "Your deck has been removed from your collection." });
    },
    onError: (err: Error) => {
      toast({ title: "Couldn't delete deck", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary/20">
      <Nav />

      <main className="container mx-auto px-4 py-24">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="mb-2 font-display text-4xl font-bold text-white">My Decks</h1>
            <p className="text-muted-foreground">Open a deck to keep building, check its bracket, or track your shopping.</p>
          </div>
          <Link href="/">
            <Button className="gap-2 bg-primary hover:bg-primary/90" data-testid="button-new-deck">
              <Plus className="h-4 w-4" /> New Deck
            </Button>
          </Link>
        </div>

        {authLoading || (user && isLoading) ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : !user ? (
          <Card className="mx-auto max-w-lg border-white/5 bg-card/40 p-8 text-center">
            <h2 className="mb-2 font-display text-2xl">Sign in to see your decks</h2>
            <p className="mb-6 text-sm text-muted-foreground">Decks are saved privately to your account.</p>
            <div className="flex justify-center gap-3">
              <Button onClick={() => openAuth("login")}><LogIn className="mr-2 h-4 w-4" /> Sign in</Button>
              <Button variant="outline" onClick={() => openAuth("register")}>Create account</Button>
            </div>
          </Card>
        ) : isError ? (
          <p role="alert" className="text-center text-red-300">{(error as Error).message}</p>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {decks.map((deck, idx) => {
              const percent = completion(deck);
              const cardTotal = deck.cards.reduce((sum, card) => sum + (card.quantity ?? 1), 0);
              return (
                <motion.div key={deck.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}>
                  <Card className="group overflow-hidden border-white/5 bg-card/40 transition-all duration-300 hover:border-primary/30 hover:bg-white/5" data-testid={"card-deck-" + deck.id}>
                    <button
                      type="button"
                      className="block h-32 w-full bg-cover bg-center text-left"
                      style={{ backgroundImage: deck.commanderImage ? "url(" + deck.commanderImage + ")" : undefined }}
                      onClick={() => setLocation("/deck/" + deck.id)}
                      aria-label={"Open " + deck.name}
                    >
                      <div className="relative h-full w-full">
                        <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
                        <div className="absolute right-4 top-4">
                          <span
                            className={
                              "rounded-full border px-3 py-1 text-xs font-bold " +
                              (deck.bracketLevel === 5
                                ? "border-red-500/30 bg-red-500/20 text-red-400"
                                : deck.bracketLevel >= 3
                                  ? "border-purple-500/30 bg-purple-500/20 text-purple-400"
                                  : "border-green-500/30 bg-green-500/20 text-green-400")
                            }
                            data-testid={"text-bracket-" + deck.id}
                          >
                            {deck.bracketLevel}: {getBracket(deck.bracketLevel).name}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="relative z-10 -mt-6 p-6">
                      <h3 className="mb-1 font-display text-xl font-bold transition-colors group-hover:text-primary" data-testid={"text-name-" + deck.id}>
                        {deck.name}
                      </h3>
                      <p className="mb-4 text-sm text-muted-foreground" data-testid={"text-commander-" + deck.id}>
                        {deck.commanderName} · {cardTotal}/99 cards
                      </p>

                      <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                        <span>Collected</span>
                        <span>{percent}%</span>
                      </div>
                      <Progress value={percent} className="h-1.5 bg-white/5" />

                      <div className="mt-5 flex items-center justify-between">
                        <div className="flex gap-1">
                          {deck.commanderColors.map((col) => (
                            <span
                              key={col}
                              className="h-3 w-3 rounded-full ring-1 ring-white/10"
                              style={{
                                backgroundColor:
                                  col === "W" ? "#f0f2c0" : col === "U" ? "#b3ceea" : col === "B" ? "#a69f9d" : col === "R" ? "#eb9f82" : "#c4d3ca",
                              }}
                            />
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" className="h-8 border-white/10" onClick={() => setLocation("/deck/" + deck.id)} data-testid={"button-open-" + deck.id}>
                            <FolderOpen className="mr-1.5 h-4 w-4" /> Open
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive" onClick={() => setToDelete(deck)} aria-label={"Delete " + deck.name} data-testid={"button-delete-" + deck.id}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      <div className="mt-4 border-t border-white/5 pt-4 text-xs text-muted-foreground">
                        Updated {formatDistanceToNow(new Date(deck.updatedAt), { addSuffix: true })}
                      </div>
                    </div>
                  </Card>
                </motion.div>
              );
            })}

            <Link href="/">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex h-full min-h-[300px] cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed border-white/10 text-muted-foreground transition-all hover:border-primary/50 hover:bg-primary/5 hover:text-primary"
                data-testid="button-create-new-deck"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/5">
                  <Plus className="h-8 w-8" />
                </div>
                <span className="font-medium">Create New Deck</span>
              </motion.div>
            </Link>
          </div>
        )}
      </main>

      <AlertDialog open={Boolean(toDelete)} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the deck and its shopping progress. It can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (toDelete) deleteDeckMutation.mutate(toDelete.id);
                setToDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

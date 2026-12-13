import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import { Footer } from "@/components/footer";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import MyDecks from "@/pages/my-decks";
import MetaStats from "@/pages/meta-stats";
import Privacy from "@/pages/privacy";
import Scanner from "@/pages/scanner";
import Life from "@/pages/life";

function Router() {
  return (
    <Switch>
      <Route path="/">{() => <Home key="draft" />}</Route>
      <Route path="/deck/:id">{(params) => <Home key={params.id} deckId={params.id} />}</Route>
      <Route path="/decks" component={MyDecks} />
      <Route path="/meta" component={MetaStats} />
      <Route path="/scanner" component={Scanner} />
      <Route path="/life" component={Life} />
      <Route path="/privacy" component={Privacy} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <Toaster />
          <div className="flex min-h-screen flex-col">
            <div className="flex-1">
              <Router />
            </div>
            <Footer />
          </div>
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;

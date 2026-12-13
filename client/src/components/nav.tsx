import { Link, useLocation } from "wouter";
import { useEffect, useState } from "react";
import { Menu, X, LogIn, LogOut, User } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export function Nav() {
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, isLoading, openAuth, logout } = useAuth();

  useEffect(() => {
    setMenuOpen(false);
  }, [location]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const links = [
    { href: "/", label: "Builder" },
    { href: "/decks", label: "My Decks" },
    { href: "/meta", label: "Bracket Check" },
    { href: "/scanner", label: "Card Scanner" },
    { href: "/life", label: "Life Counter" },
  ];

  const isActive = (href: string) =>
    href === "/" ? location === "/" || location.startsWith("/deck/") : location === href;

  const linkClass = (href: string) =>
    "rounded-md px-3 py-2 transition-colors " +
    (isActive(href) ? "text-secondary" : "text-muted-foreground hover:text-foreground");

  const account = isLoading ? null : user ? (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground" data-testid="text-username">
        <User aria-hidden="true" className="h-4 w-4" /> {user.username}
      </span>
      <Button variant="ghost" size="sm" onClick={() => void logout()} data-testid="button-logout">
        <LogOut aria-hidden="true" className="mr-1.5 h-4 w-4" /> Sign out
      </Button>
    </div>
  ) : (
    <Button variant="outline" size="sm" className="border-white/10" onClick={() => openAuth("login")} data-testid="button-login">
      <LogIn aria-hidden="true" className="mr-1.5 h-4 w-4" /> Sign in
    </Button>
  );

  return (
    <nav aria-label="Main navigation" className="fixed top-0 z-50 w-full border-b border-white/[0.08] bg-background/90 backdrop-blur-lg">
      <div className="container mx-auto flex h-14 items-center justify-between px-4 sm:px-6">
        <Link href="/" className="font-display text-lg font-bold tracking-tight text-foreground transition-opacity hover:opacity-80 sm:text-xl">
          Commander Forge
        </Link>

        <div className="hidden items-center gap-1 text-sm font-medium md:flex">
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={isActive(link.href) ? "page" : undefined} className={linkClass(link.href)}>
              {link.label}
            </Link>
          ))}
          <div className="ml-3 border-l border-white/10 pl-3">{account}</div>
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-foreground transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
        </button>
      </div>

      <div id="mobile-navigation" hidden={!menuOpen} className="border-t border-white/[0.07] bg-background/95 px-4 py-2 md:hidden">
        <div className="container mx-auto flex flex-col">
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={isActive(link.href) ? "page" : undefined} className={linkClass(link.href)}>
              {link.label}
            </Link>
          ))}
          <div className="border-t border-white/[0.07] px-3 py-3">{account}</div>
        </div>
      </div>
    </nav>
  );
}

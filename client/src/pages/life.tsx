import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  Dices,
  Heart,
  Maximize,
  Minimize,
  Minus,
  MoreVertical,
  Plus,
  RotateCcw,
  Skull,
  Sun,
} from "lucide-react";
import { Nav } from "@/components/nav";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  colorOf,
  deathReasons,
  DEATH_LABELS,
  highestCommanderDamage,
  isDead,
  loadGame,
  newGame,
  PLAYER_COLORS,
  PLAYER_COUNTS,
  saveGame,
  type LifeGame,
  type Player,
  type PlayerCount,
  type StartingLife,
} from "@/lib/life-game";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const LONG_PRESS_MS = 550;
const CHANGE_LINGER_MS = 1800;

function vibrate(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Not supported.
  }
}

/** A tap button that also fires onLongPress when held. */
function HoldButton({
  onTap,
  onLongPress,
  className,
  label,
  children,
  testId,
}: {
  onTap: () => void;
  onLongPress: () => void;
  className?: string;
  label: string;
  children: React.ReactNode;
  testId?: string;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = useRef(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const down = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    longFired.current = false;
    clear();
    timer.current = setTimeout(() => {
      longFired.current = true;
      vibrate(25);
      onLongPress();
    }, LONG_PRESS_MS);
  };

  const up = () => {
    clear();
    if (!longFired.current) onTap();
  };

  const cancel = () => {
    clear();
    longFired.current = true; // don't count an interrupted press as a tap
  };

  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      className={cn(
        "flex touch-none select-none items-center justify-center outline-none transition-colors active:bg-black/25 focus-visible:ring-2 focus-visible:ring-white/70",
        className,
      )}
      style={{ WebkitTouchCallout: "none", WebkitTapHighlightColor: "transparent" }}
      onPointerDown={down}
      onPointerUp={up}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onTap();
        }
      }}
    >
      {children}
    </button>
  );
}

type Rotation = 0 | 180;

/** Lays the panel's content out rotated, so it still fills the panel. */
function Rotated({ rotation, children }: { rotation: Rotation; children: React.ReactNode }) {
  return (
    <div className="absolute inset-0" style={{ transform: rotation ? "rotate(180deg)" : undefined }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Player panel
// ---------------------------------------------------------------------------

interface PanelProps {
  player: Player;
  rotation: Rotation;
  compact: boolean;
  change: number | undefined;
  isFirst: boolean;
  onLife: (delta: number) => void;
  onOpenDetails: () => void;
}

function PlayerPanel({ player, rotation, compact, change, isFirst, onLife, onOpenDetails }: PanelProps) {
  const color = colorOf(player.color);
  const dead = isDead(player);
  const reasons = deathReasons(player);
  const commander = highestCommanderDamage(player);
  const big = compact ? "text-[2.6rem] leading-none" : "text-[4.2rem] leading-none sm:text-[5rem]";

  return (
    <div
      className={cn("relative h-full w-full min-h-0 min-w-0 overflow-hidden rounded-xl border border-white/10", dead && "saturate-[0.35]")}
      style={{ backgroundColor: color.bg, color: color.text }}
      data-testid={"life-panel-" + player.id}
      data-rotation={rotation}
    >
      <Rotated rotation={rotation}>
        <div className={cn("flex h-full flex-col", rotation === 180 && "flex-col-reverse")}>
          {/* Name row */}
          <div className={cn("flex shrink-0 items-center gap-1 px-2", compact ? "h-7" : "h-9")}>
            <button
              type="button"
              onClick={onOpenDetails}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-white/10"
              aria-label={"Edit " + player.name}
              data-testid={"life-name-" + player.id}
            >
              {isFirst && <span title="Goes first" aria-label="Goes first">🎲</span>}
              <span className={cn("truncate font-display font-semibold tracking-wide", compact ? "text-xs" : "text-sm sm:text-base")}>
                {player.name}
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-1.5 text-[10px] font-medium sm:text-xs">
              {player.poison > 0 && (
                <span className="rounded-full bg-black/30 px-1.5 py-0.5" title="Poison counters" data-testid={"life-poison-" + player.id}>
                  ☠ {player.poison}
                </span>
              )}
              {commander > 0 && (
                <span className="rounded-full bg-black/30 px-1.5 py-0.5" title="Highest commander damage from one commander">
                  ⚔ {commander}
                </span>
              )}
              <button
                type="button"
                onClick={onOpenDetails}
                className="rounded p-1 hover:bg-white/15"
                aria-label={"More options for " + player.name}
                data-testid={"life-more-" + player.id}
              >
                <MoreVertical className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
              </button>
            </div>
          </div>

          {/* Life row: minus | total | plus */}
          <div className="relative flex min-h-0 flex-1">
            <HoldButton
              label={"Lose 1 life (" + player.name + "). Hold for more"}
              testId={"life-minus-" + player.id}
              className="h-full w-[32%] shrink-0 text-white/85 hover:bg-black/10"
              onTap={() => onLife(-1)}
              onLongPress={() => onLife(-5)}
            >
              <Minus className={compact ? "h-6 w-6" : "h-9 w-9"} strokeWidth={2.5} />
            </HoldButton>
            <button
              type="button"
              onClick={onOpenDetails}
              className="relative flex min-w-0 flex-1 items-center justify-center"
              aria-label={player.name + " has " + player.life + " life. Open details"}
            >
              <span className={cn("font-display font-bold tabular-nums drop-shadow", big)} data-testid={"life-total-" + player.id}>
                {player.life}
              </span>
              {change !== undefined && change !== 0 && (
                <span
                  className={cn(
                    "absolute left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-2 py-0.5 font-semibold tabular-nums",
                    compact ? "bottom-0.5 text-[11px]" : "bottom-2 text-sm",
                  )}
                  data-testid={"life-change-" + player.id}
                >
                  {change > 0 ? "+" + change : "−" + Math.abs(change)}
                </span>
              )}
            </button>
            <HoldButton
              label={"Gain 1 life (" + player.name + "). Hold for more"}
              testId={"life-plus-" + player.id}
              className="h-full w-[32%] shrink-0 text-white/85 hover:bg-black/10"
              onTap={() => onLife(1)}
              onLongPress={() => onLife(5)}
            >
              <Plus className={compact ? "h-6 w-6" : "h-9 w-9"} strokeWidth={2.5} />
            </HoldButton>
          </div>
        </div>

        {dead && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60">
            <Skull className={compact ? "h-6 w-6" : "h-9 w-9"} />
            <span className={cn("font-display font-bold uppercase tracking-widest", compact ? "text-sm" : "text-xl")}>Out</span>
            <span className="text-[10px] text-white/80 sm:text-xs">{reasons.map((reason) => DEATH_LABELS[reason]).join(" · ")}</span>
          </div>
        )}
      </Rotated>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

type Pending = { kind: "count"; value: PlayerCount } | { kind: "life"; value: StartingLife } | { kind: "reset" } | null;

export default function Life() {
  const [game, setGame] = useState<LifeGame>(() => loadGame() ?? newGame(4, 40));
  const [pending, setPending] = useState<Pending>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [changes, setChanges] = useState<Record<string, number>>({});
  const changeTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [firstPick, setFirstPick] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [awake, setAwake] = useState(false);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const wakeWanted = useRef(false);
  const boardRef = useRef<HTMLDivElement>(null);

  useEffect(() => saveGame(game), [game]);

  const updatePlayer = useCallback((id: string, update: (player: Player) => Player, countsAsProgress = true) => {
    setGame((current) => ({
      ...current,
      inProgress: current.inProgress || countsAsProgress,
      players: current.players.map((player) => (player.id === id ? update(player) : player)),
    }));
  }, []);

  const showChange = useCallback((id: string, delta: number) => {
    if (!delta) return;
    setChanges((current) => ({ ...current, [id]: (current[id] ?? 0) + delta }));
    clearTimeout(changeTimers.current[id]);
    changeTimers.current[id] = setTimeout(() => {
      setChanges((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }, CHANGE_LINGER_MS);
  }, []);

  const changeLife = useCallback(
    (id: string, delta: number) => {
      updatePlayer(id, (player) => ({ ...player, life: Math.max(-99, Math.min(999, player.life + delta)) }));
      showChange(id, delta);
    },
    [updatePlayer, showChange],
  );

  const changePoison = (id: string, delta: number) =>
    updatePlayer(id, (player) => ({ ...player, poison: Math.max(0, Math.min(99, player.poison + delta)) }));

  const changeCommanderDamage = (id: string, fromId: string, delta: number) => {
    updatePlayer(id, (player) => {
      const before = player.commanderDamage[fromId] ?? 0;
      const after = Math.max(0, Math.min(99, before + delta));
      // Commander damage also costs that much life (as in the official rules).
      return {
        ...player,
        commanderDamage: { ...player.commanderDamage, [fromId]: after },
        life: Math.max(-99, player.life - (after - before)),
      };
    });
  };

  // ---- player count / starting life / reset (confirm when a game is in progress)
  const apply = (action: NonNullable<Pending>) => {
    setChanges({});
    setFirstPick(null);
    if (action.kind === "count") setGame((current) => newGame(action.value, current.startingLife, current));
    else if (action.kind === "life") setGame((current) => newGame(current.playerCount, action.value, current));
    else setGame((current) => newGame(current.playerCount, current.startingLife, current));
  };
  const request = (action: NonNullable<Pending>) => {
    if (action.kind === "count" && action.value === game.playerCount) return;
    if (action.kind === "life" && action.value === game.startingLife) return;
    if (game.inProgress) setPending(action);
    else apply(action);
  };

  // ---- random first player
  const pickFirst = () => {
    const alive = game.players.filter((player) => !isDead(player));
    const pool = alive.length ? alive : game.players;
    let step = 0;
    const total = 12;
    const tick = () => {
      const pick = pool[Math.floor(Math.random() * pool.length)].id;
      setFirstPick(pick);
      step += 1;
      if (step < total) setTimeout(tick, 60 + step * 14);
      else {
        setGame((current) => ({ ...current, firstPlayerId: pick, inProgress: true }));
        vibrate(40);
      }
    };
    tick();
  };
  const highlightedFirst = firstPick ?? game.firstPlayerId;

  // ---- wake lock
  const acquireWakeLock = useCallback(async () => {
    if (!("wakeLock" in navigator)) return false;
    try {
      wakeLock.current = await navigator.wakeLock.request("screen");
      wakeLock.current.addEventListener("release", () => setAwake(false));
      setAwake(true);
      return true;
    } catch {
      setAwake(false);
      return false;
    }
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && wakeWanted.current) void acquireWakeLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLock.current?.release().catch(() => undefined);
    };
  }, [acquireWakeLock]);

  const toggleWake = async () => {
    if (wakeWanted.current) {
      wakeWanted.current = false;
      await wakeLock.current?.release().catch(() => undefined);
      setAwake(false);
    } else {
      wakeWanted.current = true;
      const ok = await acquireWakeLock();
      if (!ok) wakeWanted.current = false;
    }
  };

  // ---- fullscreen
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void (boardRef.current?.requestFullscreen?.() ?? Promise.resolve()).catch(() => undefined);
  };
  const canFullscreen = typeof document !== "undefined" && Boolean(document.fullscreenEnabled);

  // ---- layout
  const count = game.playerCount;
  const columns = count === 2 ? 1 : 2;
  const rows = Math.ceil(count / columns);
  const compact = count >= 6;
  // Seats in the top half of the table face the other way, so rotate them 180°.
  const rotationFor = (index: number): Rotation => (Math.floor(index / columns) < Math.floor(rows / 2) ? 180 : 0);
  const details = game.players.find((player) => player.id === detailsId) ?? null;

  const confirmText =
    pending?.kind === "count"
      ? "Switch to " + pending.value + " players? The current game will be reset."
      : pending?.kind === "life"
        ? "Start at " + pending.value + " life? The current game will be reset."
        : "Reset the game? Everyone goes back to " + game.startingLife + " life and poison and commander damage are cleared.";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground selection:bg-primary/20">
      <Nav />

      <main className="container mx-auto flex flex-1 flex-col px-2 pb-3 pt-[4.25rem] sm:px-4">
        {/* Controls */}
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="mr-auto flex items-center gap-2 font-display text-xl font-bold text-white sm:text-2xl">
            <Heart className="h-5 w-5 text-primary" /> Life Counter
          </h1>
          <div role="group" aria-label="Number of players" className="flex rounded-lg border border-white/10 bg-black/20 p-0.5">
            {PLAYER_COUNTS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => request({ kind: "count", value: option })}
                aria-pressed={count === option}
                data-testid={"life-count-" + option}
                className={cn(
                  "min-w-10 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors",
                  count === option ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option}
                <span className="sr-only"> players</span>
              </button>
            ))}
          </div>
          <div role="group" aria-label="Starting life" className="flex rounded-lg border border-white/10 bg-black/20 p-0.5">
            {([40, 20] as StartingLife[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => request({ kind: "life", value: option })}
                aria-pressed={game.startingLife === option}
                data-testid={"life-start-" + option}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors",
                  game.startingLife === option ? "bg-secondary/80 text-secondary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option} life
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="border-white/10" onClick={() => request({ kind: "reset" })} data-testid="life-reset">
              <RotateCcw className="mr-1.5 h-4 w-4" /> Reset
            </Button>
            <Button variant="outline" size="sm" className="border-white/10" onClick={pickFirst} data-testid="life-first-player">
              <Dices className="mr-1.5 h-4 w-4" /> First player
            </Button>
            {"wakeLock" in navigator && (
              <Button
                variant="outline"
                size="icon"
                className={cn("h-8 w-8 border-white/10", awake && "border-secondary/60 text-secondary")}
                onClick={() => void toggleWake()}
                aria-pressed={awake}
                aria-label={awake ? "Allow the screen to sleep" : "Keep the screen awake"}
                title={awake ? "Screen stays awake" : "Keep screen awake"}
                data-testid="life-wake"
              >
                <Sun className="h-4 w-4" />
              </Button>
            )}
            {canFullscreen && (
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 border-white/10"
                onClick={toggleFullscreen}
                aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                data-testid="life-fullscreen"
              >
                {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </Button>
            )}
          </div>
        </div>

        {/* Board */}
        <div
          ref={boardRef}
          className={cn("grid flex-1 gap-1.5 bg-background", fullscreen && "p-1.5")}
          style={{
            gridTemplateColumns: "repeat(" + columns + ", minmax(0, 1fr))",
            gridTemplateRows: "repeat(" + rows + ", minmax(0, 1fr))",
            minHeight: fullscreen ? "100dvh" : "calc(100dvh - 14rem)",
          }}
          data-testid="life-board"
        >
          {game.players.map((player, index) => (
            <div
              key={player.id}
              className={cn(
                "relative min-h-0 rounded-xl transition-shadow",
                highlightedFirst === player.id && "ring-4 ring-secondary shadow-[0_0_24px_rgba(255,200,80,0.6)]",
              )}
            >
              <PlayerPanel
                player={player}
                rotation={rotationFor(index)}
                compact={compact}
                change={changes[player.id]}
                isFirst={game.firstPlayerId === player.id}
                onLife={(delta) => changeLife(player.id, delta)}
                onOpenDetails={() => setDetailsId(player.id)}
              />
            </div>
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Tap − or + for 1 life, hold for 5. Tap a name or the life total for poison, commander damage and colors.
        </p>
      </main>

      {/* Confirm switching / reset */}
      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent className="border-white/10 bg-background/95">
          <AlertDialogHeader>
            <AlertDialogTitle>Game in progress</AlertDialogTitle>
            <AlertDialogDescription>{confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep playing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending) apply(pending);
                setPending(null);
              }}
              data-testid="life-confirm"
            >
              {pending?.kind === "reset" ? "Reset" : "Switch"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Player details */}
      <Dialog open={details !== null} onOpenChange={(open) => !open && setDetailsId(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto border-white/10 bg-background/95 sm:max-w-md">
          {details && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">{details.name}</DialogTitle>
                <DialogDescription>Name, color, poison and commander damage.</DialogDescription>
              </DialogHeader>

              <div className="space-y-2">
                <Label htmlFor="life-player-name">Player name</Label>
                <Input
                  id="life-player-name"
                  value={details.name}
                  maxLength={24}
                  onChange={(event) => updatePlayer(details.id, (player) => ({ ...player, name: event.target.value }))}
                  onBlur={(event) => {
                    if (!event.target.value.trim()) updatePlayer(details.id, (player) => ({ ...player, name: "Player " + (game.players.indexOf(details) + 1) }));
                  }}
                  data-testid="life-name-input"
                />
              </div>

              <div className="space-y-2">
                <Label>Color</Label>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Panel color">
                  {PLAYER_COLORS.map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      role="radio"
                      aria-checked={details.color === color.id}
                      aria-label={color.name}
                      onClick={() => updatePlayer(details.id, (player) => ({ ...player, color: color.id }), false)}
                      className={cn(
                        "h-9 w-9 rounded-full border-2 transition-transform",
                        details.color === color.id ? "scale-110 border-white" : "border-transparent hover:scale-105",
                      )}
                      style={{ backgroundColor: color.swatch }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                <span className="text-sm font-medium">Life</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant="outline" size="sm" className="h-9 border-white/10 px-2" onClick={() => changeLife(details.id, -5)}>−5</Button>
                  <Button variant="outline" size="icon" className="h-9 w-9 border-white/10" onClick={() => changeLife(details.id, -1)} aria-label="Lose 1 life"><Minus className="h-4 w-4" /></Button>
                  <span className="w-12 text-center font-display text-2xl font-bold tabular-nums" data-testid="life-details-total">{details.life}</span>
                  <Button variant="outline" size="icon" className="h-9 w-9 border-white/10" onClick={() => changeLife(details.id, 1)} aria-label="Gain 1 life"><Plus className="h-4 w-4" /></Button>
                  <Button variant="outline" size="sm" className="h-9 border-white/10 px-2" onClick={() => changeLife(details.id, 5)}>+5</Button>
                  <Button variant="outline" size="sm" className="h-9 border-white/10 px-2" onClick={() => changeLife(details.id, 10)}>+10</Button>
                  <Button variant="outline" size="sm" className="h-9 border-white/10 px-2" onClick={() => changeLife(details.id, -10)}>−10</Button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                <span className="text-sm font-medium">
                  ☠ Poison <span className="text-xs text-muted-foreground">(10 is lethal)</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="icon" className="h-9 w-9 border-white/10" onClick={() => changePoison(details.id, -1)} aria-label="Remove a poison counter" data-testid="life-poison-minus"><Minus className="h-4 w-4" /></Button>
                  <span className={cn("w-8 text-center font-mono text-xl tabular-nums", details.poison >= 10 && "text-red-300")} data-testid="life-poison-total">{details.poison}</span>
                  <Button variant="outline" size="icon" className="h-9 w-9 border-white/10" onClick={() => changePoison(details.id, 1)} aria-label="Add a poison counter" data-testid="life-poison-plus"><Plus className="h-4 w-4" /></Button>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-3">
                <p className="text-sm font-medium">
                  ⚔ Commander damage received <span className="text-xs text-muted-foreground">(21 from one commander is lethal; also lowers life)</span>
                </p>
                <ul className="divide-y divide-white/5">
                  {game.players
                    .filter((other) => other.id !== details.id)
                    .map((other) => {
                      const damage = details.commanderDamage[other.id] ?? 0;
                      return (
                        <li key={other.id} className="flex items-center justify-between gap-2 py-1.5">
                          <span className="flex min-w-0 items-center gap-2 text-sm">
                            <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: colorOf(other.color).swatch }} />
                            <span className="truncate">from {other.name}</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button variant="outline" size="icon" className="h-8 w-8 border-white/10" onClick={() => changeCommanderDamage(details.id, other.id, -1)} aria-label={"Less commander damage from " + other.name}><Minus className="h-3.5 w-3.5" /></Button>
                            <span className={cn("w-7 text-center font-mono tabular-nums", damage >= 21 && "text-red-300")} data-testid={"life-cmd-" + details.id + "-" + other.id}>{damage}</span>
                            <Button variant="outline" size="icon" className="h-8 w-8 border-white/10" onClick={() => changeCommanderDamage(details.id, other.id, 1)} aria-label={"More commander damage from " + other.name} data-testid={"life-cmd-plus-" + details.id + "-" + other.id}><Plus className="h-3.5 w-3.5" /></Button>
                          </div>
                        </li>
                      );
                    })}
                </ul>
              </div>

              <div className="flex items-center justify-between gap-2">
                {isDead(details) && (
                  <span className="text-sm text-red-300">Out: {deathReasons(details).map((reason) => DEATH_LABELS[reason]).join(", ")}</span>
                )}
                <Button
                  variant={details.conceded ? "outline" : "ghost"}
                  size="sm"
                  className="ml-auto"
                  onClick={() => updatePlayer(details.id, (player) => ({ ...player, conceded: !player.conceded }))}
                  data-testid="life-concede"
                >
                  <Skull className="mr-1.5 h-4 w-4" /> {details.conceded ? "Back in the game" : "Concede"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

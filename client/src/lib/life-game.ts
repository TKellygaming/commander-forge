/** Life Counter game state and rules (kept out of the page component so it's easy to test). */

export const PLAYER_COUNTS = [2, 4, 6, 8] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];
export type StartingLife = 20 | 40;

export const COMMANDER_DAMAGE_LETHAL = 21;
export const POISON_LETHAL = 10;

export interface Player {
  id: string;
  name: string;
  color: string;
  life: number;
  poison: number;
  /** Commander damage received, keyed by the id of the player whose commander dealt it. */
  commanderDamage: Record<string, number>;
  /** Manually conceded / marked out. */
  conceded: boolean;
}

export interface LifeGame {
  version: 1;
  playerCount: PlayerCount;
  startingLife: StartingLife;
  players: Player[];
  /** Player id chosen by the random first-player picker. */
  firstPlayerId: string | null;
  /** True once anyone has changed life, poison, damage, names… since the last reset. */
  inProgress: boolean;
}

export const PLAYER_COLORS: { id: string; name: string; bg: string; text: string; swatch: string }[] = [
  { id: "crimson", name: "Crimson", bg: "hsl(350 62% 32%)", text: "#fff", swatch: "hsl(350 62% 45%)" },
  { id: "ocean", name: "Ocean", bg: "hsl(212 70% 30%)", text: "#fff", swatch: "hsl(212 70% 48%)" },
  { id: "forest", name: "Forest", bg: "hsl(145 50% 24%)", text: "#fff", swatch: "hsl(145 50% 40%)" },
  { id: "violet", name: "Violet", bg: "hsl(272 48% 34%)", text: "#fff", swatch: "hsl(272 48% 52%)" },
  { id: "ember", name: "Ember", bg: "hsl(20 75% 36%)", text: "#fff", swatch: "hsl(20 75% 50%)" },
  { id: "teal", name: "Teal", bg: "hsl(182 60% 22%)", text: "#fff", swatch: "hsl(182 60% 40%)" },
  { id: "rose", name: "Rose", bg: "hsl(326 55% 34%)", text: "#fff", swatch: "hsl(326 55% 50%)" },
  { id: "gold", name: "Gold", bg: "hsl(42 70% 32%)", text: "#fff", swatch: "hsl(42 70% 48%)" },
];

export function colorOf(id: string) {
  return PLAYER_COLORS.find((color) => color.id === id) ?? PLAYER_COLORS[0];
}

function newPlayer(index: number, startingLife: number): Player {
  return {
    id: "p" + index,
    name: "Player " + (index + 1),
    color: PLAYER_COLORS[index % PLAYER_COLORS.length].id,
    life: startingLife,
    poison: 0,
    commanderDamage: {},
    conceded: false,
  };
}

export function newGame(playerCount: PlayerCount = 4, startingLife: StartingLife = 40, previous?: LifeGame): LifeGame {
  const players = Array.from({ length: playerCount }, (_, index) => {
    const player = newPlayer(index, startingLife);
    const old = previous?.players[index];
    // Keep custom names and colours between games with the same seats.
    if (old) {
      if (!/^Player \d+$/.test(old.name)) player.name = old.name;
      player.color = old.color;
    }
    return player;
  });
  return { version: 1, playerCount, startingLife, players, firstPlayerId: null, inProgress: false };
}

export type DeathReason = "life" | "poison" | "commander" | "conceded";

export function deathReasons(player: Player): DeathReason[] {
  const reasons: DeathReason[] = [];
  if (player.life <= 0) reasons.push("life");
  if (player.poison >= POISON_LETHAL) reasons.push("poison");
  if (Object.values(player.commanderDamage).some((damage) => damage >= COMMANDER_DAMAGE_LETHAL)) reasons.push("commander");
  if (player.conceded) reasons.push("conceded");
  return reasons;
}

export function isDead(player: Player): boolean {
  return deathReasons(player).length > 0;
}

export const DEATH_LABELS: Record<DeathReason, string> = {
  life: "0 life",
  poison: "10 poison",
  commander: "21 commander damage",
  conceded: "conceded",
};

export function highestCommanderDamage(player: Player): number {
  return Math.max(0, ...Object.values(player.commanderDamage));
}

const STORAGE_KEY = "commander-forge:life:v1";

export function loadGame(): LifeGame | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const game = JSON.parse(raw) as LifeGame;
    if (game?.version !== 1 || !Array.isArray(game.players)) return null;
    if (!(PLAYER_COUNTS as readonly number[]).includes(game.playerCount)) return null;
    if (game.players.length !== game.playerCount) return null;
    if (game.startingLife !== 20 && game.startingLife !== 40) return null;
    for (const player of game.players) {
      if (typeof player.life !== "number" || typeof player.id !== "string") return null;
      player.poison = player.poison ?? 0;
      player.commanderDamage = player.commanderDamage ?? {};
      player.conceded = Boolean(player.conceded);
    }
    return game;
  } catch {
    return null;
  }
}

export function saveGame(game: LifeGame) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
    // Storage full or disabled – the game still works for this visit.
  }
}

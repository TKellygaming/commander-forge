import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BRACKETS } from "@shared/brackets";

interface PowerBracketProps {
  level: number;
  setLevel: (l: number) => void;
}

const STYLES: Record<number, { color: string; border: string; glow: string }> = {
  1: {
    color: "from-green-500/20 to-green-500/5",
    border: "group-hover:border-green-500/50",
    glow: "group-hover:shadow-[0_0_20px_-5px_rgba(34,197,94,0.3)]",
  },
  2: {
    color: "from-blue-500/20 to-blue-500/5",
    border: "group-hover:border-blue-500/50",
    glow: "group-hover:shadow-[0_0_20px_-5px_rgba(59,130,246,0.3)]",
  },
  3: {
    color: "from-purple-500/20 to-purple-500/5",
    border: "group-hover:border-purple-500/50",
    glow: "group-hover:shadow-[0_0_20px_-5px_rgba(168,85,247,0.3)]",
  },
  4: {
    color: "from-orange-500/20 to-orange-500/5",
    border: "group-hover:border-orange-500/50",
    glow: "group-hover:shadow-[0_0_20px_-5px_rgba(249,115,22,0.3)]",
  },
  5: {
    color: "from-red-600/20 to-red-600/5",
    border: "group-hover:border-red-600/50",
    glow: "group-hover:shadow-[0_0_20px_-5px_rgba(220,38,38,0.3)]",
  },
};

export function PowerBracket({ level, setLevel }: PowerBracketProps) {
  return (
    <div className="mx-auto mb-10 w-full max-w-5xl px-4">
      <div className="mb-8 flex items-center justify-center gap-2">
        <h2 className="font-display text-2xl text-primary">Commander Brackets</h2>
        <Tooltip>
          <TooltipTrigger aria-label="About Commander Brackets">
            <Info className="h-5 w-5 text-muted-foreground transition-colors hover:text-primary" />
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            <p>
              Wizards of the Coast's official Commander Brackets (beta). Pick the bracket you're aiming for and
              Commander Forge checks your list against its guidelines.
            </p>
          </TooltipContent>
        </Tooltip>
      </div>

      <div role="radiogroup" aria-label="Target bracket" className="grid grid-cols-1 gap-4 md:grid-cols-5">
        {BRACKETS.map((bracket) => {
          const isActive = level === bracket.level;
          const style = STYLES[bracket.level];
          return (
            <motion.button
              type="button"
              role="radio"
              aria-checked={isActive}
              key={bracket.level}
              whileHover={{ y: -5 }}
              onClick={() => setLevel(bracket.level)}
              className={cn(
                "group relative cursor-pointer rounded-xl border border-white/5 p-4 text-left transition-all duration-300",
                "bg-card/40 bg-gradient-to-b backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                isActive ? "border-primary shadow-lg shadow-primary/10 ring-1 ring-primary/50" : "hover:bg-white/5",
                style.border,
                style.glow,
              )}
              data-testid={"button-bracket-" + bracket.level}
            >
              {isActive && <div className={cn("absolute inset-0 z-0 rounded-xl bg-gradient-to-b opacity-100", style.color)} />}

              <div className="relative z-10 flex h-full flex-col items-center text-center">
                <span
                  className={cn(
                    "mb-2 font-display text-4xl font-bold transition-colors",
                    isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
                  )}
                >
                  {bracket.level}
                </span>
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider">{bracket.name}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">{bracket.summary}</p>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

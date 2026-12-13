import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert } from "lucide-react";
import type { BracketReport as Report } from "@shared/brackets";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface BracketReportProps {
  report: Report;
  combosLoading?: boolean;
  combosError?: Error | null;
  hasCards: boolean;
}

export function BracketReport({ report, combosLoading, combosError, hasCards }: BracketReportProps) {
  const errors = report.issues.filter((issue) => issue.severity === "error");
  const max = report.bracket.maxGameChangers;

  return (
    <Card className="border-white/5 bg-card/40 p-5" aria-live="polite">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-lg font-semibold">
            Bracket check · {report.bracket.level}: {report.bracket.name}
          </h4>
          <p className="text-xs text-muted-foreground">
            Checked against the official WotC barometers using your actual cards.
          </p>
        </div>
        {hasCards &&
          (errors.length === 0 ? (
            <Badge className="border-green-500/30 bg-green-500/15 text-green-300 hover:bg-green-500/15">
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Fits Bracket {report.bracket.level}
            </Badge>
          ) : (
            <Badge className="border-red-500/30 bg-red-500/15 text-red-300 hover:bg-red-500/15">
              <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Exceeds Bracket {report.bracket.level} · fits {report.minimumBracket}+
            </Badge>
          ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
        <Metric label="Game Changers" value={report.gameChangers.length + (max === null ? "" : " / " + max)} bad={max !== null && report.gameChangers.length > max} />
        <Metric label="Mass land denial" value={String(report.massLandDenial.length)} bad={!report.bracket.massLandDenial && report.massLandDenial.length > 0} />
        <Metric label="Extra turns" value={String(report.extraTurns.length)} bad={report.bracket.extraTurns === "none" && report.extraTurns.length > 0} />
        <Metric
          label="2-card infinites"
          value={combosLoading ? "…" : combosError ? "?" : String(report.twoCardCombos.length)}
          bad={report.bracket.twoCardCombos === "none" && report.twoCardCombos.length > 0}
        />
        <Metric label="Tutors" value={String(report.tutors.length)} bad={false} />
      </div>

      {combosLoading && (
        <p className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Checking Commander Spellbook for combos in your list…
        </p>
      )}
      {combosError && (
        <p className="mb-2 text-xs text-amber-200">Combo check unavailable right now: {combosError.message}</p>
      )}

      {!hasCards ? (
        <p className="text-sm text-muted-foreground">Add cards to see how your deck measures up.</p>
      ) : report.issues.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-green-300">
          <CheckCircle2 className="h-4 w-4" /> Nothing in this list conflicts with Bracket {report.bracket.level}.
        </p>
      ) : (
        <ul className="space-y-2">
          {report.issues.map((issue, index) => (
            <li
              key={index}
              className={
                "rounded-lg border px-3 py-2 text-sm " +
                (issue.severity === "error"
                  ? "border-red-500/25 bg-red-950/25"
                  : issue.severity === "warning"
                    ? "border-amber-400/25 bg-amber-950/20"
                    : "border-white/10 bg-white/[0.03]")
              }
            >
              <div className="flex items-start gap-2">
                {issue.severity === "error" ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
                ) : issue.severity === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{issue.title}</p>
                  <p className="text-xs text-muted-foreground">{issue.detail}</p>
                  {issue.cards && issue.cards.length > 0 && (
                    <p className="mt-1 text-xs text-foreground/80">{issue.cards.join(" · ")}</p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-[11px] text-muted-foreground/80">
        Brackets are about intent too — use this as a guide for your pregame conversation. Game Changers come from the
        official list (via Scryfall); combos from Commander Spellbook.
      </p>
    </Card>
  );
}

function Metric({ label, value, bad }: { label: string; value: string; bad: boolean }) {
  return (
    <div className={"rounded-lg border px-2 py-2 " + (bad ? "border-red-500/30 bg-red-950/20" : "border-white/5 bg-white/[0.03]")}>
      <div className={"font-mono text-lg font-bold " + (bad ? "text-red-300" : "")}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
    </div>
  );
}

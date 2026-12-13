import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  ClipboardCopy,
  Download,
  ImageUp,
  Keyboard,
  Loader2,
  LogIn,
  Minus,
  Plus,
  ScanLine,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import type { Deck } from "@shared/schema";
import type { LookupCard } from "@shared/cards";
import { Nav } from "@/components/nav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { copyText, downloadTextFile, formatEur, formatUsd } from "@/lib/deck-utils";
import {
  containerToVideoRect,
  fitCard,
  guideRect,
  matchCard,
  scanCardFrames,
  SHIFTS,
  TITLE_BOX,
  type ScanOutcome,
} from "@/lib/card-scan";
import { loadOcrEngine, releaseOcrEngine } from "@/lib/ocr";
import {
  addCardsToDeck,
  addScanned,
  checkForDeck,
  entryKey,
  loadScanned,
  saveScanned,
  scannedDecklistText,
  scannedTotals,
  type ScannedEntry,
} from "@/lib/scan-session";

type CameraState =
  | { phase: "off" }
  | { phase: "starting" }
  | { phase: "live" }
  | { phase: "error"; message: string };

interface Candidate {
  card: LookupCard;
  alternates: LookupCard[];
  confidence: number;
  confident: boolean;
  /** What was read from the card (or typed). */
  text: string;
  source: "camera" | "upload" | "typed";
}

const DECK_KEY = "commander-forge:scanner-deck";
/** Below this similarity the read is junk – ask the user to retry instead of showing a random card. */
const MIN_SHOWN_CONFIDENCE = 0.55;

function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string })?.name ?? "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Camera access is blocked. Allow the camera for this site in your browser (tap the lock or camera icon next to the address), then press Start camera again. You can also upload a photo or type the card name below.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No camera was found on this device. Upload a photo of the card or type its name below.";
    case "NotReadableError":
    case "TrackStartError":
      return "The camera is busy – another app or tab may be using it. Close it and try again, or upload a photo instead.";
    case "SecurityError":
      return "The browser only allows the camera on secure (https) pages. Open the https:// address of Commander Forge, or upload a photo instead.";
    default:
      return "The camera couldn't start. Upload a photo of the card or type its name below.";
  }
}

export default function Scanner() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading, openAuth } = useAuth();

  // Camera
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camera, setCamera] = useState<CameraState>({ phase: "off" });
  const [guide, setGuide] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Scanning
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [autoScan, setAutoScan] = useState(false);
  const autoTick = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const typedSeq = useRef(0);

  // Session list + decks
  const [scanned, setScanned] = useState<ScannedEntry[]>(() => loadScanned());
  const [deckId, setDeckId] = useState<string>(() => {
    try {
      return localStorage.getItem(DECK_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [addingToDeck, setAddingToDeck] = useState(false);

  const { data: decks = [] } = useQuery<Deck[]>({ queryKey: ["/api/decks"], enabled: Boolean(user) });
  const deck = useMemo(() => decks.find((item) => item.id === deckId) ?? decks[0] ?? null, [decks, deckId]);

  useEffect(() => saveScanned(scanned), [scanned]);

  // -------------------------------------------------------------------------
  // Camera
  // -------------------------------------------------------------------------
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamera({ phase: "off" });
    setAutoScan(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera({
        phase: "error",
        message: window.isSecureContext
          ? "This browser can't use the camera from a web page. Upload a photo of the card or type its name below."
          : "The browser only allows the camera on secure (https) pages. Open the https:// address of Commander Forge, or upload a photo instead.",
      });
      return;
    }
    setCamera({ phase: "starting" });
    setNotice(null);
    // Warm up the OCR engine while the user lines up the card.
    void loadOcrEngine().catch(() => undefined);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      } catch (error) {
        if ((error as { name?: string }).name === "OverconstrainedError") {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw error;
        }
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      try {
        // Sharper text on phones that support continuous autofocus.
        await track?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] });
      } catch {
        // Not supported – fine.
      }
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      setCamera({ phase: "live" });
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCamera({ phase: "error", message: cameraErrorMessage(error) });
    }
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) stopCamera();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      void releaseOcrEngine();
    };
  }, [stopCamera]);

  // Keep the card guide sized to the camera view.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || camera.phase !== "live") return;
    const update = () => setGuide(guideRect(stage.clientWidth, stage.clientHeight));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [camera.phase]);

  // -------------------------------------------------------------------------
  // Scanning
  // -------------------------------------------------------------------------
  const showResult = useCallback((outcome: ScanOutcome, source: Candidate["source"]) => {
    if (!outcome.match) return;
    setCandidate({
      card: outcome.match,
      alternates: outcome.alternates,
      confidence: outcome.confidence,
      confident: outcome.confident,
      text: outcome.text,
      source,
    });
  }, []);

  const scanCamera = useCallback(
    async (mode: "manual" | "auto") => {
      const video = videoRef.current;
      const stage = stageRef.current;
      if (busyRef.current || !video || !stage || video.videoWidth === 0) return;
      busyRef.current = true;
      setBusy(true);
      if (mode === "manual") {
        setNotice(null);
        setCandidate(null);
      }
      setStatus("Reading the card name…");
      try {
        const frame = guideRect(stage.clientWidth, stage.clientHeight);
        const card = containerToVideoRect(
          frame,
          { width: stage.clientWidth, height: stage.clientHeight },
          { width: video.videoWidth, height: video.videoHeight },
        );
        // Auto-scan tries one vertical offset per tick so small hand movements get covered.
        const shifts = mode === "auto" ? [SHIFTS[autoTick.current++ % SHIFTS.length]] : SHIFTS;
        const outcome = await scanCardFrames(video, { width: video.videoWidth, height: video.videoHeight }, [card], {
          shifts,
          onStatus: setStatus,
        });
        if (outcome && (outcome.confident || (mode === "manual" && outcome.confidence >= MIN_SHOWN_CONFIDENCE))) {
          showResult(outcome, "camera");
          setAutoScan(false);
        } else if (mode === "manual") {
          setNotice(
            "Couldn't read that card. Fill the guide with the card, keep it flat and well lit (no glare on the title), then scan again – or type the name below.",
          );
        }
      } catch (error) {
        setNotice((error as Error).message || "Scanning failed. Please try again.");
        setAutoScan(false);
      } finally {
        busyRef.current = false;
        setBusy(false);
        setStatus("");
      }
    },
    [showResult],
  );

  // Auto-scan: one attempt every ~1.2 s while nothing is on screen.
  useEffect(() => {
    if (!autoScan || camera.phase !== "live" || candidate) return;
    const timer = setInterval(() => void scanCamera("auto"), 1200);
    return () => clearInterval(timer);
  }, [autoScan, camera.phase, candidate, scanCamera]);

  const onPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busyRef.current) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Please choose a photo (JPG, PNG or HEIC from your camera roll).");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    setCandidate(null);
    setStatus("Opening your photo…");
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      try {
        const outcome = await scanCardFrames(bitmap, bitmap, fitCard(bitmap.width, bitmap.height), {
          shifts: SHIFTS,
          onStatus: setStatus,
        });
        if (outcome && outcome.confidence >= MIN_SHOWN_CONFIDENCE) showResult(outcome, "upload");
        else {
          setNotice(
            "Couldn't read a card name in that photo. Use a straight-on, well-lit photo where the card fills the frame and the title is sharp – or type the name below.",
          );
        }
      } finally {
        bitmap.close();
      }
    } catch (error) {
      setNotice(
        (error as Error).message && !/decode|bitmap|source/i.test((error as Error).message)
          ? (error as Error).message
          : "That photo couldn't be opened. Try a JPG or PNG, or type the name below.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
      setStatus("");
    }
  };

  // Manual typing: debounce, then ask the server (always with alternates).
  const lookupTyped = useCallback(async (text: string) => {
    const seq = ++typedSeq.current;
    setStatus("Searching Scryfall…");
    try {
      const response = await matchCard(text, { alternates: true });
      if (seq !== typedSeq.current) return;
      if (response.match) {
        setNotice(null);
        setCandidate({
          card: response.match,
          alternates: response.alternates,
          confidence: response.confidence,
          confident: response.confident,
          text,
          source: "typed",
        });
      } else {
        setCandidate(null);
        setNotice("No card found for “" + text + "”. Check the spelling.");
      }
    } catch (error) {
      if (seq === typedSeq.current) setNotice((error as Error).message);
    } finally {
      if (seq === typedSeq.current) setStatus("");
    }
  }, []);

  useEffect(() => {
    const text = typed.trim();
    if (text.length < 3) return;
    const timer = setTimeout(() => void lookupTyped(text), 600);
    return () => clearTimeout(timer);
  }, [typed, lookupTyped]);

  const submitTyped = (event: FormEvent) => {
    event.preventDefault();
    const text = typed.trim();
    if (text.length >= 2) void lookupTyped(text);
  };

  /** "Not the right card?" – fetch alternates for what we read. */
  const loadAlternates = async () => {
    if (!candidate) return;
    setStatus("Finding similar cards…");
    try {
      const response = await matchCard(candidate.text, { alternates: true });
      setCandidate((current) => (current ? { ...current, alternates: response.alternates } : current));
      if (!response.alternates.length) setNotice("No other close matches. Try typing the name.");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setStatus("");
    }
  };

  const choose = (card: LookupCard) => {
    setCandidate((current) =>
      current
        ? {
            ...current,
            card,
            alternates: [current.card, ...current.alternates.filter((item) => item.name !== card.name)].slice(0, 5),
            confident: true,
          }
        : current,
    );
  };

  // -------------------------------------------------------------------------
  // Scanned list + deck actions
  // -------------------------------------------------------------------------
  const keepCard = (card: LookupCard) => {
    setScanned((current) => addScanned(current, card));
    setCandidate(null);
    setNotice(null);
    toast({ title: "Added to scanned list", description: card.name });
  };

  const sendToDeck = async (items: { card: LookupCard; quantity?: number }[], alsoKeep?: LookupCard) => {
    if (!deck) return;
    setAddingToDeck(true);
    try {
      const result = await addCardsToDeck(deck.id, items);
      if (result.deck) {
        queryClient.invalidateQueries({ queryKey: ["/api/decks"], exact: true });
        queryClient.setQueryData(["/api/decks", deck.id], result.deck);
      }
      if (alsoKeep && result.added.length) setScanned((current) => addScanned(current, alsoKeep));
      toast({
        title: result.added.length
          ? "Added " + (result.added.length === 1 ? result.added[0] : result.added.length + " cards") + " to " + deck.name
          : "Nothing added",
        description: result.skipped.length ? "Skipped: " + result.skipped.join(", ") : undefined,
        variant: result.added.length ? "default" : "destructive",
      });
      if (result.added.length && candidate && items.length === 1) setCandidate(null);
    } catch (error) {
      toast({ title: "Couldn't update the deck", description: (error as Error).message, variant: "destructive" });
    } finally {
      setAddingToDeck(false);
    }
  };

  const totals = scannedTotals(scanned);
  const deckCheck = deck && candidate ? checkForDeck(deck, candidate.card) : null;
  const alreadyScanned = candidate ? scanned.find((entry) => entry.key === entryKey(candidate.card)) : undefined;

  const exportText = () => {
    downloadTextFile("scanned-cards.txt", scannedDecklistText(scanned));
    toast({ title: "Exported scanned-cards.txt", description: "One card per line, ready to import anywhere." });
  };
  const copyList = async () => {
    const ok = await copyText(scannedDecklistText(scanned));
    toast(ok ? { title: "Copied to clipboard" } : { title: "Couldn't copy", description: "Use Export .txt instead.", variant: "destructive" });
  };

  const deckPicker = !user ? (
    <div className="rounded-lg border border-white/10 bg-black/20 p-3 text-sm">
      <p className="mb-2 text-muted-foreground">Sign in to add scanned cards to your decks. Your scanned list is kept while you do.</p>
      <Button size="sm" variant="outline" className="border-white/10" onClick={() => openAuth("login", "Sign in to add scanned cards to your decks.")} data-testid="button-scanner-login">
        <LogIn className="mr-1.5 h-4 w-4" /> Sign in
      </Button>
    </div>
  ) : decks.length === 0 ? (
    <p className="rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-muted-foreground">
      {authLoading ? "Loading your decks…" : "You don't have a deck yet. "}
      {!authLoading && <Link href="/" className="text-secondary underline underline-offset-2">Create one in the Builder</Link>}
    </p>
  ) : (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">Add to deck</Label>
      <Select
        value={deck?.id ?? ""}
        onValueChange={(value) => {
          setDeckId(value);
          try {
            localStorage.setItem(DECK_KEY, value);
          } catch {
            // ignore
          }
        }}
      >
        <SelectTrigger className="border-white/10 bg-black/20" aria-label="Deck to add scanned cards to" data-testid="select-scanner-deck">
          <SelectValue placeholder="Choose a deck" />
        </SelectTrigger>
        <SelectContent>
          {decks.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary/20">
      <Nav />

      <main className="container mx-auto px-4 py-24">
        <div className="mx-auto mb-8 max-w-3xl text-center">
          <h1 className="mb-3 font-display text-4xl font-bold text-white text-glow sm:text-5xl">Card Scanner</h1>
          <p className="text-lg text-muted-foreground">
            Point your camera at a Magic card. Commander Forge reads the name, finds the real card on Scryfall and shows its price.
            Everything is free and the reading happens on your device.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
          <div className="space-y-6">
            {/* ---------------- Camera ---------------- */}
            <Card className="overflow-hidden border-white/5 bg-card/40 p-4 sm:p-5">
              <div
                ref={stageRef}
                className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-xl border border-white/10 bg-black"
                style={{ height: "min(72vh, 620px)" }}
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={"absolute inset-0 h-full w-full object-cover " + (camera.phase === "live" ? "" : "invisible")}
                  data-testid="video-scanner"
                />
                {camera.phase === "live" && guide && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute rounded-[5%] border-2 border-dashed border-white/70"
                    style={{ left: guide.x, top: guide.y, width: guide.w, height: guide.h, boxShadow: "0 0 0 9999px rgba(0,0,0,0.5)" }}
                  >
                    <div
                      className="absolute rounded-md border-2 border-secondary bg-secondary/10 shadow-[0_0_14px_rgba(255,200,80,0.45)]"
                      style={{
                        left: TITLE_BOX.x * 100 + "%",
                        top: TITLE_BOX.y * 100 + "%",
                        width: TITLE_BOX.w * 100 + "%",
                        height: TITLE_BOX.h * 100 + "%",
                      }}
                    />
                    <span className="absolute left-1/2 top-[12%] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1 text-xs text-white">
                      Line up the card name in the highlighted box
                    </span>
                  </div>
                )}
                {camera.phase !== "live" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    {camera.phase === "starting" ? (
                      <>
                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                        <p className="text-sm text-muted-foreground">Starting the camera… allow access if your browser asks.</p>
                      </>
                    ) : camera.phase === "error" ? (
                      <>
                        <CameraOff className="h-9 w-9 text-red-300" />
                        <p role="alert" className="max-w-sm text-sm text-red-200" data-testid="text-camera-error">{camera.message}</p>
                        <Button onClick={() => void startCamera()} variant="outline" className="border-white/10">
                          Try the camera again
                        </Button>
                      </>
                    ) : (
                      <>
                        <ScanLine className="h-10 w-10 text-primary" />
                        <p className="max-w-xs text-sm text-muted-foreground">
                          Use your camera to scan cards one at a time. Your browser will ask for permission.
                        </p>
                        <Button onClick={() => void startCamera()} className="bg-primary hover:bg-primary/90" data-testid="button-start-camera">
                          <Camera className="mr-2 h-4 w-4" /> Start camera
                        </Button>
                      </>
                    )}
                  </div>
                )}
                {busy && camera.phase === "live" && (
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-black/70 px-3 py-2 text-xs text-white" role="status">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {status || "Working…"}
                  </div>
                )}
              </div>

              {camera.phase === "live" && (
                <div className="mx-auto mt-4 flex max-w-[560px] flex-wrap items-center gap-3">
                  <Button
                    onClick={() => void scanCamera("manual")}
                    disabled={busy}
                    className="min-w-[8rem] flex-1 bg-primary hover:bg-primary/90"
                    data-testid="button-scan"
                  >
                    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ScanLine className="mr-2 h-4 w-4" />}
                    {busy ? "Scanning…" : "Scan card"}
                  </Button>
                  <div className="flex items-center gap-2">
                    <Switch id="auto-scan" checked={autoScan} onCheckedChange={setAutoScan} data-testid="switch-auto-scan" />
                    <Label htmlFor="auto-scan" className="flex items-center gap-1 text-sm">
                      <Zap className="h-3.5 w-3.5 text-secondary" /> Auto-scan
                    </Label>
                  </div>
                  <Button variant="ghost" size="sm" onClick={stopCamera}>
                    <CameraOff className="mr-1.5 h-4 w-4" /> Stop camera
                  </Button>
                </div>
              )}

              {/* Fallbacks */}
              <div className="mx-auto mt-5 grid max-w-[560px] gap-4 border-t border-white/[0.07] pt-5 sm:grid-cols-2">
                <div>
                  <Label className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ImageUp className="h-3.5 w-3.5" /> No camera? Upload a photo
                  </Label>
                  <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(event) => void onPhoto(event)} data-testid="input-photo" id="scanner-photo" />
                  <Button variant="outline" className="w-full border-white/10" disabled={busy} onClick={() => fileRef.current?.click()}>
                    <ImageUp className="mr-2 h-4 w-4" /> Choose or take a photo
                  </Button>
                </div>
                <form onSubmit={submitTyped}>
                  <Label htmlFor="scanner-typed" className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Keyboard className="h-3.5 w-3.5" /> Or type the card name
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="scanner-typed"
                      value={typed}
                      onChange={(event) => setTyped(event.target.value)}
                      placeholder="e.g. Sol Ring"
                      maxLength={100}
                      autoComplete="off"
                      autoCapitalize="words"
                      className="border-white/10 bg-black/20"
                      data-testid="input-scanner-typed"
                    />
                    <Button type="submit" variant="outline" size="icon" className="shrink-0 border-white/10" aria-label="Find card" disabled={typed.trim().length < 2}>
                      <Search className="h-4 w-4" />
                    </Button>
                  </div>
                </form>
              </div>
              <p className="mx-auto mt-4 max-w-[560px] text-xs text-muted-foreground">
                Tips: good light, no glare on the title, card flat and filling the frame. Photos stay on your device – only the
                text that was read is sent to look the card up.
              </p>
            </Card>

            {/* ---------------- Result ---------------- */}
            {status && !busy && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-4 w-4 animate-spin" /> {status}
              </p>
            )}
            {notice && (
              <p role="alert" className="rounded-lg border border-amber-300/20 bg-amber-950/20 px-4 py-3 text-sm text-amber-100" data-testid="text-scan-notice">
                {notice}
              </p>
            )}
            {candidate && (
              <Card className="border-primary/30 bg-card/50 p-4 sm:p-5" data-testid="card-scan-result">
                <div className="flex flex-col gap-5 sm:flex-row">
                  {candidate.card.image ? (
                    <img
                      src={candidate.card.image}
                      alt={candidate.card.name}
                      className="mx-auto w-48 shrink-0 self-start rounded-[4.5%] shadow-lg sm:mx-0"
                    />
                  ) : (
                    <div className="mx-auto flex h-64 w-48 shrink-0 items-center justify-center rounded-lg bg-white/5 text-xs text-muted-foreground">No image</div>
                  )}
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-semibold" data-testid="text-match-name">{candidate.card.name}</h2>
                        {candidate.card.gameChanger && (
                          <Badge className="border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/10">Game Changer</Badge>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">{candidate.card.typeLine}</p>
                      {candidate.card.manaCost && <p className="text-xs text-muted-foreground">{candidate.card.manaCost}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2 text-sm">
                      <span className="rounded-md border border-white/10 bg-black/20 px-2.5 py-1 font-mono" data-testid="text-match-usd">
                        {candidate.card.priceUsd !== null ? formatUsd(candidate.card.priceUsd) : "USD —"}
                      </span>
                      <span className="rounded-md border border-white/10 bg-black/20 px-2.5 py-1 font-mono" data-testid="text-match-eur">
                        {candidate.card.priceEur !== null ? formatEur(candidate.card.priceEur) : "EUR —"}
                      </span>
                      {!candidate.card.legalInCommander && (
                        <Badge variant="destructive">Not Commander-legal</Badge>
                      )}
                    </div>
                    {candidate.source !== "typed" && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {candidate.confident ? (
                          <Check className="h-3.5 w-3.5 text-green-400" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                        )}
                        Read as “{candidate.text}” ·{" "}
                        {candidate.confident ? "good match" : "not sure – check the card or pick another below"}
                      </p>
                    )}

                    {deckPicker}
                    {deckCheck && (deckCheck.blockers.length > 0 || deckCheck.notes.length > 0) && (
                      <ul className="space-y-1 text-xs" data-testid="list-deck-warnings">
                        {deckCheck.blockers.map((text) => (
                          <li key={text} className="flex items-start gap-1.5 text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {text}
                          </li>
                        ))}
                        {deckCheck.notes.map((text) => (
                          <li key={text} className="text-muted-foreground">{text}</li>
                        ))}
                      </ul>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => keepCard(candidate.card)} className="bg-primary hover:bg-primary/90" data-testid="button-keep-card">
                        <Plus className="mr-1.5 h-4 w-4" /> {alreadyScanned ? "Scan another copy" : "Add to scanned list"}
                      </Button>
                      {user && deck && (
                        <Button
                          variant="outline"
                          className="border-white/10"
                          disabled={addingToDeck || (deckCheck?.blockers.length ?? 0) > 0}
                          onClick={() => void sendToDeck([{ card: candidate.card }], candidate.card)}
                          data-testid="button-add-to-deck"
                        >
                          {addingToDeck ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
                          Add to {deck.name.length > 22 ? deck.name.slice(0, 21) + "…" : deck.name}
                        </Button>
                      )}
                      <Button variant="ghost" onClick={() => setCandidate(null)}>Dismiss</Button>
                    </div>
                  </div>
                </div>

                <div className="mt-5 border-t border-white/[0.07] pt-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium">{candidate.alternates.length ? "Not the right card? Try these" : "Not the right card?"}</h3>
                    {candidate.alternates.length === 0 && candidate.source !== "typed" && (
                      <Button size="sm" variant="ghost" onClick={() => void loadAlternates()}>
                        Show similar cards
                      </Button>
                    )}
                  </div>
                  {candidate.alternates.length > 0 && (
                    <ul className="flex gap-3 overflow-x-auto pb-1" data-testid="list-alternates">
                      {candidate.alternates.map((alt) => (
                        <li key={alt.scryfallId ?? alt.name} className="w-28 shrink-0">
                          <button
                            type="button"
                            onClick={() => choose(alt)}
                            className="block w-full text-left transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            aria-label={"Use " + alt.name}
                          >
                            {alt.image ? (
                              <img src={alt.image} alt="" loading="lazy" className="w-full rounded-[4.5%]" />
                            ) : (
                              <div className="aspect-[5/7] w-full rounded bg-white/5" />
                            )}
                            <span className="mt-1 block truncate text-xs">{alt.name}</span>
                            <span className="block text-[11px] text-muted-foreground">{alt.priceUsd !== null ? formatUsd(alt.priceUsd) : "—"}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">Or type the exact name in the box above.</p>
                </div>
              </Card>
            )}
          </div>

          {/* ---------------- Scanned list ---------------- */}
          <aside>
            <Card className="border-white/5 bg-card/40 p-4 sm:p-5 lg:sticky lg:top-20" data-testid="card-scanned-list">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-semibold">Scanned cards</h2>
                {scanned.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setScanned([])} data-testid="button-clear-scanned">
                    <Trash2 className="mr-1.5 h-4 w-4" /> Clear
                  </Button>
                )}
              </div>

              {scanned.length === 0 ? (
                <p className="rounded-lg border border-dashed border-white/10 p-6 text-center text-sm text-muted-foreground">
                  Cards you scan appear here with a running total. This list lasts until you close the tab.
                </p>
              ) : (
                <>
                  <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                      <div className="text-xs text-muted-foreground">Cards</div>
                      <div className="font-mono text-lg" data-testid="text-scanned-count">{totals.cards}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                      <div className="text-xs text-muted-foreground">Total USD</div>
                      <div className="font-mono text-lg" data-testid="text-scanned-usd">{formatUsd(totals.usd)}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                      <div className="text-xs text-muted-foreground">Total EUR</div>
                      <div className="font-mono text-lg">{formatEur(totals.eur)}</div>
                    </div>
                  </div>
                  {totals.unpriced > 0 && (
                    <p className="mb-2 text-xs text-muted-foreground">{totals.unpriced} card{totals.unpriced === 1 ? "" : "s"} without a price are counted as $0.</p>
                  )}
                  <ul className="max-h-[420px] divide-y divide-white/5 overflow-y-auto pr-1" data-testid="list-scanned">
                    {scanned.map((entry) => {
                      const check = deck ? checkForDeck(deck, entry.card) : null;
                      return (
                        <li key={entry.key} className="flex items-center gap-2 py-2">
                          {entry.card.artCrop ? (
                            <img src={entry.card.artCrop} alt="" loading="lazy" className="h-9 w-12 shrink-0 rounded object-cover" />
                          ) : (
                            <div className="h-9 w-12 shrink-0 rounded bg-white/5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{entry.card.name}</div>
                            <div className="font-mono text-xs text-muted-foreground">
                              {entry.card.priceUsd !== null ? formatUsd(entry.card.priceUsd * entry.quantity) : "—"}
                              {entry.quantity > 1 && entry.card.priceUsd !== null && " (" + entry.quantity + " × " + formatUsd(entry.card.priceUsd) + ")"}
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={"One fewer " + entry.card.name}
                              onClick={() =>
                                setScanned((current) =>
                                  current.flatMap((item) =>
                                    item.key !== entry.key ? [item] : item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : [],
                                  ),
                                )
                              }
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="w-5 text-center font-mono text-sm">{entry.quantity}</span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={"One more " + entry.card.name}
                              onClick={() => setScanned((current) => addScanned(current, entry.card))}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          {user && deck && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 border-white/10 px-2"
                              disabled={addingToDeck || (check?.blockers.length ?? 0) > 0}
                              title={check?.blockers[0] ?? "Add to " + deck.name}
                              onClick={() => void sendToDeck([{ card: entry.card, quantity: entry.quantity }])}
                              aria-label={"Add " + entry.card.name + " to " + deck.name}
                            >
                              Deck
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button onClick={exportText} variant="outline" className="flex-1 border-white/10" data-testid="button-export-txt">
                      <Download className="mr-1.5 h-4 w-4" /> Export .txt
                    </Button>
                    <Button onClick={() => void copyList()} variant="outline" className="flex-1 border-white/10">
                      <ClipboardCopy className="mr-1.5 h-4 w-4" /> Copy
                    </Button>
                  </div>
                  {user && deck && (
                    <Button
                      className="mt-2 w-full bg-primary hover:bg-primary/90"
                      disabled={addingToDeck}
                      onClick={() => void sendToDeck(scanned.map((entry) => ({ card: entry.card, quantity: entry.quantity })))}
                      data-testid="button-add-all-to-deck"
                    >
                      {addingToDeck && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                      Add all to {deck.name.length > 24 ? deck.name.slice(0, 23) + "…" : deck.name}
                    </Button>
                  )}
                  {!user && <div className="mt-3">{deckPicker}</div>}
                </>
              )}
              {scanned.length === 0 && !candidate && user && <div className="mt-3">{deckPicker}</div>}
            </Card>
          </aside>
        </div>
      </main>
    </div>
  );
}

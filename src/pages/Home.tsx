import { Link } from "react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSeededPairCount } from "@/db/hooks";
import { formatStickerLabel } from "@/lib/cube/speffz";
import { useSettingsStore } from "@/stores/settings-store";
import { Check } from "lucide-react";

const FEATURES = [
  {
    to: "/memo",
    title: "Memo words",
    body: "Manage your Speffz letter pairs and drill them with flashcards.",
  },
  {
    to: "/algorithms",
    title: "Algorithms",
    body: "Reference and train Old Pochmann, M2, and 3-Style algs for any buffer.",
  },
  {
    to: "/algorithms/validator",
    title: "Algorithm validator",
    body: "Verify custom algorithms for any buffer, including bracket-less commutators.",
  },
  {
    to: "/cubie-trainer",
    title: "Cubie trainer",
    body: "Identify the Speffz letter of a marked sticker on one edge or corner, from any angle.",
  },
  {
    to: "/scramble-trainer",
    title: "Scramble trainer",
    body: "Trace a scramble, check edges, corners, flips, and twists separately, or reveal the full memo.",
  },
  {
    to: "/timer",
    title: "Timer",
    body: "WCA-style BLD timer with memo/exec splits and session stats.",
  },
  {
    to: "/stats",
    title: "Statistics",
    body: "Review solve summaries, recent trends, and session performance.",
  },
];

const QUICK_START_STEPS = [
  {
    title: "Set your method & buffers",
    description: "Open Settings and choose your primary method (Old Pochmann, M2, or 3-Style). Configure your corner and edge buffers — defaults are UBL (A) for corners and DF (U) for M2 edges, UB (A) for OP edges, UF (C) for 3-Style edges.",
  },
  {
    title: "Learn your memo words",
    description: "Go to Memo Words to review the 576 letter pairs. Each pair has a default word — customize any that don't stick. Use the flashcard trainer (LP → Word or Word → LP) with spaced repetition to lock them in.",
  },
  {
    title: "Drill your algorithms",
    description: "Open Algorithms to browse the reference. Switch methods, piece types, and buffers. Use the Algorithm Trainer with progressive hints (←/→ arrows) to practice execution. Mark 'I got it' or 'Needs work' to drive the SM-2 schedule. Use the Algorithm Validator to verify custom algorithms for any buffer.",
  },
  {
    title: "Practice full scrambles",
    description: "Use the Scramble Trainer: generate a 333bf scramble, trace the memo, and verify edges, corners, flips, and twists separately. The engine shows exactly which targets you missed and explains the cycles. Reveal the full memo to study it.",
  },
  {
    title: "Time your solves",
    description: "Open the Timer. Hold Space to arm the timer, release to start memo, press Space to split to execution, then press Space again to stop. Apply +2, DNF, and notes from a solve's details, and keep independent stats per session.",
  },
  {
    title: "Track progress",
    description: "Check Statistics for rolling averages (ao5, ao12), median, trends, and session history. All data stays local in IndexedDB — export/import JSON from Settings anytime.",
  },
];

export function HomePage() {
  const pairCount = useSeededPairCount();
  const method = useSettingsStore((state) => state.primaryMethod);
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">BlindCubing</h1>
        <p className="max-w-2xl text-muted-foreground">
          Local-first training for blindfolded 3x3. Practice memo words,
          cubie recognition, algorithms, scramble verification, and timed
          solves.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Letter pairs</CardTitle>
            <CardDescription>Seeded into IndexedDB</CardDescription>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {pairCount ?? "…"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Method</CardTitle>
            <CardDescription>Primary from settings</CardDescription>
          </CardHeader>
          <CardContent className="text-2xl font-semibold uppercase">
            {method}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Buffers</CardTitle>
            <CardDescription>Corners / edges</CardDescription>
          </CardHeader>
          <CardContent className="text-sm font-medium">
            {formatStickerLabel("corner", cornerBuffer)}
            <br />
            {formatStickerLabel("edge", edgeBuffer)}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <Link key={feature.to} to={feature.to} className="block">
            <Card className="h-full transition-colors hover:bg-accent/40">
              <CardHeader>
                <CardTitle>{feature.title}</CardTitle>
                <CardDescription>{feature.body}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>

      <section className="space-y-6">
        <h2 className="text-xl font-semibold">Quick-start guide</h2>
        <p className="text-sm text-muted-foreground">
          New to 3BLD or this app? Follow these steps to go from setup to timed solves.
        </p>
        <div className="space-y-4">
          {QUICK_START_STEPS.map((step, index) => (
            <Card key={step.title} className="border-l-4 border-primary">
              <CardContent className="flex gap-4 pt-4 pb-4">
                <div className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 text-primary font-mono text-sm">
                  {index + 1}
                </div>
                <div className="flex-1 space-y-1">
                  <h3 className="font-medium">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">{step.description}</p>
                </div>
                <Check className="flex-shrink-0 size-5 text-primary/60 mt-1" />
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Card className="border-dashed">
        <CardContent className="pt-6 pb-6 text-center space-y-2">
          <p className="text-sm text-muted-foreground">
            All data is stored locally in your browser (IndexedDB + localStorage). Works offline.
          </p>
          <p className="text-xs text-muted-foreground">
            Open Settings → Data to export a full backup or reset everything.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

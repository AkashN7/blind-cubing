import { useMemo } from "react";
import type {
  MemoPair,
  MemoReviewEvent,
  MemoTrainingMode,
} from "@/db/database";
import { summarizeMemoConfusion } from "@/lib/stats/memo-analytics";
import { ChartCard } from "../StatsUi";
import {
  CollectingDataNotice,
  LegacyCaptureNote,
} from "./memo-capture";
import { directionLabel, formatMemoPercent } from "./memo-shared";

export function MemoConfusionPanel({
  events,
  pairs,
  direction,
}: {
  events: MemoReviewEvent[];
  pairs: MemoPair[];
  direction: MemoTrainingMode;
}) {
  const summary = useMemo(
    () => summarizeMemoConfusion(events, pairs, direction, 8),
    [direction, events, pairs],
  );

  return (
    <ChartCard
      title="Typed answer confusion"
      description="Most frequent incorrect typed answers, comparing the expected answer with what was typed."
      sampleCount={summary.typedIncorrectCount}
    >
      <div className="space-y-3">
        {summary.typedCount === 0 ? (
          <CollectingDataNotice detail="No typed reviews in this range." />
        ) : summary.typedIncorrectCount === 0 ? (
          <CollectingDataNotice detail="No incorrect typed reviews in this range." />
        ) : summary.rows.length === 0 ? (
          <CollectingDataNotice detail="No captured expected/answer pairs yet." />
        ) : (
          <div className="max-h-72 overflow-auto rounded-lg border">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">
                Most confused typed memo answers
              </caption>
              <thead className="sticky top-0 border-b bg-muted/95 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Expected
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Typed answer
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Count
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Share
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Direction
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {summary.rows.map((row) => (
                  <tr
                    key={`${row.mode}|${row.expected}|${row.answer}`}
                    className="hover:bg-muted/30"
                  >
                    <td className="px-3 py-1.5 font-medium">{row.expected}</td>
                    <td className="px-3 py-1.5">{row.answer}</td>
                    <td className="px-3 py-1.5 tabular-nums">{row.count}</td>
                    <td className="px-3 py-1.5 tabular-nums">
                      {formatMemoPercent(row.share)}
                    </td>
                    <td className="px-3 py-1.5 text-muted-foreground">
                      {directionLabel(row.mode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {summary.typedIncorrectCount > 0 && (
          <p className="text-[11px] text-muted-foreground">
            Captured answers: {summary.capturedAnswerCount} of{" "}
            {summary.typedIncorrectCount} incorrect typed reviews
            {summary.missingAnswerCount > 0
              ? ` (${summary.missingAnswerCount} missing)`
              : ""}
            .
          </p>
        )}
        <LegacyCaptureNote show={summary.missingAnswerCount > 0} />
      </div>
    </ChartCard>
  );
}

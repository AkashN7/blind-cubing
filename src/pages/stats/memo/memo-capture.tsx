import type { ReactNode } from "react";
import { MIN_RETENTION_BUCKET_N } from "@/lib/stats/sample-size";
import { formatCount } from "@/lib/stats/format";

export function CollectingDataNotice({
  detail,
  className,
}: {
  detail?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={`rounded-md border border-dashed px-3 py-2 text-xs ${
        className ?? ""
      }`}
    >
      <p className="font-medium">Collecting data</p>
      {detail && <div className="mt-0.5 text-muted-foreground">{detail}</div>}
    </div>
  );
}

export function LegacyCaptureNote({
  show,
  className,
}: {
  show: boolean;
  className?: string;
}) {
  if (!show) return null;
  return (
    <p
      className={`text-[11px] text-amber-700 dark:text-amber-300 ${
        className ?? ""
      }`}
    >
      Not captured on older reviews
    </p>
  );
}

/**
 * Shared guard for review fields that older rows may not have captured.
 * Never renders a rate or duration when there is nothing captured.
 */
export function CaptureGuard({
  totalCount,
  capturedCount,
  required = MIN_RETENTION_BUCKET_N,
  emptyDetail = "No reviews in this range.",
  insufficientDetail,
  show = true,
}: {
  totalCount: number;
  capturedCount: number;
  required?: number;
  emptyDetail?: ReactNode;
  insufficientDetail?: ReactNode;
  show?: boolean;
}) {
  if (!show) return null;

  if (totalCount === 0) {
    return <CollectingDataNotice detail={emptyDetail} />;
  }

  const uncaptured = capturedCount < totalCount;
  const insufficient = capturedCount < required;

  if (!insufficient && !uncaptured) return null;

  return (
    <div
      role="status"
      className="space-y-1 rounded-md border border-dashed px-3 py-2 text-xs"
    >
      {insufficient && (
        <div>
          <p className="font-medium">Collecting data</p>
          <div className="mt-0.5 text-muted-foreground">
            {insufficientDetail ??
              (capturedCount === 0
                ? `No captured reviews yet (need ≥ ${formatCount(required)}).`
                : `Need ≥ ${formatCount(required)} captured reviews (n=${formatCount(capturedCount)}).`)}
          </div>
        </div>
      )}
      <LegacyCaptureNote show={uncaptured} />
    </div>
  );
}

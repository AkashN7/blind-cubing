import { useEffect, useState } from "react";
import {
  CUBE_NET_FACES,
  cubeNetForScramble,
  type CubeNetState,
} from "@/lib/cube/cube-net";
import type { CubeFace } from "@/lib/cube/speffz";
import { cn } from "@/lib/utils";

const FACE_SIZE = 84;
const FACE_GAP = 14;
const FACE_PITCH = FACE_SIZE + FACE_GAP;
const NET_TOP = 12;
const STICKER_SIZE = 26;
const STICKER_GAP = 2;
const FACE_PADDING = 1;
const NET_WIDTH = FACE_SIZE * 4 + FACE_GAP * 3;
const NET_HEIGHT = FACE_SIZE * 3 + FACE_GAP * 2 + NET_TOP;

const FACE_POSITIONS: Record<CubeFace, { x: number; y: number }> = {
  U: { x: FACE_PITCH, y: NET_TOP },
  L: { x: 0, y: NET_TOP + FACE_PITCH },
  F: { x: FACE_PITCH, y: NET_TOP + FACE_PITCH },
  R: { x: FACE_PITCH * 2, y: NET_TOP + FACE_PITCH },
  B: { x: FACE_PITCH * 3, y: NET_TOP + FACE_PITCH },
  D: { x: FACE_PITCH, y: NET_TOP + FACE_PITCH * 2 },
};

const STICKER_COLORS: Record<CubeFace, string> = {
  U: "#f8fafc",
  D: "#facc15",
  F: "#22c55e",
  B: "#3b82f6",
  R: "#dc2626",
  L: "#f97316",
};

interface NetResult {
  scramble: string;
  net: CubeNetState | null;
  failed: boolean;
}

interface ScrambleCubeNetProps {
  scramble: string;
  className?: string;
}

export function ScrambleCubeNet({
  scramble,
  className,
}: ScrambleCubeNetProps) {
  const [result, setResult] = useState<NetResult | null>(null);

  useEffect(() => {
    if (!scramble) return;

    let cancelled = false;

    void cubeNetForScramble(scramble)
      .then((net) => {
        if (!cancelled) {
          setResult({ scramble, net, failed: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ scramble, net: null, failed: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [scramble]);

  const current = result?.scramble === scramble ? result : null;
  const net = current?.net ?? null;
  const failed = current?.failed ?? false;
  const loading = Boolean(scramble) && current === null;

  return (
    <div
      className={cn("min-w-0", className)}
      data-scramble={scramble}
      aria-busy={loading || undefined}
    >
      {net ? (
        <svg
          viewBox={`0 0 ${NET_WIDTH} ${NET_HEIGHT}`}
          className="block h-auto w-full drop-shadow-sm"
          role="img"
          aria-label="Scrambled cube net"
        >
          <title>Scrambled cube net</title>
          <desc>
            Unfolded 3x3 cube showing the result of the current scramble.
          </desc>
          {CUBE_NET_FACES.map((face) => {
            const position = FACE_POSITIONS[face];
            return (
              <g key={face}>
                {net[face].map((facelet, index) => {
                  const row = Math.floor(index / 3);
                  const column = index % 3;
                  return (
                    <rect
                      key={`${face}-${index}`}
                      x={
                        position.x +
                        FACE_PADDING +
                        column * (STICKER_SIZE + STICKER_GAP)
                      }
                      y={
                        position.y +
                        FACE_PADDING +
                        row * (STICKER_SIZE + STICKER_GAP)
                      }
                      width={STICKER_SIZE}
                      height={STICKER_SIZE}
                      rx={3}
                      fill={STICKER_COLORS[facelet.color]}
                      stroke="rgba(15, 23, 42, 0.38)"
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                      data-sticker={facelet.pieceType ?? "center"}
                      data-face={face}
                      data-color={facelet.color}
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      ) : failed ? (
        <div className="flex aspect-[378/292] items-center justify-center rounded-md border border-dashed bg-muted/30 p-2 text-center text-[10px] text-muted-foreground">
          Cube net unavailable.
        </div>
      ) : (
        <div
          className="aspect-[378/292] animate-pulse rounded-md border bg-muted/30"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

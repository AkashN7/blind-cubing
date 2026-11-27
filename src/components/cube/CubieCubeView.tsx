import { RotateCcw } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "@/components/ui/button";
import {
  describeCubieRound,
  type CubieCamera,
  type CubieTrainerRound,
  type CubieTrainerSticker,
} from "@/lib/cube/cubie-trainer";
import { CUBE_FACE_COLORS } from "@/lib/cube/face-colors";
import type { CubeFace } from "@/lib/cube/speffz";
import { cn } from "@/lib/utils";

const CUBE_FACES: CubeFace[] = ["U", "D", "F", "B", "L", "R"];
const CUBE_HALF = "calc(var(--cube-size) / 2)";
const DRAG_SENSITIVITY = 0.45;
const KEYBOARD_STEP = 12;

const FACE_TRANSFORMS: Record<CubeFace, string> = {
  F: `translateZ(${CUBE_HALF})`,
  B: `rotateY(180deg) translateZ(${CUBE_HALF})`,
  R: `rotateY(90deg) translateZ(${CUBE_HALF})`,
  L: `rotateY(-90deg) translateZ(${CUBE_HALF})`,
  U: `rotateX(90deg) translateZ(${CUBE_HALF})`,
  D: `rotateX(-90deg) translateZ(${CUBE_HALF})`,
};

const VIEW_STYLE = {
  "--cube-size": "clamp(150px, 46vw, 210px)",
  height: "calc(var(--cube-size) * 1.75)",
  perspective: "900px",
} as CSSProperties;

function clampPitch(pitch: number): number {
  return Math.max(-89, Math.min(89, pitch));
}

function cellKey(face: CubeFace, cell: number): string {
  return `${face}:${cell}`;
}

interface CubieCubeViewProps {
  round: CubieTrainerRound;
  className?: string;
}

export function CubieCubeView({ round, className }: CubieCubeViewProps) {
  const [rotation, setRotation] = useState<CubieCamera>(round.camera);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    rotation: CubieCamera;
  } | null>(null);

  useLayoutEffect(() => {
    setRotation(round.camera);
  }, [round]);

  const stickerByCell = new Map<string, CubieTrainerSticker>();
  for (const sticker of round.stickers) {
    stickerByCell.set(cellKey(sticker.face, sticker.cell), sticker);
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;

    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      rotation,
    };
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;

    setRotation({
      yaw: drag.rotation.yaw + deltaX * DRAG_SENSITIVITY,
      pitch: clampPitch(
        drag.rotation.pitch - deltaY * DRAG_SENSITIVITY,
      ),
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    let next: CubieCamera | null = null;

    switch (event.key) {
      case "ArrowLeft":
        next = { ...rotation, yaw: rotation.yaw + KEYBOARD_STEP };
        break;
      case "ArrowRight":
        next = { ...rotation, yaw: rotation.yaw - KEYBOARD_STEP };
        break;
      case "ArrowUp":
        next = {
          ...rotation,
          pitch: clampPitch(rotation.pitch - KEYBOARD_STEP),
        };
        break;
      case "ArrowDown":
        next = {
          ...rotation,
          pitch: clampPitch(rotation.pitch + KEYBOARD_STEP),
        };
        break;
      default:
        return;
    }

    if (!next) return;
    event.preventDefault();
    setRotation(next);
  };

  const description = describeCubieRound(round);

  return (
    <div className={cn("relative mx-auto w-full max-w-[380px]", className)}>
      <div
        role="img"
        aria-label={`${description} Drag or use the arrow keys to rotate the cube.`}
        tabIndex={0}
        className={cn(
          "mx-auto flex w-full max-w-[380px] touch-none select-none items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
        style={VIEW_STYLE}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={handleKeyDown}
      >
        <div
          className="relative"
          style={{
            width: "var(--cube-size)",
            height: "var(--cube-size)",
            transformStyle: "preserve-3d",
            transform: `rotateX(${rotation.pitch}deg) rotateY(${rotation.yaw}deg)`,
          }}
        >
          {CUBE_FACES.map((face) => (
            <div
              key={face}
              className="absolute inset-0 rounded-md border border-white/10 bg-neutral-950 p-1 shadow-[inset_0_0_18px_rgba(255,255,255,0.04)]"
              style={{
                transform: FACE_TRANSFORMS[face],
                backfaceVisibility: "hidden",
              }}
              data-cube-face={face}
            >
              <div className="grid h-full w-full grid-cols-3 grid-rows-3 gap-1">
                {Array.from({ length: 9 }, (_, cell) => {
                  const sticker = stickerByCell.get(cellKey(face, cell));
                  return (
                    <div
                      key={cell}
                      className="relative rounded-[3px] bg-neutral-900 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.045)]"
                      style={
                        sticker
                          ? { backgroundColor: CUBE_FACE_COLORS[sticker.color] }
                          : undefined
                      }
                      data-cell={cell}
                      data-color={sticker?.color}
                      data-marked={sticker?.marked || undefined}
                    >
                      {sticker?.marked && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 m-auto size-3.5 rounded-full border-2 border-white bg-black/80 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="absolute right-1 bottom-0 gap-1.5 text-xs text-muted-foreground"
        onClick={() => setRotation(round.camera)}
      >
        <RotateCcw className="size-3.5" />
        Reset view
      </Button>
    </div>
  );
}

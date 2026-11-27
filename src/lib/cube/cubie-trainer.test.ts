import { describe, expect, it } from "vitest";
import {
  createCubieRound,
  createPlacedCubieRound,
  describeCubieRound,
  faceNormalZ,
  isCubieTrainingMode,
  isFaceVisible,
  type CubieTrainerRound,
} from "./cubie-trainer";
import { faceCellIndex } from "./face-layout";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function visibleStickers(round: CubieTrainerRound) {
  return round.stickers.filter((sticker) =>
    isFaceVisible(sticker.face, round.camera),
  );
}

describe("cubie trainer rounds", () => {
  it("only accepts the three training modes", () => {
    expect(isCubieTrainingMode("both")).toBe(true);
    expect(isCubieTrainingMode("edges")).toBe(true);
    expect(isCubieTrainingMode("corners")).toBe(true);
    expect(isCubieTrainingMode("all")).toBe(false);
    expect(isCubieTrainingMode(null)).toBe(false);
  });

  it("uses the physical sticker letters for the DB edge example", () => {
    const round = createPlacedCubieRound(
      "edge",
      6,
      6,
      0,
      seededRandom(1),
    );

    expect(round.piece).toBe("DB");
    expect(round.slotName).toBe("DB");
    expect(round.stickers.map((sticker) => sticker.answer).sort()).toEqual([
      "S",
      "W",
    ]);
  });

  it("uses the physical sticker letters for the UFL corner example", () => {
    const round = createPlacedCubieRound(
      "corner",
      3,
      3,
      0,
      seededRandom(1),
    );

    expect(round.piece).toBe("UFL");
    expect(round.stickers.map((sticker) => sticker.answer).sort()).toEqual([
      "D",
      "F",
      "I",
    ]);
  });

  it("keeps a piece's sticker letters independent of slot and twist", () => {
    for (let slot = 0; slot < 12; slot += 1) {
      for (let orientation = 0; orientation < 2; orientation += 1) {
        const round = createPlacedCubieRound(
          "edge",
          slot,
          6,
          orientation,
          seededRandom(slot * 10 + orientation),
        );

        expect(round.stickers.map((sticker) => sticker.answer).sort()).toEqual([
          "S",
          "W",
        ]);
        expect(round.answer).toBe(
          round.stickers.find((sticker) => sticker.marked)?.answer,
        );
      }
    }
  });

  it("maps sticker positions to the correct face-grid cells", () => {
    expect(faceCellIndex("corner", "D")).toBe(6);
    expect(faceCellIndex("corner", "F")).toBe(2);
    expect(faceCellIndex("corner", "I")).toBe(0);
    expect(faceCellIndex("edge", "W")).toBe(7);
    expect(faceCellIndex("edge", "S")).toBe(7);

    const round = createPlacedCubieRound(
      "corner",
      3,
      3,
      0,
      seededRandom(3),
    );
    for (const sticker of round.stickers) {
      expect(sticker.cell).toBe(
        faceCellIndex(round.pieceType, sticker.position),
      );
    }
  });

  it("shows both edge stickers and marks a visible sticker", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const round = createCubieRound({
        mode: "edges",
        rng: seededRandom(seed),
      });

      expect(round.pieceType).toBe("edge");
      expect(round.visibleFaces).toHaveLength(2);
      expect(visibleStickers(round)).toHaveLength(2);
      expect(visibleStickers(round).some((sticker) => sticker.marked)).toBe(
        true,
      );
      expect(round.stickers.find((sticker) => sticker.marked)?.face).toBe(
        round.markedFace,
      );
    }
  });

  it("mixes two- and three-sticker corner views without hiding the answer", () => {
    const visibleCounts = new Set<number>();

    for (let seed = 1; seed <= 60; seed += 1) {
      const round = createCubieRound({
        mode: "corners",
        rng: seededRandom(seed),
      });
      const visible = visibleStickers(round);

      expect(round.pieceType).toBe("corner");
      expect(visible.length).toBeGreaterThanOrEqual(2);
      expect(visible.length).toBeLessThanOrEqual(3);
      expect(round.visibleFaces).toHaveLength(visible.length);
      expect(visible.some((sticker) => sticker.marked)).toBe(true);
      visibleCounts.add(visible.length);

      if (visible.length === 2) {
        const hidden = round.stickers.find(
          (sticker) => !round.visibleFaces.includes(sticker.face),
        );
        expect(hidden).toBeDefined();
        expect(faceNormalZ(hidden!.face, round.camera)).toBeLessThan(0);
      }
    }

    expect(visibleCounts).toEqual(new Set([2, 3]));
  });

  it("draws both piece types in both mode", () => {
    const pieceTypes = new Set<string>();

    for (let seed = 1; seed <= 40; seed += 1) {
      pieceTypes.add(
        createCubieRound({ mode: "both", rng: seededRandom(seed) }).pieceType,
      );
    }

    expect(pieceTypes).toEqual(new Set(["edge", "corner"]));
  });

  it("is deterministic for a repeated random sequence", () => {
    const first = createCubieRound({
      mode: "both",
      rng: seededRandom(1234),
    });
    const second = createCubieRound({
      mode: "both",
      rng: seededRandom(1234),
    });

    expect(second).toEqual(first);
  });

  it("describes visible colors without revealing the letter", () => {
    const round = createPlacedCubieRound(
      "edge",
      6,
      6,
      0,
      seededRandom(7),
    );
    const description = describeCubieRound(round);

    expect(description).toMatch(/Edge showing/);
    expect(description).toMatch(/Marked sticker: (white|yellow|green|blue|red|orange)/);
    expect(description).not.toMatch(/\b(S|W)\b/);
  });
});

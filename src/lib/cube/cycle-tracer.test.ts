import { describe, expect, it } from "vitest";
import { buildParitySwapMap, traceLetterCycles } from "./cycle-tracer";
import type { OrbitData } from "./letter-state";
import { patternForAlg } from "./model";

function cornerData(pattern: Awaited<ReturnType<typeof patternForAlg>>) {
  return pattern.patternData.CORNERS as OrbitData;
}

function edgeData(pattern: Awaited<ReturnType<typeof patternForAlg>>) {
  return pattern.patternData.EDGES as OrbitData;
}

describe("traceLetterCycles", () => {
  it("returns no cycles for the solved pattern", async () => {
    const pattern = await patternForAlg("");

    const corners = traceLetterCycles("corner", cornerData(pattern), "C");
    const edges = traceLetterCycles("edge", edgeData(pattern), "C");

    expect(corners.cycles).toEqual([]);
    expect(corners.targets).toEqual([]);
    expect(corners.summary).toEqual([]);
    expect(edges.cycles).toEqual([]);
    expect(edges.targets).toEqual([]);
  });

  it("traces R U corners and ignores the twisted buffer", async () => {
    const pattern = await patternForAlg("R U");

    const trace = traceLetterCycles("corner", cornerData(pattern), "C");

    expect(trace.cycles).toEqual([
      {
        start: "B",
        targets: ["B", "A", "D", "K", "W", "Q"],
        isBufferCycle: false,
      },
    ]);
    expect(trace.targets).toEqual(["B", "A", "D", "K", "W", "Q"]);
    expect(trace.summary).toEqual([
      "B→A | A→D | D→K | K→W | W→Q",
    ]);
  });

  it("traces R U edges from the buffer and omits closure", async () => {
    const pattern = await patternForAlg("R U");

    const trace = traceLetterCycles("edge", edgeData(pattern), "C");

    expect(trace.cycles).toEqual([
      {
        start: "C",
        targets: ["J", "V", "T", "B", "A", "D"],
        isBufferCycle: true,
      },
    ]);
    expect(trace.targets).toEqual(["J", "V", "T", "B", "A", "D"]);
    expect(trace.summary).toEqual([
      "C→J | J→V | V→T | T→B | B→A | A→D | D→C",
    ]);
  });

  it("applies parity to U edges", async () => {
    const pattern = await patternForAlg("U");
    const paritySwap = buildParitySwapMap("C", "B");

    const trace = traceLetterCycles("edge", edgeData(pattern), "C", {
      paritySwap,
    });

    expect(trace.cycles).toEqual([
      { start: "C", targets: [], isBufferCycle: true },
      {
        start: "B",
        targets: ["B", "A", "D", "B"],
        isBufferCycle: false,
      },
    ]);
    expect(trace.targets).toEqual(["B", "A", "D", "B"]);
    expect(trace.summary).toEqual(["B→A | A→D | D→B"]);
  });

  it("omits a parity closure that lands on the buffer piece", async () => {
    const pattern = await patternForAlg("R");
    const paritySwap = buildParitySwapMap("C", "B");

    const trace = traceLetterCycles("edge", edgeData(pattern), "C", {
      paritySwap,
    });

    expect(trace.targets).toEqual(["B", "J", "V", "T"]);
    expect(trace.summary).toEqual(["B→J | J→V | V→T"]);
  });

  it("starts a new cycle when the buffer is twisted in place", () => {
    const data: OrbitData = {
      pieces: Array.from({ length: 8 }, (_, index) => index),
      orientation: [1, 0, 0, 0, 0, 0, 0, 0],
    };

    const trace = traceLetterCycles("corner", data, "C");

    expect(trace.cycles).toEqual([]);
    expect(trace.targets).toEqual([]);
  });

  it("starts a new cycle when the buffer is flipped in place", () => {
    const data: OrbitData = {
      pieces: Array.from({ length: 12 }, (_, index) => index),
      orientation: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };

    const trace = traceLetterCycles("edge", data, "C");

    expect(trace.cycles).toEqual([]);
    expect(trace.targets).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { traceLetterCycles } from "./cycle-tracer";
import { patternForAlg } from "./model";

describe("traceLetterCycles", () => {
  it("returns no cycles for the solved pattern", async () => {
    const pattern = await patternForAlg("");

    const corners = traceLetterCycles("corner", pattern.patternData.CORNERS, "A");
    const edges = traceLetterCycles("edge", pattern.patternData.EDGES, "A");

    expect(corners.cycles).toEqual([]);
    expect(corners.targets).toEqual([]);
    expect(corners.summary).toEqual([]);
    expect(edges.cycles).toEqual([]);
    expect(edges.targets).toEqual([]);
  });

  it("traces the R corner permutation from the buffer", async () => {
    const pattern = await patternForAlg("R");

    const trace = traceLetterCycles("corner", pattern.patternData.CORNERS, "A");

    expect(trace.cycles).toEqual([
      ["B", "J", "V", "T"],
      ["C", "K", "W", "Q"],
      ["M", "P", "O", "N"],
    ]);
    expect(trace.targets).toEqual([
      "B", "J", "V", "T",
      "C", "K", "W", "Q",
      "M", "P", "O", "N",
    ]);
    expect(trace.summary).toEqual([
      "B→J | J→V | V→T | T→B",
      "C→K | K→W | W→Q | Q→C",
      "M→P | P→O | O→N | N→M",
    ]);
  });

  it("traces the R edge permutation from the buffer", async () => {
    const pattern = await patternForAlg("R");

    const trace = traceLetterCycles("edge", pattern.patternData.EDGES, "A");

    expect(trace.cycles).toEqual([
      ["B", "J", "V", "T"],
      ["M", "P", "O", "N"],
    ]);
    expect(trace.targets).toEqual(["B", "J", "V", "T", "M", "P", "O", "N"]);
  });

  it("excludes the buffer from its own cycle targets", async () => {
    const pattern = await patternForAlg("U");

    const trace = traceLetterCycles("corner", pattern.patternData.CORNERS, "A");

    expect(trace.cycles).toEqual([
      ["A", "D", "C", "B"],
      ["E", "I", "M", "Q"],
      ["F", "J", "N", "R"],
    ]);
    expect(trace.targets).toEqual([
      "D", "C", "B",
      "E", "I", "M", "Q",
      "F", "J", "N", "R",
    ]);
  });

  it("breaks into the remaining cycles for a non-A buffer", async () => {
    const pattern = await patternForAlg("R");

    const trace = traceLetterCycles("corner", pattern.patternData.CORNERS, "C");

    expect(trace.cycles).toEqual([
      ["C", "K", "W", "Q"],
      ["B", "J", "V", "T"],
      ["M", "P", "O", "N"],
    ]);
    expect(trace.targets).toEqual([
      "K", "W", "Q",
      "B", "J", "V", "T",
      "M", "P", "O", "N",
    ]);
  });
});

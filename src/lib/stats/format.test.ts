import { describe, expect, it } from "vitest";
import {
  coefficientOfVariation,
  formatPercentagePointDelta,
  interquartileRange,
  percentagePointChange,
  percentile,
} from "./format";

describe("stats format helpers", () => {
  const values = [1, 2, 3, 4, 5];

  it("computes percentiles with linear interpolation", () => {
    expect(percentile(values, 0)).toBe(1);
    expect(percentile(values, 10)).toBeCloseTo(1.4);
    expect(percentile(values, 25)).toBe(2);
    expect(percentile(values, 50)).toBe(3);
    expect(percentile(values, 75)).toBe(4);
    expect(percentile(values, 90)).toBeCloseTo(4.6);
    expect(percentile(values, 95)).toBeCloseTo(4.8);
    expect(percentile(values, 99)).toBeCloseTo(4.96);
    expect(percentile(values, 100)).toBe(5);
  });

  it("sorts values, ignores non-finite entries, and guards invalid input", () => {
    expect(
      percentile([5, Number.NaN, 1, Number.POSITIVE_INFINITY, 3], 50),
    ).toBe(3);
    expect(percentile([], 50)).toBeNull();
    expect(percentile(values, -1)).toBeNull();
    expect(percentile(values, 101)).toBeNull();
    expect(percentile(values, Number.NaN)).toBeNull();
  });

  it("computes the interquartile range from p25 and p75", () => {
    expect(interquartileRange(values)).toBe(2);
    expect(interquartileRange([10])).toBe(0);
    expect(interquartileRange([])).toBeNull();
  });

  it("computes the coefficient of variation", () => {
    expect(coefficientOfVariation([10, 10, 10])).toBe(0);
    expect(coefficientOfVariation([10, 20])).toBeCloseTo(1 / 3);
    expect(coefficientOfVariation([0, 0])).toBeNull();
    expect(coefficientOfVariation([10])).toBeNull();
    expect(coefficientOfVariation([])).toBeNull();
    expect(
      coefficientOfVariation([10, 20, Number.POSITIVE_INFINITY]),
    ).toBeCloseTo(1 / 3);
  });

  it("computes percentage-point change", () => {
    expect(percentagePointChange(0.6, 0.54)).toBeCloseTo(6);
    expect(percentagePointChange(0.54, 0.6)).toBeCloseTo(-6);
    expect(percentagePointChange(0.5, 0.5)).toBe(0);
    expect(percentagePointChange(null, 0.5)).toBeNull();
    expect(percentagePointChange(0.5, null)).toBeNull();
    expect(percentagePointChange(Number.NaN, 0.5)).toBeNull();
  });

  it("formats signed percentage-point deltas", () => {
    expect(formatPercentagePointDelta(6.04)).toBe("+6.0 pp");
    expect(formatPercentagePointDelta(-3.24)).toBe("-3.2 pp");
    expect(formatPercentagePointDelta(0)).toBe("0.0 pp");
    expect(formatPercentagePointDelta(-0.04)).toBe("0.0 pp");
    expect(formatPercentagePointDelta(6.04, 2)).toBe("+6.04 pp");
    expect(formatPercentagePointDelta(null)).toBe("--");
    expect(formatPercentagePointDelta(Number.POSITIVE_INFINITY)).toBe("--");
  });
});

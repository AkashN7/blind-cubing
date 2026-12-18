import { describe, expect, it } from "vitest";
import {
  MIN_ALG_ATTEMPTS_DEFAULT,
  MIN_PAIR_ATTEMPTS_DEFAULT,
  MIN_P99_N,
  MIN_PERCENTILES_N,
  MIN_PROJECTION_N,
  MIN_RETENTION_BUCKET_N,
  MIN_TIME_OF_DAY_N,
  checkSampleSize,
} from "./sample-size";

describe("sample size policy", () => {
  it("exposes the central minimum-sample constants", () => {
    expect(MIN_PERCENTILES_N).toBe(20);
    expect(MIN_P99_N).toBe(100);
    expect(MIN_RETENTION_BUCKET_N).toBe(30);
    expect(MIN_TIME_OF_DAY_N).toBe(20);
    expect(MIN_PAIR_ATTEMPTS_DEFAULT).toBe(3);
    expect(MIN_ALG_ATTEMPTS_DEFAULT).toBe(3);
    expect(MIN_PROJECTION_N).toBe(15);
  });

  it("reports sufficient samples at the threshold", () => {
    const result = checkSampleSize(20, 20);

    expect(result).toEqual({
      sufficient: true,
      actual: 20,
      required: 20,
      message: expect.stringContaining("20"),
    });
  });

  it("reports insufficient samples below the threshold", () => {
    const result = checkSampleSize(19, 20);

    expect(result).toEqual({
      sufficient: false,
      actual: 19,
      required: 20,
      message: expect.stringContaining("20"),
    });
    expect(result.message).toContain("19");
  });

  it("treats larger sample sizes as sufficient", () => {
    expect(checkSampleSize(150, MIN_P99_N)).toMatchObject({
      sufficient: true,
      actual: 150,
      required: 100,
    });
  });
});

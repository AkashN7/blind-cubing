export const MIN_PERCENTILES_N = 20;
export const MIN_P99_N = 100;
export const MIN_RETENTION_BUCKET_N = 30;
export const MIN_TIME_OF_DAY_N = 20;
export const MIN_PAIR_ATTEMPTS_DEFAULT = 3;
export const MIN_ALG_ATTEMPTS_DEFAULT = 3;
export const MIN_PROJECTION_N = 15;

export interface SampleSizeCheck {
  sufficient: boolean;
  actual: number;
  required: number;
  message: string;
}

export function checkSampleSize(
  actual: number,
  required: number,
): SampleSizeCheck {
  const sufficient = actual >= required;
  return {
    sufficient,
    actual,
    required,
    message: sufficient
      ? `Sample size sufficient (${actual}/${required}).`
      : `Need at least ${required} samples (${actual} available).`,
  };
}

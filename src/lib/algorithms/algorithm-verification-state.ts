import type { Algorithm, AlgorithmVerificationStatus } from "@/db/database";

export type AlgorithmVerificationState =
  | AlgorithmVerificationStatus
  | "unsupported";

export function getAlgorithmVerificationState(
  algorithm: Pick<
    Algorithm,
    "method" | "algorithm" | "verificationStatus" | "verifiedAlgorithm"
  >,
): AlgorithmVerificationState {
  if (algorithm.method !== "3style") return "unsupported";
  if (
    algorithm.verificationStatus !== "valid" &&
    algorithm.verificationStatus !== "invalid"
  ) {
    return "unverified";
  }
  return algorithm.verifiedAlgorithm === algorithm.algorithm
    ? algorithm.verificationStatus
    : "unverified";
}

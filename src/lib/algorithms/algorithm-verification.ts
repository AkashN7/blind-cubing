import type { Algorithm } from "@/db/database";
import { parseSpeffzLetter } from "@/lib/cube/speffz";
import {
  verifyAlgorithm,
  type AlgorithmVerificationIssue,
  type AlgorithmVerificationResult,
} from "./algorithm-verifier";

export {
  getAlgorithmVerificationState,
  type AlgorithmVerificationState,
} from "./algorithm-verification-state";

type StoredAlgorithm = Pick<
  Algorithm,
  "algorithm" | "target" | "method" | "pieceType" | "buffer"
>;

export interface StoredAlgorithmVerification {
  result: AlgorithmVerificationResult;
  patch: {
    verificationStatus: "valid" | "invalid";
    verificationMessage: string;
    verifiedAlgorithm: string;
  };
}

function invalidResult(message: string): AlgorithmVerificationResult {
  const issue: AlgorithmVerificationIssue = {
    type: "invalid-target",
    message,
  };
  return { valid: false, issues: [issue], moveCount: 0 };
}

export async function verifyStoredAlgorithm(
  algorithm: StoredAlgorithm,
): Promise<StoredAlgorithmVerification> {
  const buffer = parseSpeffzLetter(algorithm.buffer);
  const result = buffer
    ? await verifyAlgorithm(
        algorithm.algorithm,
        algorithm.target,
        algorithm.method,
        algorithm.pieceType,
        buffer,
      )
    : invalidResult(
        `Buffer "${algorithm.buffer}" must be a Speffz letter A–X.`,
      );
  const verificationMessage = result.valid
    ? `Valid 3-cycle in ${result.moveCount} moves.`
    : result.issues.map((issue) => issue.message).join(" ") ||
      "Verification failed.";

  return {
    result,
    patch: {
      verificationStatus: result.valid ? "valid" : "invalid",
      verificationMessage,
      verifiedAlgorithm: algorithm.algorithm,
    },
  };
}

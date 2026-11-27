import type { Algorithm, MemoPair, MemoTrainingMode } from "@/db/database";
import { getAlgorithmVerificationState } from "@/lib/algorithms/algorithm-verification-state";
import {
  includesAnyTerm,
  matchesAnyCharacterAt,
  splitFilterTerms,
} from "@/lib/filters/term-matching";
import { resolveMemoProgress } from "@/lib/memo/memo-progress";

export interface MemoPairFilters {
  pair?: string;
  firstLetter?: string;
  secondLetter?: string;
  word?: string;
  notes?: string;
  status?: string;
}

export interface AlgorithmFilters {
  target?: string;
  targetFirstLetter?: string;
  targetSecondLetter?: string;
  buffer?: string;
  algorithm?: string;
  notes?: string;
  method?: string;
  pieceType?: string;
  status?: string;
  verification?: string;
}

export function filterMemoPairs(
  pairs: MemoPair[],
  filters: MemoPairFilters,
  mode: MemoTrainingMode = "pair-to-word",
): MemoPair[] {
  const pairTerms = splitFilterTerms(filters.pair);
  const firstLetterTerms = splitFilterTerms(filters.firstLetter);
  const secondLetterTerms = splitFilterTerms(filters.secondLetter);
  const wordTerms = splitFilterTerms(filters.word);
  const notesTerms = splitFilterTerms(filters.notes);
  const status = filters.status?.trim().toLowerCase() ?? "";

  return pairs.filter((item) =>
    includesAnyTerm(item.id, pairTerms)
    && matchesAnyCharacterAt(item.id, 0, firstLetterTerms)
    && matchesAnyCharacterAt(item.id, 1, secondLetterTerms)
    && includesAnyTerm(item.word, wordTerms)
    && includesAnyTerm(item.notes, notesTerms)
    && (!status || resolveMemoProgress(item, mode).status.toLowerCase() === status),
  );
}

export function filterAlgorithms(
  algorithms: Algorithm[],
  filters: AlgorithmFilters,
  subsetIds?: ReadonlySet<string>,
): Algorithm[] {
  const targetTerms = splitFilterTerms(filters.target);
  const targetFirstLetterTerms = splitFilterTerms(filters.targetFirstLetter);
  const targetSecondLetterTerms = splitFilterTerms(filters.targetSecondLetter);
  const bufferTerms = splitFilterTerms(filters.buffer);
  const algorithmTerms = splitFilterTerms(filters.algorithm);
  const notesTerms = splitFilterTerms(filters.notes);
  const method = filters.method?.trim().toLowerCase() ?? "";
  const pieceType = filters.pieceType?.trim().toLowerCase() ?? "";
  const status = filters.status?.trim().toLowerCase() ?? "";
  const verification = filters.verification?.trim().toLowerCase() ?? "";

  return algorithms.filter((algorithm: Algorithm & { method?: string; pieceType?: string; status?: string }) => {
    const algoMethod = (algorithm.method ?? "").toLowerCase();
    const algoPieceType = (algorithm.pieceType ?? "").toLowerCase();
    const algoStatus = (algorithm.status ?? "").toLowerCase();
    const algoTarget = (algorithm.target ?? "").toLowerCase();
    const algoAlgorithm = (algorithm.algorithm ?? "").toLowerCase();
    const algoBuffer = (algorithm.buffer ?? "").toLowerCase();
    const algoNotes = (algorithm.notes ?? "").toLowerCase();
    const algoVerification = getAlgorithmVerificationState(algorithm);

    return (!subsetIds || subsetIds.has(algorithm.id))
      && includesAnyTerm(algoTarget, targetTerms)
      && matchesAnyCharacterAt(algoTarget, 0, targetFirstLetterTerms)
      && matchesAnyCharacterAt(algoTarget, 1, targetSecondLetterTerms)
      && includesAnyTerm(algoBuffer, bufferTerms)
      && includesAnyTerm(algoAlgorithm, algorithmTerms)
      && includesAnyTerm(algoNotes, notesTerms)
      && (!method || algoMethod === method)
      && (!pieceType || algoPieceType === pieceType)
      && (!status || algoStatus === status)
      && (!verification || algoVerification === verification);
  });
}

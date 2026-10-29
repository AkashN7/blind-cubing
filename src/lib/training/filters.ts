import type { Algorithm, MemoPair } from "@/db/database";
import { getAlgorithmVerificationState } from "@/lib/algorithms/algorithm-verification-state";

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

export function filterMemoPairs(pairs: MemoPair[], filters: MemoPairFilters): MemoPair[] {
  const pair = filters.pair?.trim().toUpperCase() ?? "";
  const firstLetter = filters.firstLetter?.trim().toUpperCase() ?? "";
  const secondLetter = filters.secondLetter?.trim().toUpperCase() ?? "";
  const word = filters.word?.trim().toLowerCase() ?? "";
  const notes = filters.notes?.trim().toLowerCase() ?? "";
  const status = filters.status?.trim().toLowerCase() ?? "";

  return pairs.filter((item) =>
    (!pair || item.id.includes(pair))
    && (!firstLetter || item.id[0] === firstLetter)
    && (!secondLetter || item.id[1] === secondLetter)
    && (!word || (item.word ?? "").toLowerCase().includes(word))
    && (!notes || (item.notes ?? "").toLowerCase().includes(notes))
    && (!status || (item.status ?? "").toLowerCase() === status),
  );
}

export function filterAlgorithms(
  algorithms: Algorithm[],
  filters: AlgorithmFilters,
  subsetIds?: ReadonlySet<string>,
): Algorithm[] {
  const target = filters.target?.trim().toLowerCase() ?? "";
  const targetFirstLetter = filters.targetFirstLetter?.trim().toLowerCase() ?? "";
  const targetSecondLetter = filters.targetSecondLetter?.trim().toLowerCase() ?? "";
  const buffer = filters.buffer?.trim().toLowerCase() ?? "";
  const algorithmText = filters.algorithm?.trim().toLowerCase() ?? "";
  const notes = filters.notes?.trim().toLowerCase() ?? "";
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
      && (!target || algoTarget.includes(target))
      && (!targetFirstLetter || algoTarget[0] === targetFirstLetter)
      && (!targetSecondLetter || algoTarget[1] === targetSecondLetter)
      && (!buffer || algoBuffer.includes(buffer))
      && (!algorithmText || algoAlgorithm.includes(algorithmText))
      && (!notes || algoNotes.includes(notes))
      && (!method || algoMethod === method)
      && (!pieceType || algoPieceType === pieceType)
      && (!status || algoStatus === status)
      && (!verification || algoVerification === verification);
  });
}

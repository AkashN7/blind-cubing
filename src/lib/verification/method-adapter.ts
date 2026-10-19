import type { BldMethod } from "@/lib/cube/speffz";

export type ParsedMemo = {
  tokens: string[];
  letters: string[];
  groups: string[];
  normalized: string;
};

function splitTokens(rawMemo: string): string[] {
  return rawMemo
    .replace(/[^A-Za-z]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.toUpperCase())
    .filter(Boolean);
}

export function parseMemoForMethod(method: BldMethod, rawMemo: string): ParsedMemo {
  const tokens = splitTokens(rawMemo);
  const letters = tokens.flatMap((token) => token.split(/(?=[A-Z])/).filter(Boolean));

  const groups = method === "3style"
    ? letters.reduce<string[]>((accumulator, current, index, all) => {
        if (index % 2 === 0 && index + 1 < all.length) {
          accumulator.push(`${current}${all[index + 1]}`);
        }
        return accumulator;
      }, [])
    : letters;

  return {
    tokens,
    letters,
    groups,
    normalized: groups.join(" "),
  };
}

export function memoToCycleTargets(method: BldMethod, rawMemo: string): string[] {
  const { groups } = parseMemoForMethod(method, rawMemo);
  return groups;
}

import { describe, expect, it } from "vitest";
import { generateFallbackScramble, generateScramble } from "./wca-scramble";

describe("generateFallbackScramble", () => {
  it("produces the requested number of valid moves", () => {
    const moves = generateFallbackScramble(20).split(" ");

    expect(moves).toHaveLength(20);
    for (const move of moves) {
      expect(move).toMatch(/^[RULDFB](2|')?$/);
    }
  });

  it("avoids consecutive same or opposite faces", () => {
    for (let run = 0; run < 20; run += 1) {
      const moves = generateFallbackScramble(30).split(" ");
      for (let index = 1; index < moves.length; index += 1) {
        const pair = `${moves[index - 1][0]}${moves[index][0]}`;
        expect(pair[0]).not.toBe(pair[1]);
        expect(["RL", "LR", "UD", "DU", "FB", "BF"]).not.toContain(pair);
      }
    }
  });
});

describe("generateScramble", () => {
  it("returns a usable WCA or fallback scramble", async () => {
    const scramble = await generateScramble(20);

    expect(scramble.trim().length).toBeGreaterThan(0);
  });
});

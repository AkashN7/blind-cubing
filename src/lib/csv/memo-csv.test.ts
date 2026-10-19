import { describe, expect, it } from "vitest";
import { exportMemoCsv, parseMemoCsv } from "./memo-csv";

describe("memo CSV helpers", () => {
  it("parses letter-pair rows from a CSV string", () => {
    const csv = "letter_pair,word,notes\nAB,Apple,Favorite fruit\nCD,Cat,Pet";

    const rows = parseMemoCsv(csv);

    expect(rows).toEqual([
      { id: "AB", word: "Apple", notes: "Favorite fruit" },
      { id: "CD", word: "Cat", notes: "Pet" },
    ]);
  });

  it("exports structured rows back to CSV", () => {
    const csv = exportMemoCsv([
      { id: "AB", word: "Apple", notes: "Favorite fruit" },
      { id: "CD", word: "Cat" },
    ]);

    expect(csv).toContain("id,word,notes");
    expect(csv).toContain("AB,Apple,Favorite fruit");
    expect(csv).toContain("CD,Cat,");
  });
});

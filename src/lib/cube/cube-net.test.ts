import { describe, expect, it } from "vitest";
import {
  CUBE_NET_FACES,
  cubeNetForScramble,
  faceletsFromPattern,
  type CubeNetState,
} from "./cube-net";
import { patternForAlg, solvedPattern } from "./model";

function colors(net: CubeNetState, face: (typeof CUBE_NET_FACES)[number]) {
  return net[face].map((facelet) => facelet.color).join("");
}

describe("cube net facelets", () => {
  it("maps the solved pattern to six solid faces", async () => {
    const net = faceletsFromPattern(await solvedPattern());

    for (const face of CUBE_NET_FACES) {
      expect(colors(net, face)).toBe(face.repeat(9));
    }

    const facelets = CUBE_NET_FACES.flatMap((face) => net[face]);
    expect(facelets).toHaveLength(54);
    expect(facelets.filter((facelet) => facelet.pieceType === "corner")).toHaveLength(24);
    expect(facelets.filter((facelet) => facelet.pieceType === "edge")).toHaveLength(24);
    expect(facelets.filter((facelet) => facelet.pieceType === null)).toHaveLength(6);
  });

  it("maps an R turn with the back-adjacent column on the left", async () => {
    const net = faceletsFromPattern(await patternForAlg("R"));

    expect(colors(net, "U")).toBe("UUFUUFUUF");
    expect(colors(net, "L")).toBe("LLLLLLLLL");
    expect(colors(net, "F")).toBe("FFDFFDFFD");
    expect(colors(net, "R")).toBe("RRRRRRRRR");
    expect(colors(net, "B")).toBe("UBBUBBUBB");
    expect(colors(net, "D")).toBe("DDBDDBDDB");
  });

  it("maps a U turn to the surrounding top rows", async () => {
    const net = faceletsFromPattern(await patternForAlg("U"));

    expect(colors(net, "U")).toBe("UUUUUUUUU");
    expect(colors(net, "L")).toBe("FFFLLLLLL");
    expect(colors(net, "F")).toBe("RRRFFFFFF");
    expect(colors(net, "R")).toBe("BBBRRRRRR");
    expect(colors(net, "B")).toBe("LLLBBBBBB");
    expect(colors(net, "D")).toBe("DDDDDDDDD");
  });

  it("keeps the final orientation of a whole-cube rotation", async () => {
    const net = await cubeNetForScramble("x");

    expect(colors(net, "U")).toBe("FFFFFFFFF");
    expect(colors(net, "L")).toBe("LLLLLLLLL");
    expect(colors(net, "F")).toBe("DDDDDDDDD");
    expect(colors(net, "R")).toBe("RRRRRRRRR");
    expect(colors(net, "B")).toBe("UUUUUUUUU");
    expect(colors(net, "D")).toBe("BBBBBBBBB");
  });

  it("shows the center colors left by wide moves", async () => {
    const net = await cubeNetForScramble("Rw");

    expect(
      CUBE_NET_FACES.map((face) => net[face][4].color).join(""),
    ).toBe("FLDRUB");
  });
});

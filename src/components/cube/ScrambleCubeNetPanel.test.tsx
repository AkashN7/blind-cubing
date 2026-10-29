import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ScrambleCubeNetPanel } from "./ScrambleCubeNetPanel";

describe("ScrambleCubeNetPanel", () => {
  it("opens an enlarged cube net dialog", async () => {
    render(<ScrambleCubeNetPanel scramble="R U" />);

    const trigger = await screen.findByRole("button", {
      name: "Expand scramble cube net",
    });
    const net = await screen.findByRole("img", {
      name: /scrambled cube net/i,
    });
    await waitFor(() => {
      expect(net.querySelectorAll("[data-sticker]")).toHaveLength(54);
    });

    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Scramble diagram" }),
    ).toBeTruthy();
    expect(
      within(dialog).queryByText(/white top, green front/i),
    ).toBeNull();
    await waitFor(() => {
      expect(
        within(dialog)
          .getByRole("img", { name: /scrambled cube net/i })
          .querySelectorAll("[data-sticker]"),
      ).toHaveLength(54);
    });
  });

  it("notifies when the dialog closes", async () => {
    const onClose = vi.fn();
    render(<ScrambleCubeNetPanel scramble="R U" onClose={onClose} />);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Expand scramble cube net",
      }),
    );
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("cannot be opened while disabled", async () => {
    render(<ScrambleCubeNetPanel scramble="R U" disabled />);

    const trigger = await screen.findByRole("button", {
      name: "Expand scramble cube net",
    });
    expect((trigger as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

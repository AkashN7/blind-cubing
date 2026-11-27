import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SubsetEditorDialog } from "./SubsetEditorDialog";

const items = [
  {
    id: "valid",
    label: "AA",
    secondaryLabel: "R U",
    method: "3-Style",
    methodCode: "3style",
    pieceType: "corner",
    buffer: "C",
    algorithm: "R U",
    verificationStatus: "valid",
    verifiedAlgorithm: "R U",
  },
  {
    id: "invalid",
    label: "AB",
    secondaryLabel: "F R",
    method: "3-Style",
    methodCode: "3style",
    pieceType: "corner",
    buffer: "C",
    algorithm: "F R",
    verificationStatus: "invalid",
    verifiedAlgorithm: "F R",
  },
  {
    id: "unverified",
    label: "AC",
    secondaryLabel: "U R",
    method: "3-Style",
    methodCode: "3style",
    pieceType: "corner",
    buffer: "C",
    algorithm: "U R",
  },
  {
    id: "unsupported",
    label: "AD",
    secondaryLabel: "R2",
    method: "Old Pochmann",
    methodCode: "op",
    pieceType: "corner",
    buffer: "A",
    algorithm: "R2",
  },
];

const startingSubsets = [
  {
    id: "default:algorithm:all",
    name: "3-Style · all possible",
    items: ["valid", "invalid"],
  },
  {
    id: "custom-only-ac",
    name: "Only AC",
    items: ["unverified"],
  },
];

function renderDialog() {
  render(
    <SubsetEditorDialog
      open
      onOpenChange={vi.fn()}
      mode="create"
      type="algorithm"
      items={items}
      startingSubsets={startingSubsets}
      initialName=""
      initialSelectedIds={[]}
      onSave={vi.fn().mockResolvedValue(undefined)}
    />,
  );
}

describe("SubsetEditorDialog", () => {
  beforeEach(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    Element.prototype.scrollIntoView = () => {};
  });

  it("filters algorithm items by verification state", async () => {
    const user = userEvent.setup();
    renderDialog();

    expect(screen.getByText("0 selected · 4 shown")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByPlaceholderText("Search filters..."), "verification");
    await user.click(screen.getByRole("button", { name: "Verification" }));
    await user.click(screen.getByRole("combobox", { name: "Verification" }));
    await user.click(screen.getByRole("option", { name: "Valid" }));

    expect(await screen.findByText("0 selected · 1 shown")).toBeTruthy();
    expect(screen.getByText("AA")).toBeTruthy();
    expect(screen.queryByText("AB")).toBeNull();
  });

  it("matches any comma-separated algorithm target", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByPlaceholderText("Search filters..."), "target");
    await user.click(screen.getByRole("button", { name: /^Target$/ }));
    await user.type(screen.getByPlaceholderText("e.g. AB"), "AA, AD");

    expect(await screen.findByText("0 selected · 2 shown")).toBeTruthy();
    expect(screen.getByText("AA")).toBeTruthy();
    expect(screen.getByText("AD")).toBeTruthy();
    expect(screen.queryByText("AB")).toBeNull();
    expect(screen.queryByText("AC")).toBeNull();
  });

  it("limits visible rows to the starting subset without preselecting them", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("combobox", { name: "Start from subset" }));
    await user.click(screen.getByRole("option", { name: "3-Style · all possible" }));

    expect(screen.getByText("0 selected · 2 shown")).toBeTruthy();
    expect((screen.getByLabelText("Include AA") as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText("Include AB") as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText("Include AC")).toBeNull();
    expect(screen.queryByLabelText("Include AD")).toBeNull();

    await user.click(screen.getByRole("combobox", { name: "Start from subset" }));
    await user.click(screen.getByRole("option", { name: "Only AC" }));

    expect(screen.getByText("0 selected · 1 shown")).toBeTruthy();
    expect(screen.queryByLabelText("Include AA")).toBeNull();
    expect((screen.getByLabelText("Include AC") as HTMLInputElement).checked).toBe(false);

    await user.click(screen.getByLabelText("Include AC"));
    expect(screen.getByText("1 selected · 1 shown")).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Start from subset" }));
    await user.click(screen.getByRole("option", { name: "3-Style · all possible" }));
    expect(screen.getByText("0 selected · 2 shown")).toBeTruthy();
  });

  it("narrows the starting subset with filters before selecting rows", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("combobox", { name: "Start from subset" }));
    await user.click(screen.getByRole("option", { name: "All algorithms" }));
    expect(screen.getByText("0 selected · 4 shown")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByPlaceholderText("Search filters..."), "verification");
    await user.click(screen.getByRole("button", { name: "Verification" }));
    await user.click(screen.getByRole("combobox", { name: "Verification" }));
    await user.click(screen.getByRole("option", { name: "Valid" }));

    expect(await screen.findByText("0 selected · 1 shown")).toBeTruthy();
    expect(screen.getByText("AA")).toBeTruthy();
    expect(screen.queryByText("AB")).toBeNull();

    await user.click(screen.getByLabelText("Include AA"));
    expect(screen.getByText("1 selected · 1 shown")).toBeTruthy();
  });

  it("labels the all option for memo subsets", async () => {
    const user = userEvent.setup();
    render(
      <SubsetEditorDialog
        open
        onOpenChange={vi.fn()}
        mode="create"
        type="memo"
        items={[{ id: "AB", label: "AB", secondaryLabel: "Apple" }]}
        initialName=""
        initialSelectedIds={[]}
        onSave={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Start from subset" }));
    await user.click(screen.getByRole("option", { name: "All pairs" }));

    expect(screen.getByText("0 selected · 1 shown")).toBeTruthy();
    expect((screen.getByLabelText("Include AB") as HTMLInputElement).checked).toBe(false);
  });
});

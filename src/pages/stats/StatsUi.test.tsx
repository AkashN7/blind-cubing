import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ChartCard,
  DataHealthBanner,
  EmptyStateWithTrainerLink,
  InsightCard,
  METRIC_TOOLTIPS,
  MetricCard,
} from "./StatsUi";

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("StatsUi", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("formats MetricCard deltas as percent, percentage points, or counts", () => {
    const { rerender } = render(
      <MetricCard
        label="Median time"
        value="18.50s"
        delta={3.24}
        deltaLabel="vs previous period"
        lowerIsBetter
      />,
    );
    expect(screen.getByText("Median time")).toBeTruthy();
    expect(screen.getByText("18.50s")).toBeTruthy();
    expect(screen.getByText("+3.2%")).toBeTruthy();
    expect(screen.getByText("vs previous period")).toBeTruthy();

    rerender(
      <MetricCard
        label="DNF rate"
        value="12.0%"
        delta={6}
        deltaFormat="pp"
        deltaLabel="vs previous period"
      />,
    );
    expect(screen.getByText("+6.0 pp")).toBeTruthy();

    rerender(
      <MetricCard
        label="DNF rate"
        value="8.0%"
        delta={-3.25}
        deltaFormat="pp"
      />,
    );
    expect(screen.getByText("-3.3 pp")).toBeTruthy();

    rerender(
      <MetricCard label="Attempts" value="14" delta={5} deltaFormat="count" />,
    );
    expect(screen.getByText("+5")).toBeTruthy();

    rerender(
      <MetricCard label="Attempts" value="12" delta={-3} deltaFormat="count" />,
    );
    expect(screen.getByText("-3")).toBeTruthy();
  });

  it("shows sample counts and accessible plain-language metric tooltips", () => {
    render(
      <MetricCard
        label="Ao5"
        value="19.20s"
        delta={-2.1}
        deltaLabel="vs previous period"
        lowerIsBetter
        sampleCount={42}
        metricKey="ao5"
      />,
    );

    expect(screen.getByText("n=42")).toBeTruthy();
    const tooltipButton = screen.getByRole("button", { name: "About Ao5" });
    expect(tooltipButton.getAttribute("title")).toBe(METRIC_TOOLTIPS.ao5);
  });

  it("renders an InsightCard with delta, sample counts, and caveat", () => {
    render(
      <InsightCard
        metric="Median time"
        headline="Median solve time improved"
        detail="19.1s compared with 22.4s."
        deltaLabel="-6.0 pp"
        currentN={12}
        previousN={8}
        caveat="Small sample (n=12 vs 8; need at least 20 per period), treat cautiously."
        tone="warning"
      />,
    );

    expect(screen.getByText("Median time")).toBeTruthy();
    expect(screen.getByText("Median solve time improved")).toBeTruthy();
    expect(screen.getByText("-6.0 pp")).toBeTruthy();
    expect(screen.getByText("n=12 vs 8")).toBeTruthy();
    expect(screen.getByText(/Small sample/)).toBeTruthy();
  });

  it("switches ChartCard between chart and accessible table views", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ChartCard
        title="Review activity"
        description="Correct and missed reviews."
        sampleCount={12}
        tableData={{
          columns: [
            { header: "Period", accessor: (row: { label: string; total: number }) => row.label },
            { header: "Reviews", accessor: (row: { label: string; total: number }) => String(row.total) },
          ],
          rows: [
            { label: "Mon", total: 4 },
            { label: "Tue", total: 8 },
          ],
        }}
      >
        <div data-testid="chart-body">chart</div>
      </ChartCard>,
    );

    expect(screen.getByText("n=12")).toBeTruthy();
    expect(screen.getByTestId("chart-body")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();

    await user.click(screen.getByRole("button", { name: "View as table" }));
    expect(screen.queryByTestId("chart-body")).toBeNull();
    const table = screen.getByRole("table");
    expect(table).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Period" })).toBeTruthy();
    expect(screen.getByText("Mon")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "View as table" }).getAttribute("aria-pressed"),
    ).toBe("true");

    await user.click(screen.getByRole("button", { name: "View as chart" }));
    expect(screen.getByTestId("chart-body")).toBeTruthy();
    expect(container.querySelector("table")).toBeNull();
  });

  it("shows the ChartCard sample-size guard when minSample is unmet", () => {
    render(
      <ChartCard
        title="P90 time"
        minSample={{ actual: 3, required: 20 }}
      >
        <div data-testid="chart-body">chart</div>
      </ChartCard>,
    );

    expect(screen.getByRole("status").textContent).toContain(
      "Not enough data yet",
    );
    expect(screen.getByRole("status").textContent).toContain("20");
    expect(screen.getByRole("status").textContent).toContain("currently 3");
    expect(screen.queryByTestId("chart-body")).toBeNull();
  });

  it("renders the chart when the sample size meets the minimum", () => {
    render(
      <ChartCard title="P90 time" minSample={{ actual: 20, required: 20 }}>
        <div data-testid="chart-body">chart</div>
      </ChartCard>,
    );

    expect(screen.getByTestId("chart-body")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders an empty state with a trainer link", () => {
    renderWithRouter(
      <EmptyStateWithTrainerLink
        title="No memo pairs yet"
        message="Create memo pairs before collecting review analytics."
        to="/memo/train"
        actionLabel="Open memo trainer"
      />,
    );

    expect(screen.getByText("No memo pairs yet")).toBeTruthy();
    expect(
      screen.getByText("Create memo pairs before collecting review analytics."),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: "Open memo trainer" });
    expect(link.getAttribute("href")).toBe("/memo/train");
  });

  it("renders a collapsible DataHealthBanner listing warnings and info", async () => {
    const { container, rerender } = render(<DataHealthBanner issues={[]} />);
    expect(container.firstChild).toBeNull();

    rerender(
      <DataHealthBanner
        issues={[
          {
            severity: "warning",
            module: "memo",
            title: "Duplicate memo words",
            detail: "2 memo pairs share a duplicate word.",
            count: 2,
          },
          {
            severity: "info",
            module: "timer",
            title: "Timer phase mix",
            detail: "3 single-phase and 1 multi-phase timer solves stored.",
            count: 4,
          },
        ]}
      />,
    );

    expect(screen.getByText("Data health")).toBeTruthy();
    expect(screen.getByText("1 warning")).toBeTruthy();
    expect(screen.getByText("1 info")).toBeTruthy();
    const toggle = screen.getByRole("button", { name: /Data health/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Duplicate memo words")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Duplicate memo words")).toBeTruthy();
    expect(screen.getByText("2 memo pairs share a duplicate word.")).toBeTruthy();
    expect(screen.getByText("Timer phase mix")).toBeTruthy();
    expect(screen.getByText("3 single-phase and 1 multi-phase timer solves stored.")).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Duplicate memo words")).toBeNull();
  });

  it("renders MetricCard compare baseline values, deltas, sample counts, and screen-reader direction", () => {
    render(
      <MetricCard
        label="Median time"
        value="18.00s"
        compare={{
          baselineValue: "20.00s",
          baselineLabel: "Previous period",
          deltaText: "-2.00s (-10%)",
          deltaNumeric: -2000,
          deltaThreshold: 0.5,
          lowerIsBetter: true,
          currentN: 14,
          baselineN: 11,
        }}
      />,
    );

    expect(screen.getByText("18.00s")).toBeTruthy();
    expect(screen.getByText("-2.00s (-10%)")).toBeTruthy();
    expect(screen.getByText("vs 20.00s")).toBeTruthy();
    expect(screen.getByText("nA=14 vs nB=11")).toBeTruthy();
    expect(screen.getByText("(improved)")).toBeTruthy();
  });
});

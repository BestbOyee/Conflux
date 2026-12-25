import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LayerControls } from "@/components/simulation/LayerControls";
import { InfrastructurePanel } from "@/components/infrastructure/InfrastructurePanel";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge, LinkStatusBadge } from "@/components/ui/StatusBadge";
import { ToastRegion } from "@/components/ui/ToastRegion";
import { Navigation } from "@/components/layout/Navigation";
import { DEFAULT_LAYER_VISIBILITY } from "@/types/interface";
import { LAYER_PREFERENCES_STORAGE_KEY, useInterfaceStore } from "@/store/interfaceStore";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useSimulationStore } from "@/store/simulationStore";
import { DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";

vi.mock("next/navigation", () => ({
  usePathname: () => "/simulation",
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: function MockLink({
    href,
    children,
    onClick,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    onClick?: () => void;
    [key: string]: unknown;
  }) {
    return (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          onClick?.();
        }}
        {...rest}
      >
        {children}
      </a>
    );
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  useInterfaceStore.setState({
    layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
    workspaceMode: "simulation",
    inspectorTab: "inspect",
    selectedEntity: null,
    onboardingOpen: false,
    onboardingDismissed: false,
    selectedGuidedTrackId: null,
    isSidebarOpen: false,
    analysisHighlight: null,
    previewInfrastructure: null,
    highlightAffected: true,
  });
  useAnalyticsStore.setState({ activeTab: "overview" });
  useFeedbackStore.getState().clearToasts();
  const sim = useSimulationStore.getState();
  if (sim.activeScenarioId !== DEFAULT_SCENARIO_ID) sim.loadScenario(DEFAULT_SCENARIO_ID);
  useSimulationStore.getState().reset();
});

afterEach(() => {
  cleanup();
});

describe("primary navigation", () => {
  it("exposes exactly four primary environments with canonical hrefs and active state", () => {
    render(<Navigation />);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Simulation",
      "Engineering",
      "Intelligence",
      "Explore",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/simulation",
      "/engineering",
      "/intelligence",
      "/explore",
    ]);
    expect(screen.queryByRole("link", { name: /^Infrastructure$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Optimization$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Analysis$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Academy$/i })).toBeNull();

    expect(screen.getByRole("link", { name: /^Simulation$/i }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /^Engineering$/i }).getAttribute("aria-current")).toBeNull();

    fireEvent.click(screen.getByRole("link", { name: /^Engineering$/i }));
    expect(useInterfaceStore.getState().workspaceMode).toBe("design");
    fireEvent.click(screen.getByRole("link", { name: /^Intelligence$/i }));
    expect(useInterfaceStore.getState().workspaceMode).toBe("intelligence");
    fireEvent.click(screen.getByRole("link", { name: /^Explore$/i }));
    expect(useInterfaceStore.getState().workspaceMode).toBe("real-world");
    fireEvent.click(screen.getByRole("link", { name: /^Simulation$/i }));
    expect(useInterfaceStore.getState().workspaceMode).toBe("simulation");
  });
});

describe("layer controls and preferences", () => {
  it("opens an accessible layer panel, toggles layers, and saves/resets preferences", () => {
    render(<LayerControls />);
    const toggle = screen.getByRole("button", { name: /Layers/i });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    const coverage = screen.getByLabelText(/Geographic coverage/i) as HTMLInputElement;
    expect(coverage.checked).toBe(false);
    fireEvent.click(coverage);
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    expect(window.localStorage.getItem(LAYER_PREFERENCES_STORAGE_KEY)).not.toBeNull();
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(true);
    expect(useFeedbackStore.getState().toasts.at(-1)?.message).toMatch(/saved/i);

    fireEvent.click(screen.getByRole("button", { name: /^Reset$/i }));
    expect(useInterfaceStore.getState().layerVisibility.geographicCoverage).toBe(false);
    expect(window.localStorage.getItem(LAYER_PREFERENCES_STORAGE_KEY)).toBeNull();
  });
});

describe("contextual inspection panel", () => {
  it("switches tabs, filters satellite management, and shows the inspector for selection", () => {
    render(<InfrastructurePanel />);
    expect(screen.getByText("No object selected")).toBeTruthy();
    expect(screen.getByText("Context panel")).toBeTruthy();

    const collapse = screen.getByRole("button", { name: "Show" });
    expect(collapse.getAttribute("aria-controls")).toBe("context-panel-body");
    fireEvent.click(collapse);
    expect(collapse.textContent).toBe("Hide");
    expect(collapse.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById("context-panel-body")?.className).not.toMatch(/\bhidden\b/);
    fireEvent.click(collapse);
    expect(document.getElementById("context-panel-body")?.className).toMatch(/\bhidden\b/);

    fireEvent.click(screen.getByRole("tab", { name: /Manage/i }));
    expect(useInterfaceStore.getState().inspectorTab).toBe("manage");
    expect(screen.getByRole("region", { name: "Satellite management" })).toBeTruthy();
    const search = screen.getByPlaceholderText(/Search by name, id, or category/i);
    fireEvent.change(search, { target: { value: "zzzz-no-match" } });
    expect(screen.getByText(/No satellites match/i)).toBeTruthy();
    fireEvent.change(search, { target: { value: "" } });

    const state = useSimulationStore.getState().simulationState;
    const firstSatellite = state.satellites[0]!;
    fireEvent.click(screen.getAllByRole("button", { name: new RegExp(firstSatellite.name, "i") })[0]!);
    expect(useInterfaceStore.getState().selectedEntity).toEqual({
      kind: "satellite",
      id: firstSatellite.id,
    });

    fireEvent.click(screen.getByRole("tab", { name: /Inspect/i }));
    expect(screen.getByText("Selected object")).toBeTruthy();
    expect(screen.getAllByText(firstSatellite.name).length).toBeGreaterThan(0);
    expect(screen.queryByText("No object selected")).toBeNull();
  });
});

describe("status badges, dialogs, and toast region", () => {
  it("uses labels and non-color markers for operational states", () => {
    render(
      <div>
        <StatusBadge status="operational" />
        <StatusBadge status="degraded" />
        <StatusBadge status="offline" />
        <LinkStatusBadge status="active" />
        <LinkStatusBadge status="failed" />
      </div>,
    );
    expect(screen.getByText("Operational")).toBeTruthy();
    expect(screen.getByText("Degraded")).toBeTruthy();
    expect(screen.getByText("Offline")).toBeTruthy();
    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    const badges = screen.getAllByText(/Operational|Degraded|Offline|Active|Failed/);
    for (const badge of badges) {
      expect(badge.textContent).toMatch(/[●◐✕○]/);
    }
  });

  it("shows an accessible confirmation dialog with cancel and confirm actions", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Remove satellite?"
        description="This removes the satellite from the running simulation."
        confirmLabel="Remove satellite"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Remove satellite?" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove satellite" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renders toast notifications in a polite live region", () => {
    useFeedbackStore.getState().notify({ kind: "success", message: "Satellite added." });
    render(<ToastRegion />);
    expect(screen.getByLabelText("Notifications").getAttribute("aria-live")).toBe("polite");
    expect(screen.getByRole("status").textContent).toMatch(/Satellite added\./);
    fireEvent.click(screen.getByRole("button", { name: /Dismiss notification/i }));
    expect(screen.queryByText("Satellite added.")).toBeNull();
  });
});

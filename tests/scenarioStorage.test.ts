import { describe, expect, it } from "vitest";
import { createScenarioStorage, SCENARIO_STORAGE_KEY } from "@/lib/storage/scenarioStorage";
import { LocalStorageAdapter, MemoryStorageAdapter } from "@/lib/storage/storageAdapter";
import { createSimulationConfig } from "@/lib/simulation/core/SimulationConfig";
import type { SavedScenario } from "@/types/scenarios";

function makeScenario(id: string, name = "Test scenario"): SavedScenario {
  return {
    id,
    name,
    description: "A scenario used by tests.",
    createdAtIso: "2026-01-01T00:00:00.000Z",
    simulationConfig: createSimulationConfig({ scenarioId: id }),
    satellites: [],
    groundStations: [],
  };
}

describe("scenarioStorage", () => {
  it("saves, updates, lists, and removes scenarios", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createScenarioStorage(adapter);

    expect(storage.list()).toEqual([]);
    expect(storage.save(makeScenario("alpha", "Alpha"))).toBe(true);
    expect(storage.save(makeScenario("beta", "Beta"))).toBe(true);
    expect(storage.list().map((scenario) => scenario.id)).toEqual(["alpha", "beta"]);
    expect(storage.get("beta")?.name).toBe("Beta");

    expect(storage.save(makeScenario("alpha", "Alpha revised"))).toBe(true);
    expect(storage.list()).toHaveLength(2);
    expect(storage.get("alpha")?.name).toBe("Alpha revised");

    expect(storage.remove("alpha")).toBe(true);
    expect(storage.list().map((scenario) => scenario.id)).toEqual(["beta"]);
    expect(storage.get("alpha")).toBeNull();

    // Removing an absent scenario is a successful no-op.
    expect(storage.remove("missing")).toBe(true);
    expect(storage.get("missing")).toBeNull();
  });

  it("stores a versioned envelope and ignores corrupt or foreign data", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createScenarioStorage(adapter);

    adapter.setItem(SCENARIO_STORAGE_KEY, "{not valid json");
    expect(storage.list()).toEqual([]);

    adapter.setItem(SCENARIO_STORAGE_KEY, JSON.stringify({ version: 999, scenarios: [makeScenario("x")] }));
    expect(storage.list()).toEqual([]);

    adapter.setItem(SCENARIO_STORAGE_KEY, JSON.stringify({ version: 1, scenarios: "wrong" }));
    expect(storage.list()).toEqual([]);

    adapter.setItem(
      SCENARIO_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        scenarios: [makeScenario("valid"), { id: "broken" }, null],
      }),
    );
    expect(storage.list().map((scenario) => scenario.id)).toEqual(["valid"]);
  });

  it("rejects invalid scenario objects without writing", () => {
    const adapter = new MemoryStorageAdapter();
    const storage = createScenarioStorage(adapter);
    const invalid = { ...makeScenario("bad"), id: "" };

    expect(storage.save(invalid)).toBe(false);
    expect(adapter.getItem(SCENARIO_STORAGE_KEY)).toBeNull();
  });

  it("reports storage failures instead of throwing", () => {
    const throwingBackend = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota exceeded");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    const adapter = new LocalStorageAdapter(throwingBackend);
    const storage = createScenarioStorage(adapter);

    expect(adapter.getItem("any")).toBeNull();
    expect(adapter.setItem("any", "value")).toBe(false);
    expect(adapter.removeItem("any")).toBe(false);
    expect(storage.list()).toEqual([]);
    expect(storage.save(makeScenario("alpha"))).toBe(false);
    expect(storage.remove("alpha")).toBe(true);
  });
});

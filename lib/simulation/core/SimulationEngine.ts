import type { SimulationEvent, SimulationState } from "@/types/simulation";

/** Result of submitting an event to the engine. */
export type SimulationEventOutcome =
  | { accepted: true }
  | { accepted: false; reason: string };

/**
 * Contract implemented by every simulation environment (space, and later
 * other environments). The interface is deliberately independent of React,
 * Zustand, rendering, and wall-clock time.
 *
 * Execution model
 * ---------------
 * 1. The host calls `initialize` once with a complete starting state.
 * 2. For each fixed timestep produced by the simulation clock, the host calls
 *    `step(fixedStepSeconds)`. The engine advances its own state by that exact
 *    amount. Results depend only on state, elapsed simulated time, and events,
 *    never on real frame timing.
 * 3. User or scenario actions are submitted through `dispatchEvent`. A rejected
 *    event must not change engine state.
 * 4. The host reads snapshots through `getState` and treats them as read-only.
 *
 * The first implementation is `SpaceSimulationEngine` in
 * `lib/simulation/space/SpaceSimulationEngine.ts`.
 */
export interface SimulationEngine {
  /** Environment kind, e.g. `space-infrastructure`. */
  readonly environmentId: string;

  /** Load the starting state and reset all derived caches. */
  initialize(initialState: SimulationState): void;

  /**
   * Advance the engine by exactly `dtSeconds` of simulated time.
   * The host must pass the clock's fixed step (or a sum of whole fixed steps).
   */
  step(dtSeconds: number): void;

  /**
   * Apply one explicit event. If the event targets an unknown object or is not
   * valid for the current state, return `{ accepted: false, reason }` and leave
   * state unchanged.
   */
  dispatchEvent(event: SimulationEvent): SimulationEventOutcome;

  /** Return the current state. Callers must not mutate the returned object. */
  getState(): Readonly<SimulationState>;

  /** Restore the engine to the provided initial state and clear derived caches. */
  reset(initialState: SimulationState): void;
}

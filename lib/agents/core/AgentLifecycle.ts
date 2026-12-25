/**
 * Validated deterministic lifecycle transitions for autonomous agents.
 */

import type { Agent, AgentLifecycleState } from "@/types/agents";

const ALLOWED_TRANSITIONS: Readonly<Record<AgentLifecycleState, readonly AgentLifecycleState[]>> = {
  idle: ["observing", "waiting", "failed"],
  observing: ["idle", "evaluating", "waiting", "degraded", "failed"],
  evaluating: ["idle", "executing", "awaiting-approval", "coordinating", "waiting", "blocked", "degraded", "failed"],
  executing: ["idle", "evaluating", "coordinating", "recovering", "degraded", "failed"],
  coordinating: ["idle", "observing", "evaluating", "waiting", "degraded", "failed"],
  waiting: ["idle", "observing", "evaluating", "blocked", "degraded", "failed"],
  degraded: ["observing", "recovering", "waiting", "idle", "failed"],
  failed: ["recovering", "observing", "idle"],
  recovering: ["idle", "observing", "evaluating", "degraded", "failed"],
  "awaiting-approval": ["idle", "evaluating", "executing", "waiting", "degraded", "failed"],
  blocked: ["idle", "waiting", "observing", "evaluating", "degraded", "failed"],
};

export const ALL_AGENT_LIFECYCLE_STATES: readonly AgentLifecycleState[] = Object.keys(
  ALLOWED_TRANSITIONS,
) as AgentLifecycleState[];

export function allowedNextStates(state: AgentLifecycleState): readonly AgentLifecycleState[] {
  return ALLOWED_TRANSITIONS[state];
}

export function canTransitionAgentState(from: AgentLifecycleState, to: AgentLifecycleState): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_TRANSITIONS[from];
  if (allowed === undefined) return false;
  return allowed.includes(to);
}

/** Throw for an invalid transition. Used by tests and strict state updates. */
export function assertAgentTransition(from: AgentLifecycleState, to: AgentLifecycleState): void {
  if (!canTransitionAgentState(from, to)) {
    throw new RangeError(`Invalid agent lifecycle transition: ${from} -> ${to}.`);
  }
}

export function transitionAgentState(
  agent: Agent,
  to: AgentLifecycleState,
  reason: string,
  atSimSeconds: number,
): Agent {
  assertAgentTransition(agent.lifecycleState, to);
  if (agent.lifecycleState === to) {
    return { ...agent, stateReason: reason, internalState: { ...agent.internalState, observedAtSimSeconds: atSimSeconds } };
  }
  return {
    ...agent,
    lifecycleState: to,
    stateReason: reason,
    internalState: { ...agent.internalState, observedAtSimSeconds: atSimSeconds },
  };
}

/** Non-throwing transition for runtime recovery paths. */
export function tryTransitionAgentState(
  agent: Agent,
  to: AgentLifecycleState,
  reason: string,
  atSimSeconds: number,
): { agent: Agent; transitioned: boolean } {
  if (!canTransitionAgentState(agent.lifecycleState, to)) {
    return { agent, transitioned: false };
  }
  return { agent: transitionAgentState(agent, to, reason, atSimSeconds), transitioned: true };
}

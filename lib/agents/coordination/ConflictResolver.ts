/**
 * Central deterministic conflict resolution.
 *
 * Strategy: collect proposed actions for one cycle, sort them by action
 * priority descending, then risk (high before moderate), then agent id, then
 * target key. The first proposal for an exclusive target key reserves it for
 * the cycle. Later conflicting proposals are deferred to a later cycle. This
 * prevents two agents from independently applying conflicting changes to the
 * same infrastructure or demand resource in one cycle.
 */

import type { AgentDecision, ActionRisk } from "@/types/agents";

const RISK_ORDER: Record<ActionRisk, number> = {
  restricted: 4,
  high: 3,
  moderate: 2,
  low: 1,
};

export function conflictPriorityCompare(left: AgentDecision, right: AgentDecision): number {
  const leftAction = left.selectedAction;
  const rightAction = right.selectedAction;
  if (leftAction === null && rightAction === null) return left.agentId.localeCompare(right.agentId);
  if (leftAction === null) return 1;
  if (rightAction === null) return -1;
  return (
    rightAction.priority - leftAction.priority ||
    RISK_ORDER[rightAction.risk] - RISK_ORDER[leftAction.risk] ||
    left.agentId.localeCompare(right.agentId) ||
    leftAction.targetKey.localeCompare(rightAction.targetKey) ||
    left.id.localeCompare(right.id)
  );
}

export function targetRequiresExclusiveReservation(decision: AgentDecision): boolean {
  const action = decision.selectedAction;
  if (action === null) return false;
  if (action.risk === "low") return false;
  return true;
}

export interface ConflictResolutionOutcome {
  decisionId: string;
  granted: boolean;
  reason: string | null;
}

export class ConflictResolver {
  private readonly reservations = new Map<string, string>();

  tryReserve(decision: AgentDecision): ConflictResolutionOutcome {
    const action = decision.selectedAction;
    if (action === null) {
      return { decisionId: decision.id, granted: false, reason: "No selected action." };
    }
    if (!targetRequiresExclusiveReservation(decision)) {
      return { decisionId: decision.id, granted: true, reason: null };
    }
    const existing = this.reservations.get(action.targetKey);
    if (existing !== undefined && existing !== decision.agentId) {
      return {
        decisionId: decision.id,
        granted: false,
        reason: `Conflicting action on ${action.targetKey} was already scheduled for this cycle by agent ${existing}. Deferred to a later deterministic cycle.`,
      };
    }
    this.reservations.set(action.targetKey, decision.agentId);
    return { decisionId: decision.id, granted: true, reason: null };
  }

  clearCycle(): void {
    this.reservations.clear();
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries(this.reservations);
  }
}

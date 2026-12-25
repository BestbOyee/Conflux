/**
 * Task dependency validation and cycle prevention.
 */

import type { AgentTask } from "@/types/agents";

export function dependenciesSatisfied(task: AgentTask, allTasks: readonly AgentTask[]): boolean {
  for (const dependencyId of task.dependencies) {
    const dependency = allTasks.find((entry) => entry.id === dependencyId);
    if (dependency === undefined || dependency.status !== "completed") return false;
  }
  return true;
}

export function validateTaskDependencies(
  task: AgentTask,
  allTasks: readonly AgentTask[],
): string[] {
  const errors: string[] = [];
  if (task.dependencies.includes(task.id)) {
    errors.push("A task cannot depend on itself.");
  }
  for (const dependencyId of task.dependencies) {
    const dependency = allTasks.find((entry) => entry.id === dependencyId);
    if (dependency === undefined) {
      errors.push(`Dependency ${dependencyId} does not exist.`);
      continue;
    }
    if (wouldCreateDependencyCycle(task.id, dependency.id, allTasks)) {
      errors.push(`Dependency ${dependencyId} would create a task dependency cycle.`);
    }
  }
  return [...new Set(errors)];
}

export function wouldCreateDependencyCycle(
  taskId: string,
  candidateDependencyId: string,
  allTasks: readonly AgentTask[],
): boolean {
  if (taskId === candidateDependencyId) return true;
  const stack = [candidateDependencyId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === taskId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const currentTask = allTasks.find((entry) => entry.id === current);
    if (currentTask === undefined) continue;
    for (const dependencyId of currentTask.dependencies) {
      stack.push(dependencyId);
    }
  }
  return false;
}

export function dependencyBlockers(task: AgentTask, allTasks: readonly AgentTask[]): string[] {
  const blockers: string[] = [];
  for (const dependencyId of task.dependencies) {
    const dependency = allTasks.find((entry) => entry.id === dependencyId);
    if (dependency === undefined) blockers.push(`${dependencyId} missing`);
    else if (dependency.status !== "completed") blockers.push(`${dependencyId} is ${dependency.status}`);
  }
  return blockers;
}

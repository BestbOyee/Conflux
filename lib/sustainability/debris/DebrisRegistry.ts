/**
 * Immutable debris registry for simulated fragmentation events and fragments.
 * Events and fragments are isolated from real catalog records; duplicate event
 * ids are ignored deterministically.
 */

import type {
  DebrisFragmentData,
  DebrisGenerationEvent,
  OrbitalObject,
} from "@/types/sustainability";
import { fragmentToOrbitalObject } from "./DebrisPropagation";

export class DebrisRegistry {
  private readonly eventList: readonly DebrisGenerationEvent[];
  private readonly eventById: Map<string, DebrisGenerationEvent>;
  private readonly fragmentById: Map<string, DebrisFragmentData>;
  private readonly fragmentOwner: Map<string, DebrisGenerationEvent>;

  constructor(events: readonly DebrisGenerationEvent[]) {
    const seenEvents = new Set<string>();
    const uniqueEvents: DebrisGenerationEvent[] = [];
    const fragmentById = new Map<string, DebrisFragmentData>();
    const fragmentOwner = new Map<string, DebrisGenerationEvent>();
    for (const event of events) {
      if (seenEvents.has(event.id)) continue;
      seenEvents.add(event.id);
      const uniqueFragments: DebrisFragmentData[] = [];
      const seenFragments = new Set<string>();
      for (const fragment of event.fragments) {
        if (seenFragments.has(fragment.id)) continue;
        seenFragments.add(fragment.id);
        uniqueFragments.push(fragment);
        fragmentById.set(fragment.id, fragment);
        fragmentOwner.set(fragment.id, event);
      }
      const normalizedEvent: DebrisGenerationEvent =
        uniqueFragments.length === event.fragments.length
          ? event
          : { ...event, fragments: uniqueFragments, fragmentCountGenerated: uniqueFragments.length };
      uniqueEvents.push(normalizedEvent);
      // Re-point owners after normalisation; fragments themselves are unchanged.
      for (const fragment of uniqueFragments) fragmentOwner.set(fragment.id, normalizedEvent);
    }
    this.eventList = Object.freeze(uniqueEvents);
    this.eventById = new Map(uniqueEvents.map((event) => [event.id, event]));
    this.fragmentById = fragmentById;
    this.fragmentOwner = fragmentOwner;
  }

  static empty(): DebrisRegistry {
    return new DebrisRegistry([]);
  }

  static fromEvents(events: readonly DebrisGenerationEvent[]): DebrisRegistry {
    return new DebrisRegistry(events);
  }

  events(): readonly DebrisGenerationEvent[] {
    return this.eventList;
  }

  fragments(): DebrisFragmentData[] {
    return [...this.fragmentById.values()];
  }

  getEvent(eventId: string): DebrisGenerationEvent | null {
    return this.eventById.get(eventId) ?? null;
  }

  getFragment(fragmentId: string): DebrisFragmentData | null {
    return this.fragmentById.get(fragmentId) ?? null;
  }

  ownerEvent(fragmentId: string): DebrisGenerationEvent | null {
    return this.fragmentOwner.get(fragmentId) ?? null;
  }

  /** Returns a new registry with additional events; duplicates by id are ignored. */
  withEvents(events: readonly DebrisGenerationEvent[]): DebrisRegistry {
    return new DebrisRegistry([...this.eventList, ...events]);
  }

  fragmentObjects(): OrbitalObject[] {
    const objects: OrbitalObject[] = [];
    for (const event of this.eventList) {
      for (const fragment of event.fragments) {
        objects.push(fragmentToOrbitalObject(event.parentObjectName, fragment));
      }
    }
    return objects;
  }

  objectsForEvent(eventId: string): OrbitalObject[] {
    const event = this.eventById.get(eventId);
    if (event === undefined) return [];
    return event.fragments.map((fragment) => fragmentToOrbitalObject(event.parentObjectName, fragment));
  }

  fragmentCount(): number {
    return this.fragmentById.size;
  }
}

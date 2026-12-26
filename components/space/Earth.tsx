"use client";

/**
 * Compatibility entry point for the Phase 16 Earth renderer.
 * Existing scenes import `Earth` from `@/components/space/Earth`; the
 * implementation lives in `components/space/earth/`.
 */
export { Earth, type EarthClockOverride } from "./earth/Earth";

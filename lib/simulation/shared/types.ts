/**
 * Shared type surface for simulation modules.
 *
 * Canonical definitions live in `types/`. This module re-exports them so that
 * engine code can import all domain types from one place without coupling to
 * the application's `types` directory layout.
 */

export type * from "@/types/space";
export type * from "@/types/network";
export type * from "@/types/simulation";
export type * from "@/types/scenarios";

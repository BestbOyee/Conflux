/**
 * Relative motion vector helpers for conjunction screening. All values are in
 * the CONFLUX ECI frame, meters and meters per second, at the same Unix time.
 */

import type { Vec3 } from "@/types/space";

export function vec3Subtract(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vec3Scale(a: Vec3, scale: number): Vec3 {
  return { x: a.x * scale, y: a.y * scale, z: a.z * scale };
}

export function vec3Magnitude(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vec3Cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function relativePositionMeters(first: Vec3, second: Vec3): Vec3 {
  return vec3Subtract(second, first);
}

export function relativeVelocityMps(first: Vec3, second: Vec3): Vec3 {
  return vec3Subtract(second, first);
}

export function separationMeters(first: Vec3, second: Vec3): number {
  return vec3Magnitude(vec3Subtract(second, first));
}

export function relativeSpeedMps(first: Vec3, second: Vec3): number {
  return vec3Magnitude(vec3Subtract(second, first));
}

export function isFiniteVec3(value: Vec3): boolean {
  return (
    Number.isFinite(value.x) &&
    Number.isFinite(value.y) &&
    Number.isFinite(value.z)
  );
}

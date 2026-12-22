/**
 * Display formatting for simulated time. Presentation only: no physics or
 * simulation state lives here. All formatting is UTC and locale-independent so
 * server and client renders match.
 */

const pad2 = (value: number): string => value.toString().padStart(2, "0");

/**
 * Format a Unix time as `YYYY-MM-DD HH:MM:SS UTC`.
 * Handles years 0-9999 with a 4-digit year.
 */
export function formatUtcTimestamp(unixSeconds: number): string {
  const date = new Date(Math.floor(unixSeconds) * 1000);
  const year = date.getUTCFullYear().toString().padStart(4, "0");
  return (
    `${year}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())} ` +
    `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())} UTC`
  );
}

/** Format a short UTC date `YYYY-MM-DD`. */
export function formatUtcDate(unixSeconds: number): string {
  const date = new Date(Math.floor(unixSeconds) * 1000);
  const year = date.getUTCFullYear().toString().padStart(4, "0");
  return `${year}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Format elapsed simulated time as `T+ HH:MM:SS`, or `T+ Dd HH:MM:SS` from one
 * day onward. Negative input is clamped to zero.
 */
export function formatElapsedSeconds(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const secs = total % 60;
  const clock = `${pad2(hours)}:${pad2(minutes)}:${pad2(secs)}`;
  return days > 0 ? `T+ ${days}d ${clock}` : `T+ ${clock}`;
}

/**
 * Format a timeline value compactly:
 * - under 1 hour: `M:SS` (e.g. `0:15`, `12:30`)
 * - under 1 day:  `H:MM:SS` (e.g. `1:30:00`)
 * - otherwise:    `Dd HHh` rounded down (e.g. `2d 06h`)
 */
export function formatTimelineValue(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 3_600) {
    return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
  }
  if (total < 86_400) {
    const hours = Math.floor(total / 3_600);
    const minutes = Math.floor((total % 3_600) / 60);
    return `${hours}:${pad2(minutes)}:${pad2(total % 60)}`;
  }
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  return `${days}d ${pad2(hours)}h`;
}

/** Format a time acceleration multiplier: `1×`, `60×`, `1.5×`. */
export function formatSpeedMultiplier(multiplier: number): string {
  const rounded = Math.round(multiplier * 100) / 100;
  return `${rounded}×`;
}

/** Plain-language meaning of a time acceleration multiplier. */
export function formatSpeedDescription(multiplier: number): string {
  if (multiplier === 1) return "real time";
  if (multiplier === 60) return "1 simulated minute per second";
  if (multiplier % 60 === 0) {
    return `${multiplier / 60} simulated minutes per second`;
  }
  return `${multiplier} simulated seconds per real second`;
}

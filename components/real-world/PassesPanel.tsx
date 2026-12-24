"use client";

import { useMemo, useState } from "react";
import { Calculator, MapPin } from "lucide-react";
import { OBSERVER_PRESETS } from "@/lib/real-world/tracking/ObserverGeometry";
import { useRealWorldStore } from "@/store/realWorldStore";
import type { ObserverLocation, SatellitePass } from "@/types/realWorld";
import {
  DataLabelBadge,
  EmptyNote,
  InlineNotice,
  SectionCard,
  formatDuration,
  formatNumber,
  formatUtcShort,
  smallButtonClass,
  smallInputClass,
} from "./ui";
import { cn } from "@/lib/utils/cn";

function utcClock(unixSeconds: number): string {
  return new Date(unixSeconds * 1_000).toISOString().slice(11, 19);
}

function ElevationChart({ pass }: { pass: SatellitePass }) {
  const width = 360;
  const height = 130;
  const padLeft = 28;
  const padRight = 10;
  const padTop = 10;
  const padBottom = 22;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const span = Math.max(1, pass.setUnixSeconds - pass.riseUnixSeconds);
  const points = pass.samples
    .map((sample) => {
      const x = padLeft + ((sample.unixSeconds - pass.riseUnixSeconds) / span) * plotWidth;
      const y = padTop + plotHeight - (Math.max(0, Math.min(90, sample.elevationDeg)) / 90) * plotHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const maxX = padLeft + ((pass.maxUnixSeconds - pass.riseUnixSeconds) / span) * plotWidth;
  const maxY = padTop + plotHeight - (Math.max(0, Math.min(90, pass.maxElevationDeg)) / 90) * plotHeight;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Elevation versus time for the selected pass">
      <rect x={padLeft} y={padTop} width={plotWidth} height={plotHeight} fill="#03060c" stroke="#1f2a3a" strokeWidth="0.6" />
      {[0, 30, 60, 90].map((deg) => {
        const y = padTop + plotHeight - (deg / 90) * plotHeight;
        return (
          <g key={deg}>
            <line x1={padLeft} x2={padLeft + plotWidth} y1={y} y2={y} stroke="#1f2a3a" strokeWidth="0.5" strokeDasharray="2 2" />
            <text x={padLeft - 4} y={y + 2.5} textAnchor="end" fontSize="7" fill="#7c8aa0">
              {deg}°
            </text>
          </g>
        );
      })}
      <polyline points={points} fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx={maxX} cy={maxY} r="2.6" fill="#fbbf24" />
      <text x={padLeft} y={height - 7} fontSize="7" fill="#7c8aa0">
        rise {utcClock(pass.riseUnixSeconds)}
      </text>
      <text x={padLeft + plotWidth / 2} y={height - 7} textAnchor="middle" fontSize="7" fill="#fbbf24">
        max {pass.maxElevationDeg.toFixed(1)}° at {utcClock(pass.maxUnixSeconds)}
      </text>
      <text x={padLeft + plotWidth} y={height - 7} textAnchor="end" fontSize="7" fill="#7c8aa0">
        set {utcClock(pass.setUnixSeconds)}
      </text>
    </svg>
  );
}

function SkyPathChart({ pass }: { pass: SatellitePass }) {
  const size = 150;
  const center = size / 2;
  const outer = 58;
  const project = (azimuthDeg: number, elevationDeg: number): [number, number] => {
    const az = (azimuthDeg * Math.PI) / 180;
    const r = (1 - Math.max(0, Math.min(90, elevationDeg)) / 90) * outer;
    return [center + r * Math.sin(az), center - r * Math.cos(az)];
  };
  const points = pass.samples
    .map((sample) => {
      const [x, y] = project(sample.azimuthDeg, sample.elevationDeg);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const rise = project(pass.riseAzimuthDeg, 0);
  const max = project(pass.maxAzimuthDeg, pass.maxElevationDeg);
  const set = project(pass.setAzimuthDeg, 0);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-[150px] w-[150px] shrink-0" role="img" aria-label="Sky path of the selected pass">
      <circle cx={center} cy={center} r={outer} fill="#03060c" stroke="#263244" strokeWidth="0.8" />
      <circle cx={center} cy={center} r={outer / 2} fill="none" stroke="#263244" strokeWidth="0.5" strokeDasharray="2 2" />
      <line x1={center - outer} x2={center + outer} y1={center} y2={center} stroke="#1f2a3a" strokeWidth="0.5" />
      <line x1={center} x2={center} y1={center - outer} y2={center + outer} stroke="#1f2a3a" strokeWidth="0.5" />
      <text x={center} y={center - outer - 3} textAnchor="middle" fontSize="7" fill="#94a3b8">N</text>
      <text x={center + outer + 5} y={center + 2.5} textAnchor="start" fontSize="7" fill="#94a3b8">E</text>
      <text x={center} y={center + outer + 8} textAnchor="middle" fontSize="7" fill="#94a3b8">S</text>
      <text x={center - outer - 5} y={center + 2.5} textAnchor="end" fontSize="7" fill="#94a3b8">W</text>
      <polyline points={points} fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx={rise[0]} cy={rise[1]} r="2.2" fill="#4ade80" />
      <circle cx={max[0]} cy={max[1]} r="2.6" fill="#fbbf24" />
      <circle cx={set[0]} cy={set[1]} r="2.2" fill="#f87171" />
      <text x={4} y={size - 3} fontSize="6.5" fill="#7c8aa0">outer = horizon · centre = zenith</text>
    </svg>
  );
}

function PassTimeline({ passes, start, end }: { passes: SatellitePass[]; start: number; end: number }) {
  const width = 360;
  const height = 38;
  const span = Math.max(1, end - start);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Pass timeline over the search window">
      <rect x="0" y="15" width={width} height="9" rx="2" fill="#0b1220" stroke="#1f2a3a" strokeWidth="0.6" />
      {passes.map((pass, index) => {
        const x = (Math.max(start, pass.riseUnixSeconds) - start) / span * width;
        const w = Math.max(2, ((Math.min(end, pass.setUnixSeconds) - Math.max(start, pass.riseUnixSeconds)) / span) * width);
        return (
          <rect
            key={`${pass.riseUnixSeconds}-${index}`}
            x={x}
            y="15"
            width={w}
            height="9"
            rx="1.5"
            fill={index === 0 ? "#38bdf8" : "#64748b"}
            opacity={index === 0 ? 0.95 : 0.65}
          />
        );
      })}
      <text x="0" y="34" fontSize="7" fill="#7c8aa0">{formatUtcShort(start)} UTC</text>
      <text x={width} y="34" textAnchor="end" fontSize="7" fill="#7c8aa0">{formatUtcShort(end)} UTC</text>
    </svg>
  );
}

export function PassesPanel() {
  const selectedId = useRealWorldStore((state) => state.selectedSatelliteId);
  const catalog = useRealWorldStore((state) => state.catalog);
  const observer = useRealWorldStore((state) => state.observer);
  const passResult = useRealWorldStore((state) => state.passResult);
  const passError = useRealWorldStore((state) => state.passError);
  const passSearchHours = useRealWorldStore((state) => state.passSearchHours);
  const passMinElevationDeg = useRealWorldStore((state) => state.passMinElevationDeg);
  const setObserver = useRealWorldStore((state) => state.setObserver);
  const setPassSearchHours = useRealWorldStore((state) => state.setPassSearchHours);
  const setPassMinElevationDeg = useRealWorldStore((state) => state.setPassMinElevationDeg);
  const predict = useRealWorldStore((state) => state.predictPassesForSelected);

  const selectedRecord = catalog?.records.find((record) => record.id === selectedId) ?? null;
  const [selectedPassIndex, setSelectedPassIndex] = useState(0);
  const [customName, setCustomName] = useState("Custom observer");
  const [customLat, setCustomLat] = useState(String(observer.latitudeDeg));
  const [customLon, setCustomLon] = useState(String(observer.longitudeDeg));
  const [customAlt, setCustomAlt] = useState(String(observer.altitudeMeters));
  const [customMinElev, setCustomMinElev] = useState(String(observer.minimumElevationDeg));
  const [observerMessage, setObserverMessage] = useState("");

  const selectedPass = useMemo(() => {
    if (passResult === null || passResult.passes.length === 0) return null;
    const index = Math.max(0, Math.min(passResult.passes.length - 1, selectedPassIndex));
    return passResult.passes[index]!;
  }, [passResult, selectedPassIndex]);

  const handlePresetChange = (presetId: string): void => {
    const preset = OBSERVER_PRESETS.find((item) => item.id === presetId);
    if (preset === undefined) return;
    setObserver({ ...preset });
    setPassMinElevationDeg(preset.minimumElevationDeg);
    setCustomLat(String(preset.latitudeDeg));
    setCustomLon(String(preset.longitudeDeg));
    setCustomAlt(String(preset.altitudeMeters));
    setCustomMinElev(String(preset.minimumElevationDeg));
    setCustomName("Custom observer");
    setObserverMessage(`Observer set to ${preset.name}. City coordinates are ASSUMED illustrative values, not a real station record.`);
  };

  const applyCustomObserver = (): void => {
    const lat = Number(customLat);
    const lon = Number(customLon);
    const alt = Number(customAlt);
    const minElev = Number(customMinElev);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setObserverMessage("Latitude must be between -90 and 90 degrees.");
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setObserverMessage("Longitude must be between -180 and 180 degrees.");
      return;
    }
    if (!Number.isFinite(alt) || alt < -500 || alt > 100_000) {
      setObserverMessage("Altitude must be between -500 and 100000 meters.");
      return;
    }
    if (!Number.isFinite(minElev) || minElev < 0 || minElev > 90) {
      setObserverMessage("Minimum elevation must be between 0 and 90 degrees.");
      return;
    }
    const customObserver: ObserverLocation = {
      id: "observer-custom",
      name: customName.trim().length > 0 ? customName.trim() : "Custom observer",
      latitudeDeg: lat,
      longitudeDeg: lon,
      altitudeMeters: alt,
      minimumElevationDeg: minElev,
      label: "ASSUMED",
    };
    setObserver(customObserver);
    setPassMinElevationDeg(minElev);
    setObserverMessage("Custom observer applied (ASSUMED coordinates, not a verified station).");
  };

  return (
    <div className="space-y-3">
      <SectionCard
        title="Observer and pass search"
        subtitle="Geometric passes above your minimum elevation, calculated from SGP4 positions."
        right={<DataLabelBadge label="ASSUMED" />}
      >
        <label htmlFor="rw-observer-preset" className="mb-1 block text-[10px] font-medium text-ink-muted">
          Observer location (illustrative city preset)
        </label>
        <select
          id="rw-observer-preset"
          value={OBSERVER_PRESETS.some((preset) => preset.id === observer.id) ? observer.id : "custom"}
          onChange={(event) => handlePresetChange(event.target.value)}
          className={smallInputClass()}
        >
          {OBSERVER_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name} · {preset.latitudeDeg.toFixed(2)}°, {preset.longitudeDeg.toFixed(2)}°
            </option>
          ))}
          <option value="custom">{observer.id === "observer-custom" ? `Custom: ${observer.name}` : "Custom coordinates…"}</option>
        </select>
        <details className="mt-2 rounded border border-line bg-void/25 px-2 py-1.5">
          <summary className="cursor-pointer text-[10px] font-medium text-ink-muted">
            <MapPin aria-hidden="true" className="mr-1 inline h-3 w-3" />
            Custom observer coordinates (ASSUMED)
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-[9px] text-ink-faint">
              Name
              <input value={customName} onChange={(event) => setCustomName(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
            </label>
            <label className="text-[9px] text-ink-faint">
              Min elevation (°)
              <input type="number" value={customMinElev} onChange={(event) => setCustomMinElev(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
            </label>
            <label className="text-[9px] text-ink-faint">
              Latitude (°)
              <input type="number" value={customLat} onChange={(event) => setCustomLat(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
            </label>
            <label className="text-[9px] text-ink-faint">
              Longitude (°)
              <input type="number" value={customLon} onChange={(event) => setCustomLon(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
            </label>
            <label className="text-[9px] text-ink-faint">
              Altitude (m)
              <input type="number" value={customAlt} onChange={(event) => setCustomAlt(event.target.value)} className={cn(smallInputClass(), "mt-0.5")} />
            </label>
            <div className="flex items-end">
              <button type="button" onClick={applyCustomObserver} className={cn(smallButtonClass(), "w-full")}>
                Apply observer
              </button>
            </div>
          </div>
        </details>
        {observerMessage.length > 0 ? (
          <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">{observerMessage}</p>
        ) : null}

        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-[9px] text-ink-faint">
            Search window (hours, 1–168)
            <input
              type="number"
              min={1}
              max={168}
              value={passSearchHours}
              onChange={(event) => setPassSearchHours(Number(event.target.value))}
              className={cn(smallInputClass(), "mt-0.5")}
            />
          </label>
          <label className="text-[9px] text-ink-faint">
            Minimum elevation (°)
            <input
              type="number"
              min={0}
              max={90}
              value={passMinElevationDeg}
              onChange={(event) => setPassMinElevationDeg(Number(event.target.value))}
              className={cn(smallInputClass(), "mt-0.5")}
            />
          </label>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-[10px] text-ink-muted">
            Satellite: <span className="font-medium text-ink">{selectedRecord?.name ?? "None selected"}</span>
          </span>
          <button
            type="button"
            onClick={predict}
            disabled={selectedRecord === null}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-accent/40 bg-accent/15 px-3 text-[11px] font-semibold text-accent-strong transition-colors hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-45",
            )}
          >
            <Calculator aria-hidden="true" className="h-3.5 w-3.5" />
            Predict next passes
          </button>
        </div>
      </SectionCard>

      {passError !== null ? <InlineNotice tone="danger">{passError}</InlineNotice> : null}

      {passResult !== null ? (
        <>
          <InlineNotice tone="info">
            <span className="font-semibold">CALCULATED</span> · {passResult.note}
          </InlineNotice>
          {passResult.passes.length > 0 ? (
            <>
              <SectionCard
                title="Pass timeline"
                subtitle={`${passResult.passes.length} geometric pass(es) found in ${passSearchHours} h from ${formatUtcShort(passResult.startUnixSeconds)} UTC`}
              >
                <PassTimeline passes={passResult.passes} start={passResult.startUnixSeconds} end={passResult.endUnixSeconds} />
              </SectionCard>

              <SectionCard
                title={selectedPass !== null && selectedPassIndex === 0 ? "Next visible pass (geometric)" : "Selected pass"}
                subtitle={`${selectedPass?.satelliteName ?? ""} over ${observer.name}`}
                right={<DataLabelBadge label="CALCULATED" />}
              >
                {selectedPass !== null ? (
                  <>
                    <div className="flex flex-wrap gap-3">
                      <SkyPathChart pass={selectedPass} />
                      <div className="min-w-0 flex-1">
                        <ElevationChart pass={selectedPass} />
                      </div>
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] sm:grid-cols-3">
                      <div>
                        <dt className="text-ink-faint">Rise</dt>
                        <dd className="font-mono text-ink">{utcClock(selectedPass.riseUnixSeconds)} UTC</dd>
                      </div>
                      <div>
                        <dt className="text-ink-faint">Max elevation</dt>
                        <dd className="font-mono text-amber-200">{selectedPass.maxElevationDeg.toFixed(1)}° at {utcClock(selectedPass.maxUnixSeconds)}</dd>
                      </div>
                      <div>
                        <dt className="text-ink-faint">Set</dt>
                        <dd className="font-mono text-ink">{utcClock(selectedPass.setUnixSeconds)} UTC</dd>
                      </div>
                      <div>
                        <dt className="text-ink-faint">Duration</dt>
                        <dd className="font-mono text-ink">{formatDuration(selectedPass.durationSeconds)}</dd>
                      </div>
                      <div>
                        <dt className="text-ink-faint">Azimuth rise / max / set</dt>
                        <dd className="font-mono text-ink">
                          {selectedPass.riseAzimuthDeg.toFixed(0)}° / {selectedPass.maxAzimuthDeg.toFixed(0)}° / {selectedPass.setAzimuthDeg.toFixed(0)}°
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-faint">Observer minimum</dt>
                        <dd className="font-mono text-ink">{formatNumber(selectedPass.observer.minimumElevationDeg, 1)}°</dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
                      Method: {selectedPass.method}; approximate geometric pass, not an optical (sunlit) pass and not
                      a guarantee that a communication link is possible. Azimuth is clockwise from true north.
                    </p>
                  </>
                ) : null}
              </SectionCard>

              <SectionCard title="Upcoming passes" subtitle="Click a pass to view its chart and sky path.">
                <ul className="space-y-1">
                  {passResult.passes.map((pass, index) => (
                    <li key={`${pass.riseUnixSeconds}-${index}`}>
                      <button
                        type="button"
                        onClick={() => setSelectedPassIndex(index)}
                        aria-pressed={selectedPassIndex === index}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-2 rounded border px-2 py-1.5 text-left transition-colors",
                          selectedPassIndex === index
                            ? "border-accent/50 bg-accent/[0.08]"
                            : "border-line hover:border-line-strong hover:bg-white/[0.03]",
                        )}
                      >
                        <span className="font-mono text-[10px] text-ink">
                          {utcClock(pass.riseUnixSeconds)} → {utcClock(pass.setUnixSeconds)} UTC
                        </span>
                        <span className="text-[10px] text-ink-muted">
                          max <span className="font-semibold text-amber-200">{pass.maxElevationDeg.toFixed(1)}°</span> ·{" "}
                          {formatDuration(pass.durationSeconds)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            </>
          ) : (
            <EmptyNote>{passResult.note}</EmptyNote>
          )}
        </>
      ) : (
        <EmptyNote>
          {selectedRecord === null
            ? "Select a satellite in the catalog or 3D scene, choose an observer location and calculate upcoming passes."
            : `Choose an observer and press “Predict next passes” to calculate geometric passes for ${selectedRecord.name}.`}
        </EmptyNote>
      )}
    </div>
  );
}

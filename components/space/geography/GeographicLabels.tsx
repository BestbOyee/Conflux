"use client";

import { useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  geodeticDegreesToEarthLocal,
  geodeticDegreesToSceneAtTime,
} from "@/lib/geography/coordinateTransforms";
import { COUNTRIES, MAJOR_CITIES } from "@/lib/geography/geographicData";
import { GEOGRAPHIC_LABEL_RADIUS } from "@/lib/geography/terrainConfig";
import { labelVisibilityForView } from "@/lib/rendering/levelOfDetail";
import { useEarthStore } from "@/store/earthStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { EarthClockOverride } from "../sceneConstants";

interface LabelCandidate {
  id: string;
  name: string;
  kind: "country" | "city";
  latitudeDeg: number;
  longitudeDeg: number;
  local: { x: number; y: number; z: number };
}

const LABEL_REFRESH_INTERVAL_MS = 250;

function buildCandidates(): LabelCandidate[] {
  const countries: LabelCandidate[] = [];
  for (const country of COUNTRIES) {
    if (!Number.isFinite(country.labelLat) || !Number.isFinite(country.labelLon)) continue;
    if (country.labelLat === 0 && country.labelLon === 0) continue;
    countries.push({
      id: `country:${country.iso3 || country.name}`,
      name: country.name,
      kind: "country",
      latitudeDeg: country.labelLat,
      longitudeDeg: country.labelLon,
      local: geodeticDegreesToEarthLocal(country.labelLat, country.labelLon, 0, GEOGRAPHIC_LABEL_RADIUS),
    });
  }
  const cities: LabelCandidate[] = MAJOR_CITIES.slice(0, 80).map((city) => ({
    id: `city:${city.name}:${city.country}`,
    name: city.name,
    kind: "city" as const,
    latitudeDeg: city.latitude,
    longitudeDeg: city.longitude,
    local: geodeticDegreesToEarthLocal(city.latitude, city.longitude, 0, GEOGRAPHIC_LABEL_RADIUS),
  }));
  return [...countries, ...cities];
}

/**
 * Selected geographic labels with distance and screen-space visibility rules.
 * Labels only render at close camera distances (never all at once), are
 * filtered to the visible hemisphere, and are limited to the nearest readable
 * set around the view centre. Low quality skips labels for performance.
 */
export function GeographicLabels({
  clockOverride = null,
}: {
  clockOverride?: EarthClockOverride | null;
}) {
  const visible = useInterfaceStore((state) => state.layerVisibility.geographicLabels);
  const quality = useEarthStore((state) => state.effectiveQuality);
  const camera = useThree((state) => state.camera);
  const candidates = useMemo(() => buildCandidates(), []);
  const [shown, setShown] = useState<LabelCandidate[]>([]);
  const lastCheckRef = useRef(0);
  const signatureRef = useRef("");

  useFrame(() => {
    if (!visible) {
      if (signatureRef.current !== "") {
        signatureRef.current = "";
        setShown([]);
      }
      return;
    }
    const now = performance.now();
    if (now - lastCheckRef.current < LABEL_REFRESH_INTERVAL_MS) return;
    lastCheckRef.current = now;

    const distance = camera.position.length();
    const visibility = labelVisibilityForView(distance, quality);
    if (!visibility.showCountries && !visibility.showCities) {
      if (signatureRef.current !== "") {
        signatureRef.current = "";
        setShown([]);
      }
      return;
    }

    const clock = clockOverride ?? useSimulationStore.getState().clock;
    const unixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    const cameraDirection = camera.position.clone().normalize();
    const lod = distance;
    const maxCountries =
      quality === "high" ? (lod < 2.6 ? 5 : 6) : lod < 2.3 ? 4 : 5;
    const maxCities =
      quality === "high" ? (lod < 2.7 ? 7 : 0) : lod < 2.3 ? 5 : 0;

    const scoredCountries: { candidate: LabelCandidate; score: number }[] = [];
    const scoredCities: { candidate: LabelCandidate; score: number }[] = [];

    for (const candidate of candidates) {
      if (candidate.kind === "country" && !visibility.showCountries) continue;
      if (candidate.kind === "city" && !visibility.showCities) continue;
      const world = geodeticDegreesToSceneAtTime(
        candidate.latitudeDeg,
        candidate.longitudeDeg,
        unixSeconds,
      );
      const worldVector = new THREE.Vector3(world.x, world.y, world.z);
      const worldLength = worldVector.length();
      if (worldLength === 0) continue;
      worldVector.divideScalar(worldLength);
      // Visible hemisphere test on the unit sphere: p·camera >= 1.02.
      const dotWithCamera =
        worldVector.x * camera.position.x +
        worldVector.y * camera.position.y +
        worldVector.z * camera.position.z;
      if (dotWithCamera < 1.02) continue;
      const score =
        worldVector.x * cameraDirection.x +
        worldVector.y * cameraDirection.y +
        worldVector.z * cameraDirection.z;
      if (candidate.kind === "country") {
        scoredCountries.push({ candidate, score });
      } else {
        scoredCities.push({ candidate, score });
      }
    }

    scoredCountries.sort((a, b) => b.score - a.score);
    scoredCities.sort((a, b) => b.score - a.score);
    const next = [
      ...scoredCountries.slice(0, maxCountries).map((entry) => entry.candidate),
      ...scoredCities.slice(0, maxCities).map((entry) => entry.candidate),
    ];
    const signature = next.map((candidate) => candidate.id).join("|");
    if (signature !== signatureRef.current) {
      signatureRef.current = signature;
      setShown(next);
    }
  });

  if (!visible || shown.length === 0) return null;

  return (
    <group name="geographic-labels">
      {shown.map((candidate) => (
        <Html
          key={candidate.id}
          position={[candidate.local.x, candidate.local.y, candidate.local.z]}
          center
          zIndexRange={[3, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div
            className={
              candidate.kind === "country"
                ? "pointer-events-none whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.12em] text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                : "pointer-events-none whitespace-nowrap text-[9px] font-medium text-sky-100/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
            }
          >
            {candidate.name}
          </div>
        </Html>
      ))}
    </group>
  );
}

"use client";

import { useCallback, useMemo, useRef } from "react";
import { useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { gmstRadFromUnixSeconds } from "@/lib/simulation/space/coordinateTransforms";
import { useSimulationStore } from "@/store/simulationStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import {
  ATMOSPHERE_RADIUS,
  CLOUD_LAYER_RADIUS,
  EARTH_TEXTURES,
  NIGHT_LIGHTS_RADIUS,
  SCENE_SUN_DIRECTION,
} from "./sceneConstants";

/**
 * Earth rendering frame.
 *
 * The scene is inertial (ECI mapped to Y-up). The Earth group's local axes
 * match the ECEF frame at GMST = 0: local +X is longitude 0, local +Y is the
 * north pole, local +Z follows the ECEF right-hand rule. Each frame the group
 * is rotated about scene +Y by GMST(simulated UTC), so surface coordinates
 * (ground stations later) and the texture stay aligned with the ECI scene.
 * This is a computed orientation from the simulation clock, not an animation.
 */

const nightVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const nightFragmentShader = /* glsl */ `
  uniform sampler2D uNightMap;
  uniform vec3 uSunDirection;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vWorldNormal;

  void main() {
    float sunAmount = dot(normalize(vWorldNormal), normalize(uSunDirection));
    float nightMask = 1.0 - smoothstep(-0.22, 0.12, sunAmount);
    vec3 lights = texture2D(uNightMap, vUv).rgb;
    float brightness = max(lights.r, max(lights.g, lights.b));
    lights *= smoothstep(0.04, 0.28, brightness);
    vec3 color = lights * vec3(1.0, 0.84, 0.62) * nightMask * uIntensity;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const atmosphereVertexShader = /* glsl */ `
  varying vec3 vNormalView;

  void main() {
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const atmosphereFragmentShader = /* glsl */ `
  uniform vec3 uGlowColor;
  uniform float uIntensity;
  varying vec3 vNormalView;

  void main() {
    float rim = clamp(0.56 - dot(normalize(vNormalView), vec3(0.0, 0.0, 1.0)), 0.0, 1.0);
    float intensity = pow(rim, 4.0) * uIntensity;
    gl_FragColor = vec4(uGlowColor * intensity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface EarthClockOverride {
  epochUnixSeconds: number;
  timeSeconds: number;
}

/**
 * `clockOverride` lets presentation surfaces such as the Phase 9 design
 * preview reuse the same Earth orientation model at a design epoch without
 * touching the active simulation store. Omitted, it uses the active clock.
 */
export function Earth({ clockOverride = null }: { clockOverride?: EarthClockOverride | null } = {}) {
  const earthGroupRef = useRef<THREE.Group>(null);
  const storeClock = useSimulationStore((state) => state.clock);
  const clock = clockOverride ?? storeClock;
  const showSurface = useInterfaceStore((state) => state.layerVisibility.earthSurface);
  const showAtmosphere = useInterfaceStore((state) => state.layerVisibility.atmosphere);
  const gl = useThree((state) => state.gl);
  const anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());

  // useTexture calls onLoad in a layout effect, before the first rendered frame.
  // Colour maps are sRGB-encoded; normal and specular maps hold linear data.
  const configureColorTexture = useCallback(
    (texture: THREE.Texture): void => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
    },
    [anisotropy],
  );
  const configureDataTexture = useCallback(
    (texture: THREE.Texture): void => {
      texture.anisotropy = anisotropy;
    },
    [anisotropy],
  );

  const dayMap = useTexture(EARTH_TEXTURES.day, configureColorTexture);
  const normalMap = useTexture(EARTH_TEXTURES.normal, configureDataTexture);
  const specularMap = useTexture(EARTH_TEXTURES.specular, configureDataTexture);
  const cloudsMap = useTexture(EARTH_TEXTURES.clouds, configureColorTexture);
  const nightMap = useTexture(EARTH_TEXTURES.night, configureColorTexture);

  const nightMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uNightMap: { value: nightMap },
          uSunDirection: { value: SCENE_SUN_DIRECTION },
          uIntensity: { value: 1.5 },
        },
        vertexShader: nightVertexShader,
        fragmentShader: nightFragmentShader,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [nightMap],
  );

  const atmosphereMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uGlowColor: { value: new THREE.Color("#5aa9ff") },
          uIntensity: { value: 0.55 },
        },
        vertexShader: atmosphereVertexShader,
        fragmentShader: atmosphereFragmentShader,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const normalScale = useMemo(() => new THREE.Vector2(0.85, -0.85), []);
  const specularColor = useMemo(() => new THREE.Color("#587596"), []);

  useFrame(() => {
    const group = earthGroupRef.current;
    if (group === null) {
      return;
    }
    const simulatedUnixSeconds = clock.epochUnixSeconds + clock.timeSeconds;
    group.rotation.set(0, gmstRadFromUnixSeconds(simulatedUnixSeconds), 0);
  });

  return (
    <>
      <group ref={earthGroupRef} name="earth-fixed-frame">
        {showSurface ? (
          <>
            {/* Day-side surface: lit by the scene sun with ocean specular and relief. */}
            <mesh name="earth-surface" renderOrder={0}>
              <sphereGeometry args={[1, 128, 128]} />
              <meshPhongMaterial
                map={dayMap}
                normalMap={normalMap}
                normalScale={normalScale}
                specularMap={specularMap}
                specular={specularColor}
                shininess={26}
              />
            </mesh>

            {/* Night-side city lights, masked to the side facing away from the sun. */}
            <mesh name="earth-night-lights" scale={NIGHT_LIGHTS_RADIUS} renderOrder={1}>
              <sphereGeometry args={[1, 96, 96]} />
              <primitive object={nightMaterial} attach="material" />
            </mesh>

            {/* Cloud layer, slightly above the surface and rotating with the Earth. */}
            <mesh name="earth-clouds" scale={CLOUD_LAYER_RADIUS} renderOrder={2}>
              <sphereGeometry args={[1, 96, 96]} />
              <meshPhongMaterial
                map={cloudsMap}
                transparent
                opacity={0.64}
                depthWrite={false}
                specular={undefined}
                shininess={0}
              />
            </mesh>
          </>
        ) : null}
      </group>

      {/* Outer atmosphere: back-side additive shell with a soft limb gradient. */}
      {showAtmosphere ? (
        <mesh name="earth-atmosphere" scale={ATMOSPHERE_RADIUS} renderOrder={3}>
          <sphereGeometry args={[1, 64, 64]} />
          <primitive object={atmosphereMaterial} attach="material" />
        </mesh>
      ) : null}
    </>
  );
}

// Start fetching the local textures as soon as the scene module loads.
useTexture.preload(Object.values(EARTH_TEXTURES));

/**
 * GLSL shaders for the Earth rendering layers.
 *
 * All shaders consume textures and uniforms prepared by lib/rendering. Their
 * output is presentation only. Coordinate conventions:
 * - `vUv` matches Three.js SphereGeometry UVs: u = (longitude + 180) / 360,
 *   v = (latitude + 90) / 180 (image top = north after texture flipY).
 * - `uSunDirection` is a world-space unit vector toward the Sun in the scene
 *   frame (Y-up), computed from simulated UTC in lib/geography/solarPosition.
 * - World normals are compared with `uSunDirection` for the day/night
 *   terminator; the planet rotates beneath the inertial sun direction.
 */

export const earthSurfaceVertexShader = /* glsl */ `
  uniform sampler2D uElevationMap;
  uniform float uTerrainEnabled;
  uniform float uDisplacementScale;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;

    // Terrain displacement only raises land above the mean sphere. The map's
    // ocean/low-land values are around 0.09; peaks approach 0.9.
    vec3 displaced = position;
    if (uTerrainEnabled > 0.5 && uDisplacementScale > 0.0) {
      float heightSample = texture2D(uElevationMap, uv).r;
      float land = smoothstep(0.09, 0.95, heightSample);
      displaced += normal * land * uDisplacementScale;
    }

    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const earthSurfaceFragmentShader = /* glsl */ `
  uniform sampler2D uDayMap;
  uniform sampler2D uNightMap;
  uniform sampler2D uElevationMap;
  uniform sampler2D uWaterMap;
  uniform vec3 uSunDirection;
  uniform float uTerrainEnabled;
  uniform float uNightLightsEnabled;
  uniform float uElevationMode;
  uniform float uSurfaceExposure;
  uniform float uReliefStrength;
  uniform vec2 uElevationTexel;
  uniform float uSpecularStrength;
  uniform float uSunIntensity;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  float terrainHeight(vec2 uv) {
    return smoothstep(0.09, 0.95, texture2D(uElevationMap, uv).r);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);

    // Elevation-derived relief normals. The Earth group rotates only about
    // scene +Y, so the local east tangent construction below stays valid in
    // world space. At the poles the horizontal part is degenerate; we fall
    // back to +X to avoid a zero-length vector.
    if (uTerrainEnabled > 0.5) {
      float hLeft = terrainHeight(vUv - vec2(uElevationTexel.x, 0.0));
      float hRight = terrainHeight(vUv + vec2(uElevationTexel.x, 0.0));
      float hDown = terrainHeight(vUv - vec2(0.0, uElevationTexel.y));
      float hUp = terrainHeight(vUv + vec2(0.0, uElevationTexel.y));
      vec2 slope = vec2(hRight - hLeft, hUp - hDown) * uReliefStrength;

      vec3 horizontal = vec3(N.z, 0.0, -N.x);
      vec3 east = length(horizontal) > 1e-4 ? normalize(horizontal) : vec3(1.0, 0.0, 0.0);
      vec3 north = normalize(cross(N, east));
      N = normalize(N - (east * slope.x + north * slope.y));
    }

    vec3 sunDirection = normalize(uSunDirection);
    float sunDot = dot(N, sunDirection);
    float dayFactor = smoothstep(-0.12, 0.16, sunDot);
    float diffuse = max(sunDot, 0.0);

    vec3 dayColor = texture2D(uDayMap, vUv).rgb;
    float elevation = texture2D(uElevationMap, vUv).r;
    float water = texture2D(uWaterMap, vUv).r;

    // Restrained hypsometric ramp for the Terrain visualization mode. Ocean
    // stays blue; land moves from muted green through tan and brown to grey
    // and pale snow. Blended at 72% so satellite imagery remains recognisable.
    vec3 reliefColor = dayColor * vec3(0.80, 0.89, 0.98);
    if (water < 0.5) {
      vec3 lowland = mix(vec3(0.13, 0.29, 0.17), vec3(0.46, 0.41, 0.26), smoothstep(0.10, 0.34, elevation));
      vec3 upland = mix(lowland, vec3(0.42, 0.33, 0.25), smoothstep(0.34, 0.56, elevation));
      vec3 highland = mix(upland, vec3(0.55, 0.54, 0.54), smoothstep(0.56, 0.72, elevation));
      reliefColor = mix(highland, vec3(0.89, 0.91, 0.94), smoothstep(0.72, 0.86, elevation));
    }
    dayColor = mix(dayColor, reliefColor, uElevationMode * 0.72);

    // Daylight surface: soft ambient plus directional sunlight. Oceans add a
    // restrained specular highlight from the water mask.
    vec3 litSurface = dayColor * (0.045 + uSunIntensity * diffuse * dayFactor);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
    vec3 halfVector = normalize(sunDirection + viewDirection);
    float highlight = pow(max(dot(N, halfVector), 0.0), 42.0) * water * dayFactor;
    litSurface += vec3(0.72, 0.84, 1.0) * highlight * uSpecularStrength;

    // City lights appear only on the dark side and are thresholded so the
    // texture does not wash across the whole globe.
    vec3 nightSample = texture2D(uNightMap, vUv).rgb;
    float nightLuminance = max(nightSample.r, max(nightSample.g, nightSample.b));
    float cityMask = smoothstep(0.12, 0.42, nightLuminance);
    float nightFactor = 1.0 - smoothstep(-0.18, 0.08, sunDot);
    vec3 cityLights =
      nightSample * vec3(1.0, 0.82, 0.58) * cityMask * nightFactor * uNightLightsEnabled;

    vec3 color = (litSurface + cityLights * 1.35) * uSurfaceExposure;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const earthCloudVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vUv = uv;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const earthCloudFragmentShader = /* glsl */ `
  uniform sampler2D uCloudMap;
  uniform vec3 uSunDirection;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec4 cloudSample = texture2D(uCloudMap, vUv);
    float alpha = cloudSample.a * uOpacity;
    if (alpha < 0.003) discard;

    float sunDot = dot(normalize(vWorldNormal), normalize(uSunDirection));
    float daylight = 0.10 + 0.92 * smoothstep(-0.15, 0.35, sunDot);
    // Slight warm/cool variation avoids unnaturally bright white clouds.
    vec3 cloudColor = cloudSample.rgb * vec3(0.93, 0.95, 1.0) * daylight;
    gl_FragColor = vec4(cloudColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const earthAtmosphereVertexShader = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const earthAtmosphereFragmentShader = /* glsl */ `
  uniform vec3 uGlowColor;
  uniform vec3 uSunDirection;
  uniform float uIntensity;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);

    // Back-side shell: the limb glow is strongest where the shell normal is
    // perpendicular to the view direction and fades smoothly toward the
    // planet's center. Being purely view/normal based it stays stable during
    // camera rotation and does not depend on Earth's rotation.
    float rim = pow(clamp(1.0 - abs(dot(normal, viewDirection)), 0.0, 1.0), 3.2);

    // Stronger on the sunlit limb, very faint on the night side.
    float sunlight = smoothstep(-0.35, 0.4, dot(normal, normalize(uSunDirection)));
    float scattered = rim * (0.16 + 0.84 * sunlight) * uIntensity;

    gl_FragColor = vec4(uGlowColor * scattered, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

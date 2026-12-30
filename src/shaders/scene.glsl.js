/**
 * Pass 1 World Fragment Shader (`SceneWorld`):
 * - TRUE SEE-THROUGH GLOWING TRIANGULAR DIMENSIONAL PORTALS (works from BOTH front & back!)
 * - 6 Distinct Photorealistic Pure-Math Realms:
 *     0: Sunflower Valley       1: Provence Lavender Field
 *     2: Alien World (Deep Space & Ringed Planet)
 *     3: Crimson Poppy Meadow   4: Dutch Striped Tulip Fields   5: Dandelion Wish Meadow
 * - Planar-reflective puddles, glowing portal spill light, and vintage tungsten bicycle headlamp
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.buildSceneFragmentShader = function buildSceneFragmentShader() {
    return /* glsl */ `#version 300 es
precision highp float;

out vec4 fragColor;

uniform vec2  uResolution;
uniform float uTime;
uniform int   uFrame;
uniform vec2  uJitter;

uniform vec3  uCamPos;
uniform vec3  uCamFwd;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform float uFov;

uniform int   uWorldId;
uniform vec3  uSunDir;
uniform vec3  uMoonDir;
uniform float uWind;
uniform int   uHdrMode;

uniform vec4  uSplash;

uniform vec3  uLampPos;
uniform vec3  uLampDir;
uniform float uLampPower;

uniform vec3  uPortalPos;
uniform vec4  uPortalBasis;
uniform vec4  uPortalInfo;
uniform vec3  uDestSunDir;
uniform vec3  uDestMoonDir;

${NS.COMMON_GLSL}
${NS.SUNFLOWER_GLSL}

vec3 computeHitNormal(HitInfo hit, int zero) {
  vec3 P = hit.pos;
  if ((hit.mat >= MAT_STALK && hit.mat <= MAT_PETAL) ||
      (hit.mat >= MAT_LAV_BUSH && hit.mat <= MAT_DAND_GOLD && hit.mat != MAT_PORTAL_FRAME)) {
    return calcPlantNormal(P, hit.plant, hit.worldId, hit.lod, uTime, uWind, hit.t, zero);
  }
  if (hit.mat == MAT_GRASS) {
    vec2 cell = floor(P.xz / 0.14) * 0.14 + 0.07;
    return normalize(vec3(P.x - cell.x, 0.72, P.z - cell.y));
  }
  if (hit.mat == MAT_FAR_CANOPY) {
    float eps = clamp(0.14 + hit.t * 0.005, 0.14, 1.8);
    float hL = farCanopySurfaceH(P.xz - vec2(eps, 0.0), hit.worldId);
    float hR = farCanopySurfaceH(P.xz + vec2(eps, 0.0), hit.worldId);
    float hD = farCanopySurfaceH(P.xz - vec2(0.0, eps), hit.worldId);
    float hU = farCanopySurfaceH(P.xz + vec2(0.0, eps), hit.worldId);
    return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
  }
  return terrainNormal(P.xz, clamp(0.02 * hit.t, 0.02, 0.20));
}

vec3 evalHeadlampLight(vec3 P, vec3 N, vec3 albedo) {
  if (uLampPower <= 0.01) return vec3(0.0);
  vec3 toP = P - uLampPos;
  float dist = length(toP);
  if (dist > 26.0 || dist < 0.15) return vec3(0.0);
  vec3 Ldir = toP / dist;
  float cone = smoothstep(0.70, 0.96, dot(Ldir, normalize(uLampDir)));
  float atten = 1.0 / (1.0 + 0.085 * dist * dist);
  float ndl = max(dot(N, -Ldir), 0.15);
  return albedo * vec3(1.0, 0.78, 0.42) * (cone * atten * ndl * uLampPower * 4.8);
}

vec3 evalPortalSpillLight(vec3 P, vec3 N, vec3 albedo) {
  if (uPortalInfo.x < 0.5 || uPortalInfo.z < 0.02) return vec3(0.0);
  vec3 pMid = uPortalPos + vec3(0.0, 1.35, 0.0);
  vec3 toP = P - pMid;
  float d2 = dot(toP, toP);
  if (d2 > 144.0) return vec3(0.0);
  float dist = sqrt(d2);
  vec3 Ldir = -toP / max(dist, 0.1);
  float atten = 1.0 / (1.0 + 0.14 * d2);
  float ndl = 0.32 + 0.68 * max(dot(N, Ldir), 0.0);
  vec3 pCol = getPortalGlowColor(uPortalInfo.y);
  return albedo * pCol * (atten * ndl * 1.45 * uPortalInfo.z);
}

vec3 shadePortalFrame(vec3 P, vec3 rd, float tFrame, vec4 pEval, vec3 sunDir, vec3 moonDir, int curWorld) {
  float dTri = pEval.x;
  float lx = pEval.y;
  float ly = pEval.z;

  vec3 baseGlow = getPortalGlowColor(uPortalInfo.y);
  vec3 accGlow  = getPortalAccentColor(uPortalInfo.y);

  float pulse1 = 0.5 + 0.5 * sin(ly * 3.8 - uTime * 3.2 + abs(lx) * 2.2);
  float pulse2 = 0.5 + 0.5 * sin(ly * 8.5 + uTime * 2.1 - abs(lx) * 5.0);
  vec3 glowCol = mix(baseGlow, accGlow, pulse1 * 0.55 + pulse2 * 0.20);

  float innerCore = 1.0 - smoothstep(0.00, 0.068, dTri);
  float midRibbon = exp(-pow((dTri - 0.095) / 0.022, 2.0));
  float outerEdge = 1.0 - smoothstep(0.145, 0.195, dTri);

  vec3 darkMetal = vec3(0.04, 0.045, 0.065);
  vec3 col = darkMetal * 0.45 + glowCol * (innerCore * 4.8 + midRibbon * 2.4 + outerEdge * 0.85);
  col += vec3(1.0, 0.96, 1.0) * smoothstep(0.032, 0.0, dTri) * (1.8 + 0.6 * pulse2);

  col *= uPortalInfo.z;
  return applyWorldHaze(col, tFrame, rd, uCamPos, curWorld, sunDir, moonDir);
}

// ---------------------------------------------------------------------------
// 6-World Photorealistic Botanical, Meadow & Alien Bioluminescent Shading
// ---------------------------------------------------------------------------
vec3 shadeHit(HitInfo hit, vec3 ro, vec3 rd, vec3 sunDir, vec3 moonDir, int zero) {
  vec3 P = hit.pos;
  int wid = hit.worldId;
  vec3 N = computeHitNormal(hit, zero);

  bool flipped = false;
  if (dot(N, rd) > 0.0 && (hit.mat == MAT_PETAL || hit.mat == MAT_LEAF || hit.mat == MAT_GRASS ||
      hit.mat == MAT_ALIEN_PETAL || hit.mat == MAT_POPPY_PETAL || hit.mat == MAT_TULIP_LEAF || hit.mat == MAT_TULIP_PETAL)) {
    N = -N;
    flipped = true;
  }

  vec3 V = -rd;
  vec3 Lsun = normalize(sunDir);
  vec3 Lmoon = normalize(moonDir);
  bool isAlien = (wid == WORLD_ALIEN);
  float nightAmt = isAlien ? 1.0 : getNightFactor(Lsun);

  vec3 L = isAlien ? normalize(vec3(0.16, 0.44, 0.88)) : ((nightAmt > 0.6) ? Lmoon : Lsun);
  vec3 keyCol = isAlien ? vec3(0.22, 0.56, 0.78) * 0.85 : (getSunColor(Lsun) + getMoonColor(Lsun));
  vec3 H = normalize(L + V);

  vec3 skyTop = isAlien ? vec3(0.02, 0.08, 0.14) : getSkyZenithColor(Lsun);
  vec3 skyHor = isAlien ? vec3(0.06, 0.22, 0.28) : getSkyHorizonColor(Lsun, dot(N, Lsun));
  vec3 groundBounce = isAlien
    ? vec3(0.018, 0.055, 0.085)
    : mix(
        vec3(0.17, 0.115, 0.042) * mix(0.6, 1.15, smoothstep(0.03, 0.22, Lsun.y)),
        vec3(0.012, 0.018, 0.036),
        nightAmt
      );

  vec2 sh = vec2(1.0, 0.0);
  if (hit.t < 44.0 && L.y > 0.02) {
    vec3 shadowBias = N * clamp(0.008 + 0.0008 * hit.t, 0.008, 0.04) + L * 0.014;
    sh = traceSunShadow(P + shadowBias, L, wid, uTime, uWind, zero);
  } else if (hit.t >= 44.0) {
    float hSelf = farCanopySurfaceH(P.xz + L.xz * 14.0, wid);
    float slopeOcc = smoothstep(-0.5, 2.4, (P.y + L.y * 14.0) - hSelf);
    sh.x = mix(0.38, 1.0, slopeOcc);
  }

  float gH = terrainH(P.xz);
  float aboveGround = max(P.y - gH, 0.0);
  float canopyAO = mix(0.34, 1.0, smoothstep(0.0, (wid == WORLD_SUNFLOWER || wid == WORLD_ALIEN) ? 1.45 : 0.72, aboveGround));

  vec3 albedo = vec3(0.5);
  vec3 emissive = vec3(0.0);
  vec3 sssTint = vec3(0.0);
  float sssStrength = 0.0;
  float roughness = 0.72;
  float specStrength = 0.04;
  float fuzzStrength = 0.0;
  vec3 fuzzTint = isAlien ? vec3(0.24, 0.92, 1.0) : mix(vec3(1.0, 0.85, 0.55), vec3(0.45, 0.62, 0.95), nightAmt);
  float microAO = 1.0;

  // =========================================================================
  // WORLD 0: SUNFLOWERS
  // =========================================================================
  if (hit.mat == MAT_DISC) {
    vec3 rel = P - hit.plant.headPos;
    vec3 q = vec3(dot(rel, hit.plant.headRgt), dot(rel, hit.plant.headUp), dot(rel, hit.plant.headFwd));
    vec2 discUV = q.xy / max(hit.plant.discR, 0.01);
    float rNorm = clamp(length(discUV), 0.0, 1.1);

    vec2 floretDelta;
    vec4 fib = fibonacciDisc(discUV, 280.0, floretDelta);
    float floretDome = smoothstep(0.60, 0.06, fib.x);
    microAO = mix(0.32, 1.0, floretDome);

    float bumpFade = 1.0 - smoothstep(6.0, 20.0, hit.t);
    vec2 fSlope = clamp(floretDelta * 1.55, vec2(-1.0), vec2(1.0)) * bumpFade;
    N = normalize(N + hit.plant.headRgt * fSlope.x * 0.68 + hit.plant.headUp * fSlope.y * 0.68);

    vec3 innerEye      = vec3(0.082, 0.068, 0.020);
    vec3 darkCrevice   = vec3(0.052, 0.028, 0.011);
    vec3 saffronPollen = mix(vec3(0.92, 0.46, 0.024), vec3(1.18, 0.74, 0.055), fib.z);
    vec3 outerRusset   = vec3(0.115, 0.054, 0.016);

    float eyeZone = 1.0 - smoothstep(0.24, 0.44, rNorm);
    float pollenBand = smoothstep(0.30, 0.48, rNorm) * (1.0 - smoothstep(0.72, 0.90, rNorm));
    float pollenCap = smoothstep(0.50, 0.14, fib.x) * mix(0.62, 1.0, fib.z);
    float innerHint = smoothstep(0.42, 0.14, fib.x) * 0.42;

    albedo = mix(darkCrevice, innerEye, eyeZone * floretDome);
    albedo = mix(albedo, vec3(0.18, 0.14, 0.032), eyeZone * innerHint);
    albedo = mix(albedo, saffronPollen, pollenBand * pollenCap * 0.94);
    albedo = mix(albedo, outerRusset, smoothstep(0.76, 0.94, rNorm) * (0.50 + 0.50 * floretDome));
    albedo += vec3(0.48, 0.21, 0.015) * smoothstep(0.82, 1.02, rNorm) * floretDome;

    roughness = 0.82; specStrength = 0.035; fuzzStrength = 0.46;
    canopyAO = mix(0.82, 1.0, canopyAO);
  }
  else if (hit.mat == MAT_PETAL) {
    vec3 rel = P - hit.plant.headPos;
    vec3 q = vec3(dot(rel, hit.plant.headRgt), dot(rel, hit.plant.headUp), dot(rel, hit.plant.headFwd));
    float rho = length(q.xy);
    float ang = atan(q.y, q.x);
    float t = clamp((rho - hit.plant.discR * 0.88) / max(hit.plant.headR - hit.plant.discR * 0.88, 0.01), 0.0, 1.0);

    float veinFreq = hit.plant.petalCount * 10.0;
    float veins = sin(ang * veinFreq + vnoise2(q.xy * 28.0) * 1.4) * 0.5 + 0.5;
    float fineGrain = vnoise2(vec2(ang * 45.0, t * 24.0) + hit.plant.cellId);

    vec3 colBase = vec3(0.72, 0.21, 0.006);
    vec3 colMid  = vec3(0.96, 0.55, 0.014);
    vec3 colTip  = vec3(1.00, 0.76, 0.048);

    float plantHueShift = (hash21(hit.plant.cellId + vec2(9.1, 4.3)) - 0.5) * 0.14;
    albedo = mix(colBase, colMid, smoothstep(0.0, 0.34, t));
    albedo = mix(albedo, colTip, smoothstep(0.62, 1.0, t));
    albedo.g = clamp(albedo.g + plantHueShift * 0.14, 0.15, 0.95);
    albedo *= mix(0.91, 1.06, veins * 0.65 + fineGrain * 0.35);

    microAO = mix(0.56, 1.0, smoothstep(0.0, 0.24, t));
    if (hit.t < 12.0) {
      vec3 radVec = rel - hit.plant.headFwd * q.z;
      vec3 tang = normalize(cross(hit.plant.headFwd, radVec + vec3(1e-4)));
      N = normalize(N + tang * (veins - 0.5) * 0.14);
    }

    sssTint = mix(vec3(1.00, 0.38, 0.015), vec3(1.00, 0.74, 0.06), smoothstep(0.1, 0.9, t));
    sssStrength = mix(0.62, 1.15, t) * (0.85 + 0.15 * (1.0 - veins)) * (1.0 - nightAmt * 0.75);
    roughness = 0.42; specStrength = 0.05; fuzzStrength = 0.36;
    canopyAO = mix(0.82, 1.0, canopyAO);
  }
  else if (hit.mat == MAT_CALYX) {
    vec3 rel = P - hit.plant.headPos;
    vec3 q = vec3(dot(rel, hit.plant.headRgt), dot(rel, hit.plant.headUp), dot(rel, hit.plant.headFwd));
    float rNorm = clamp(length(q.xy) / max(hit.plant.discR, 0.01), 0.0, 1.6);
    float mottle = fbm2(q.xy * 22.0 + hit.plant.cellId);
    albedo = mix(vec3(0.062, 0.128, 0.022), vec3(0.115, 0.195, 0.036), smoothstep(0.48, 1.32, rNorm) * 0.78 + mottle * 0.22);
    sssTint = vec3(0.24, 0.42, 0.035);
    sssStrength = mix(0.24, 0.58, smoothstep(0.45, 1.35, rNorm)) * (1.0 - nightAmt * 0.8);
    roughness = 0.76; specStrength = 0.025; fuzzStrength = 0.72;
    canopyAO = mix(0.85, 1.0, canopyAO);
  }
  else if (hit.mat == MAT_STALK) {
    float s = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height, 0.1), 0.0, 1.0);
    float ang = atan(P.z - hit.plant.basePos.z, P.x - hit.plant.basePos.x);
    float fibNoise = fbm2(vec2(ang * 4.0, s * 16.0) + hit.plant.cellId);
    albedo = mix(vec3(0.048, 0.078, 0.018), vec3(0.072, 0.132, 0.028), smoothstep(0.0, 0.75, s)) * mix(0.84, 1.16, fibNoise);
    sssTint = vec3(0.16, 0.28, 0.025);
    sssStrength = 0.18 * (1.0 - nightAmt * 0.8);
    roughness = 0.82; specStrength = 0.02; fuzzStrength = 0.70;
  }
  else if (hit.mat == MAT_LEAF) {
    float s = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height, 0.1), 0.0, 1.0);
    vec2 leafUV = (P.xz - hit.plant.basePos.xz) * 14.0;
    float mottle = fbm2(leafUV * 0.85 + hit.plant.cellId);
    float veinPattern = abs(sin((leafUV.x * 1.15 + leafUV.y * 0.72) * 3.8 + mottle * 2.8));
    float veins = smoothstep(0.14, 0.01, veinPattern);
    albedo = mix(vec3(0.044, 0.078, 0.016), vec3(0.024, 0.064, 0.013), smoothstep(0.15, 0.65, s)) * mix(0.82, 1.16, mottle);
    albedo = mix(albedo, vec3(0.062, 0.105, 0.022), veins * 0.42);
    if (flipped) albedo = mix(albedo, vec3(0.055, 0.095, 0.022), 0.35);
    sssTint = vec3(0.17, 0.27, 0.022);
    sssStrength = 0.38 * (1.0 - 0.45 * veins) * (1.0 - nightAmt * 0.8);
    roughness = 0.84; specStrength = 0.022; fuzzStrength = 0.32;
  }
  // =========================================================================
  // WORLD 1: PROVENCE LAVENDER
  // =========================================================================
  else if (hit.mat == MAT_LAV_BUSH) {
    float m = fbm2(P.xz * 12.0 + P.y * 9.0);
    float hNorm = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height * 0.6, 0.1), 0.0, 1.0);
    albedo = mix(vec3(0.045, 0.078, 0.056), vec3(0.115, 0.165, 0.128), smoothstep(0.1, 0.85, hNorm) * 0.65 + m * 0.35);
    microAO = mix(0.55, 1.0, smoothstep(0.05, 0.75, hNorm));
    sssTint = vec3(0.14, 0.24, 0.16);
    sssStrength = 0.24 * (1.0 - nightAmt * 0.75);
    roughness = 0.86; specStrength = 0.02; fuzzStrength = 0.58;
  }
  else if (hit.mat == MAT_LAV_SPIKE) {
    float hNorm = clamp((P.y - (hit.plant.basePos.y + hit.plant.height * 0.32)) / max(hit.plant.height * 0.68, 0.1), 0.0, 1.0);
    float buds = vnoise2(vec2(P.x * 48.0 + P.z * 32.0, P.y * 55.0));
    float varHue = hash21(hit.plant.cellId + vec2(3.3, 9.7));
    albedo = mix(vec3(0.24, 0.075, 0.58), vec3(0.46, 0.18, 0.84), smoothstep(0.12, 0.78, hNorm) * 0.72 + buds * 0.28);
    albedo = mix(albedo, vec3(0.68, 0.42, 0.96), smoothstep(0.62, 1.0, hNorm) * (0.45 + 0.55 * varHue));
    emissive = albedo * 0.045 * nightAmt;
    sssTint = vec3(0.74, 0.28, 1.05);
    sssStrength = 0.68 * (1.0 - nightAmt * 0.7);
    roughness = 0.68; specStrength = 0.03; fuzzStrength = 0.64;
    canopyAO = mix(0.78, 1.0, canopyAO);
  }
  // =========================================================================
  // WORLD 2: ALIEN BIOLUMINESCENT FLORA
  // =========================================================================
  else if (hit.mat == MAT_ALIEN_STEM) {
    float s = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height, 0.1), 0.0, 1.0);
    float vein = smoothstep(0.78, 0.96, sin(P.y * 28.0 + atan(P.z - hit.plant.basePos.z, P.x - hit.plant.basePos.x) * 6.0));
    albedo = mix(vec3(0.014, 0.045, 0.075), vec3(0.028, 0.115, 0.155), s);
    float species = hash21(hit.plant.cellId + vec2(5.1, 8.3));
    vec3 veinCol = mix(vec3(0.04, 0.95, 1.10), vec3(0.85, 0.18, 1.15), step(0.58, species));
    emissive = veinCol * (vein * 0.52 + smoothstep(0.75, 1.0, s) * 0.30);
    roughness = 0.34; specStrength = 0.08; fuzzStrength = 0.45;
  }
  else if (hit.mat == MAT_ALIEN_PETAL) {
    vec3 rel = P - hit.plant.headPos;
    float rNorm = clamp(length(rel) / max(hit.plant.headR * 1.1, 0.02), 0.0, 1.0);
    float species = hash21(hit.plant.cellId + vec2(5.1, 8.3));
    float pulse = 0.78 + 0.22 * sin(uTime * 1.8 + hit.plant.phase);

    vec3 pCyan   = mix(vec3(0.04, 0.42, 0.85), vec3(0.10, 1.35, 1.48), smoothstep(0.15, 0.95, rNorm));
    vec3 pOrchid = mix(vec3(0.45, 0.08, 0.82), vec3(1.48, 0.24, 1.25), smoothstep(0.15, 0.95, rNorm));
    vec3 pMint   = mix(vec3(0.05, 0.55, 0.52), vec3(0.28, 1.45, 0.92), smoothstep(0.15, 0.95, rNorm));

    vec3 bioCol = (species < 0.48) ? pCyan : ((species < 0.82) ? pOrchid : pMint);
    float ribs = 0.75 + 0.25 * sin(atan(rel.z, rel.x) * 24.0);
    albedo = bioCol * 0.32;
    emissive = bioCol * (0.58 + 0.95 * smoothstep(0.30, 1.0, rNorm)) * ribs * pulse;
    roughness = 0.28; specStrength = 0.12; fuzzStrength = 0.55;
    canopyAO = 1.0;
  }
  else if (hit.mat == MAT_ALIEN_CORE) {
    float species = hash21(hit.plant.cellId + vec2(5.1, 8.3));
    float pulse = 0.80 + 0.25 * sin(uTime * 2.6 + hit.plant.phase);
    vec3 coreGlow = (species < 0.55) ? vec3(0.35, 1.85, 2.10) : vec3(1.95, 0.48, 1.65);
    albedo = vec3(0.25);
    emissive = coreGlow * (1.75 * pulse);
    roughness = 0.18; specStrength = 0.15;
    canopyAO = 1.0;
  }
  // =========================================================================
  // WORLD 3: CRIMSON POPPY MEADOW (SILKY SCARLET PETALS + JET-BLACK HEARTS!)
  // =========================================================================
  else if (hit.mat == MAT_POPPY_PETAL) {
    vec3 rel = P - hit.plant.headPos;
    float rNorm = clamp(length(rel) / max(hit.plant.headR, 0.02), 0.0, 1.0);
    float crinkle = vnoise2(P.xz * 38.0 + P.y * 24.0 + hit.plant.cellId);
    float hueVar = hash21(hit.plant.cellId + vec2(6.2, -4.1));
    // Dark ink-black spot at petal base transitioning into blazing vermilion-crimson silk!
    vec3 baseSpot = vec3(0.035, 0.008, 0.010);
    vec3 deepRed  = mix(vec3(0.76, 0.032, 0.018), vec3(0.92, 0.068, 0.022), hueVar);
    vec3 brightVerm = vec3(1.00, 0.125, 0.028);
    albedo = mix(baseSpot, deepRed, smoothstep(0.18, 0.36, rNorm));
    albedo = mix(albedo, brightVerm, smoothstep(0.50, 0.95, rNorm) * (0.65 + 0.35 * crinkle));
    // Translucent ruby stained-glass backlight!
    sssTint = vec3(1.18, 0.09, 0.03);
    sssStrength = 1.18 * smoothstep(0.22, 0.78, rNorm) * (1.0 - nightAmt * 0.75);
    roughness = 0.36; specStrength = 0.06; fuzzStrength = 0.34;
    canopyAO = mix(0.84, 1.0, canopyAO);
  }
  else if (hit.mat == MAT_POPPY_CENTER) {
    float grain = vnoise2(P.xz * 90.0 + P.y * 90.0);
    albedo = mix(vec3(0.012, 0.010, 0.014), vec3(0.055, 0.062, 0.025), smoothstep(0.55, 0.9, grain));
    roughness = 0.92; specStrength = 0.02; fuzzStrength = 0.65;
  }
  // =========================================================================
  // WORLD 4: DUTCH STRIPED TULIP FIELDS (WAXY LANCE LEAVES + RAINBOW ROWS!)
  // =========================================================================
  else if (hit.mat == MAT_TULIP_LEAF) {
    float s = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height, 0.1), 0.0, 1.0);
    float streak = sin((P.x + P.z) * 45.0) * 0.5 + 0.5;
    // Authentic waxy glaucous blue-green tulip foliage!
    albedo = mix(vec3(0.035, 0.095, 0.065), vec3(0.078, 0.185, 0.118), s * 0.75 + streak * 0.25);
    sssTint = vec3(0.14, 0.32, 0.18);
    sssStrength = 0.28 * (1.0 - nightAmt * 0.8);
    roughness = 0.44; specStrength = 0.055; fuzzStrength = 0.22;
  }
  else if (hit.mat == MAT_TULIP_PETAL) {
    float uCup = clamp((P.y - hit.plant.headPos.y) / max(hit.plant.headR * 1.65, 0.02), 0.0, 1.0);
    vec3 rowCol = getTulipBandColor(hit.plant.cellCenter.x);
    float varShade = 0.90 + 0.20 * hash21(hit.plant.cellId + vec2(4.4, 7.1));
    // Satiny waxy tulip petal gradient (richer deep base -> luminous translucent rim!)
    albedo = mix(rowCol * 0.62, min(rowCol * 1.15, vec3(1.0)), smoothstep(0.12, 0.88, uCup)) * varShade;
    sssTint = rowCol * 1.05;
    sssStrength = 0.72 * (0.45 + 0.55 * uCup) * (1.0 - nightAmt * 0.75);
    roughness = 0.32; specStrength = 0.075; fuzzStrength = 0.26;
    canopyAO = mix(0.84, 1.0, canopyAO);
  }
  // =========================================================================
  // WORLD 5: DANDELION WISH MEADOW (LUMINOUS BACKLIT WHITE GOSSAMER GLOBES!)
  // =========================================================================
  else if (hit.mat == MAT_DAND_PUFF) {
    vec3 dirH = normalize(P - hit.plant.headPos + vec3(1e-5));
    float pappus = vnoise2(vec2(atan(dirH.z, dirH.x) * 14.0, dirH.y * 28.0) + hit.plant.cellId);
    float fineFib = sin(dirH.x * 64.0) * cos(dirH.y * 64.0) * sin(dirH.z * 64.0) * 0.5 + 0.5;
    // Airy pearlescent ivory-white dandelion seed puffball with luminous backlit cotton halo!
    albedo = mix(vec3(0.76, 0.74, 0.68), vec3(0.99, 0.98, 0.95), pappus * 0.6 + fineFib * 0.4);
    emissive = vec3(0.06, 0.08, 0.11) * nightAmt; // Soft moonlit silver sheen at night!
    sssTint = vec3(1.05, 0.98, 0.86);
    sssStrength = 1.25 * (1.0 - nightAmt * 0.55);
    fuzzTint = mix(vec3(1.15, 1.05, 0.88), vec3(0.78, 0.88, 1.10), nightAmt);
    fuzzStrength = 1.45; // Glowing silky white cotton-pappus rim!
    roughness = 0.88; specStrength = 0.02;
    canopyAO = 1.0;
  }
  else if (hit.mat == MAT_DAND_GOLD) {
    float fluff = vnoise2(P.xz * 48.0 + hit.plant.cellId);
    albedo = mix(vec3(0.92, 0.58, 0.015), vec3(1.0, 0.82, 0.055), fluff);
    sssTint = vec3(1.0, 0.72, 0.06);
    sssStrength = 0.65 * (1.0 - nightAmt * 0.75);
    roughness = 0.62; specStrength = 0.03; fuzzStrength = 0.52;
  }
  // =========================================================================
  // TRAILS & SOIL + ORGANIC PLANAR-REFLECTIVE RAINWATER PUDDLES (ALL 6 WORLDS!)
  // =========================================================================
  else if (hit.mat == MAT_PATH || hit.mat == MAT_SOIL) {
    float dPath = abs(P.x - pathCenterX(P.z));
    float pathMask = 1.0 - smoothstep(0.68, 1.32, dPath);
    vec2 pud = puddleField(P.xz);
    float waterDepth = pud.x;
    float dampHalo   = pud.y;

    float nLarge = fbm2(P.xz * 0.42);
    float nMed   = fbm2(P.xz * 2.6);
    float nFine  = fbm2(P.xz * 12.5);
    float pebble = smoothstep(0.75, 0.91, vnoise2(FBM_ROT * P.xz * 16.0));

    vec3 dryDirt;
    vec3 darkLoam;
    if (wid == WORLD_LAVENDER) {
      dryDirt = mix(vec3(0.36, 0.31, 0.25), vec3(0.50, 0.44, 0.36), nLarge * 0.5 + nMed * 0.5);
      dryDirt = mix(dryDirt, vec3(0.62, 0.56, 0.48), pebble * 0.45);
      darkLoam = mix(vec3(0.16, 0.12, 0.085), vec3(0.25, 0.18, 0.12), nMed);
    } else if (wid == WORLD_ALIEN) {
      dryDirt = mix(vec3(0.032, 0.056, 0.082), vec3(0.062, 0.105, 0.145), nLarge * 0.5 + nMed * 0.5);
      dryDirt = mix(dryDirt, vec3(0.12, 0.24, 0.32), pebble * 0.35);
      darkLoam = mix(vec3(0.012, 0.028, 0.048), vec3(0.024, 0.058, 0.085), nMed);
      float myc = smoothstep(0.76, 0.92, fbm2(P.xz * 3.8 + vec2(1.4, -3.2))) * (1.0 - pathMask);
      emissive += vec3(0.04, 0.42, 0.55) * myc * 0.45;
    } else if (wid == WORLD_POPPY) {
      // Sun-baked warm Tuscan terracotta gravel lane
      dryDirt = mix(vec3(0.24, 0.135, 0.075), vec3(0.36, 0.21, 0.115), nLarge * 0.5 + nMed * 0.5);
      dryDirt = mix(dryDirt, vec3(0.45, 0.31, 0.20), pebble * 0.42);
      darkLoam = mix(vec3(0.055, 0.062, 0.022), vec3(0.105, 0.115, 0.036), nMed);
    } else if (wid == WORLD_TULIP) {
      // Rich dark Holland polder peat & damp sandy brick-path
      dryDirt = mix(vec3(0.16, 0.12, 0.085), vec3(0.24, 0.18, 0.13), nLarge * 0.5 + nMed * 0.5);
      dryDirt = mix(dryDirt, vec3(0.32, 0.25, 0.19), pebble * 0.36);
      darkLoam = mix(vec3(0.032, 0.024, 0.018), vec3(0.065, 0.048, 0.032), nMed);
    } else if (wid == WORLD_DANDELION) {
      // Soft mossy green meadow floor & light sandy woodland footpath
      dryDirt = mix(vec3(0.25, 0.21, 0.15), vec3(0.36, 0.31, 0.23), nLarge * 0.5 + nMed * 0.5);
      dryDirt = mix(dryDirt, vec3(0.46, 0.42, 0.34), pebble * 0.38);
      darkLoam = mix(vec3(0.035, 0.082, 0.026), vec3(0.068, 0.135, 0.042), nMed);
    } else {
      dryDirt = mix(vec3(0.175, 0.118, 0.068), vec3(0.265, 0.182, 0.106), nLarge * 0.55 + nMed * 0.45);
      dryDirt = mix(dryDirt, vec3(0.34, 0.255, 0.17), pebble * 0.38);
      darkLoam = mix(vec3(0.048, 0.032, 0.017), vec3(0.092, 0.062, 0.032), nMed);
      float mulch = smoothstep(0.60, 0.82, fbm2(P.xz * 6.5 + vec2(3.1, -2.4)));
      darkLoam = mix(darkLoam, vec3(0.15, 0.098, 0.038), mulch * 0.42);
    }

    float rut = smoothstep(0.32, 0.04, abs(dPath - 0.30));
    dryDirt *= mix(1.0, 0.86, rut * 0.42);
    vec3 wetDirt = dryDirt * vec3(0.36, 0.34, 0.32);
    dryDirt = mix(dryDirt, wetDirt, dampHalo);
    albedo = mix(darkLoam, dryDirt, pathMask) * mix(0.88, 1.12, nFine);

    if (hit.t < 24.0 && waterDepth < 0.15) {
      float eps = 0.025;
      float b0 = fbm2(P.xz * 5.2);
      float bx = fbm2((P.xz + vec2(eps, 0.0)) * 5.2);
      float bz = fbm2((P.xz + vec2(0.0, eps)) * 5.2);
      float bumpAmt = (1.0 - smoothstep(10.0, 24.0, hit.t)) * 0.028 * (1.0 - dampHalo * 0.5);
      N = normalize(N + vec3(b0 - bx, 0.0, b0 - bz) * (bumpAmt / eps));
    }

    roughness = mix(0.94, 0.22, dampHalo * 0.85);
    specStrength = mix(0.018, 0.048, dampHalo);
    canopyAO = mix(0.42, 0.98, pathMask);

    if (waterDepth > 0.01 && hit.t < 42.0) {
      vec2 windDrift = P.xz * 7.8 + vec2(-uTime * (1.05 + 0.45 * uWind), -uTime * 0.62);
      float ripX = (vnoise2(windDrift) - 0.5) * 0.028 + (vnoise2(windDrift * 2.7 + 4.1) - 0.5) * 0.014;
      float ripZ = (vnoise2(windDrift + vec2(7.3, -2.9)) - 0.5) * 0.028 + (vnoise2(windDrift * 2.3 - 5.2) - 0.5) * 0.014;
      vec2 rippleSlope = vec2(ripX, ripZ) * (0.45 + 0.65 * uWind) * smoothstep(0.0, 0.35, waterDepth);

      if (uSplash.w > 0.01) {
        float age = uTime - uSplash.z;
        if (age > 0.0 && age < 2.6) {
          vec2 toSp = P.xz - uSplash.xy;
          float dSp = length(toSp);
          float ringR = age * 1.15;
          float env = exp(-abs(dSp - ringR) * 5.0) * exp(-age * 1.2) * uSplash.w;
          float wave = cos((dSp - ringR) * 32.0) * env * 0.16;
          if (dSp > 1e-4) rippleSlope += (toSp / dSp) * wave;
        }
      }

      vec3 waterN = normalize(vec3(rippleSlope.x, 1.0, rippleSlope.y));
      vec3 reflDir = reflect(rd, waterN);
      reflDir.y = max(reflDir.y, 0.004);
      reflDir = normalize(reflDir);

      vec3 planarRefl = tracePuddleReflection(P + vec3(0.0, 0.025, 0.0), reflDir, wid, Lsun, Lmoon, uTime, uWind, zero);

      vec3 waterH = normalize(L + V);
      float wNdotH = max(dot(waterN, waterH), 0.0);
      planarRefl += keyCol * pow(wNdotH, 320.0) * 14.0 * sh.x * 0.30;

      vec3 submergedBed = albedo * (keyCol * max(dot(N, L), 0.0) * sh.x / PI + skyHor * 0.45);
      submergedBed = mix(submergedBed, vec3(0.03, 0.03, 0.03) * (1.0 - nightAmt * 0.65), waterDepth * 0.45);
      submergedBed += evalHeadlampLight(P, waterN, vec3(0.42, 0.36, 0.28)) + evalPortalSpillLight(P, waterN, vec3(0.6));

      float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(waterN, V), 0.0), 4.6);
      float puddleBlend = smoothstep(0.01, 0.26, waterDepth);
      vec3 waterCol = mix(submergedBed, planarRefl, clamp(fresnel * 1.12, 0.15, 0.96));

      if (uLampPower > 0.01) {
        vec3 toL = normalize(uLampPos - P);
        float lSpec = pow(max(dot(waterN, normalize(toL + V)), 0.0), 80.0);
        waterCol += vec3(1.0, 0.78, 0.42) * lSpec * uLampPower * 1.05 / (1.0 + 0.06 * hit.t * hit.t);
      }

      float ndlDry = max(dot(N, L), 0.0);
      vec3 dryLit = (albedo / PI) * keyCol * ndlDry * sh.x
                  + albedo * mix(groundBounce, skyHor * 0.62, 0.5 + 0.5 * N.y) * canopyAO
                  + evalHeadlampLight(P, N, albedo)
                  + evalPortalSpillLight(P, N, albedo)
                  + emissive;

      vec3 finalGround = mix(dryLit, waterCol, puddleBlend);
      return applyWorldHaze(finalGround, hit.t, rd, ro, wid, Lsun, Lmoon);
    }
  }
  // =========================================================================
  // VERGE GRASS
  // =========================================================================
  else if (hit.mat == MAT_GRASS) {
    float gHeight = clamp((P.y - gH) / 0.28, 0.0, 1.0);
    float dryVar = fbm2(P.xz * 2.2);
    if (wid == WORLD_ALIEN) {
      albedo = mix(vec3(0.012, 0.048, 0.065), vec3(0.025, 0.15, 0.19), gHeight);
      emissive = vec3(0.04, 0.55, 0.68) * smoothstep(0.55, 1.0, gHeight) * (0.35 + 0.65 * dryVar);
    } else if (wid == WORLD_LAVENDER) {
      albedo = mix(vec3(0.052, 0.085, 0.058), vec3(0.18, 0.19, 0.13), smoothstep(0.15, 0.95, gHeight));
      sssTint = vec3(0.24, 0.26, 0.16);
      sssStrength = 0.35 * gHeight * (1.0 - nightAmt * 0.8);
    } else if (wid == WORLD_DANDELION) {
      albedo = mix(vec3(0.032, 0.095, 0.024), vec3(0.095, 0.21, 0.055), smoothstep(0.15, 0.95, gHeight));
      sssTint = vec3(0.22, 0.36, 0.08);
      sssStrength = 0.48 * gHeight * (1.0 - nightAmt * 0.8);
    } else {
      albedo = mix(vec3(0.026, 0.056, 0.012), mix(vec3(0.068, 0.115, 0.020), vec3(0.22, 0.16, 0.042), dryVar), smoothstep(0.15, 0.95, gHeight));
      sssTint = mix(vec3(0.16, 0.25, 0.024), vec3(0.50, 0.34, 0.05), dryVar);
      sssStrength = 0.44 * gHeight * (1.0 - nightAmt * 0.8);
    }
    roughness = 0.78; fuzzStrength = 0.28;
    canopyAO = mix(0.44, 0.90, gHeight);
  }
  // =========================================================================
  // SEAMLESS ROLLING FAR CANOPY (54m -> 520m) FOR ALL 6 WORLDS!
  // =========================================================================
  else if (hit.mat == MAT_FAR_CANOPY) {
    float fieldPatch = fbm2(P.xz * 0.028 + vec2(4.2, -1.7));
    float windWave = sin(dot(P.xz, vec2(0.16, 0.11)) - uTime * (1.2 + 0.4 * uWind)) * 0.5 + 0.5;

    if (wid == WORLD_LAVENDER) {
      float furrow = 0.5 + 0.5 * cos(P.x * (PI / CELL_X));
      vec3 troughSage = vec3(0.065, 0.095, 0.072);
      vec3 ridgePurp  = mix(vec3(0.28, 0.10, 0.62), vec3(0.54, 0.26, 0.88), fieldPatch * 0.6 + windWave * 0.4);
      albedo = mix(troughSage, ridgePurp, smoothstep(0.20, 0.78, furrow));
      emissive = ridgePurp * 0.04 * nightAmt;
      sssTint = vec3(0.68, 0.26, 0.98);
      sssStrength = 0.55 * furrow * (1.0 - nightAmt * 0.8);
      roughness = 0.76; fuzzStrength = 0.35;
      N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.55));
      canopyAO = mix(0.72, 1.0, 0.5 + 0.5 * N.y);
    } else if (wid == WORLD_ALIEN) {
      vec2 aCell = floor(P.xz / 1.1);
      vec4 ah = hash24(aCell + vec2(17.1, -29.3));
      float dBlob = length(fract(P.xz / 1.1) - 0.5 - (ah.xy - 0.5) * 0.45);
      float glowDot = smoothstep(0.28, 0.06, dBlob) * step(0.45, ah.w);
      vec3 farGlowCol = mix(vec3(0.08, 1.15, 1.35), vec3(1.25, 0.20, 1.25), step(0.55, ah.z));
      albedo = mix(vec3(0.012, 0.036, 0.058), vec3(0.024, 0.068, 0.095), fieldPatch);
      emissive = farGlowCol * (glowDot * 0.85 + 0.14 * fieldPatch);
      roughness = 0.68; fuzzStrength = 0.25;
      N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.6));
      canopyAO = 0.9;
    } else if (wid == WORLD_POPPY) {
      // Sweeping vermilion-scarlet poppy sea dotted across warm olive-gold meadow hills!
      float bloomNoise = fbm2(P.xz * 0.55);
      vec3 meadowG = mix(vec3(0.055, 0.095, 0.024), vec3(0.16, 0.14, 0.042), fieldPatch);
      vec3 scarlet = mix(vec3(0.78, 0.045, 0.022), vec3(0.98, 0.13, 0.032), windWave * 0.5 + bloomNoise * 0.5);
      float redAmt = smoothstep(0.28, 0.72, bloomNoise + 0.18 * fieldPatch);
      albedo = mix(meadowG, scarlet, redAmt * 0.86);
      sssTint = vec3(1.05, 0.10, 0.03);
      sssStrength = 0.85 * redAmt * (1.0 - nightAmt * 0.8);
      roughness = 0.72; fuzzStrength = 0.30;
      N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.55));
      canopyAO = mix(0.74, 1.0, 0.5 + 0.5 * N.y);
    } else if (wid == WORLD_TULIP) {
      // Iconic Keukenhof Holland rainbow color-striped tulip rows stretching to the horizon!
      float furrow = 0.5 + 0.5 * cos(P.x * (PI / (CELL_X * 1.5)));
      vec3 tulipCol = getTulipBandColor(P.x);
      vec3 leafCol = vec3(0.045, 0.115, 0.075);
      albedo = mix(leafCol, tulipCol, smoothstep(0.22, 0.75, furrow) * (0.78 + 0.22 * windWave));
      sssTint = tulipCol * 0.9;
      sssStrength = 0.58 * furrow * (1.0 - nightAmt * 0.8);
      roughness = 0.58; fuzzStrength = 0.24;
      N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.55));
      canopyAO = mix(0.76, 1.0, 0.5 + 0.5 * N.y);
    } else if (wid == WORLD_DANDELION) {
      // Luminous snow-dusted emerald meadow shimmering with gossamer white dandelion clocks!
      float puffDens = fbm2(P.xz * 0.62);
      vec3 emerald = mix(vec3(0.045, 0.125, 0.032), vec3(0.11, 0.20, 0.055), fieldPatch);
      vec3 pearlW  = vec3(0.95, 0.95, 0.90);
      float whiteAmt = smoothstep(0.32, 0.74, puffDens + 0.12 * windWave);
      albedo = mix(emerald, pearlW, whiteAmt * 0.72);
      emissive = pearlW * 0.03 * whiteAmt * nightAmt;
      sssTint = vec3(1.0, 0.96, 0.86);
      sssStrength = 0.92 * whiteAmt * (1.0 - nightAmt * 0.65);
      fuzzStrength = 0.85 * whiteAmt;
      roughness = 0.82;
      N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.55));
      canopyAO = mix(0.78, 1.0, 0.5 + 0.5 * N.y);
    } else {
      int iz = int(floor(P.z / CELL_Z));
      float rowShift = rowShiftForZ(iz);
      float sx = P.x / CELL_X + rowShift;
      int ix = int(floor(sx));
      vec2 cc = vec2((float(ix) + 0.5 - rowShift) * CELL_X, (float(iz) + 0.5) * CELL_Z);
      vec4 h1 = hash24(vec2(ix, iz));
      vec4 h2 = hash24(vec2(ix, iz) + vec2(137.3, -251.7));

      vec2 flowerXZ = cc + (h1.xy - 0.5) * vec2(0.24, 0.22);
      float distF = length(P.xz - flowerXZ);
      float fR = mix(0.26, 0.35, h2.z);

      float aa = clamp(hit.t * 0.0045, 0.03, 0.42);
      float bloomMask = 1.0 - smoothstep(fR - aa, fR + aa, distF);
      float discMask  = 1.0 - smoothstep(fR * 0.38 - aa, fR * 0.45 + aa, distF);
      float macroBlend = smoothstep(95.0, 230.0, hit.t);

      float edgeWall = 1.0 - smoothstep(0.55, 0.88, N.y);
      float relH = clamp((P.y - gH) / 1.75, 0.0, 1.0);
      float topBloomBand = smoothstep(0.58, 0.92, relH);

      vec3 farFoliage = mix(vec3(0.028, 0.068, 0.014), vec3(0.052, 0.098, 0.020), fieldPatch);
      vec3 farPetal   = mix(vec3(0.92, 0.50, 0.015), vec3(1.00, 0.72, 0.040), h2.x * 0.6 + windWave * 0.4);
      vec3 farDisc    = vec3(0.062, 0.032, 0.012);

      vec3 detailedCanopy = mix(farFoliage, farPetal, bloomMask * 0.95);
      detailedCanopy = mix(detailedCanopy, farDisc, discMask * 0.62);

      float goldenDensity = clamp(0.52 + 0.18 * fieldPatch + 0.08 * windWave, 0.35, 0.78);
      vec3 macroCanopy = mix(farFoliage, farPetal, goldenDensity);
      albedo = mix(detailedCanopy, macroCanopy, macroBlend);

      if (edgeWall > 0.01) {
        vec3 wallCol = mix(farFoliage * 0.9, mix(farFoliage, farPetal, 0.72), topBloomBand);
        albedo = mix(albedo, wallCol, edgeWall);
      }

      float goldenRatio = mix(bloomMask, goldenDensity, macroBlend);
      sssTint = mix(vec3(0.18, 0.30, 0.025), vec3(1.00, 0.64, 0.04), goldenRatio);
      sssStrength = mix(0.35, 1.05, goldenRatio) * (1.0 - nightAmt * 0.85);
      roughness = 0.72; fuzzStrength = 0.28;
      N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.55));
      canopyAO = mix(0.76, 1.0, 0.5 + 0.5 * N.y);
    }
  }

  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  float directVis = sh.x;
  vec3 diffDirect = (albedo / PI) * keyCol * NdotL * directVis;

  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / max(PI * denom * denom, 1e-4);
  float F = specStrength + (1.0 - specStrength) * pow(1.0 - VdotH, 5.0);
  vec3 specDirect = keyCol * (D * F * 0.25 * NdotL * directVis);

  vec3 sssLight = vec3(0.0);
  vec3 dappledGold = vec3(0.0);
  if (!isAlien) {
    float viewSun = pow(clamp(dot(rd, Lsun + N * 0.20), 0.0, 1.0), 3.2);
    float backWrap = max(0.0, dot(-N, Lsun)) * 0.72 + 0.28 * max(0.0, 1.0 - NdotL);
    float sssShadow = max(directVis, sh.y * 0.65);
    sssLight = sssTint * getSunColor(Lsun) * sssStrength * (0.28 * backWrap + 0.85 * viewSun) * sssShadow;
    dappledGold = albedo * vec3(1.0, 0.58, 0.08) * sh.y * 0.26 * (1.0 - directVis) * (1.0 - nightAmt);
  }

  float rim = pow(1.0 - NdotV, 3.4);
  float backAlign = 0.28 + 0.72 * pow(clamp(dot(rd, L) * 0.5 + 0.5, 0.0, 1.0), 2.4);
  vec3 fuzzLight = fuzzTint * keyCol * 0.24 * fuzzStrength * rim * backAlign * max(directVis, 0.25);

  float skyWeight = clamp(0.5 + 0.5 * N.y, 0.0, 1.0);
  vec3 skyIrradiance = mix(skyHor * 0.62, skyTop * 0.98, smoothstep(0.0, 1.0, skyWeight));
  skyIrradiance += isAlien ? vec3(0.025, 0.08, 0.12) : (vec3(0.020, 0.032, 0.068) * nightAmt);
  vec3 ambient = albedo * mix(groundBounce, skyIrradiance, skyWeight) * canopyAO * microAO;

  vec3 lampLight = evalHeadlampLight(P, N, albedo);
  vec3 portalLight = evalPortalSpillLight(P, N, albedo);

  vec3 col = (diffDirect + specDirect) * microAO + sssLight + dappledGold + fuzzLight + ambient + lampLight + portalLight + emissive;
  col = applyWorldHaze(col, hit.t, rd, ro, wid, Lsun, Lmoon);

  return col;
}

void main() {
  int zero = min(uFrame, 0);
  vec2 uv = (gl_FragCoord.xy + uJitter) / uResolution;
  vec2 ndc = uv * 2.0 - 1.0;

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalfFov = tan(0.5 * uFov);

  vec3 rd = normalize(
    uCamFwd +
    ndc.x * aspect * tanHalfFov * uCamRight +
    ndc.y * tanHalfFov * uCamUp
  );
  vec3 ro = uCamPos;
  vec3 sunDir = normalize(uSunDir);
  vec3 moonDir = normalize(uMoonDir);
  vec3 destSun = normalize(uDestSunDir);
  vec3 destMoon = normalize(uDestMoonDir);

  bool throughPortal = false;
  bool hitPortalFrame = false;
  float tPortal = 1e9;
  vec4 pEval = vec4(1e6);

  if (uPortalInfo.x > 0.5 && uPortalInfo.z > 0.02) {
    float tP = intersectPortalPlane(ro, rd, uPortalPos, uPortalBasis);
    if (tP > 0.04 && tP < 160.0) {
      vec3 hp = ro + rd * tP;
      pEval = evalPortalArch(hp, uPortalPos, uPortalBasis);
      if (pEval.x < 0.0) {
        throughPortal = true;
        tPortal = tP;
      } else if (pEval.x < 0.195) {
        hitPortalFrame = true;
        tPortal = tP;
      }
    }
  }

  // Single non-unrolled 2-pass loop keeps traceScene instantiated ONCE in HLSL/Metal!
  HitInfo hit;
  hit.hit = false;
  hit.t = 5000.0;
  hit.mat = MAT_SKY;
  hit.worldId = uWorldId;

  vec3 curRo = ro;
  vec3 curRd = rd;
  int curWorld = uWorldId;
  vec3 curSun = sunDir;
  vec3 curMoon = moonDir;
  float tOffset = 0.0;
  bool crossedPortal = false;

  for (int pass = zero; pass < 2; pass++) {
    float segMax = (pass == 0 && (throughPortal || hitPortalFrame)) ? tPortal : 520.0;
    HitInfo segHit = traceScene(curRo, curRd, curWorld, curSun, uTime, uWind, segMax, zero);

    if (segHit.hit) {
      hit = segHit;
      hit.t = tOffset + segHit.t;
      break;
    }

    if (pass == 0 && hitPortalFrame) {
      hit.hit = true;
      hit.mat = MAT_PORTAL_FRAME;
      hit.t = tPortal;
      hit.pos = ro + rd * tPortal;
      hit.worldId = uWorldId;
      break;
    }

    if (pass == 0 && throughPortal) {
      crossedPortal = true;
      tOffset = tPortal;
      curRo = ro + rd * (tPortal + 0.015);
      float rimProximity = smoothstep(-0.18, 0.0, pEval.x);
      float shWave = sin(pEval.z * 14.0 - uTime * 5.0 + pEval.y * 8.0) * 0.010 * rimProximity;
      curRd = normalize(rd + vec3(shWave, shWave * 0.6, 0.0));
      curWorld = int(uPortalInfo.y + 0.5);
      curSun = destSun;
      curMoon = destMoon;
    } else {
      break;
    }
  }

  vec3 color;
  float depthOut;

  if (hit.hit && hit.mat == MAT_PORTAL_FRAME) {
    color = shadePortalFrame(hit.pos, rd, hit.t, pEval, sunDir, moonDir, uWorldId);
    depthOut = hit.t;
  } else if (hit.hit) {
    color = shadeHit(hit, ro, curRd, curSun, curMoon, zero);
    depthOut = hit.t;
  } else {
    color = renderWorldSky(curRd, curWorld, curSun, curMoon, uTime, true);
    depthOut = 5000.0;
  }

  if (crossedPortal) {
    float rimGlow = smoothstep(-0.24, 0.0, pEval.x);
    float innerPulse = 0.72 + 0.28 * sin(pEval.z * 5.0 - uTime * 3.8 + abs(pEval.y) * 3.0);
    vec3 pGlow = mix(getPortalGlowColor(uPortalInfo.y), getPortalAccentColor(uPortalInfo.y), 0.35 * innerPulse);
    color += pGlow * (rimGlow * rimGlow * 1.45 * uPortalInfo.z);
  }

  color = max(color, vec3(0.0));
  if (any(isnan(color)) || any(isinf(color))) color = vec3(0.0);

  if (uHdrMode == 0) {
    color = color / (1.0 + color);
    depthOut = clamp(depthOut / 500.0, 0.0, 1.0);
  }

  fragColor = vec4(color, depthOut);
}
`;
  };
})(window);

/**
 * Pass 1 World Fragment Shader (`SceneWorld`):
 * Pure serene sunflower valley across all 24 hours:
 * - Dawn, Sunny Day, Molten Golden Hour, Violet Twilight & Starry Moonlit Night!
 * - Rainwater puddles with organic ragged shorelines, breeze ripples, tire splash ripples &
 *   TRUE PLANAR REFLECTIONS (mirroring sunflowers, stalks, clouds, sun, stars & moon!)
 * - Cozy warm tungsten vintage bicycle headlamp beam illuminating dirt trail & puddles at night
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

uniform vec3  uSunDir;
uniform vec3  uMoonDir;
uniform float uWind;
uniform int   uHdrMode;

// Puddle tire splash ripple: (worldX, worldZ, splashTime, intensity)
uniform vec4  uSplash;

// Vintage Bicycle Headlamp spotlight (world origin, forward dir, intensity)
uniform vec3  uLampPos;
uniform vec3  uLampDir;
uniform float uLampPower;

${NS.COMMON_GLSL}
${NS.SUNFLOWER_GLSL}

vec3 computeHitNormal(HitInfo hit, int zero) {
  vec3 P = hit.pos;
  if (hit.mat >= MAT_STALK && hit.mat <= MAT_PETAL) {
    return calcPlantNormal(P, hit.plant, hit.lod, uTime, uWind, hit.t, zero);
  }
  if (hit.mat == MAT_GRASS) {
    vec2 cell = floor(P.xz / 0.14) * 0.14 + 0.07;
    return normalize(vec3(P.x - cell.x, 0.72, P.z - cell.y));
  }
  if (hit.mat == MAT_FAR_CANOPY) {
    float eps = clamp(0.14 + hit.t * 0.005, 0.14, 1.8);
    float hL = farCanopySurfaceH(P.xz - vec2(eps, 0.0));
    float hR = farCanopySurfaceH(P.xz + vec2(eps, 0.0));
    float hD = farCanopySurfaceH(P.xz - vec2(0.0, eps));
    float hU = farCanopySurfaceH(P.xz + vec2(0.0, eps));
    return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
  }
  return terrainNormal(P.xz, clamp(0.02 * hit.t, 0.02, 0.20));
}

// Warm Vintage Tungsten Bicycle Headlamp Spotlight Contribution (glows warmly at dusk & night!)
vec3 evalHeadlampLight(vec3 P, vec3 N, vec3 albedo) {
  if (uLampPower <= 0.01) return vec3(0.0);
  vec3 toP = P - uLampPos;
  float dist = length(toP);
  if (dist > 26.0 || dist < 0.15) return vec3(0.0);
  vec3 Ldir = toP / dist;
  float cone = smoothstep(0.70, 0.96, dot(Ldir, normalize(uLampDir)));
  float atten = 1.0 / (1.0 + 0.085 * dist * dist);
  float ndl = max(dot(N, -Ldir), 0.15);
  return albedo * vec3(1.0, 0.76, 0.38) * (cone * atten * ndl * uLampPower * 4.8);
}

// ---------------------------------------------------------------------------
// Physically-Inspired 24-Hour Botanical Shading + Planar-Reflective Puddles
// ---------------------------------------------------------------------------
vec3 shadeHit(HitInfo hit, vec3 ro, vec3 rd, vec3 sunDir, vec3 moonDir, int zero) {
  vec3 P = hit.pos;
  vec3 N = computeHitNormal(hit, zero);

  bool flipped = false;
  if (dot(N, rd) > 0.0 && (hit.mat == MAT_PETAL || hit.mat == MAT_LEAF || hit.mat == MAT_GRASS)) {
    N = -N;
    flipped = true;
  }

  vec3 V = -rd;
  vec3 Lsun = normalize(sunDir);
  vec3 Lmoon = normalize(moonDir);
  float nightAmt = getNightFactor(Lsun);

  // Seamless primary light transition from Sun -> Moon for shadow & specular!
  vec3 L = (nightAmt > 0.6) ? Lmoon : Lsun;
  vec3 keyCol = getSunColor(Lsun) + getMoonColor(Lsun);
  vec3 H = normalize(L + V);

  vec3 skyTop = getSkyZenithColor(Lsun);
  vec3 skyHor = getSkyHorizonColor(Lsun, dot(N, Lsun));
  vec3 groundBounce = mix(
    vec3(0.17, 0.115, 0.042) * mix(0.6, 1.15, smoothstep(0.03, 0.22, Lsun.y)),
    vec3(0.012, 0.018, 0.036),
    nightAmt
  );

  vec2 sh = vec2(1.0, 0.0);
  if (hit.t < 44.0 && L.y > 0.02) {
    vec3 shadowBias = N * clamp(0.008 + 0.0008 * hit.t, 0.008, 0.04) + L * 0.014;
    sh = traceSunShadow(P + shadowBias, L, uTime, uWind, zero);
  } else if (hit.t >= 44.0) {
    float hSelf = farCanopySurfaceH(P.xz + L.xz * 14.0);
    float slopeOcc = smoothstep(-0.5, 2.4, (P.y + L.y * 14.0) - hSelf);
    sh.x = mix(0.38, 1.0, slopeOcc);
  }

  float gH = terrainH(P.xz);
  float aboveGround = max(P.y - gH, 0.0);
  float canopyAO = mix(0.34, 1.0, smoothstep(0.0, 1.45, aboveGround));

  vec3 albedo = vec3(0.5);
  vec3 sssTint = vec3(0.0);
  float sssStrength = 0.0;
  float roughness = 0.72;
  float specStrength = 0.04;
  float fuzzStrength = 0.0;
  vec3 fuzzTint = mix(vec3(1.0, 0.85, 0.55), vec3(0.45, 0.62, 0.95), nightAmt);
  float microAO = 1.0;

  // 1. CENTRAL SEED DISC (Vibrant 3-Zone Fibonacci Spiral Capitulum)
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

    roughness = 0.82;
    specStrength = 0.035;
    fuzzStrength = 0.46;
    canopyAO = mix(0.82, 1.0, canopyAO);
  }
  // 2. SUNFLOWER RAY PETALS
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
    roughness = 0.42;
    specStrength = 0.05;
    fuzzStrength = 0.36;
    canopyAO = mix(0.82, 1.0, canopyAO);
  }
  // 3. PLUMP GREEN RECEPTACLE & CALYX BRACTS
  else if (hit.mat == MAT_CALYX) {
    vec3 rel = P - hit.plant.headPos;
    vec3 q = vec3(dot(rel, hit.plant.headRgt), dot(rel, hit.plant.headUp), dot(rel, hit.plant.headFwd));
    float rNorm = clamp(length(q.xy) / max(hit.plant.discR, 0.01), 0.0, 1.6);
    float mottle = fbm2(q.xy * 22.0 + hit.plant.cellId);
    albedo = mix(vec3(0.062, 0.128, 0.022), vec3(0.115, 0.195, 0.036), smoothstep(0.48, 1.32, rNorm) * 0.78 + mottle * 0.22);
    sssTint = vec3(0.24, 0.42, 0.035);
    sssStrength = mix(0.24, 0.58, smoothstep(0.45, 1.35, rNorm)) * (1.0 - nightAmt * 0.8);
    roughness = 0.76;
    specStrength = 0.025;
    fuzzStrength = 0.72;
    canopyAO = mix(0.85, 1.0, canopyAO);
  }
  // 4. FIBROUS CURVED STALK
  else if (hit.mat == MAT_STALK) {
    float s = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height, 0.1), 0.0, 1.0);
    float ang = atan(P.z - hit.plant.basePos.z, P.x - hit.plant.basePos.x);
    float fibNoise = fbm2(vec2(ang * 4.0, s * 16.0) + hit.plant.cellId);
    float ridge = sin(ang * 14.0 + s * 4.0);
    albedo = mix(vec3(0.048, 0.072, 0.018), vec3(0.062, 0.118, 0.024), smoothstep(0.0, 0.75, s)) * mix(0.82, 1.18, fibNoise);
    if (hit.t < 9.0) {
      vec3 tang = normalize(vec3(-sin(ang), 0.0, cos(ang)));
      N = normalize(N + tang * ridge * 0.18);
    }
    sssTint = vec3(0.16, 0.28, 0.025);
    sssStrength = 0.14 * (1.0 - nightAmt * 0.8);
    roughness = 0.84;
    specStrength = 0.02;
    fuzzStrength = 0.74;
  }
  // 5. BROAD HEART-SHAPED VELVETY FOREST-GREEN LEAVES
  else if (hit.mat == MAT_LEAF) {
    float s = clamp((P.y - hit.plant.basePos.y) / max(hit.plant.height, 0.1), 0.0, 1.0);
    vec2 leafUV = (P.xz - hit.plant.basePos.xz) * 14.0;
    float mottle = fbm2(leafUV * 0.85 + hit.plant.cellId);
    float veinPattern = abs(sin((leafUV.x * 1.15 + leafUV.y * 0.72) * 3.8 + mottle * 2.8));
    float veins = smoothstep(0.14, 0.01, veinPattern);
    albedo = mix(vec3(0.044, 0.078, 0.016), vec3(0.024, 0.064, 0.013), smoothstep(0.15, 0.65, s));
    albedo *= mix(0.82, 1.16, mottle);
    albedo = mix(albedo, vec3(0.062, 0.105, 0.022), veins * 0.42);
    if (flipped) albedo = mix(albedo, vec3(0.055, 0.095, 0.022), 0.35);
    if (hit.t < 10.0) N = normalize(N + vec3(mottle - 0.5, 0.0, veins - 0.5) * 0.12);
    sssTint = vec3(0.17, 0.27, 0.022);
    sssStrength = 0.38 * (1.0 - 0.45 * veins) * (1.0 - nightAmt * 0.8);
    roughness = 0.84;
    specStrength = 0.022;
    fuzzStrength = 0.32;
  }
  // 6. COUNTRY DIRT TRAIL + ORGANIC RAINWATER PUDDLES WITH TRUE PLANAR REFLECTIONS!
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

    vec3 dryDirt = mix(vec3(0.175, 0.118, 0.068), vec3(0.265, 0.182, 0.106), nLarge * 0.55 + nMed * 0.45);
    dryDirt = mix(dryDirt, vec3(0.34, 0.255, 0.17), pebble * 0.38);
    float rut = smoothstep(0.32, 0.04, abs(dPath - 0.30));
    dryDirt *= mix(1.0, 0.86, rut * 0.42);

    // Physical capillary darkened wet earth border around puddles
    vec3 wetDirt = dryDirt * vec3(0.34, 0.31, 0.28);
    dryDirt = mix(dryDirt, wetDirt, dampHalo);

    vec3 darkLoam = mix(vec3(0.048, 0.032, 0.017), vec3(0.092, 0.062, 0.032), nMed);
    float mulch = smoothstep(0.60, 0.82, fbm2(P.xz * 6.5 + vec2(3.1, -2.4)));
    darkLoam = mix(darkLoam, vec3(0.15, 0.098, 0.038), mulch * 0.42);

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

    // --- TRUE PLANAR WATER REFLECTION INSIDE RAINWATER PUDDLES! ---
    if (waterDepth > 0.01 && hit.t < 42.0) {
      // Livelier organic wind ripples break up glare into authentic shimmering water!
      vec2 windDrift = P.xz * 7.8 + vec2(-uTime * (1.05 + 0.45 * uWind), -uTime * 0.62);
      float ripX = (vnoise2(windDrift) - 0.5) * 0.028 + (vnoise2(windDrift * 2.7 + 4.1) - 0.5) * 0.014;
      float ripZ = (vnoise2(windDrift + vec2(7.3, -2.9)) - 0.5) * 0.028 + (vnoise2(windDrift * 2.3 - 5.2) - 0.5) * 0.014;
      vec2 rippleSlope = vec2(ripX, ripZ) * (0.45 + 0.65 * uWind) * smoothstep(0.0, 0.35, waterDepth);

      // Expanding concentric bicycle tire splash ripples when riding through a puddle!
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

      // True planar reflection of overhanging sunflowers, stalks, clouds, sun, stars & moon!
      vec3 planarRefl = tracePuddleReflection(P + vec3(0.0, 0.025, 0.0), reflDir, Lsun, Lmoon, uTime, uWind, zero);

      // Solar or lunar sparkle glint across ripples
      vec3 waterH = normalize(L + V);
      float wNdotH = max(dot(waterN, waterH), 0.0);
      planarRefl += keyCol * pow(wNdotH, 320.0) * 14.0 * sh.x * 0.30;

      // Refracted shallow submerged mud bed visible through shallow margins
      vec3 submergedBed = albedo * (keyCol * max(dot(N, L), 0.0) * sh.x / PI + skyHor * 0.45);
      submergedBed = mix(submergedBed, vec3(0.04, 0.032, 0.020) * (1.0 - nightAmt * 0.7), waterDepth * 0.45);
      submergedBed += evalHeadlampLight(P, waterN, vec3(0.42, 0.36, 0.28));

      float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(waterN, V), 0.0), 4.6);
      float puddleBlend = smoothstep(0.01, 0.26, waterDepth);
      vec3 waterCol = mix(submergedBed, planarRefl, clamp(fresnel * 1.08, 0.12, 0.96));

      if (uLampPower > 0.01) {
        vec3 toL = normalize(uLampPos - P);
        float lSpec = pow(max(dot(waterN, normalize(toL + V)), 0.0), 80.0);
        waterCol += vec3(1.0, 0.78, 0.42) * lSpec * uLampPower * 1.05 / (1.0 + 0.06 * hit.t * hit.t);
      }

      float ndlDry = max(dot(N, L), 0.0);
      vec3 dryLit = (albedo / PI) * keyCol * ndlDry * sh.x
                  + albedo * mix(groundBounce, skyHor * 0.62, 0.5 + 0.5 * N.y) * canopyAO
                  + evalHeadlampLight(P, N, albedo);

      vec3 finalGround = mix(dryLit, waterCol, puddleBlend);
      return applyGoldenHaze(finalGround, hit.t, rd, ro, Lsun, Lmoon);
    }
  }
  // 7. ORGANIC ARCHING MEADOW GRASS
  else if (hit.mat == MAT_GRASS) {
    float gHeight = clamp((P.y - gH) / 0.28, 0.0, 1.0);
    float dryVar = fbm2(P.xz * 2.2);
    albedo = mix(vec3(0.026, 0.056, 0.012), mix(vec3(0.068, 0.115, 0.020), vec3(0.22, 0.16, 0.042), dryVar), smoothstep(0.15, 0.95, gHeight));
    sssTint = mix(vec3(0.16, 0.25, 0.024), vec3(0.50, 0.34, 0.05), dryVar);
    sssStrength = 0.44 * gHeight * (1.0 - nightAmt * 0.8);
    roughness = 0.78;
    fuzzStrength = 0.28;
    canopyAO = mix(0.44, 0.90, gHeight);
  }
  // 8. SEAMLESS ROLLING SUNFLOWER CANOPY (54m -> 520m)
  else if (hit.mat == MAT_FAR_CANOPY) {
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
    float fieldPatch = fbm2(P.xz * 0.028 + vec2(4.2, -1.7));
    float windWave = sin(dot(P.xz, vec2(0.16, 0.11)) - uTime * (1.2 + 0.4 * uWind)) * 0.5 + 0.5;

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
    roughness = 0.72;
    fuzzStrength = 0.28;
    N = normalize(mix(N, terrainNormal(P.xz, 0.8), 0.55));
    canopyAO = mix(0.76, 1.0, 0.5 + 0.5 * N.y);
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

  float viewSun = pow(clamp(dot(rd, Lsun + N * 0.20), 0.0, 1.0), 3.2);
  float backWrap = max(0.0, dot(-N, Lsun)) * 0.72 + 0.28 * max(0.0, 1.0 - NdotL);
  float sssShadow = max(directVis, sh.y * 0.65);
  vec3 sssLight = sssTint * getSunColor(Lsun) * sssStrength * (0.28 * backWrap + 0.85 * viewSun) * sssShadow;

  vec3 dappledGold = albedo * vec3(1.0, 0.58, 0.08) * sh.y * 0.26 * (1.0 - directVis) * (1.0 - nightAmt);

  float rim = pow(1.0 - NdotV, 3.4);
  float backAlign = 0.28 + 0.72 * pow(clamp(dot(rd, L) * 0.5 + 0.5, 0.0, 1.0), 2.4);
  vec3 fuzzLight = fuzzTint * keyCol * 0.24 * fuzzStrength * rim * backAlign * max(directVis, 0.25);

  float skyWeight = clamp(0.5 + 0.5 * N.y, 0.0, 1.0);
  vec3 skyIrradiance = mix(skyHor * 0.62, skyTop * 0.98, smoothstep(0.0, 1.0, skyWeight));
  // Keep moonlit night softly legible (never pitch black void)
  skyIrradiance += vec3(0.020, 0.032, 0.068) * nightAmt;
  vec3 ambient = albedo * mix(groundBounce, skyIrradiance, skyWeight) * canopyAO * microAO;

  vec3 lampLight = evalHeadlampLight(P, N, albedo);

  vec3 col = (diffDirect + specDirect) * microAO + sssLight + dappledGold + fuzzLight + ambient + lampLight;
  col = applyGoldenHaze(col, hit.t, rd, ro, Lsun, Lmoon);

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

  HitInfo hit = traceScene(ro, rd, sunDir, uTime, uWind, zero);

  vec3 color;
  float depthOut;

  if (hit.hit) {
    color = shadeHit(hit, ro, rd, sunDir, moonDir, zero);
    depthOut = hit.t;
  } else {
    color = renderSky(rd, sunDir, moonDir, uTime, true);
    depthOut = 5000.0;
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

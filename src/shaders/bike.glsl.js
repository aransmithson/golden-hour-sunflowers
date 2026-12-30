/**
 * Pass 3 Dedicated Pure-Math Bicycle Overlay & Woven Wicker Basket Shader (`BikeOverlay`):
 * - Widened handlebar AABB so right chrome bar-end cap NEVER clips when steering hard!
 * - Handcrafted woven rattan wicker front basket, smooth smin chrome handlebars, cognac leather grips,
 *   gleaming golden-brass bell, bolted vintage round headlamp (glowing tungsten at dusk/night!),
 *   aligned burgundy head tube + fork crown + fender, and ground-contact 18-spoke spinning front wheel!
 * - Reflects full 24h sky (golden sunset, azure sky, starry moonlight & clouds!)
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.buildBikeOverlayFragmentShader = function buildBikeOverlayFragmentShader() {
    return /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uWorldTex;
uniform sampler2D uVolTex;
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

uniform vec3  uBikeOrigin;
uniform vec3  uBikeFwd;
uniform vec3  uBikeRight;
uniform vec3  uBikeUp;
uniform vec4  uBikeParams; // (steerAngle, wheelSpin, brakePull, bellHit)
uniform float uLampPower;

${NS.COMMON_GLSL}

const int MAT_BIKE_CHROME  = 10;
const int MAT_BIKE_LEATHER = 11;
const int MAT_BIKE_BRASS   = 12;
const int MAT_BIKE_PAINT   = 13;
const int MAT_BIKE_TIRE    = 14;
const int MAT_BIKE_GLASS   = 15;
const int MAT_BIKE_WICKER  = 18;

float sminBike(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float sdBikeCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdBikeCapsuleTaper(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

vec2 intersectAABB(vec3 ro, vec3 rd, vec3 bMin, vec3 bMax) {
  vec3 invD = 1.0 / mix(rd, vec3(1e-6), lessThan(abs(rd), vec3(1e-6)));
  vec3 t0 = (bMin - ro) * invD;
  vec3 t1 = (bMax - ro) * invD;
  vec3 tSmall = min(t0, t1);
  vec3 tBig   = max(t0, t1);
  float tEnter = max(max(tSmall.x, tSmall.y), tSmall.z);
  float tExit  = min(min(tBig.x, tBig.y), tBig.z);
  return vec2(tEnter, tExit);
}

vec3 rotateSteering(vec3 p, float steer) {
  const float ca = 0.946;
  const float sa = 0.324;
  vec3 q = vec3(p.x, p.y * ca + p.z * sa, -p.y * sa + p.z * ca);
  float cs = cos(-steer);
  float sn = sin(-steer);
  q = vec3(q.x * cs + q.z * sn, q.y, -q.x * sn + q.z * cs);
  return vec3(q.x, q.y * ca - q.z * sa, q.y * sa + q.z * ca);
}

vec2 mapBike(vec3 p, vec4 bikeParams) {
  float steer     = bikeParams.x;
  float wheelSpin = bikeParams.y;
  float brakePull = bikeParams.z;
  float bellHit   = bikeParams.w;

  vec3 ps = rotateSteering(p, steer);
  vec3 sym = vec3(abs(ps.x), ps.y, ps.z);

  // 1. Smoothly Curved Chrome Handlebars, Cognac Leather Grips & Gooseneck Quill Stem
  vec3 b0 = vec3(0.00, 0.275,  0.036);
  vec3 b1 = vec3(0.11, 0.298,  0.042);
  vec3 b2 = vec3(0.22, 0.312,  0.000);
  vec3 b3 = vec3(0.34, 0.308, -0.102);

  float dBar = sminBike(sdBikeCapsule(sym, b0, b1, 0.0115), sdBikeCapsule(sym, b1, b2, 0.0115), 0.018);
  float dQuillVert = sdBikeCapsule(ps, vec3(0.0, 0.025, -0.009), vec3(0.0, 0.252, -0.086), 0.012);
  float dQuillNeck = sdBikeCapsule(ps, vec3(0.0, 0.252, -0.086), vec3(0.0, 0.275, 0.036), 0.0125);
  float dClamp     = sdBikeCapsule(ps, vec3(-0.026, 0.275, 0.036), vec3(0.026, 0.275, 0.036), 0.0185);
  float dStemBolt  = length(ps - vec3(0.0, 0.264, -0.082)) - 0.010;

  float bestD = min(dBar, min(sminBike(dQuillVert, dQuillNeck, 0.012), min(dClamp, dStemBolt)));
  int bestMat = MAT_BIKE_CHROME;

  vec3 pa = sym - b2;
  vec3 ba = b3 - b2;
  float gripT = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float gripProfile = 0.0172 + 0.0018 * sin(gripT * PI) + 0.0005 * sin(gripT * 42.0);
  float dGrip = length(pa - ba * gripT) - gripProfile;
  vec3 baDir = normalize(ba);
  float dCollarIn  = sdBikeCapsule(sym, b2 - baDir * 0.006, b2 + baDir * 0.006, 0.0182);
  float dCollarOut = length(sym - (b3 + baDir * 0.006)) - 0.0168;
  float dChromeEnd = min(dCollarIn, dCollarOut);

  if (dGrip < bestD) { bestD = dGrip; bestMat = MAT_BIKE_LEATHER; }
  if (dChromeEnd < bestD) { bestD = dChromeEnd; bestMat = MAT_BIKE_CHROME; }

  // Polished aluminum brake levers
  float dLevBound = length(sym - vec3(0.27, 0.295, -0.005)) - 0.095;
  if (dLevBound < bestD) {
    vec3 perch = vec3(0.215, 0.305, 0.004);
    float dPerch = sdBikeCapsule(sym, perch, perch + vec3(0.012, -0.006, 0.024), 0.012);
    vec3 levPivot = perch + vec3(0.015, -0.008, 0.028);
    vec3 levMid   = vec3(0.275, 0.296, 0.024 - brakePull * 0.018);
    vec3 levTip   = vec3(0.325, 0.294, -0.028 - brakePull * 0.026);
    float dLev = min(
      dPerch,
      min(
        sdBikeCapsule(sym, levPivot, levMid, 0.0052),
        min(sdBikeCapsule(sym, levMid, levTip, 0.0048), length(sym - levTip) - 0.0078)
      )
    );
    if (dLev < bestD) { bestD = dLev; bestMat = MAT_BIKE_CHROME; }
  }

  // 2. Classic Polished Golden-Brass Bicycle Bell
  vec3 bellBase = vec3(0.118, 0.306, 0.042);
  float dBellBound = length(ps - (bellBase + vec3(0.0, 0.018, 0.0))) - 0.068;
  if (dBellBound < bestD) {
    vec3 bp = ps - bellBase;
    float dDome = max(length(bp - vec3(0.0, 0.016, 0.0)) - 0.028, -(bp.y - 0.012));
    float dBellTopNut = length(bp - vec3(0.0, 0.045, 0.0)) - 0.0058;
    float dBellBase = sdBikeCapsule(bp, vec3(0.0, -0.005, 0.0), vec3(0.0, 0.014, 0.0), 0.016);
    float strikeSwing = sin(bellHit * 22.0) * bellHit * 0.012;
    float dStriker = sdBikeCapsule(bp, vec3(-0.014, 0.008, -0.006), vec3(-0.032, 0.012 + strikeSwing, -0.022), 0.0038);
    float dBrass = min(dDome, dBellTopNut);
    if (dBrass < bestD) { bestD = dBrass; bestMat = MAT_BIKE_BRASS; }
    if (min(dBellBase, dStriker) < bestD) { bestD = min(dBellBase, dStriker); bestMat = MAT_BIKE_CHROME; }
  }

  // 3. Handcrafted Woven Wicker Front Basket
  vec3 basketC = vec3(0.0, 0.145, 0.185);
  float dBasketBound = length(ps - basketC) - 0.22;
  if (dBasketBound < bestD) {
    vec3 bp = ps - basketC;
    float taper = mix(0.84, 1.0, clamp((bp.y + 0.095) / 0.19, 0.0, 1.0));
    vec3 bHalf = vec3(0.135 * taper, 0.088, 0.082 * taper);
    float dOuter = sdRoundBox(bp, bHalf, 0.018);
    float dInner = sdRoundBox(bp - vec3(0.0, 0.018, 0.0), bHalf - vec3(0.012, 0.002, 0.012), 0.012);
    float dShell = max(dOuter, -dInner);

    vec2 rimRect = abs(bp.xz) - vec2(0.132, 0.080);
    float dRim2d = length(max(rimRect, 0.0)) + min(max(rimRect.x, rimRect.y), 0.0);
    float dRim = length(vec2(dRim2d, bp.y - 0.090)) - 0.011;
    float dWicker = min(dShell, dRim);
    if (dWicker < bestD) { bestD = dWicker; bestMat = MAT_BIKE_WICKER; }

    float dStrap = sdBikeCapsule(sym, vec3(0.072, 0.290, 0.040), vec3(0.072, 0.225, 0.108), 0.0055);
    float dUnderStay = sdBikeCapsule(ps, vec3(0.0, 0.055, 0.165), vec3(0.0, -0.185, 0.068), 0.0052);
    if (min(dStrap, dUnderStay) < bestD) { bestD = min(dStrap, dUnderStay); bestMat = MAT_BIKE_CHROME; }
  }

  // 4. Vintage Chrome Round Headlamp
  vec3 lampC = vec3(0.0, 0.012, 0.235);
  float dLampBound = length(ps - lampC) - 0.115;
  if (dLampBound < bestD) {
    vec3 lp = ps - lampC;
    float dBracket = sdBikeCapsule(ps, vec3(0.0, -0.06, 0.14), vec3(0.0, 0.002, 0.220), 0.0055);
    float dBody = max(length(lp * vec3(1.0, 1.0, 0.78)) - 0.032, lp.z - 0.019);
    float rRim = length(lp.xy) - 0.031;
    float dBezel = length(vec2(rRim, lp.z - 0.019)) - 0.0038;
    float dLampChrome = min(dBracket, min(dBody, dBezel));
    if (dLampChrome < bestD) { bestD = dLampChrome; bestMat = MAT_BIKE_CHROME; }

    float dLens = max(length(lp - vec3(0.0, 0.0, 0.011)) - 0.029, -(lp.z - 0.017));
    if (dLens < bestD) { bestD = dLens; bestMat = MAT_BIKE_GLASS; }
  }

  // 5. Vintage Burgundy Main Frame (Exact 71° Steering Axis!)
  float dFrameBound = length(p - vec3(0.0, -0.22, -0.20)) - 0.54;
  if (dFrameBound < bestD) {
    float dHeadTube = sdBikeCapsule(p, vec3(0.0, -0.215, 0.074), vec3(0.0, 0.030, -0.010), 0.0195);
    float dTopTube  = sdBikeCapsule(p, vec3(0.0, -0.010, 0.000), vec3(0.0, -0.080, -0.540), 0.0155);
    float dDownTube = sdBikeCapsule(p, vec3(0.0, -0.185, 0.060), vec3(0.0, -0.580, -0.440), 0.0175);
    float dFrame = min(dHeadTube, min(dTopTube, dDownTube));
    if (dFrame < bestD) { bestD = dFrame; bestMat = MAT_BIKE_PAINT; }

    float dHeadsetTop = sdBikeCapsule(p, vec3(0.0, 0.028, -0.010), vec3(0.0, 0.056, -0.020), 0.0225);
    float dHeadsetBot = sdBikeCapsule(p, vec3(0.0, -0.225, 0.078), vec3(0.0, -0.205, 0.071), 0.0225);
    if (min(dHeadsetTop, dHeadsetBot) < bestD) { bestD = min(dHeadsetTop, dHeadsetBot); bestMat = MAT_BIKE_CHROME; }
  }

  // 6. Front Fork, Glossy Curved Fender & Ground-Contact Spinning Wheel
  vec3 wheelHub = vec3(0.0, -0.515, 0.255);
  float wheelR = 0.345;
  vec3 wp = ps - wheelHub;
  float dWheelBound = length(wp) - (wheelR + 0.16);

  if (dWheelBound < bestD) {
    float dForkCrown = sdBikeCapsule(ps, vec3(-0.044, -0.215, 0.074), vec3(0.044, -0.215, 0.074), 0.0155);
    float dForkBlade = sdBikeCapsuleTaper(sym, vec3(0.042, -0.215, 0.074), vec3(0.048, wheelHub.y, wheelHub.z), 0.0135, 0.0095);
    float dFork = min(dForkCrown, dForkBlade);
    if (dFork < bestD) { bestD = dFork; bestMat = MAT_BIKE_PAINT; }

    float wRad = length(wp.yz);
    float wAng = atan(wp.z, wp.y);

    float fenderR = wheelR + 0.036;
    float fArch = wRad - (fenderR - 0.014 * min(wp.x * wp.x, 0.0009) / 0.0008);
    float dFendArc = max(max(wAng - 0.68, -0.90 - wAng) * fenderR, abs(wp.x) - 0.029);
    vec2 wFend = vec2(dFendArc, abs(fArch) - 0.0030);
    float dFender = (min(max(wFend.x, wFend.y), 0.0) + length(max(wFend, 0.0))) * 0.78;
    if (dFender < bestD) { bestD = dFender; bestMat = MAT_BIKE_PAINT; }

    float tireCross = length(vec2(wRad - wheelR, wp.x)) - 0.023;
    if (tireCross < bestD) { bestD = tireCross; bestMat = MAT_BIKE_TIRE; }

    float rimCross = length(vec2(wRad - (wheelR - 0.022), wp.x)) - 0.0115;
    if (rimCross < bestD) { bestD = rimCross; bestMat = MAT_BIKE_CHROME; }

    float dHub = sdBikeCapsule(wp, vec3(-0.048, 0.0, 0.0), vec3(0.048, 0.0, 0.0), 0.0145);
    if (dHub < bestD) { bestD = dHub; bestMat = MAT_BIKE_CHROME; }

    float spokeSec = TAU / 18.0;
    float sAng = mod(wAng - wheelSpin + 0.5 * spokeSec, spokeSec) - 0.5 * spokeSec;
    float sClampedR = clamp(wRad, 0.016, wheelR - 0.024);
    float sDist = abs(sAng) * sClampedR;
    float dishX = mix(0.026, 0.0, clamp(wRad / (wheelR - 0.024), 0.0, 1.0));
    float dSpokeLine = length(vec2(sDist, abs(wp.x) - dishX)) - 0.0020;
    float dSpokeRad  = max(0.016 - wRad, wRad - (wheelR - 0.024));
    float dSpoke = length(max(vec2(dSpokeRad, dSpokeLine), 0.0)) + min(max(dSpokeRad, dSpokeLine), 0.0);
    if (dSpoke < bestD) { bestD = dSpoke; bestMat = MAT_BIKE_CHROME; }
  }

  return vec2(bestD, float(bestMat));
}

vec3 calcBikeNormal(vec3 pLocal, vec4 bikeParams, int zero) {
  const float eps = 0.0005;
  vec3 n = vec3(0.0);
  for (int i = zero; i < 4; i++) {
    vec3 e = 0.57735027 * (2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0);
    n += e * mapBike(pLocal + e * eps, bikeParams).x;
  }
  return normalize(n + vec3(1e-7));
}

vec3 shadeBikeHit(int mat, vec3 localPos, vec3 worldPos, vec3 N, vec3 rd, vec3 sunDir, vec3 moonDir) {
  vec3 V = -rd;
  vec3 Lsun = normalize(sunDir);
  vec3 Lmoon = normalize(moonDir);
  bool isAlien = (uWorldId == WORLD_ALIEN);
  float nightAmt = isAlien ? 1.0 : getNightFactor(Lsun);
  vec3 L = isAlien ? normalize(vec3(0.20, 0.48, 0.85)) : ((nightAmt > 0.6) ? Lmoon : Lsun);
  vec3 keyCol = isAlien ? vec3(0.24, 0.62, 0.85) * 0.95 : (getSunColor(Lsun) + getMoonColor(Lsun));
  vec3 H = normalize(L + V);

  vec3 skyTop = isAlien ? vec3(0.02, 0.08, 0.14) : getSkyZenithColor(Lsun);
  vec3 skyHor = isAlien ? vec3(0.06, 0.22, 0.28) : getSkyHorizonColor(Lsun, dot(N, Lsun));
  vec3 meadowRefl = isAlien
    ? vec3(0.04, 0.22, 0.28)
    : ((uWorldId == WORLD_LAVENDER)
        ? mix(vec3(0.24, 0.12, 0.34), vec3(0.026, 0.018, 0.065), nightAmt)
        : (uWorldId == WORLD_POPPY)
          ? mix(vec3(0.32, 0.08, 0.05), vec3(0.024, 0.016, 0.024), nightAmt)
          : (uWorldId == WORLD_TULIP)
            ? mix(vec3(0.28, 0.16, 0.22), vec3(0.024, 0.022, 0.042), nightAmt)
            : (uWorldId == WORLD_DANDELION)
              ? mix(vec3(0.26, 0.28, 0.20), vec3(0.032, 0.040, 0.058), nightAmt)
              : (uWorldId == WORLD_ALPINE)
                ? mix(vec3(0.56, 0.66, 0.82), vec3(0.036, 0.062, 0.12), nightAmt)
                : mix(vec3(0.28, 0.18, 0.045), vec3(0.016, 0.024, 0.046), nightAmt));

  vec3 ps = rotateSteering(localPos, uBikeParams.x);

  vec3 albedo = vec3(0.5);
  float metallic = 0.0;
  float roughness = 0.35;
  float clearcoat = 0.0;
  vec3 emissive = vec3(0.0);

  if (mat == MAT_BIKE_CHROME) {
    albedo = vec3(0.92, 0.91, 0.89);
    metallic = 0.98;
    roughness = 0.12;
  } else if (mat == MAT_BIKE_BRASS) {
    albedo = vec3(0.96, 0.72, 0.25);
    metallic = 0.96;
    roughness = 0.16;
  } else if (mat == MAT_BIKE_LEATHER) {
    float grain = fbm2(vec2(abs(ps.x) * 90.0, atan(ps.y - 0.30, ps.z) * 14.0));
    float stitch = smoothstep(0.92, 0.98, sin(abs(ps.x) * 260.0));
    albedo = mix(vec3(0.24, 0.088, 0.026), vec3(0.38, 0.155, 0.048), grain);
    albedo = mix(albedo, vec3(0.55, 0.34, 0.14), stitch * 0.22);
    N = normalize(N + vec3(grain - 0.5, 0.0, (grain - 0.5) * 0.7) * 0.14);
    roughness = 0.52;
  } else if (mat == MAT_BIKE_PAINT) {
    albedo = vec3(0.22, 0.024, 0.026);
    metallic = 0.14;
    roughness = 0.20;
    clearcoat = 0.88;
  } else if (mat == MAT_BIKE_TIRE) {
    vec3 wp = ps - vec3(0.0, -0.515, 0.255);
    float wAng = atan(wp.z, wp.y) - uBikeParams.y;
    float tread = sin(wAng * 56.0 + abs(wp.x) * 120.0) * 0.5 + 0.5;
    float dust = smoothstep(0.008, 0.021, abs(wp.x)) * 0.35;
    albedo = mix(vec3(0.028, 0.026, 0.024), vec3(0.048, 0.044, 0.038), tread);
    albedo = mix(albedo, vec3(0.14, 0.10, 0.062), dust);
    N = normalize(N + uBikeFwd * (tread - 0.5) * 0.28);
    roughness = 0.86;
  } else if (mat == MAT_BIKE_GLASS) {
    float flutes = sin(ps.x * 380.0) * 0.5 + 0.5;
    albedo = mix(vec3(0.68, 0.62, 0.50), vec3(0.95, 0.84, 0.58), flutes);
    N = normalize(N + uBikeRight * (flutes - 0.5) * 0.22);
    metallic = 0.50;
    roughness = 0.10;
    clearcoat = 1.0;
    emissive = vec3(1.0, 0.78, 0.38) * uLampPower * 5.0;
  } else if (mat == MAT_BIKE_WICKER) {
    vec3 bp = ps - vec3(0.0, 0.145, 0.185);
    float uW = (bp.x + bp.z) * 44.0;
    float vW = bp.y * 56.0;
    float checker = sin(floor(uW) * PI + floor(vW) * PI);
    float strandH = sin(fract(vW) * PI);
    float strandV = sin(fract(uW) * PI);
    float weave = mix(strandH, strandV, step(0.0, checker));
    float reedVar = vnoise2(vec2(uW * 0.5, vW * 0.5));
    albedo = mix(vec3(0.16, 0.088, 0.032), vec3(0.46, 0.28, 0.11), weave * 0.72 + reedVar * 0.28);
    N = normalize(N + uBikeUp * (strandH - 0.5) * 0.32 + uBikeRight * (strandV - 0.5) * 0.26);
    roughness = 0.78;
  }

  float dPath = abs(worldPos.x - pathCenterX(worldPos.z));
  float canopyDapple = mix(0.88, 0.55, smoothstep(0.6, 1.5, dPath))
                     + 0.12 * sin(worldPos.z * 2.1 + worldPos.x * 1.4);
  float directVis = clamp(canopyDapple, 0.45, 1.0);

  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / max(PI * denom * denom, 1e-4);

  vec3 diffDirect = (albedo * (1.0 - metallic) / PI) * keyCol * NdotL * directVis;
  vec3 specDirect = (D * F * 0.25) * keyCol * NdotL * directVis;

  vec3 R = reflect(-V, N);
  vec3 envRefl;
  if (R.y > -0.04) {
    envRefl = renderFastReflSky(normalize(vec3(R.x, max(R.y, 0.0), R.z)), uWorldId, Lsun, Lmoon, uTime);
    envRefl = envRefl / (1.0 + envRefl * (roughness * 0.55));
  } else {
    envRefl = mix(meadowRefl, mix(vec3(0.55, 0.34, 0.08), vec3(0.04, 0.06, 0.12), nightAmt), smoothstep(-0.4, 0.0, R.y));
  }
  envRefl *= mix(0.52, 1.0, directVis);
  // Subtle warm tungsten glow bouncing off chrome & basket when headlamp is lit at night!
  envRefl += vec3(0.32, 0.22, 0.08) * uLampPower * nightAmt;

  vec3 Fenv = F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(1.0 - NdotV, 5.0);
  vec3 specAmbient = envRefl * Fenv * mix(0.45, 1.0, 1.0 - roughness * 0.7);

  if (clearcoat > 0.01) {
    float ccF = 0.04 + 0.96 * pow(1.0 - NdotV, 5.0);
    specAmbient += envRefl * ccF * clearcoat * 0.75;
    float ccD = 0.014 / max(PI * pow(NdotH * NdotH * (0.014 - 1.0) + 1.0, 2.0), 1e-4);
    specDirect += keyCol * (ccD * 0.04 * 0.25) * NdotL * directVis * clearcoat;
  }

  float skyWeight = clamp(0.5 + 0.5 * N.y, 0.0, 1.0);
  vec3 skyIrr = mix(skyHor * 0.60, skyTop * 0.95, skyWeight) + vec3(0.025, 0.036, 0.072) * nightAmt;
  vec3 diffAmbient = albedo * (1.0 - metallic) * mix(meadowRefl * 0.68, skyIrr, skyWeight);

  return diffDirect + specDirect + diffAmbient + specAmbient + emissive;
}

void main() {
  int zero = min(uFrame, 0);
  vec4 worldSample = texture(uWorldTex, vUv);
  vec3 volAdd = texture(uVolTex, vUv).rgb;

  vec3 worldCol = worldSample.rgb;
  float worldDepth = worldSample.a;

  if (uHdrMode == 0) {
    worldCol = worldCol / max(1.0 - worldCol, 0.01);
    worldDepth = (worldDepth >= 0.992) ? 5000.0 : (worldDepth * 500.0);
  }

  vec3 finalCol = worldCol + volAdd;
  float finalDepth = worldDepth;

  vec2 uvJ = (gl_FragCoord.xy + uJitter) / uResolution;
  vec2 ndc = uvJ * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalfFov = tan(0.5 * uFov);
  vec3 rd = normalize(
    uCamFwd +
    ndc.x * aspect * tanHalfFov * uCamRight +
    ndc.y * tanHalfFov * uCamUp
  );

  vec3 relO = uCamPos - uBikeOrigin;
  vec3 roL = vec3(dot(relO, uBikeRight), dot(relO, uBikeUp), dot(relO, uBikeFwd));
  vec3 rdL = vec3(dot(rd, uBikeRight), dot(rd, uBikeUp), dot(rd, uBikeFwd));

  // Generously padded 2-AABB pre-cull -> zero clipping even at maximum steering lock!
  vec2 boxTop   = intersectAABB(roL, rdL, vec3(-0.54, -0.04, -0.34), vec3(0.54, 0.42, 0.42));
  vec2 boxLower = intersectAABB(roL, rdL, vec3(-0.24, -0.90, -0.58), vec3(0.24, 0.14, 0.66));

  bool hitTop = boxTop.x < boxTop.y && boxTop.y > 0.04;
  bool hitLow = boxLower.x < boxLower.y && boxLower.y > 0.04;

  if (hitTop || hitLow) {
    float t0 = hitTop && hitLow ? min(boxTop.x, boxLower.x) : (hitTop ? boxTop.x : boxLower.x);
    float t1 = hitTop && hitLow ? max(boxTop.y, boxLower.y) : (hitTop ? boxTop.y : boxLower.y);
    t0 = max(t0, 0.04);
    t1 = min(t1, min(worldDepth, 1.85));

    float t = t0;
    for (int i = zero; i < 34; i++) {
      if (t > t1) break;
      vec3 pL = roL + rdL * t;
      vec2 res = mapBike(pL, uBikeParams);
      if (res.x < 0.00055) {
        vec3 nL = calcBikeNormal(pL, uBikeParams, zero);
        vec3 nW = normalize(nL.x * uBikeRight + nL.y * uBikeUp + nL.z * uBikeFwd);
        vec3 pW = uCamPos + rd * t;
        int mat = int(res.y + 0.5);
        finalCol = shadeBikeHit(mat, pL, pW, nW, rd, normalize(uSunDir), normalize(uMoonDir));
        finalDepth = -t;
        break;
      }
      t += max(res.x, 0.0014);
    }
  }

  finalCol = max(finalCol, vec3(0.0));
  if (any(isnan(finalCol)) || any(isinf(finalCol))) finalCol = vec3(0.0);

  if (uHdrMode == 0) {
    finalCol = finalCol / (1.0 + finalCol);
    finalDepth = (finalDepth < 0.0) ? 0.0 : clamp(finalDepth / 500.0, 0.0, 1.0);
  }

  fragColor = vec4(finalCol, finalDepth);
}
`;
  };
})(window);

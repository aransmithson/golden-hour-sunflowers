/**
 * Pass 2 Dedicated Half-Res Volumetric & Living Ambience Shader (`VolumetricPass`):
 * 1. Glowing Triangular Portal Radiant HDR Halo (blooms majestically from BOTH front & back!)
 * 2. True 3D Volumetric Sunbeams / Lunar Mist / Alien Planetary Glow
 * 3. 6-World Living Particles:
 *    - Sunflowers (0): Golden fireflies at night; swallowtail butterflies & pollen by day
 *    - Lavender (1): Honey-lilac fireflies at night; lilac/white butterflies by day
 *    - Alien World (2): Rising glowing cyan, turquoise & neon-magenta bioluminescent spores
 *    - Crimson Poppies (3): Warm ruby-amber fireflies at night; drifting scarlet petals & butterflies by day
 *    - Dutch Tulips (4): Rose-gold fireflies at night; vibrant spring butterflies by day
 *    - Dandelion Meadow (5): Luminous floating white dandelion wish seeds drifting day & night!
 *    - Snowy Alpine (6): Gentle multi-layer falling 3D snowflakes day & night + crisp icy sunbeams!
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.buildVolumetricFragmentShader = function buildVolumetricFragmentShader() {
    return /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uWorldTex;
uniform vec2  uResolution;
uniform float uTime;
uniform int   uFrame;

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

uniform vec3  uPortalPos;
uniform vec4  uPortalBasis;
uniform vec4  uPortalInfo;
uniform vec3  uDestSunDir;
uniform vec3  uDestMoonDir;

${NS.COMMON_GLSL}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.01), 1.5));
}

float sampleVolumetricLightVis(vec3 p, vec3 lightDir, int zero) {
  float gh = terrainH(p.xz);
  if (p.y < gh - 0.05) return 0.0;
  if (p.y > gh + 2.35) return 1.0;

  float vis = 1.0;
  for (int k = zero; k < 3; k++) {
    float st = 0.65 + float(k) * 1.35;
    vec3 sp = p + lightDir * st;
    float sgh = terrainH(sp.xz);
    if (sp.y > sgh + 2.25) break;

    float dPath = abs(sp.x - pathCenterX(sp.z));
    if (dPath < 1.08) continue;

    int iz = int(floor(sp.z / CELL_Z));
    float rowShift = rowShiftForZ(iz);
    int ix = int(floor(sp.x / CELL_X + rowShift));
    vec2 cc = vec2((float(ix) + 0.5 - rowShift) * CELL_X, (float(iz) + 0.5) * CELL_Z);

    vec4 h1 = hash24(vec2(ix, iz));
    vec4 h2 = hash24(vec2(ix, iz) + vec2(137.3, -251.7));
    float plH = mix(1.25, 2.12, h1.z);
    vec2 baseXZ = cc + (h2.xy - 0.5) * 0.16;
    vec3 headPos = vec3(baseXZ.x, sgh + plH, baseXZ.y);

    float dHead = length(sp - headPos);
    float headOcc = 1.0 - smoothstep(0.14, 0.28, dHead);
    float dStalk = length(sp.xz - baseXZ);
    float leafBand = smoothstep(0.15, 0.30, (sp.y - sgh) / plH);
    float stalkOcc = (1.0 - smoothstep(0.04, 0.24, dStalk)) * leafBand * 0.55;
    vis *= (1.0 - headOcc * 0.85) * (1.0 - stalkOcc);
  }
  return clamp(vis, 0.0, 1.0);
}

vec3 computeVolumetricRays(vec3 ro, vec3 rd, float maxT, int wid, vec3 sunDir, vec3 moonDir, float dither, int zero) {
  if (wid == WORLD_ALIEN) {
    vec3 pDir = normalize(vec3(0.15, 0.28, 0.948));
    float cosP = max(dot(rd, pDir), 0.0);
    float maxDist = min(maxT, 32.0);
    if (maxDist < 1.5) return vec3(0.0);
    float mist = smoothstep(1.5, 26.0, maxDist) * exp(-max(rd.y, 0.0) * 3.8);
    return vec3(0.03, 0.22, 0.30) * (0.28 + 1.15 * pow(cosP, 4.0)) * mist * 0.35;
  }

  float nightAmt = getNightFactor(sunDir);
  vec3 lightDir = (nightAmt > 0.6) ? moonDir : sunDir;
  float cosL = dot(rd, lightDir);
  // Smooth C1 fade to zero before early-out -> prevents a vertical shading seam across sky & fields at Dawn/Dusk!
  float coneFade = smoothstep(-0.25, 0.25, cosL);
  if (coneFade <= 0.001) return vec3(0.0);

  float maxDist = min(maxT, 34.0);
  if (maxDist <= 0.85) return vec3(0.0);

  float phase = hgPhase(cosL, 0.72) * 0.85 + hgPhase(cosL, 0.35) * 0.35;
  const int STEPS = 7;
  float stepLen = (maxDist - 0.8) / float(STEPS);

  float accum = 0.0;
  for (int i = zero; i < STEPS; i++) {
    float t = 0.8 + (float(i) + dither) * stepLen;
    vec3 p = ro + rd * t;
    float gh = terrainH(p.xz);
    float hAbove = max(p.y - gh, 0.0);

    float mist = exp(-hAbove * 0.42) * (0.70 + 0.30 * vnoise2(p.xz * 0.16 - vec2(uTime * 0.18, uTime * 0.09)));
    float lVis = sampleVolumetricLightVis(p, lightDir, zero);
    float nearFade = smoothstep(0.8, 3.2, t);
    accum += lVis * mist * nearFade * stepLen;
  }

  vec3 dayTint = (wid == WORLD_LAVENDER) ? vec3(1.05, 0.78, 0.92)
               : (wid == WORLD_POPPY)    ? vec3(1.08, 0.74, 0.56)
               : (wid == WORLD_DANDELION)? vec3(1.04, 0.98, 0.86)
               : (wid == WORLD_ALPINE)   ? vec3(0.86, 0.96, 1.12)
               : vec3(1.0, 0.76, 0.44);
  vec3 dayRayCol = getSunColor(sunDir) * dayTint * mix(1.25, 0.50, smoothstep(0.06, 0.48, sunDir.y));
  vec3 nightRayCol = getMoonColor(sunDir) * vec3(0.65, 0.82, 1.0) * 0.85;
  return (dayRayCol + nightRayCol) * accum * phase * coneFade * 0.055;
}

vec3 computeFirefliesAndSpores(vec3 ro, vec3 rd, float maxT, int wid, vec3 sunDir, int zero) {
  if (wid == WORLD_ALPINE) return vec3(0.0);
  bool isAlien = (wid == WORLD_ALIEN);
  float fireflyAmt = isAlien ? 1.0 : smoothstep(0.11, -0.04, sunDir.y);
  if (fireflyAmt < 0.01) return vec3(0.0);

  vec3 accum = vec3(0.0);
  float limitT = min(maxT, 28.0);

  for (int layer = zero; layer < 2; layer++) {
    float cell = (layer == 0) ? 1.55 : 2.95;
    int count = (layer == 0) ? 7 : 6;
    float tStart = (layer == 0) ? 1.1 : 5.5;
    float tStep  = (layer == 0) ? 1.75 : 3.4;

    for (int i = zero; i < 7; i++) {
      if (i >= count) break;
      float t = tStart + float(i) * tStep;
      if (t >= limitT) break;

      vec3 p = ro + rd * t;
      vec3 drift = isAlien
        ? vec3(sin(uTime * 0.16 + float(i)) * 0.5, uTime * 0.22, cos(uTime * 0.14) * 0.5)
        : vec3(sin(uTime * 0.22 + float(i)) * 0.6, sin(uTime * 0.45) * 0.14, cos(uTime * 0.18) * 0.5);
      vec3 q = (p - drift) / cell;
      vec3 cid = floor(q);
      vec3 h = hash33(cid + vec3(float(i) * 19.3, float(layer) * 53.7, 7.1));

      float densThresh = isAlien ? 0.30 : 0.36;
      if (h.x > densThresh) {
        float ph = h.y * TAU;
        vec3 wander = vec3(
          sin(uTime * (0.65 + 0.55 * h.z) + ph) * 0.34,
          sin(uTime * (0.85 + 0.40 * h.x) + ph * 1.3) * 0.22,
          cos(uTime * (0.58 + 0.50 * h.y) + ph * 0.8) * 0.34
        );
        vec3 fWorld = (cid + 0.5 + (h - 0.5) * 0.55 + wander) * cell + drift;
        float gh = terrainH(fWorld.xz);
        float maxY = (wid == WORLD_SUNFLOWER) ? 2.55 : (isAlien ? 3.8 : 1.95);
        float targetY = gh + mix(0.35, maxY, h.z) + sin(uTime * 0.9 + ph) * 0.18;
        fWorld.y = mix(fWorld.y, targetY, isAlien ? 0.52 : 0.72);

        if (fWorld.y > gh + 0.18 && fWorld.y < gh + maxY + 0.9) {
          float proj = dot(fWorld - ro, rd);
          if (proj > 0.5 && proj < limitT) {
            float d = length(fWorld - (ro + rd * proj));
            float blinkWave = sin(uTime * (1.35 + h.y * 1.45) + h.x * 40.0);
            float pulse = isAlien
              ? (0.45 + 0.55 * pow(max(blinkWave, 0.0), 1.6))
              : (pow(max(blinkWave, 0.0), 2.4) * 0.92 + 0.08);

            float coreR = min(mix(0.011, 0.020, h.z) * (0.65 + 0.07 * proj), 0.0105 * proj);
            float haloR = coreR * 3.4;
            float core = exp(-(d * d) / max(coreR * coreR, 1e-6));
            float halo = exp(-(d * d) / max(haloR * haloR, 1e-6));

            float fade = smoothstep(0.5, 1.8, proj) * smoothstep(limitT, limitT * 0.52, proj);
            vec3 coreCol;
            vec3 haloCol;
            if (isAlien) {
              coreCol = mix(vec3(0.22, 1.35, 1.48), vec3(1.42, 0.32, 1.35), step(0.55, h.x));
              haloCol = mix(vec3(0.06, 0.85, 1.05), vec3(0.95, 0.18, 1.05), step(0.55, h.x));
            } else if (wid == WORLD_LAVENDER) {
              coreCol = mix(vec3(1.12, 0.96, 0.42), vec3(1.05, 0.72, 1.25), h.x * 0.45);
              haloCol = vec3(0.92, 0.58, 0.85);
            } else if (wid == WORLD_POPPY) {
              coreCol = mix(vec3(1.25, 0.65, 0.24), vec3(1.15, 0.95, 0.32), h.x);
              haloCol = vec3(1.05, 0.38, 0.15);
            } else if (wid == WORLD_DANDELION) {
              coreCol = vec3(1.05, 1.12, 1.18);
              haloCol = vec3(0.72, 0.88, 1.02);
            } else {
              coreCol = mix(vec3(1.15, 0.98, 0.28), vec3(0.88, 1.15, 0.24), h.x);
              haloCol = vec3(1.05, 0.72, 0.12);
            }
            accum += (coreCol * core * 3.6 + haloCol * halo * 0.52) * pulse * fade * fireflyAmt;
          }
        }
      }
    }
  }

  return accum;
}

vec3 computeDayButterfliesAndPollen(vec3 ro, vec3 rd, float maxT, int wid, vec3 sunDir, int zero) {
  if (wid == WORLD_ALIEN) return vec3(0.0);

  // World 6: Crisp Gentle Multi-Layer Falling 3D Alpine Snowflakes (Day & Night!)
  if (wid == WORLD_ALPINE) {
    vec3 snowAcc = vec3(0.0);
    float nightAmt = getNightFactor(sunDir);
    vec3 flakeLight = mix(
      vec3(0.75, 0.84, 0.96) + getSunColor(sunDir) * 0.22,
      vec3(0.32, 0.48, 0.74),
      nightAmt
    );
    float limitT = min(maxT, 20.0);

    for (int layer = zero; layer < 2; layer++) {
      float cell = (layer == 0) ? 1.05 : 2.05;
      float tStart = (layer == 0) ? 0.65 : 4.2;
      float tStep  = (layer == 0) ? 1.25 : 2.6;

      for (int i = zero; i < 6; i++) {
        float t = tStart + float(i) * tStep;
        if (t >= limitT) break;
        vec3 p = ro + rd * t;
        // Downward gentle snow fall + breeze drift!
        vec3 drift = vec3(
          uTime * (0.32 + 0.28 * uWind),
          -uTime * (0.72 + 0.18 * float(layer)),
          uTime * (0.14 + 0.12 * uWind)
        );
        vec3 q = (p - drift) / cell;
        vec3 cid = floor(q);
        vec3 h = hash33(cid + vec3(float(i) * 17.1, float(layer) * 43.3, 11.7));
        if (h.x < 0.22) continue;

        vec3 sway = vec3(
          sin(uTime * (1.1 + h.y * 0.8) + h.z * TAU) * 0.22,
          cos(uTime * (0.7 + h.z * 0.5) + h.x * TAU) * 0.08,
          cos(uTime * (0.9 + h.x * 0.8) + h.y * TAU) * 0.22
        );
        vec3 fWorld = (cid + 0.5 + (h - 0.5) * 0.68 + sway) * cell + drift;
        float gh = terrainH(fWorld.xz);
        if (fWorld.y <= gh + 0.06) continue;

        float proj = dot(fWorld - ro, rd);
        if (proj > 0.35 && proj < limitT) {
          float d = length(fWorld - (ro + rd * proj));
          float rFlake = mix(0.011, 0.024, h.y) * (0.65 + 0.08 * proj);
          float disc = smoothstep(rFlake, rFlake * 0.18, d);
          float fade = smoothstep(0.35, 1.3, proj) * smoothstep(limitT, limitT * 0.55, proj);
          float sparkle = 0.78 + 0.22 * sin(uTime * 3.6 + h.z * 50.0);
          snowAcc += flakeLight * disc * fade * sparkle * (layer == 0 ? 0.85 : 0.52);
        }
      }
    }
    return snowAcc;
  }

  bool isDand = (wid == WORLD_DANDELION);
  float dayVis = isDand ? 1.0 : (1.0 - getNightFactor(sunDir));
  if (dayVis < 0.02) return vec3(0.0);

  vec3 accum = vec3(0.0);
  float cosSun = dot(rd, sunDir);
  float forwardGlow = 0.28 + 1.55 * pow(max(cosSun, 0.0), 4.0) + 1.8 * pow(max(cosSun, 0.0), 16.0);
  vec3 sunCol = isDand ? (getSunColor(sunDir) + vec3(0.45, 0.56, 0.72) * getNightFactor(sunDir)) : getSunColor(sunDir);

  // Sunlit pollen motes / drifting crimson poppy petals / floating white dandelion wish seeds!
  float cellSize = isDand ? 1.38 : 1.65;
  float limitT = min(maxT, 16.0);
  for (int i = zero; i < 6; i++) {
    float t = 1.0 + float(i) * 2.1;
    if (t >= limitT) break;
    vec3 p = ro + rd * t;
    vec3 drift = vec3(uTime * (0.28 + 0.16 * uWind), sin(uTime * 0.65 + float(i)) * 0.20 + (isDand ? uTime * 0.06 : 0.0), uTime * 0.15);
    vec3 q = (p - drift) / cellSize;
    vec3 cid = floor(q);
    vec3 h = hash33(cid + float(i) * 13.7);

    float thresh = isDand ? 0.32 : 0.44;
    if (h.x > thresh) {
      vec3 localMote = (h - 0.5) * 0.72 + vec3(
        sin(uTime * (0.9 + h.y) + h.z * TAU) * 0.16,
        cos(uTime * (0.7 + h.z) + h.x * TAU) * 0.14,
        sin(uTime * (0.8 + h.x) + h.y * TAU) * 0.16
      );
      vec3 moteWorld = (cid + 0.5 + localMote) * cellSize + drift;
      float gh = terrainH(moteWorld.xz);
      if (moteWorld.y > gh + 0.22 && moteWorld.y < gh + 3.4) {
        float proj = dot(moteWorld - ro, rd);
        if (proj > 0.4 && proj < limitT) {
          float d = length(moteWorld - (ro + rd * proj));
          float radius = mix(isDand ? 0.018 : 0.009, isDand ? 0.034 : 0.022, h.y) * (0.65 + 0.12 * proj);
          float glow = smoothstep(radius, radius * 0.12, d);
          float fade = smoothstep(0.4, 1.5, proj) * smoothstep(16.0, 7.0, proj);
          float twinkle = 0.72 + 0.28 * sin(uTime * 4.5 + h.z * 40.0);
          vec3 pTint = (wid == WORLD_POPPY && h.z > 0.45) ? vec3(1.15, 0.18, 0.12)
                     : isDand ? vec3(1.05, 1.04, 0.98)
                     : vec3(1.0);
          float boost = isDand ? 0.48 : 0.20;
          accum += sunCol * pTint * boost * forwardGlow * glow * fade * twinkle * (0.65 + 0.55 * h.z) * dayVis;
        }
      }
    }
  }

  float bfVis = 1.0 - getNightFactor(sunDir);
  if (bfVis > 0.05) {
    float bfCell = 3.6;
    float bfLimit = min(maxT, 18.0);
    for (int i = zero; i < 4; i++) {
      float t = 1.6 + float(i) * 3.4;
      if (t >= bfLimit) break;
      vec3 p = ro + rd * t;
      vec3 cid = floor(p / bfCell);
      vec3 h = hash33(cid + vec3(47.2, -19.3, 11.8));
      if (h.x < 0.45) continue;

      float ph = h.y * TAU;
      float bt = uTime * (1.2 + 0.5 * h.z) + ph;
      vec2 bXZ = (cid.xz + 0.5) * bfCell + vec2(sin(bt) * 0.95, cos(bt * 0.78) * 0.95);
      float gh = terrainH(bXZ);
      float bY = gh + mix((wid == WORLD_SUNFLOWER) ? 1.65 : 1.05, (wid == WORLD_SUNFLOWER) ? 2.55 : 1.95, h.z) + sin(bt * 2.4) * 0.22;
      vec3 bPos = vec3(bXZ.x, bY, bXZ.y);

      float proj = dot(bPos - ro, rd);
      if (proj < 0.8 || proj > bfLimit) continue;
      vec3 rel = (ro + rd * proj) - bPos;
      float d = length(rel);
      if (d > 0.14) continue;

      vec3 wingRight = normalize(cross(vec3(0.0, 1.0, 0.0), rd));
      vec3 wingUp = cross(rd, wingRight);
      vec2 wuv = vec2(dot(rel, wingRight), dot(rel, wingUp));
      float flap = 0.28 + 0.72 * abs(sin(uTime * (13.0 + h.y * 5.0) + ph));
      vec2 sym = vec2(abs(wuv.x) / max(flap, 0.2), wuv.y);

      float dFore = length((sym - vec2(0.022,  0.012)) * vec2(1.0, 1.35)) - 0.021;
      float dHind = length((sym - vec2(0.016, -0.012)) * vec2(1.15, 1.15)) - 0.015;
      float wing = smoothstep(0.005, -0.002, min(dFore, dHind));
      if (wing > 0.01) {
        vec3 bfCol = (wid == WORLD_LAVENDER)  ? ((h.z > 0.5) ? vec3(1.12, 1.08, 1.18) : vec3(0.95, 0.72, 1.18))
                   : (wid == WORLD_TULIP)     ? ((h.z > 0.5) ? vec3(1.15, 0.55, 0.82) : vec3(1.12, 0.96, 0.45))
                   : (wid == WORLD_DANDELION) ? vec3(1.12, 1.10, 1.04)
                   : ((h.z > 0.5) ? vec3(1.15, 0.78, 0.12) : vec3(1.05, 0.96, 0.74));
        float rimDark = smoothstep(0.016, 0.028, length(sym));
        bfCol = mix(bfCol, vec3(0.14, 0.08, 0.04), rimDark * 0.55);
        float fade = smoothstep(0.8, 2.2, proj) * smoothstep(18.0, 11.0, proj);
        accum += bfCol * (0.65 + 0.55 * forwardGlow) * wing * fade * 0.85 * bfVis;
      }
    }
  }

  return accum;
}

vec3 computePortalGlowHalo(vec3 ro, vec3 rd, float maxT) {
  if (uPortalInfo.x < 0.5 || uPortalInfo.z < 0.02) return vec3(0.0);
  float tP = intersectPortalPlane(ro, rd, uPortalPos, uPortalBasis);
  if (tP <= 0.05 || tP > min(maxT + 0.35, 160.0)) return vec3(0.0);

  vec3 hp = ro + rd * tP;
  vec4 pEval = evalPortalArch(hp, uPortalPos, uPortalBasis);
  float edgeDist = abs(pEval.x - 0.04);
  if (edgeDist > 1.35) return vec3(0.0);

  float tightHalo = exp(-edgeDist * 7.5);
  float wideHalo  = exp(-edgeDist * 2.2) * 0.32 * smoothstep(1.35, 0.85, edgeDist);
  float shimmer = 0.82 + 0.18 * sin(pEval.z * 5.2 - uTime * 3.6 + abs(pEval.y) * 3.1);
  float distFade = smoothstep(160.0, 18.0, tP);

  vec3 col1 = getPortalGlowColor(uPortalInfo.y);
  vec3 col2 = getPortalAccentColor(uPortalInfo.y);
  vec3 glowCol = mix(col1, col2, 0.35 * shimmer);
  float innerVeil = (pEval.x < 0.0) ? (0.045 * exp(-pEval.z * 0.65)) : 0.0;

  return glowCol * ((tightHalo * 1.15 + wideHalo + innerVeil) * shimmer * distFade * uPortalInfo.z);
}

void main() {
  int zero = min(uFrame, 0);
  vec2 ndc = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalfFov = tan(0.5 * uFov);

  vec3 rd = normalize(
    uCamFwd +
    ndc.x * aspect * tanHalfFov * uCamRight +
    ndc.y * tanHalfFov * uCamUp
  );

  float rawDepth = texture(uWorldTex, vUv).a;
  float worldDepth = (uHdrMode == 0) ? (rawDepth >= 0.992 ? 5000.0 : rawDepth * 500.0) : rawDepth;
  float dither = interleavedGradientNoise(gl_FragCoord.xy, uFrame);

  int activeWorld = uWorldId;
  vec3 activeSun = normalize(uSunDir);
  vec3 activeMoon = normalize(uMoonDir);
  vec3 activeRo = uCamPos;
  float activeDepth = worldDepth;

  if (uPortalInfo.x > 0.5 && uPortalInfo.z > 0.02) {
    float tP = intersectPortalPlane(uCamPos, rd, uPortalPos, uPortalBasis);
    if (tP > 0.04 && tP < worldDepth - 0.05) {
      vec4 pEval = evalPortalArch(uCamPos + rd * tP, uPortalPos, uPortalBasis);
      if (pEval.x < 0.0) {
        activeWorld = int(uPortalInfo.y + 0.5);
        activeSun = normalize(uDestSunDir);
        activeMoon = normalize(uDestMoonDir);
        activeRo = uCamPos + rd * tP;
        activeDepth = max(worldDepth - tP, 0.1);
      }
    }
  }

  vec3 vol = vec3(0.0);
  vol += computeVolumetricRays(activeRo, rd, activeDepth, activeWorld, activeSun, activeMoon, dither, zero);
  vol += computeFirefliesAndSpores(activeRo, rd, activeDepth, activeWorld, activeSun, zero);
  vol += computeDayButterfliesAndPollen(activeRo, rd, activeDepth, activeWorld, activeSun, zero);
  vol += computePortalGlowHalo(uCamPos, rd, worldDepth);

  vol = max(vol, vec3(0.0));
  if (any(isnan(vol)) || any(isinf(vol))) vol = vec3(0.0);

  fragColor = vec4(vol, 1.0);
}
`;
  };
})(window);

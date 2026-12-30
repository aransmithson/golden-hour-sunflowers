/**
 * Pass 2 Dedicated Half-Res Volumetric & Living Ambience Shader (`VolumetricPass`):
 * 1. True 3D Raymarched Volumetric Golden-Hour God-Rays by day & cool silver lunar shafts at night
 * 2. Lush Magical Swarm of Warm Golden-Chartreuse Bioluminescent Fireflies rising across the
 *    sunflower valley at twilight & night (multi-scale drifting bokeh orbs with organic blink pulses!)
 * 3. Fluttering Golden Swallowtail Butterflies & Sunlit Pollen Motes during day & golden hour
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

uniform vec3  uSunDir;
uniform vec3  uMoonDir;
uniform float uWind;

${NS.COMMON_GLSL}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.01), 1.5));
}

// Fast 3-step analytical canopy sun-shaft occlusion test -> real crepuscular god-rays!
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

// ---------------------------------------------------------------------------
// 1. True 3D Raymarched Volumetric God-Rays (Golden Sunbeams -> Cool Lunar Mist)
// ---------------------------------------------------------------------------
vec3 computeVolumetricRays(vec3 ro, vec3 rd, float maxT, vec3 sunDir, vec3 moonDir, float dither, int zero) {
  float nightAmt = getNightFactor(sunDir);
  vec3 lightDir = (nightAmt > 0.6) ? moonDir : sunDir;
  float cosL = dot(rd, lightDir);
  if (cosL < -0.15) return vec3(0.0);

  float maxDist = min(maxT, 34.0);
  if (maxDist < 1.2) return vec3(0.0);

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

  vec3 dayRayCol = getSunColor(sunDir) * vec3(1.0, 0.76, 0.44) * mix(1.25, 0.50, smoothstep(0.06, 0.48, sunDir.y));
  vec3 nightRayCol = getMoonColor(sunDir) * vec3(0.65, 0.82, 1.0) * 0.85;
  return (dayRayCol + nightRayCol) * accum * phase * 0.055;
}

// ---------------------------------------------------------------------------
// 2. Magical Bioluminescent Firefly Swarm at Dusk & Starry Night!
// ---------------------------------------------------------------------------
vec3 computeNightFireflies(vec3 ro, vec3 rd, float maxT, vec3 sunDir, int zero) {
  // Fireflies begin waking gently in late twilight (sun < 6 deg) and fill the night meadow!
  float fireflyAmt = smoothstep(0.11, -0.04, sunDir.y);
  if (fireflyAmt < 0.01) return vec3(0.0);

  vec3 accum = vec3(0.0);
  float limitT = min(maxT, 28.0);

  // Two multi-scale 3D strata: intimate close drifting fireflies (1.5..13m) + distant twinkling valley swarm (8..28m)!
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
      vec3 drift = vec3(sin(uTime * 0.22 + float(i)) * 0.6, sin(uTime * 0.45) * 0.14, cos(uTime * 0.18) * 0.5);
      vec3 q = (p - drift) / cell;
      vec3 cid = floor(q);
      vec3 h = hash33(cid + vec3(float(i) * 19.3, float(layer) * 53.7, 7.1));

      if (h.x > 0.36) {
        float ph = h.y * TAU;
        vec3 wander = vec3(
          sin(uTime * (0.65 + 0.55 * h.z) + ph) * 0.34,
          sin(uTime * (0.85 + 0.40 * h.x) + ph * 1.3) * 0.22,
          cos(uTime * (0.58 + 0.50 * h.y) + ph * 0.8) * 0.34
        );
        vec3 fWorld = (cid + 0.5 + (h - 0.5) * 0.55 + wander) * cell + drift;
        float gh = terrainH(fWorld.xz);
        // Hover organically right among the sunflower stalks & just above the golden heads!
        float targetY = gh + mix(0.45, 2.55, h.z) + sin(uTime * 0.9 + ph) * 0.18;
        fWorld.y = mix(fWorld.y, targetY, 0.72);

        if (fWorld.y > gh + 0.20 && fWorld.y < gh + 3.1) {
          float proj = dot(fWorld - ro, rd);
          if (proj > 0.5 && proj < limitT) {
            float d = length(fWorld - (ro + rd * proj));
            // Authentic rhythmic firefly bioluminescent flash: slow swell + bright warm blink + dark pause!
            float blinkWave = sin(uTime * (1.35 + h.y * 1.45) + h.x * 40.0);
            float pulse = pow(max(blinkWave, 0.0), 2.4) * 0.92 + 0.08;

            float coreR = min(mix(0.011, 0.020, h.z) * (0.65 + 0.07 * proj), 0.0105 * proj);
            float haloR = coreR * 3.4;
            float core = exp(-(d * d) / max(coreR * coreR, 1e-6));
            float halo = exp(-(d * d) / max(haloR * haloR, 1e-6));

            float fade = smoothstep(0.5, 1.8, proj) * smoothstep(limitT, limitT * 0.52, proj);
            // Warm bioluminescent golden-chartreuse core + soft honey-amber aura
            vec3 coreCol = mix(vec3(1.15, 0.98, 0.28), vec3(0.88, 1.15, 0.24), h.x);
            vec3 haloCol = vec3(1.05, 0.72, 0.12);
            accum += (coreCol * core * 3.6 + haloCol * halo * 0.52) * pulse * fade * fireflyAmt;
          }
        }
      }
    }
  }

  return accum;
}

// ---------------------------------------------------------------------------
// 3. Daytime & Golden-Hour Pollen Motes + Fluttering Golden Butterflies
// ---------------------------------------------------------------------------
vec3 computeDayButterfliesAndPollen(vec3 ro, vec3 rd, float maxT, vec3 sunDir, int zero) {
  float dayVis = 1.0 - getNightFactor(sunDir);
  if (dayVis < 0.02) return vec3(0.0);

  vec3 accum = vec3(0.0);
  float cosSun = dot(rd, sunDir);
  float forwardGlow = 0.28 + 1.55 * pow(max(cosSun, 0.0), 4.0) + 1.8 * pow(max(cosSun, 0.0), 16.0);
  vec3 sunCol = getSunColor(sunDir);

  // Sunlit drifting pollen motes
  float cellSize = 1.65;
  float limitT = min(maxT, 15.0);
  for (int i = zero; i < 6; i++) {
    float t = 1.0 + float(i) * 2.1;
    if (t >= limitT) break;
    vec3 p = ro + rd * t;
    vec3 drift = vec3(uTime * (0.26 + 0.14 * uWind), sin(uTime * 0.65 + float(i)) * 0.18, uTime * 0.15);
    vec3 q = (p - drift) / cellSize;
    vec3 cid = floor(q);
    vec3 h = hash33(cid + float(i) * 13.7);

    if (h.x > 0.44) {
      vec3 localMote = (h - 0.5) * 0.72 + vec3(
        sin(uTime * (0.9 + h.y) + h.z * TAU) * 0.14,
        cos(uTime * (0.7 + h.z) + h.x * TAU) * 0.11,
        sin(uTime * (0.8 + h.x) + h.y * TAU) * 0.14
      );
      vec3 moteWorld = (cid + 0.5 + localMote) * cellSize + drift;
      float gh = terrainH(moteWorld.xz);
      if (moteWorld.y > gh + 0.25 && moteWorld.y < gh + 3.2) {
        float proj = dot(moteWorld - ro, rd);
        if (proj > 0.4 && proj < limitT) {
          float d = length(moteWorld - (ro + rd * proj));
          float radius = mix(0.009, 0.022, h.y) * (0.65 + 0.12 * proj);
          float glow = smoothstep(radius, radius * 0.15, d);
          float fade = smoothstep(0.4, 1.5, proj) * smoothstep(15.0, 7.0, proj);
          float twinkle = 0.72 + 0.28 * sin(uTime * 4.5 + h.z * 40.0);
          accum += sunCol * 0.20 * forwardGlow * glow * fade * twinkle * (0.65 + 0.55 * h.z) * dayVis;
        }
      }
    }
  }

  // Fluttering Golden Swallowtail Butterflies bobbing above the sunlit blooms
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
    float bY = gh + mix(1.65, 2.55, h.z) + sin(bt * 2.4) * 0.22;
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
      vec3 bfCol = (h.z > 0.5) ? vec3(1.15, 0.78, 0.12) : vec3(1.05, 0.96, 0.74);
      float rimDark = smoothstep(0.016, 0.028, length(sym));
      bfCol = mix(bfCol, vec3(0.14, 0.08, 0.04), rimDark * 0.55);
      float fade = smoothstep(0.8, 2.2, proj) * smoothstep(18.0, 11.0, proj);
      accum += bfCol * (0.65 + 0.55 * forwardGlow) * wing * fade * 0.85 * dayVis;
    }
  }

  return accum;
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

  float worldDepth = texture(uWorldTex, vUv).a;
  float dither = interleavedGradientNoise(gl_FragCoord.xy, uFrame);
  vec3 sunDir = normalize(uSunDir);
  vec3 moonDir = normalize(uMoonDir);

  vec3 vol = vec3(0.0);
  vol += computeVolumetricRays(uCamPos, rd, worldDepth, sunDir, moonDir, dither, zero);
  vol += computeNightFireflies(uCamPos, rd, worldDepth, sunDir, zero);
  vol += computeDayButterfliesAndPollen(uCamPos, rd, worldDepth, sunDir, zero);

  vol = max(vol, vec3(0.0));
  if (any(isnan(vol)) || any(isinf(vol))) vol = vec3(0.0);

  fragColor = vec4(vol, 1.0);
}
`;
  };
})(window);

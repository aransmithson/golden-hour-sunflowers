/**
 * Shared GLSL ES 3.00 math & Full 24-Hour Atmospheric Sky Engine:
 * - Dawn -> Crisp Sunny Day -> Molten Golden Hour -> Violet Twilight -> Starry Moonlit Night!
 * - Procedural twinkling starfield, faint Milky Way glow, luminous silver Moon with lunar halo
 * - Organic irregular shoreline rainwater puddles along the country dirt trail
 * - Distant gliding sky swallows during daytime & golden hour
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.COMMON_GLSL = /* glsl */ `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float PHI = 1.61803398875;
const float GOLDEN_ANGLE = 2.39996322973;

const float CELL_X = 0.80;
const float CELL_Z = 0.74;

const int MAT_SKY        = 0;
const int MAT_SOIL       = 1;
const int MAT_PATH       = 2;
const int MAT_GRASS      = 3;
const int MAT_STALK      = 4;
const int MAT_LEAF       = 5;
const int MAT_CALYX      = 6;
const int MAT_DISC       = 7;
const int MAT_PETAL      = 8;
const int MAT_FAR_CANOPY = 9;

// ---------------------------------------------------------------------------
// Deterministic Hashes & Interleaved Gradient Noise
// ---------------------------------------------------------------------------
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec4 hash24(vec2 p) {
  vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float interleavedGradientNoise(vec2 pix, int frame) {
  vec2 p = pix + 5.588238 * float(frame & 63);
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float rowShiftForZ(int iz) {
  return hash11(float(iz) * 1.73 + 3.1);
}

// ---------------------------------------------------------------------------
// Smooth Value Noise & Rotated fBm
// ---------------------------------------------------------------------------
float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 FBM_ROT = mat2(0.80, -0.60, 0.60, 0.80);

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise2(p);
    p = FBM_ROT * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float fbm2Fine(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise2(p);
    p = FBM_ROT * p * 2.05 + vec2(9.2, 23.4);
    a *= 0.5;
  }
  return v;
}

// ---------------------------------------------------------------------------
// World Terrain, Winding Country Trail & Irregular Organic Rainwater Puddles
// ---------------------------------------------------------------------------
float pathCenterX(float z) {
  return 4.2 * sin(z * 0.045) + 1.9 * cos(z * 0.105 + 0.7);
}

float terrainH(vec2 p) {
  float h = 0.0;
  h += 3.2  * (vnoise2(p * 0.011 + vec2(4.1, -2.7)) - 0.5);
  h += 1.45 * (vnoise2(p * 0.024 + vec2(-1.9, 5.3)) - 0.5);
  h += 0.42 * (vnoise2(p * 0.062 + vec2(8.2,  1.4)) - 0.5);

  float dPath = abs(p.x - pathCenterX(p.y));
  float pathTrough = 1.0 - smoothstep(0.35, 1.35, dPath);
  h -= 0.065 * pathTrough;
  return h;
}

vec3 terrainNormal(vec2 p, float eps) {
  float hL = terrainH(p - vec2(eps, 0.0));
  float hR = terrainH(p + vec2(eps, 0.0));
  float hD = terrainH(p - vec2(0.0, eps));
  float hU = terrainH(p + vec2(0.0, eps));
  return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
}

// Organic irregular rainwater puddles with multi-octave ragged shorelines & wider wet mud margin!
vec2 puddleField(vec2 p) {
  float dPath = abs(p.x - pathCenterX(p.y));
  if (dPath > 1.25) return vec2(0.0);

  float rutMask = 0.62 + 0.38 * (1.0 - smoothstep(0.0, 0.42, abs(dPath - 0.28)));
  float edgeFade = 1.0 - smoothstep(0.54, 1.02, dPath);
  float n1 = vnoise2(p * vec2(0.24, 0.16) + vec2(5.1, -2.3));
  float n2 = vnoise2(p * vec2(0.68, 0.48) + vec2(-3.4, 7.8));
  float n3 = vnoise2(p * vec2(2.1,  1.9)  + vec2(1.7, -6.2));
  // Fine grit shoreline perturbation breaks up any oval blobs into natural mud puddles!
  float edgeGrit = (vnoise2(FBM_ROT * p * 5.8) - 0.5) * 0.085;
  float basin = (n1 * 0.56 + n2 * 0.28 + n3 * 0.16) * rutMask * edgeFade + edgeGrit;

  float water = smoothstep(0.49, 0.61, basin);
  float damp  = smoothstep(0.32, 0.52, basin);
  return vec2(water, damp);
}

// ---------------------------------------------------------------------------
// 24-Hour Solar & Lunar Radiance Palette (Dawn -> Day -> Golden -> Dusk -> Night)
// ---------------------------------------------------------------------------
float getNightFactor(vec3 sunDir) {
  return smoothstep(0.06, -0.10, sunDir.y);
}

vec3 getSunColor(vec3 sunDir) {
  float vis = smoothstep(-0.04, 0.04, sunDir.y);
  if (vis <= 0.001) return vec3(0.0);
  float elev = clamp(sunDir.y, 0.0, 0.90);
  vec3 sunsetCol = vec3(1.00, 0.30, 0.08);
  vec3 goldenCol = vec3(1.00, 0.70, 0.34);
  vec3 dayCol    = vec3(1.00, 0.95, 0.86);
  vec3 col = mix(sunsetCol, goldenCol, smoothstep(0.02, 0.18, elev));
  col = mix(col, dayCol, smoothstep(0.20, 0.55, elev));
  float power = mix(3.4, 5.4, smoothstep(0.02, 0.24, elev));
  return col * power * vis;
}

vec3 getMoonColor(vec3 sunDir) {
  float nightAmt = getNightFactor(sunDir);
  return vec3(0.26, 0.36, 0.62) * (0.72 * nightAmt);
}

vec3 getSkyZenithColor(vec3 sunDir) {
  float elev = sunDir.y;
  vec3 nightZ  = vec3(0.006, 0.011, 0.036);
  vec3 duskZ   = vec3(0.032, 0.062, 0.19);
  vec3 goldZ   = vec3(0.065, 0.145, 0.36);
  vec3 dayZ    = vec3(0.095, 0.28,  0.66);

  vec3 col = mix(nightZ, duskZ, smoothstep(-0.14, 0.01, elev));
  col = mix(col, goldZ, smoothstep(0.01, 0.16, elev));
  col = mix(col, dayZ,  smoothstep(0.18, 0.55, elev));
  return col;
}

vec3 getSkyHorizonColor(vec3 sunDir, float cosSun) {
  float elev = sunDir.y;
  vec3 nightH = vec3(0.018, 0.030, 0.072);

  // Dusk / Golden hour anti-solar Belt-of-Venus rose-lavender vs blazing apricot-gold solar side
  vec3 duskAnti = vec3(0.24, 0.16, 0.28);
  vec3 duskWarm = vec3(0.95, 0.32, 0.10);
  vec3 duskH = mix(duskAnti, duskWarm, smoothstep(-0.35, 0.85, cosSun));

  vec3 goldAnti = vec3(0.46, 0.33, 0.40);
  vec3 goldWarm = vec3(1.14, 0.50, 0.19);
  vec3 goldH = mix(goldAnti, goldWarm, smoothstep(-0.35, 0.85, cosSun));

  vec3 dayH = mix(vec3(0.48, 0.66, 0.88), vec3(0.76, 0.84, 0.94), smoothstep(-0.2, 0.9, cosSun));

  vec3 col = mix(nightH, duskH, smoothstep(-0.14, 0.00, elev));
  col = mix(col, goldH, smoothstep(0.00, 0.15, elev));
  col = mix(col, dayH,  smoothstep(0.18, 0.52, elev));
  return col;
}

// ---------------------------------------------------------------------------
// Full 24-Hour Sky Dome (Sun, Moon, Twinkling Stars, Milky Way, Clouds, Swallows)
// ---------------------------------------------------------------------------
vec3 renderSky(vec3 rd, vec3 sunDir, vec3 moonDir, float time, bool includeDiscs) {
  float y = max(rd.y, 0.0);
  float cosSun = dot(rd, sunDir);
  float cosSunClamped = max(cosSun, 0.0);
  float nightAmt = getNightFactor(sunDir);
  float sunVis = smoothstep(-0.08, 0.06, sunDir.y);

  vec3 zenith = getSkyZenithColor(sunDir);
  vec3 horizon = getSkyHorizonColor(sunDir, cosSun);

  float horizPow = pow(1.0 - y, 3.6);
  vec3 sky = mix(zenith, horizon, horizPow);

  // Warm peach-apricot sunset band near horizon (peaks around golden hour & twilight!)
  float goldBell = smoothstep(-0.14, 0.04, sunDir.y) * (1.0 - smoothstep(0.18, 0.45, sunDir.y));
  float warmBand = exp(-y * 9.0) * (0.42 + 0.58 * smoothstep(-0.2, 0.9, cosSun));
  sky += vec3(0.56, 0.22, 0.065) * warmBand * goldBell;

  // Solar Mie forward-scattering golden aureole
  if (sunVis > 0.001) {
    float mieWide  = pow(cosSunClamped, 6.0) * mix(0.60, 0.22, smoothstep(0.16, 0.55, sunDir.y));
    float mieMid   = pow(cosSunClamped, 36.0) * mix(1.15, 0.48, smoothstep(0.16, 0.55, sunDir.y));
    float mieTight = pow(cosSunClamped, 240.0) * 2.5;
    vec3 sunTint = normalize(getSunColor(sunDir) + 1e-4);
    sky += sunTint * (mieWide * vec3(1.0, 0.78, 0.50) + mieMid * vec3(1.0, 0.84, 0.58) + mieTight) * sunVis;
  }

  // Starry Night Sky: Crisp Twinkling Starfield + Faint Dusty Milky Way + Luminous Moon!
  float starVis = smoothstep(0.08, -0.06, sunDir.y);
  if (starVis > 0.01 && rd.y > 0.01) {
    // Soft diagonal Milky Way nebula band arching across the summer night sky
    vec2 mwProj = rd.xz / (rd.y + 0.35);
    float mwBand = exp(-pow((rd.x * 0.65 - rd.z * 0.45 + 0.15), 2.0) * 5.5) * smoothstep(0.02, 0.45, rd.y);
    float mwDust = fbm2(mwProj * 2.2 + vec2(3.1, -1.7));
    sky += vec3(0.028, 0.040, 0.078) * mwBand * mwDust * starVis;

    // Two layers of twinkling procedural stars across the dome
    vec2 sphUV = vec2(atan(rd.x, rd.z) * 48.0, asin(clamp(rd.y, 0.0, 1.0)) * 48.0);
    for (int sl = 0; sl < 2; sl++) {
      float scale = (sl == 0) ? 1.0 : 2.1;
      vec2 suv = sphUV * scale;
      vec2 sid = floor(suv);
      vec2 sf = fract(suv) - 0.5;
      vec4 sh = hash24(sid + float(sl) * 71.3);
      float thresh = (sl == 0) ? 0.965 : 0.982;
      if (sh.x > thresh) {
        vec2 offset = (sh.yz - 0.5) * 0.62;
        float dStar = length(sf - offset);
        float size = (sl == 0) ? 0.11 : 0.09;
        float star = smoothstep(size, 0.01, dStar);
        float twinkle = 0.62 + 0.38 * sin(time * (2.2 + sh.w * 4.5) + sh.x * 120.0);
        // Subtle astronomical star color temperature (blue-white to warm amber)
        vec3 sCol = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.88, 0.72), sh.w);
        float horizMask = smoothstep(0.015, 0.22, rd.y);
        sky += sCol * star * twinkle * horizMask * starVis * (sl == 0 ? 1.55 : 0.85);
      }
    }

    // Soft silvery lunar Mie halo around the Moon
    float cosMoon = max(dot(rd, moonDir), 0.0);
    sky += vec3(0.20, 0.30, 0.54) * (pow(cosMoon, 10.0) * 0.28 + pow(cosMoon, 96.0) * 0.65) * starVis;

    // Crisp luminous Moon disc with gentle lunar mare shading!
    if (includeDiscs) {
      float moonAng = acos(clamp(dot(rd, moonDir), -1.0, 1.0));
      float mR = 0.024;
      if (moonAng < mR * 1.1) {
        float mDisc = smoothstep(mR, mR * 0.88, moonAng);
        vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
        vec3 mUp = cross(moonDir, mRight);
        vec2 mUV = vec2(dot(rd - moonDir, mRight), dot(rd - moonDir, mUp)) / mR;
        float mare = fbm2(mUV * 2.8 + vec2(1.4, -0.9));
        vec3 moonSurface = mix(vec3(0.68, 0.75, 0.86), vec3(1.0, 0.99, 0.94), smoothstep(0.32, 0.72, mare));
        // Subtle crescent/gibbous phase shading
        float limb = sqrt(max(1.0 - dot(mUV, mUV), 0.0));
        sky = mix(sky, moonSurface * (2.6 + 1.2 * limb), mDisc * starVis);
      }
    }
  }

  // Layered backlit clouds (warm rose-gold at sunset, bright cream by day, cool silver-slate under moonlight!)
  if (rd.y > 0.015) {
    float cloudAlt = 1150.0;
    float tCloud = cloudAlt / (rd.y + 0.06);
    vec2 cp = rd.xz * tCloud * 0.00052 + vec2(time * 0.0045, time * 0.0022);

    vec2 warp = vec2(fbm2(cp * 1.4 + vec2(3.1, 7.4)), fbm2(cp * 1.4 + vec2(-5.2, 2.8)));
    float c1 = fbm2Fine(cp * 1.35 + warp * 0.65);
    float c2 = fbm2(cp * 3.1 - warp * 0.4 + vec2(time * 0.003, 0.0));
    float density = smoothstep(0.47, 0.79, c1 * 0.76 + c2 * 0.28);

    float horizFade = smoothstep(0.018, 0.16, rd.y);
    density *= horizFade * mix(0.75, 0.42, nightAmt);

    if (density > 0.002) {
      vec3 keyDir = (nightAmt > 0.5) ? moonDir : sunDir;
      vec2 sunStep = keyDir.xz / max(keyDir.y + 0.22, 0.22) * 0.075;
      float cSun = fbm2(cp * 1.35 + warp * 0.65 + sunStep);
      float lightDiff = clamp((c1 - cSun) * 3.2 + 0.52, 0.0, 1.0);

      // Day clouds vs Golden-Hour clouds vs Moonlit Night clouds
      vec3 cShadGold = mix(vec3(0.14, 0.12, 0.22), vec3(0.32, 0.22, 0.24), smoothstep(-0.3, 0.7, cosSun));
      vec3 cLitGold  = mix(vec3(1.18, 0.54, 0.28), vec3(1.48, 0.86, 0.46), lightDiff);
      vec3 cShadDay  = vec3(0.38, 0.46, 0.58);
      vec3 cLitDay   = vec3(1.22, 1.20, 1.16);
      vec3 cShadNit  = vec3(0.012, 0.018, 0.042);
      vec3 cLitNit   = vec3(0.075, 0.105, 0.195);

      float dayW = smoothstep(0.18, 0.52, sunDir.y);
      vec3 cShad = mix(mix(cShadGold, cShadDay, dayW), cShadNit, nightAmt);
      vec3 cLit  = mix(mix(cLitGold,  cLitDay,  dayW), cLitNit,  nightAmt);

      vec3 cloudCol = mix(cShad, cLit, lightDiff * 0.78 + 0.12);
      if (sunVis > 0.01) {
        vec3 sunTint = normalize(getSunColor(sunDir) + 1e-4);
        float silverLining = pow(cosSunClamped, 10.0) * (1.2 - 0.55 * density);
        cloudCol += sunTint * vec3(1.5, 1.12, 0.72) * silverLining * sunVis;
      } else {
        float moonEdge = pow(max(dot(rd, moonDir), 0.0), 12.0) * (1.0 - 0.5 * density);
        cloudCol += vec3(0.35, 0.48, 0.78) * moonEdge * nightAmt * 0.6;
      }

      cloudCol = mix(horizon, cloudCol, smoothstep(0.02, 0.20, rd.y));
      sky = mix(sky, cloudCol, density);
    }
  }

  // Crisp glowing Solar Disc
  if (includeDiscs && sunVis > 0.001) {
    float sunAng = acos(clamp(cosSun, -1.0, 1.0));
    float discR = 0.0145;
    float disc = smoothstep(discR, discR * 0.68, sunAng);
    float limb = mix(0.72, 1.0, sqrt(clamp(1.0 - (sunAng / discR) * (sunAng / discR), 0.0, 1.0)));
    vec3 sunTint = normalize(getSunColor(sunDir) + 1e-4);
    sky += sunTint * 24.0 * disc * limb * sunVis;
  }

  // Distant soaring swallows during daylight & golden hour
  if (includeDiscs && nightAmt < 0.5 && rd.y > 0.045 && rd.y < 0.34) {
    float az = atan(rd.x, rd.z);
    float flockAz = mod(az - time * 0.022 + PI, TAU) - PI;
    if (abs(flockAz) < 0.28) {
      for (int b = 0; b < 5; b++) {
        float fb = float(b);
        vec2 bCenter = vec2(
          (fb - 2.0) * 0.036 + sin(time * 0.4 + fb * 2.1) * 0.012,
          0.145 + abs(fb - 2.0) * 0.016 + cos(time * 0.35 + fb * 1.7) * 0.008
        );
        vec2 bp = vec2(flockAz, rd.y) - bCenter;
        float flap = sin(time * 6.2 + fb * 1.9) * 0.0038;
        float wingCurve = abs(bp.x) * 0.35 - (bp.x * bp.x) * 28.0 + flap * abs(bp.x) * 45.0;
        float bird = smoothstep(0.0014, 0.0004, abs(bp.y - wingCurve)) * smoothstep(0.011, 0.002, abs(bp.x));
        sky = mix(sky, vec3(0.14, 0.09, 0.07), bird * 0.72 * (1.0 - nightAmt * 2.0));
      }
    }
  }

  if (rd.y < 0.0) {
    vec3 groundHor = mix(vec3(0.22, 0.15, 0.07), vec3(0.01, 0.016, 0.032), nightAmt);
    sky = mix(sky, groundHor, smoothstep(0.0, -0.15, rd.y));
  }

  return sky;
}

// ---------------------------------------------------------------------------
// 24-Hour Volumetric Aerial Perspective Haze (Warm Golden Mist -> Cool Moonlit Fog)
// ---------------------------------------------------------------------------
vec3 applyGoldenHaze(vec3 col, float dist, vec3 rd, vec3 ro, vec3 sunDir, vec3 moonDir) {
  float cosSun = max(dot(rd, sunDir), 0.0);
  float nightAmt = getNightFactor(sunDir);
  float dayW = smoothstep(0.18, 0.52, sunDir.y);

  float avgY = ro.y + rd.y * min(dist, 120.0) * 0.5;
  float lowMist = exp(-max(avgY - 0.5, 0.0) * 0.14);
  float density = 0.0019 + 0.0024 * lowMist;
  float fogAmt = 1.0 - exp(-dist * density);

  vec3 goldFog = mix(vec3(0.34, 0.29, 0.34), vec3(0.95, 0.56, 0.26), smoothstep(-0.35, 0.85, dot(rd, sunDir)));
  vec3 dayFog  = vec3(0.56, 0.70, 0.88);
  vec3 nightFog = vec3(0.015, 0.026, 0.062) + vec3(0.06, 0.10, 0.22) * pow(max(dot(rd, moonDir), 0.0), 8.0);

  vec3 baseFog = mix(mix(goldFog, dayFog, dayW), nightFog, nightAmt);
  vec3 sunScatter = getSunColor(sunDir) * 0.22 * (pow(cosSun, 5.0) * 0.85 + pow(cosSun, 24.0) * 0.70);
  vec3 fogCol = baseFog + sunScatter * (1.0 - dayW * 0.55);

  return mix(col, fogCol, clamp(fogAmt, 0.0, 0.94));
}
`;
})(window);

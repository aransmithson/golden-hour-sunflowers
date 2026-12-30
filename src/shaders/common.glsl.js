/**
 * Shared GLSL ES 3.00 Math, Seamless 360-Degree 24-Hour Sky, Deep-Space Ringed Planet Sky & Triangular Portal Math:
 * - ZERO atan/polar seams: 100% 3D unit-sphere seamless starfield & sky wrapping across every angle
 * - 6 Distinct Procedural Realms:
 *     0 = Golden Hour Sunflower Valley
 *     1 = Provence Lavender Field
 *     2 = Alien Bioluminescent World (deep-space nebula, dark dust lanes, spiral galaxy, 2 moons & HUGE ringed gas giant!)
 *     3 = Crimson Poppy Meadow
 *     4 = Dutch Striped Tulip Fields
 *     5 = Dandelion Wish Meadow
 * - Exact IQ Isosceles Glowing Triangular Portal math shared across SceneWorld & VolumetricPass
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

const int WORLD_SUNFLOWER = 0;
const int WORLD_LAVENDER  = 1;
const int WORLD_ALIEN     = 2;
const int WORLD_POPPY     = 3;
const int WORLD_TULIP     = 4;
const int WORLD_DANDELION = 5;

const int MAT_SKY          = 0;
const int MAT_SOIL         = 1;
const int MAT_PATH         = 2;
const int MAT_GRASS        = 3;
const int MAT_STALK        = 4;
const int MAT_LEAF         = 5;
const int MAT_CALYX        = 6;
const int MAT_DISC         = 7;
const int MAT_PETAL        = 8;
const int MAT_FAR_CANOPY   = 9;
const int MAT_LAV_BUSH     = 20;
const int MAT_LAV_SPIKE    = 21;
const int MAT_ALIEN_STEM   = 22;
const int MAT_ALIEN_PETAL  = 23;
const int MAT_ALIEN_CORE   = 24;
const int MAT_PORTAL_FRAME = 25;
const int MAT_POPPY_PETAL  = 26;
const int MAT_POPPY_CENTER = 27;
const int MAT_TULIP_LEAF   = 28;
const int MAT_TULIP_PETAL  = 29;
const int MAT_DAND_PUFF    = 30;
const int MAT_DAND_GOLD    = 31;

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
// Smooth Value Noise & Rotated fBm (2D & 3D for Seamless Space Nebulae!)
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

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash33(i + vec3(0.0, 0.0, 0.0)).x;
  float n100 = hash33(i + vec3(1.0, 0.0, 0.0)).x;
  float n010 = hash33(i + vec3(0.0, 1.0, 0.0)).x;
  float n110 = hash33(i + vec3(1.0, 1.0, 0.0)).x;
  float n001 = hash33(i + vec3(0.0, 0.0, 1.0)).x;
  float n101 = hash33(i + vec3(1.0, 0.0, 1.0)).x;
  float n011 = hash33(i + vec3(0.0, 1.0, 1.0)).x;
  float n111 = hash33(i + vec3(1.0, 1.0, 1.0)).x;
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

float fbm3Space(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise3(p);
    p = p * 2.06 + vec3(13.7, -9.2, 21.4);
    a *= 0.5;
  }
  return v;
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

vec2 puddleField(vec2 p) {
  float dPath = abs(p.x - pathCenterX(p.y));
  if (dPath > 1.25) return vec2(0.0);

  float rutMask = 0.62 + 0.38 * (1.0 - smoothstep(0.0, 0.42, abs(dPath - 0.28)));
  float edgeFade = 1.0 - smoothstep(0.54, 1.02, dPath);
  float n1 = vnoise2(p * vec2(0.24, 0.16) + vec2(5.1, -2.3));
  float n2 = vnoise2(p * vec2(0.68, 0.48) + vec2(-3.4, 7.8));
  float n3 = vnoise2(p * vec2(2.1,  1.9)  + vec2(1.7, -6.2));
  float edgeGrit = (vnoise2(FBM_ROT * p * 5.8) - 0.5) * 0.085;
  float basin = (n1 * 0.56 + n2 * 0.28 + n3 * 0.16) * rutMask * edgeFade + edgeGrit;

  float water = smoothstep(0.49, 0.61, basin);
  float damp  = smoothstep(0.32, 0.52, basin);
  return vec2(water, damp);
}

// ---------------------------------------------------------------------------
// Glowing Triangular Dimensional Portal Helpers (All 6 Realms!)
// portalPos = ground center (x, y, z); portalBasis = (fwdX, fwdZ, halfBaseW, triHeight)
// ---------------------------------------------------------------------------
vec4 evalPortalArch(vec3 p, vec3 portalPos, vec4 portalBasis) {
  vec2 fwd = normalize(portalBasis.xy + vec2(1e-6, 0.0));
  vec2 rgt = vec2(fwd.y, -fwd.x);
  float W = max(portalBasis.z, 0.6);
  float H = max(portalBasis.w, 1.0);

  vec2 relXZ = p.xz - portalPos.xz;
  float lx = dot(relXZ, rgt);
  float yBase = portalPos.y + 0.04;
  float ly = p.y - yBase;

  vec2 q = vec2(W, H);
  vec2 tp = vec2(abs(lx), H - ly);
  vec2 a = tp - q * clamp(dot(tp, q) / dot(q, q), 0.0, 1.0);
  vec2 b = tp - q * vec2(clamp(tp.x / q.x, 0.0, 1.0), 1.0);
  float s = -sign(q.y);
  vec2 d = min(
    vec2(dot(a, a), s * (tp.x * q.y - tp.y * q.x)),
    vec2(dot(b, b), s * (tp.y - q.y))
  );
  float dTri = -sqrt(d.x) * sign(d.y);

  float edgeParam = clamp(ly / H, 0.0, 1.0);
  return vec4(dTri - 0.035, lx, ly, edgeParam);
}

vec3 getPortalGlowColor(float destWorld) {
  if (destWorld > 4.5) return vec3(1.15, 1.38, 1.25); // Dandelion Meadow: pearlescent silver-white & soft sage glow
  if (destWorld > 3.5) return vec3(1.52, 0.44, 0.86); // Dutch Tulips: luminous rose-pink & coral radiance
  if (destWorld > 2.5) return vec3(1.65, 0.24, 0.18); // Crimson Poppies: blazing ruby-scarlet glow
  if (destWorld > 1.5) return vec3(0.14, 1.38, 1.62); // Alien World: electric cyan-turquoise cosmic plasma
  if (destWorld > 0.5) return vec3(0.92, 0.42, 1.48); // Lavender Field: amethyst-violet starlight
  return vec3(1.55, 0.96, 0.24);                      // Sunflower Valley: molten golden-amber sunfire
}

vec3 getPortalAccentColor(float destWorld) {
  if (destWorld > 4.5) return vec3(1.48, 1.38, 0.82); // Dandelion secondary: warm champagne sunbeam
  if (destWorld > 3.5) return vec3(1.55, 0.94, 0.42); // Tulips secondary: apricot-gold
  if (destWorld > 2.5) return vec3(1.55, 0.72, 0.22); // Poppies secondary: sunset ember
  if (destWorld > 1.5) return vec3(1.32, 0.22, 1.52); // Alien secondary: neon orchid-magenta
  if (destWorld > 0.5) return vec3(1.45, 0.84, 0.45); // Lavender secondary: warm peach-gold
  return vec3(1.45, 1.20, 0.65);                      // Sunflower secondary: bright sunlight
}

float intersectPortalPlane(vec3 ro, vec3 rd, vec3 portalPos, vec4 portalBasis) {
  vec3 fwd3 = normalize(vec3(portalBasis.x, 0.0, portalBasis.y));
  float denom = dot(rd, fwd3);
  if (abs(denom) < 1e-4) return -1.0;
  return dot(portalPos - ro, fwd3) / denom;
}

// ---------------------------------------------------------------------------
// 3-Layer 100% Seamless 3D Deep-Space Starfield (with Jewel Hero Stars!)
// ---------------------------------------------------------------------------
vec3 renderSeamlessStars(vec3 rd, float time, float boost, bool deepSpace) {
  if (rd.y < -0.02) return vec3(0.0);
  vec3 stars = vec3(0.0);
  float horizMask = smoothstep(0.004, 0.18, rd.y);

  // Layer 0: Crisp bright stars + Layer 1: Fine starfield dust
  for (int sl = 0; sl < 2; sl++) {
    float scale = (sl == 0) ? (deepSpace ? 82.0 : 72.0) : (deepSpace ? 190.0 : 148.0);
    vec3 p = rd * scale;
    vec3 cid = floor(p);
    vec3 f = fract(p) - 0.5;
    vec3 h = hash33(cid + float(sl) * 97.31);
    float thresh = (sl == 0) ? (deepSpace ? 0.905 : 0.935) : (deepSpace ? 0.875 : 0.958);
    if (h.x > thresh) {
      vec3 off = (h - 0.5) * 0.58;
      float d = length(f - off);
      float sz = (sl == 0) ? 0.21 : 0.18;
      float core = smoothstep(sz, 0.015, d);
      float tw = 0.68 + 0.32 * sin(time * (1.8 + h.z * 4.2) + h.y * 140.0);
      // Astronomical O/B/A/G/K/M blackbody star tints
      vec3 sHot  = vec3(0.66, 0.84, 1.05);
      vec3 sWarm = vec3(1.05, 0.86, 0.64);
      vec3 sRuby = vec3(1.05, 0.62, 0.52);
      vec3 tint = mix(sHot, sWarm, h.y);
      tint = mix(tint, sRuby, smoothstep(0.84, 1.0, h.z) * 0.6);
      float mag = pow(fract(h.x * 19.7), 2.2);
      stars += tint * core * tw * mix(0.45, 2.2, mag) * (sl == 0 ? 1.55 : 0.78);
    }
  }

  // Layer 2 (Deep Space): Rare bright jewel guide stars with delicate 4-point optical diffraction spikes!
  if (deepSpace) {
    vec3 p = rd * 36.0;
    vec3 cid = floor(p);
    vec3 f = fract(p) - 0.5;
    vec3 h = hash33(cid + vec3(311.7, -149.2, 83.4));
    if (h.x > 0.968) {
      vec3 dvec = f - (h - 0.5) * 0.45;
      float d = length(dvec);
      // Project onto local sky tangent plane for razor-thin cross diffraction spikes
      vec3 sR = normalize(cross(vec3(0.0, 1.0, 0.0), rd + vec3(1e-4, 0.0, 0.0)));
      vec3 sU = cross(rd, sR);
      vec2 sp = vec2(dot(dvec, sR), dot(dvec, sU));
      float halo = exp(-d * 11.0) * 1.4 + exp(-d * 34.0) * 3.8;
      float spike1 = exp(-abs(sp.y) * 58.0) * exp(-abs(sp.x) * 7.5);
      float spike2 = exp(-abs(sp.x) * 58.0) * exp(-abs(sp.y) * 7.5);
      float tw = 0.78 + 0.22 * sin(time * (1.4 + h.z * 2.5) + h.y * 90.0);
      vec3 tint = mix(vec3(0.72, 0.90, 1.15), vec3(1.15, 0.90, 0.68), h.y);
      stars += tint * (halo + (spike1 + spike2) * 1.25) * tw;
    }
  }

  return stars * horizMask * boost;
}

// ---------------------------------------------------------------------------
// 24-Hour Solar & Lunar Radiance Palette (Earth Worlds 0, 1, 3, 4, 5)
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
// UPGRADED Deep-Space Alien Sky:
// - Velvety obsidian cosmic depth, 3D domain-warped Galactic Core + dark dust lanes
// - Ionized teal/rose/violet emission nebulae, distant tilted spiral galaxy & meteors
// - 3-layer seamless starfield with bright 4-spike optical guide stars
// - MONUMENTAL 3D Ringed Gas Giant with storm vortex, Cassini & Encke gaps, twilight limb + 2 Moons!
// ---------------------------------------------------------------------------
vec3 renderAlienSky(vec3 rd, float time, bool includeDiscs) {
  float y = max(rd.y, 0.0);

  // Deep velvety cosmic zenith -> rich luminous abyssal teal atmospheric horizon scatter
  vec3 zenith  = vec3(0.003, 0.005, 0.018);
  vec3 midSky  = vec3(0.010, 0.024, 0.058);
  vec3 horizon = vec3(0.036, 0.128, 0.175);
  vec3 sky = mix(zenith, midSky, pow(1.0 - y, 1.9));
  sky = mix(sky, horizon, pow(1.0 - y, 5.5));

  // 1. 3D Domain-Warped Galactic Band + Dark Dust Absorption Lanes (100% seamless 360 deg!)
  vec3 galAxis = normalize(vec3(-0.56, 0.54, 0.62));
  float galLat = dot(rd, galAxis);
  float galMask = exp(-galLat * galLat * 10.5) * smoothstep(-0.02, 0.18, rd.y);
  float galCoreDir = max(dot(rd, normalize(vec3(-0.48, 0.36, -0.80))), 0.0);

  vec3 sp3 = rd * 2.8 + vec3(time * 0.002, 0.0, -time * 0.0015);
  vec3 warp3 = vec3(
    fbm3Space(sp3 + vec3(2.1, 4.7, -1.3)),
    fbm3Space(sp3 + vec3(-3.4, 1.8, 5.2)),
    fbm3Space(sp3 + vec3(4.2, -2.9, 3.1))
  );
  float nebMain = fbm3Space(sp3 * 1.35 + (warp3 - 0.5) * 1.65);
  float nebFine = fbm3Space(sp3 * 2.95 - (warp3 - 0.5) * 0.95);
  // Dark cosmic dust lanes carve dramatic 3D astrophotography depth into the galactic core!
  float dustLane = smoothstep(0.46, 0.72, fbm3Space(sp3 * 2.25 + vec3(7.4, -3.1, 2.2) + warp3 * 0.85));
  float dustTrans = mix(1.0, 0.16, dustLane * smoothstep(0.15, 0.75, galMask));

  // Multi-hued deep-space emission nebula: golden-peach core, rose H-alpha, cyan O-III, deep indigo
  vec3 coreGold  = vec3(0.58, 0.36, 0.24) * (0.28 + 0.95 * pow(galCoreDir, 3.0)) * smoothstep(0.32, 0.82, nebMain);
  vec3 nebCyan   = vec3(0.04, 0.44, 0.56) * smoothstep(0.38, 0.80, nebMain);
  vec3 nebRose   = vec3(0.52, 0.10, 0.48) * smoothstep(0.44, 0.84, nebFine);
  vec3 nebIndigo = vec3(0.08, 0.12, 0.42) * smoothstep(0.28, 0.74, nebMain);

  vec3 galacticGlow = (coreGold * 0.55 + nebCyan * 0.72 + nebRose * 0.62 + nebIndigo * 0.50) * galMask;
  // Secondary fainter cosmic nebula wisps across the whole sky dome
  vec3 wideWisps = (nebCyan * 0.22 + nebRose * 0.18) * smoothstep(0.02, 0.32, rd.y) * smoothstep(0.46, 0.84, nebFine);
  sky += (galacticGlow + wideWisps) * dustTrans;

  // Shimmering translucent emerald-violet alien atmospheric aurora curtains near horizon
  float aurWave = sin(rd.x * 8.5 + rd.z * 4.5 + time * 0.26 + nebMain * 4.2) * 0.5 + 0.5;
  float aurBand = exp(-pow((rd.y - 0.22 - 0.07 * sin(rd.x * 3.8 + time * 0.14)), 2.0) * 34.0);
  sky += mix(vec3(0.03, 0.56, 0.48), vec3(0.46, 0.12, 0.64), aurWave) * aurBand * nebFine * 0.26;

  // 2. Crisp 3-Layer Seamless Deep-Space Starfield (attenuated realistically behind dark dust lanes!)
  sky += renderSeamlessStars(rd, time, mix(0.45, 1.55, dustTrans) * (1.0 + 0.55 * galMask), true);

  // 3. Distant Tilted Spiral Galaxy glowing softly in the upper-left deep-space sky!
  if (includeDiscs) {
    vec3 gxDir = normalize(vec3(-0.56, 0.46, 0.688));
    float cosGx = dot(rd, gxDir);
    if (cosGx > 0.982) {
      vec3 gR = normalize(cross(vec3(0.0, 1.0, 0.0), gxDir));
      vec3 gU = cross(gxDir, gR);
      vec2 guv = vec2(dot(rd - gxDir, gR), dot(rd - gxDir, gU)) * 16.5;
      // Tilt & compress into an elliptical 3D galactic disc
      vec2 gRot = mat2(0.84, -0.54, 0.54, 0.84) * guv;
      gRot.y *= 2.45;
      float gr = length(gRot);
      float ga = atan(gRot.y, gRot.x);
      float arms = 0.5 + 0.5 * cos(ga * 2.0 - gr * 5.2);
      float discGlow = exp(-gr * 2.1) * (0.45 + 0.55 * arms * smoothstep(0.05, 0.55, gr));
      float bulge = exp(-gr * 6.8) * 1.65;
      vec3 gxCol = mix(vec3(0.46, 0.68, 1.0), vec3(1.15, 0.92, 0.72), exp(-gr * 3.8));
      sky += gxCol * (discGlow * 0.42 + bulge) * smoothstep(0.982, 0.992, cosGx);
    }

    // Subtle occasional shooting star / meteor gliding softly across the alien heavens!
    float metSlot = floor(time / 11.0);
    float metPhase = fract(time / 11.0);
    if (metPhase < 0.085) {
      float mp = metPhase / 0.085;
      vec3 mh = hash33(vec3(metSlot * 13.7, 4.1, 9.3));
      vec3 mStart = normalize(vec3(mix(-0.7, 0.7, mh.x), mix(0.32, 0.68, mh.y), mix(0.4, 0.95, mh.z)));
      vec3 mDir = normalize(cross(mStart, vec3(0.15, 0.95, -0.25)));
      vec3 mHead = normalize(mStart + mDir * (mp * 0.28));
      vec3 mTail = normalize(mStart + mDir * max(0.0, mp * 0.28 - 0.055));
      vec3 ab = mHead - mTail;
      float tProj = clamp(dot(rd - mTail, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float dMet = length(rd - (mTail + ab * tProj));
      float streak = exp(-dMet * 850.0) * pow(tProj, 1.8) * sin(mp * PI);
      sky += vec3(0.82, 0.98, 1.15) * streak * 2.8;
    }
  }

  // 4. MONUMENTAL 3D RAYTRACED RINGED GAS GIANT PLANET DOMINATING THE ALIEN SKY!
  vec3 pCenter = normalize(vec3(0.15, 0.28, 0.948)) * 3.72;
  float pRadius = 1.04;
  vec3 pLight = normalize(vec3(-0.76, 0.46, -0.46));

  vec3 pDir = normalize(pCenter);
  float cosP = max(dot(rd, pDir), 0.0);
  sky += vec3(0.06, 0.24, 0.42) * pow(cosP, 5.5) * 0.30;

  if (includeDiscs) {
    vec3 ringN = normalize(vec3(-0.24, 0.86, -0.45));
    vec3 ringU = normalize(cross(vec3(0.0, 0.0, 1.0), ringN));
    vec3 ringV = cross(ringN, ringU);
    float rInner = pRadius * 1.28;
    float rOuter = pRadius * 2.58;

    vec3 oc = -pCenter;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - pRadius * pRadius;
    float disc = b * b - c;
    float tPlanet = (disc > 0.0) ? (-b - sqrt(disc)) : 1e9;
    bool hitPlanet = (disc > 0.0 && tPlanet > 0.0);

    float denomR = dot(rd, ringN);
    float tRing = (abs(denomR) > 1e-5) ? (dot(pCenter, ringN) / denomR) : -1.0;
    bool hitRing = false;
    vec3 ringCol = vec3(0.0);
    float ringAlpha = 0.0;

    if (tRing > 0.0) {
      vec3 rp = rd * tRing - pCenter;
      float rDist = length(rp);
      if (rDist > rInner && rDist < rOuter) {
        hitRing = true;
        float rNorm = (rDist - rInner) / (rOuter - rInner);
        // Multi-harmonic concentric icy ringlets + iconic Cassini Division + crisp outer Encke Gap!
        float r1 = sin(rNorm * 88.0) * 0.5 + 0.5;
        float r2 = sin(rNorm * 240.0 + 1.4) * 0.5 + 0.5;
        float r3 = sin(rNorm * 510.0 - 0.7) * 0.5 + 0.5;
        float cassini = smoothstep(0.565, 0.585, rNorm) * (1.0 - smoothstep(0.638, 0.658, rNorm));
        float encke   = smoothstep(0.835, 0.844, rNorm) * (1.0 - smoothstep(0.858, 0.868, rNorm));
        float innerFade = smoothstep(0.0, 0.08, rNorm);
        float outerFade = 1.0 - smoothstep(0.90, 1.0, rNorm);
        float density = innerFade * outerFade * (1.0 - cassini * 0.92) * (1.0 - encke * 0.82)
                      * (0.38 + 0.34 * r1 + 0.18 * r2 + 0.10 * r3);
        // Sheer C-ring -> dense luminous icy B-ring -> delicate outer A-ring
        density *= mix(0.36, 1.0, smoothstep(0.06, 0.24, rNorm));

        // Real curved planet shadow across the back arc of the rings!
        float projL = dot(rp, pLight);
        float perpL = length(rp - pLight * projL);
        float pShad = (projL < 0.0) ? smoothstep(pRadius * 0.94, pRadius * 1.05, perpL) : 1.0;

        vec3 rIce   = vec3(0.56, 0.78, 0.96);
        vec3 rGold  = vec3(0.98, 0.82, 0.66);
        vec3 rLilac = vec3(0.74, 0.54, 0.92);
        vec3 rPalette = mix(rIce, rGold, r1 * 0.55 + rNorm * 0.45);
        rPalette = mix(rPalette, rLilac, 0.24 * (1.0 - rNorm) + 0.12 * r2);
        ringCol = rPalette * (0.04 + 1.55 * pShad);
        ringAlpha = clamp(density * 0.90, 0.0, 0.96);
      }
    }

    // Back half of rings behind the planet
    if (hitRing && !hitPlanet) {
      float horizClip = smoothstep(-0.01, 0.06, rd.y);
      sky = mix(sky, ringCol, ringAlpha * horizClip);
    }

    // Render the Giant Banded Gas Planet + Swirling Storm Vortex + Atmospheric Limb!
    if (hitPlanet) {
      vec3 hp = rd * tPlanet;
      vec3 N = normalize(hp - pCenter);

      float lat = dot(N, ringN);
      float nu = dot(N, ringU);
      float nv = dot(N, ringV);

      // Multi-octave turbulent gas giant cloud bands (100% seam-free 3D coordinates!)
      float swirl1 = fbm2(vec2(nu * 3.1 + nv * 2.2 + lat * 1.4, lat * 6.5 - nv * 1.8) + vec2(time * 0.006, 0.0));
      float swirl2 = fbm2(vec2(nu * 7.2 - nv * 5.1, lat * 14.0 + swirl1 * 2.2));
      float bandCoord = lat * 10.5 + (swirl1 - 0.5) * 1.45 + (swirl2 - 0.5) * 0.42;
      float band1 = sin(bandCoord * 2.4) * 0.5 + 0.5;
      float band2 = cos(bandCoord * 5.4 + swirl1 * 2.4) * 0.5 + 0.5;

      // Swirling Great Anticyclone Oval Storm vortex on the sunlit southern hemisphere!
      vec2 stormDelta = vec2((nu + 0.34) * 3.8, (lat + 0.24) * 6.8);
      float stormD = length(stormDelta);
      float stormMask = exp(-stormD * stormD * 2.4) * smoothstep(-0.2, 0.3, -nv);
      float stormRing = sin(stormD * 14.0 - swirl2 * 3.0) * 0.5 + 0.5;

      vec3 pBase = mix(vec3(0.08, 0.19, 0.40), vec3(0.24, 0.56, 0.76), band1);
      pBase = mix(pBase, vec3(0.76, 0.56, 0.78), smoothstep(0.52, 0.90, band2) * 0.58);
      pBase = mix(pBase, vec3(0.95, 0.74, 0.52), smoothstep(0.65, 0.94, swirl1) * 0.38);
      pBase = mix(pBase, mix(vec3(0.96, 0.52, 0.38), vec3(1.0, 0.84, 0.68), stormRing), stormMask * 0.75);

      // Real multi-band shadow of the rings cast across the planet clouds!
      float ringShad = 1.0;
      float denomSL = dot(pLight, ringN);
      if (abs(denomSL) > 1e-4) {
        float tSR = -dot(hp - pCenter, ringN) / denomSL;
        if (tSR > 0.0) {
          float rHit = length((hp - pCenter) + pLight * tSR);
          if (rHit > rInner && rHit < rOuter) {
            float rn = (rHit - rInner) / (rOuter - rInner);
            float cas = smoothstep(0.565, 0.585, rn) * (1.0 - smoothstep(0.638, 0.658, rn));
            float rOcc = smoothstep(0.0, 0.12, rn) * (1.0 - smoothstep(0.88, 1.0, rn)) * (1.0 - cas * 0.88);
            ringShad = 1.0 - rOcc * 0.78;
          }
        }
      }

      float rawNdl = dot(N, pLight);
      float ndl = smoothstep(-0.08, 0.76, rawNdl);
      // Warm golden-rose atmospheric twilight scattering right along the day/night terminator!
      float terminator = exp(-pow((rawNdl - 0.03) * 6.5, 2.0));
      float rim = pow(1.0 - max(dot(N, -rd), 0.0), 3.4);

      vec3 litPlanet = pBase * (0.035 + 1.52 * ndl * ringShad);
      litPlanet += vec3(0.62, 0.28, 0.44) * terminator * 0.24 * ringShad;
      // Glowing cyan-sapphire Rayleigh atmospheric limb + subtle polar aurora!
      litPlanet += vec3(0.22, 0.82, 1.12) * rim * (0.24 + 1.25 * max(rawNdl + 0.35, 0.0));
      float polarAur = smoothstep(0.86, 0.96, abs(lat)) * (0.5 + 0.5 * sin(nu * 14.0 + time * 1.2));
      litPlanet += vec3(0.12, 0.95, 0.78) * polarAur * 0.32;

      float horizClip = smoothstep(-0.01, 0.07, rd.y);
      sky = mix(sky, litPlanet, horizClip);
    }

    // Front half of rings in front of the planet!
    if (hitRing && hitPlanet && tRing < tPlanet) {
      float horizClip = smoothstep(-0.01, 0.06, rd.y);
      sky = mix(sky, ringCol, ringAlpha * horizClip);
    }

    // 5. Companion Cratered Ice Moon (upper-left) + Inner Amber Ring Moon (lower-right)!
    vec3 moon1Dir = normalize(vec3(-0.24, 0.46, 0.855));
    float m1Ang = acos(clamp(dot(rd, moon1Dir), -1.0, 1.0));
    if (m1Ang < 0.028) {
      float mDisc = smoothstep(0.026, 0.0235, m1Ang);
      vec3 mR = normalize(cross(vec3(0.0, 1.0, 0.0), moon1Dir));
      vec3 mU = cross(moon1Dir, mR);
      vec2 mUV = vec2(dot(rd - moon1Dir, mR), dot(rd - moon1Dir, mU)) / 0.026;
      float mz = sqrt(max(1.0 - dot(mUV, mUV), 0.0));
      vec3 mN = normalize(mR * mUV.x + mU * mUV.y - moon1Dir * mz);
      float crat = fbm2(mUV * 5.2 + vec2(2.3, -1.7));
      float mLit = smoothstep(-0.12, 0.75, dot(mN, pLight));
      vec3 mBase = mix(vec3(0.45, 0.62, 0.78), vec3(0.92, 0.98, 1.05), smoothstep(0.32, 0.74, crat));
      vec3 mCol = mBase * (0.08 + 1.65 * mLit) + vec3(0.18, 0.48, 0.75) * pow(1.0 - mz, 3.0) * 0.45;
      sky = mix(sky, mCol, mDisc);
    }

    vec3 moon2Dir = normalize(vec3(0.50, 0.24, 0.832));
    float m2Ang = acos(clamp(dot(rd, moon2Dir), -1.0, 1.0));
    if (m2Ang < 0.015) {
      float mDisc2 = smoothstep(0.0135, 0.0115, m2Ang);
      vec3 mR2 = normalize(cross(vec3(0.0, 1.0, 0.0), moon2Dir));
      vec3 mU2 = cross(moon2Dir, mR2);
      vec2 mUV2 = vec2(dot(rd - moon2Dir, mR2), dot(rd - moon2Dir, mU2)) / 0.0135;
      float mz2 = sqrt(max(1.0 - dot(mUV2, mUV2), 0.0));
      vec3 mN2 = normalize(mR2 * mUV2.x + mU2 * mUV2.y - moon2Dir * mz2);
      float mLit2 = smoothstep(-0.10, 0.75, dot(mN2, pLight));
      vec3 mCol2 = vec3(0.96, 0.74, 0.56) * (0.10 + 1.55 * mLit2);
      sky = mix(sky, mCol2, mDisc2);
    }
  }

  if (rd.y < 0.0) {
    sky = mix(sky, vec3(0.008, 0.022, 0.040), smoothstep(0.0, -0.15, rd.y));
  }

  return sky;
}

// ---------------------------------------------------------------------------
// Unified Multi-World Sky Dome (Worlds 0..5 — 100% Seam-Free 360°!)
// ---------------------------------------------------------------------------
vec3 renderWorldSky(vec3 rd, int worldId, vec3 sunDir, vec3 moonDir, float time, bool includeDiscs) {
  if (worldId == WORLD_ALIEN) {
    return renderAlienSky(rd, time, includeDiscs);
  }

  float y = max(rd.y, 0.0);
  float cosSun = dot(rd, sunDir);
  float cosSunClamped = max(cosSun, 0.0);
  float nightAmt = getNightFactor(sunDir);
  float sunVis = smoothstep(-0.08, 0.06, sunDir.y);

  vec3 zenith = getSkyZenithColor(sunDir);
  vec3 horizon = getSkyHorizonColor(sunDir, cosSun);

  if (worldId == WORLD_LAVENDER) {
    zenith = mix(zenith, zenith * vec3(1.06, 0.94, 1.18), 0.35);
    horizon = mix(horizon, horizon * vec3(1.04, 0.92, 1.14), 0.35);
  } else if (worldId == WORLD_POPPY) {
    horizon = mix(horizon, horizon * vec3(1.08, 0.95, 0.92), 0.25);
  } else if (worldId == WORLD_DANDELION) {
    zenith = mix(zenith, zenith * vec3(0.98, 1.04, 1.06), 0.22);
  }

  float horizPow = pow(1.0 - y, 3.6);
  vec3 sky = mix(zenith, horizon, horizPow);

  float goldBell = smoothstep(-0.14, 0.04, sunDir.y) * (1.0 - smoothstep(0.18, 0.45, sunDir.y));
  float warmBand = exp(-y * 9.0) * (0.42 + 0.58 * smoothstep(-0.2, 0.9, cosSun));
  vec3 bandTint = (worldId == WORLD_LAVENDER) ? vec3(0.56, 0.24, 0.34)
                : (worldId == WORLD_POPPY)    ? vec3(0.64, 0.22, 0.14)
                : vec3(0.56, 0.22, 0.065);
  sky += bandTint * warmBand * goldBell;

  if (sunVis > 0.001) {
    float mieWide  = pow(cosSunClamped, 6.0) * mix(0.60, 0.22, smoothstep(0.16, 0.55, sunDir.y));
    float mieMid   = pow(cosSunClamped, 36.0) * mix(1.15, 0.48, smoothstep(0.16, 0.55, sunDir.y));
    float mieTight = pow(cosSunClamped, 240.0) * 2.5;
    vec3 sunTint = normalize(getSunColor(sunDir) + 1e-4);
    sky += sunTint * (mieWide * vec3(1.0, 0.78, 0.50) + mieMid * vec3(1.0, 0.84, 0.58) + mieTight) * sunVis;
  }

  // Seamless 3D Starfield + Milky Way with Dust Lanes + Luminous Moon!
  float starVis = smoothstep(0.08, -0.06, sunDir.y);
  if (starVis > 0.01 && rd.y > 0.0) {
    float mwBand = exp(-pow((rd.x * 0.65 - rd.z * 0.45 + 0.15), 2.0) * 5.5) * smoothstep(0.02, 0.45, rd.y);
    float mwDust = fbm3Space(rd * 3.4 + vec3(2.1, -1.7, 3.3));
    float mwLane = smoothstep(0.45, 0.72, fbm3Space(rd * 5.8 + vec3(-4.2, 2.6, 1.1)));
    sky += vec3(0.036, 0.048, 0.096) * mwBand * mwDust * mix(1.0, 0.25, mwLane) * starVis;

    sky += renderSeamlessStars(rd, time, starVis, false);

    float cosMoon = max(dot(rd, moonDir), 0.0);
    sky += vec3(0.20, 0.30, 0.54) * (pow(cosMoon, 10.0) * 0.28 + pow(cosMoon, 96.0) * 0.65) * starVis;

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
        float limb = sqrt(max(1.0 - dot(mUV, mUV), 0.0));
        sky = mix(sky, moonSurface * (2.6 + 1.2 * limb), mDisc * starVis);
      }
    }
  }

  // Layered backlit clouds (smooth across zenith!)
  if (rd.y > 0.015) {
    float cloudAlt = 1150.0;
    float tCloud = cloudAlt / (rd.y + 0.08);
    vec2 cp = rd.xz * tCloud * 0.00050 + vec2(time * 0.0045, time * 0.0022);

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

vec3 renderSky(vec3 rd, vec3 sunDir, vec3 moonDir, float time, bool includeDiscs) {
  return renderWorldSky(rd, WORLD_SUNFLOWER, sunDir, moonDir, time, includeDiscs);
}

// ---------------------------------------------------------------------------
// Multi-World Volumetric Aerial Perspective Haze (All 6 Realms)
// ---------------------------------------------------------------------------
vec3 applyWorldHaze(vec3 col, float dist, vec3 rd, vec3 ro, int worldId, vec3 sunDir, vec3 moonDir) {
  float avgY = ro.y + rd.y * min(dist, 120.0) * 0.5;
  float lowMist = exp(-max(avgY - 0.5, 0.0) * 0.14);
  float density = 0.0019 + 0.0024 * lowMist;
  float fogAmt = 1.0 - exp(-dist * density);

  if (worldId == WORLD_ALIEN) {
    vec3 alienFog = vec3(0.016, 0.074, 0.112) + vec3(0.035, 0.015, 0.075) * (0.5 + 0.5 * rd.x);
    return mix(col, alienFog, clamp(fogAmt, 0.0, 0.88));
  }

  float cosSun = max(dot(rd, sunDir), 0.0);
  float nightAmt = getNightFactor(sunDir);
  float dayW = smoothstep(0.18, 0.52, sunDir.y);

  vec3 goldFog = mix(vec3(0.34, 0.29, 0.34), vec3(0.95, 0.56, 0.26), smoothstep(-0.35, 0.85, dot(rd, sunDir)));
  vec3 dayFog  = vec3(0.56, 0.70, 0.88);
  vec3 nightFog = vec3(0.015, 0.026, 0.062) + vec3(0.06, 0.10, 0.22) * pow(max(dot(rd, moonDir), 0.0), 8.0);

  if (worldId == WORLD_LAVENDER) {
    goldFog = mix(goldFog, vec3(0.54, 0.38, 0.58), 0.36);
    dayFog  = mix(dayFog, vec3(0.64, 0.64, 0.88), 0.25);
    nightFog = mix(nightFog, vec3(0.032, 0.024, 0.088), 0.45);
  } else if (worldId == WORLD_POPPY) {
    goldFog = mix(goldFog, vec3(0.76, 0.36, 0.24), 0.24);
  } else if (worldId == WORLD_TULIP) {
    dayFog = mix(dayFog, vec3(0.68, 0.74, 0.90), 0.22);
  } else if (worldId == WORLD_DANDELION) {
    goldFog = mix(goldFog, vec3(0.78, 0.72, 0.60), 0.25);
    nightFog = mix(nightFog, vec3(0.028, 0.042, 0.072), 0.35);
  }

  vec3 baseFog = mix(mix(goldFog, dayFog, dayW), nightFog, nightAmt);
  vec3 sunScatter = getSunColor(sunDir) * 0.22 * (pow(cosSun, 5.0) * 0.85 + pow(cosSun, 24.0) * 0.70);
  vec3 fogCol = baseFog + sunScatter * (1.0 - dayW * 0.55);

  return mix(col, fogCol, clamp(fogAmt, 0.0, 0.94));
}

vec3 applyGoldenHaze(vec3 col, float dist, vec3 rd, vec3 ro, vec3 sunDir, vec3 moonDir) {
  return applyWorldHaze(col, dist, rd, ro, WORLD_SUNFLOWER, sunDir, moonDir);
}
`;
})(window);

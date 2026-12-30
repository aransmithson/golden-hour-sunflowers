/**
 * Shared GLSL ES 3.00 Math, Seamless 360-Degree 24-Hour Sky, Alien Ringed-Planet Sky & Portal Math:
 * - ZERO atan/polar seams: 100% 3D unit-sphere seamless starfield & sky wrapping across every angle (fixes iPhone portrait sky!)
 * - 3 Distinct Procedural Worlds:
 *     0 = Golden Hour Sunflower Valley
 *     1 = Provence Lavender Field (opposite time of day!)
 *     2 = Alien Bioluminescent World beneath a HUGE 3D raytraced Ringed Gas Giant Planet & Nebula!
 * - Shared true see-through Portal Archway math for SceneWorld & VolumetricPass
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
// Glowing Triangular Dimensional Portal Helpers (Shared Across SceneWorld & Volumetric)
// portalPos = ground center (x, y, z); portalBasis = (fwdX, fwdZ, halfBaseW, triHeight)
// Returns vec4(dTriMeters, lx, ly, edgeU) where dTriMeters < 0 is OPEN see-through triangle!
// ---------------------------------------------------------------------------
vec4 evalPortalArch(vec3 p, vec3 portalPos, vec4 portalBasis) {
  vec2 fwd = normalize(portalBasis.xy + vec2(1e-6, 0.0));
  vec2 rgt = vec2(fwd.y, -fwd.x);
  float W = max(portalBasis.z, 0.6); // Half base width in meters (~1.65m -> 3.3m wide base)
  float H = max(portalBasis.w, 1.0); // Apex height above trail (~3.25m tall)

  vec2 relXZ = p.xz - portalPos.xz;
  float lx = dot(relXZ, rgt);
  float yBase = portalPos.y + 0.04;
  float ly = p.y - yBase;

  // Exact IQ signed distance to upright isosceles triangle (meters; negative inside, positive outside!)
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

  // Smooth corner rounding (0.04m) keeps the triangle crisp & iconic with silky specular highlights
  float edgeParam = clamp(ly / H, 0.0, 1.0);
  return vec4(dTri - 0.035, lx, ly, edgeParam);
}

// Portal glow color theme by destination world (HDR linear radiance!)
vec3 getPortalGlowColor(float destWorld) {
  if (destWorld > 1.5) return vec3(0.16, 1.35, 1.55); // Alien World: electric cyan-turquoise & orchid energy
  if (destWorld > 0.5) return vec3(0.92, 0.42, 1.45); // Lavender Field: luminous amethyst-violet & rose starlight
  return vec3(1.55, 0.96, 0.24);                      // Sunflower Valley: molten golden-amber sunfire
}

vec3 getPortalAccentColor(float destWorld) {
  if (destWorld > 1.5) return vec3(1.25, 0.22, 1.45); // Alien secondary: neon orchid-magenta
  if (destWorld > 0.5) return vec3(1.45, 0.84, 0.45); // Lavender secondary: warm golden-peach shimmer
  return vec3(1.45, 1.20, 0.65);                      // Sunflower secondary: bright champagne sunlight
}

// Intersects ray with portal plane; returns tP (-1 if behind or parallel)
float intersectPortalPlane(vec3 ro, vec3 rd, vec3 portalPos, vec4 portalBasis) {
  vec3 fwd3 = normalize(vec3(portalBasis.x, 0.0, portalBasis.y));
  float denom = dot(rd, fwd3);
  if (abs(denom) < 1e-4) return -1.0;
  float tP = dot(portalPos - ro, fwd3) / denom;
  return tP;
}

// ---------------------------------------------------------------------------
// 100% Seamless 3D Unit-Sphere Starfield (ZERO atan seams or zenith pinching!)
// ---------------------------------------------------------------------------
vec3 renderSeamlessStars(vec3 rd, float time, float boost) {
  if (rd.y < -0.02) return vec3(0.0);
  vec3 stars = vec3(0.0);
  float horizMask = smoothstep(0.005, 0.20, rd.y);

  // Two isotropic 3D spherical-lattice layers -> completely seam-free across all 360x180 deg!
  for (int sl = 0; sl < 2; sl++) {
    float scale = (sl == 0) ? 72.0 : 148.0;
    vec3 p = rd * scale;
    vec3 cid = floor(p);
    vec3 f = fract(p) - 0.5;
    vec3 h = hash33(cid + float(sl) * 97.31);
    float thresh = (sl == 0) ? 0.935 : 0.958;
    if (h.x > thresh) {
      vec3 off = (h - 0.5) * 0.55;
      float d = length(f - off);
      float sz = (sl == 0) ? 0.22 : 0.17;
      float core = smoothstep(sz, 0.02, d);
      float tw = 0.64 + 0.36 * sin(time * (2.0 + h.z * 4.5) + h.y * 140.0);
      vec3 tint = mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.88, 0.72), h.y);
      stars += tint * core * tw * (sl == 0 ? 1.65 : 0.95);
    }
  }
  return stars * horizMask * boost;
}

// ---------------------------------------------------------------------------
// 24-Hour Solar & Lunar Radiance Palette (Earth Worlds 0 & 1 + Alien World 2)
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
// Alien World Sky: Nebula, Aurora, Seamless Stars & HUGE 3D Raytraced Ringed Planet!
// ---------------------------------------------------------------------------
vec3 renderAlienSky(vec3 rd, float time, bool includeDiscs) {
  float y = max(rd.y, 0.0);

  // Rich cosmic indigo-teal-violet sky gradient
  vec3 zenith  = vec3(0.008, 0.014, 0.048);
  vec3 midSky  = vec3(0.022, 0.056, 0.115);
  vec3 horizon = vec3(0.048, 0.145, 0.185);
  vec3 sky = mix(zenith, midSky, pow(1.0 - y, 1.8));
  sky = mix(sky, horizon, pow(1.0 - y, 5.2));

  // Seamless 3D directional nebula & iridescent emerald-magenta cosmic clouds
  vec2 nebP = vec2(rd.x * 2.4 + rd.z * 1.1, rd.y * 3.1 - rd.z * 1.6);
  float n1 = fbm2(nebP * 1.45 + vec2(time * 0.006, -time * 0.003));
  float n2 = fbm2(nebP * 2.85 - vec2(time * 0.004, 2.7));
  float nebBand = exp(-pow(rd.y * 1.45 - 0.38 - 0.25 * rd.x, 2.0) * 5.2) * smoothstep(0.0, 0.22, rd.y);
  vec3 nebTeal = vec3(0.04, 0.36, 0.44) * smoothstep(0.38, 0.80, n1);
  vec3 nebMag  = vec3(0.34, 0.06, 0.44) * smoothstep(0.42, 0.84, n2);
  sky += (nebTeal + nebMag) * nebBand * 0.72;

  // Shimmering high-altitude alien aurora veil
  float aurWave = sin(rd.x * 9.0 + rd.z * 4.0 + time * 0.28 + n1 * 4.0) * 0.5 + 0.5;
  float aurBand = exp(-pow((rd.y - 0.26 - 0.08 * sin(rd.x * 3.5 + time * 0.15)), 2.0) * 32.0);
  sky += mix(vec3(0.04, 0.52, 0.45), vec3(0.42, 0.12, 0.58), aurWave) * aurBand * n2 * 0.32;

  // Crisp seamless 3D starfield
  sky += renderSeamlessStars(rd, time, 1.35);

  // --- HUGE 3D RAYTRACED RINGED GAS GIANT PLANET DOMINATING THE ALIEN SKY! ---
  // Positioned majestically ahead above the glowing alien trail & framed cleanly inside alien portals!
  vec3 pCenter = normalize(vec3(0.16, 0.27, 0.949)) * 3.85;
  float pRadius = 1.02; // Huge ~31 deg angular diameter with sweeping ~70 deg rings!
  vec3 pLight = normalize(vec3(-0.74, 0.48, -0.47)); // Dramatic sunlit crescent/gibbous phase!

  // Soft celestial glow behind the giant planet
  vec3 pDir = normalize(pCenter);
  float cosP = max(dot(rd, pDir), 0.0);
  sky += vec3(0.08, 0.26, 0.40) * pow(cosP, 6.0) * 0.28;

  if (includeDiscs) {
    // Planet tilted ring basis (dramatic diagonal ring sweep across the sky!)
    vec3 ringN = normalize(vec3(-0.24, 0.86, -0.45));
    vec3 ringU = normalize(cross(vec3(0.0, 0.0, 1.0), ringN));
    vec3 ringV = cross(ringN, ringU);
    float rInner = pRadius * 1.30;
    float rOuter = pRadius * 2.48;

    // 1. Ray-Sphere intersection with the Giant Planet
    vec3 oc = -pCenter;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - pRadius * pRadius;
    float disc = b * b - c;
    float tPlanet = (disc > 0.0) ? (-b - sqrt(disc)) : 1e9;
    bool hitPlanet = (disc > 0.0 && tPlanet > 0.0);

    // 2. Ray-Plane intersection with the Tilted Concentric Ring System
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
        // Fine concentric icy ringlet structure + iconic Cassini dark division!
        float ringlet1 = sin(rNorm * 95.0) * 0.5 + 0.5;
        float ringlet2 = sin(rNorm * 230.0 + 1.4) * 0.5 + 0.5;
        float gap = smoothstep(0.575, 0.595, rNorm) * (1.0 - smoothstep(0.640, 0.662, rNorm));
        float innerFade = smoothstep(0.0, 0.09, rNorm);
        float outerFade = 1.0 - smoothstep(0.88, 1.0, rNorm);
        float density = innerFade * outerFade * (1.0 - gap * 0.90) * (0.42 + 0.38 * ringlet1 + 0.20 * ringlet2);
        // Inner C-ring is sheerer, B-ring is luminous & dense
        density *= mix(0.45, 1.0, smoothstep(0.08, 0.26, rNorm));

        // Real planet shadow cast onto the back half of the rings!
        float projL = dot(rp, pLight);
        float perpL = length(rp - pLight * projL);
        float pShad = (projL < 0.0) ? smoothstep(pRadius * 0.94, pRadius * 1.06, perpL) : 1.0;

        vec3 rPalette = mix(vec3(0.52, 0.72, 0.88), vec3(0.95, 0.78, 0.66), ringlet1 * 0.55 + rNorm * 0.45);
        rPalette = mix(rPalette, vec3(0.70, 0.52, 0.88), 0.24 * (1.0 - rNorm));
        ringCol = rPalette * (0.06 + 1.45 * pShad);
        ringAlpha = clamp(density * 0.88, 0.0, 0.94);
      }
    }

    // Back half of rings renders BEHIND the planet
    if (hitRing && (!hitPlanet || tRing > tPlanet)) {
      if (!hitPlanet) {
        float horizClip = smoothstep(-0.01, 0.06, rd.y);
        sky = mix(sky, ringCol, ringAlpha * horizClip);
      }
    }

    // Render the Giant Banded Gas Planet itself!
    if (hitPlanet) {
      vec3 hp = rd * tPlanet;
      vec3 N = normalize(hp - pCenter);

      // Planet latitude relative to tilted ring axis (100% seam-free 3D coordinates!)
      float lat = dot(N, ringN);
      float nu = dot(N, ringU);
      float nv = dot(N, ringV);

      // Swirling turbulent gas giant storm bands (zero longitude seam!)
      float swirl = fbm2(vec2(nu * 3.1 + nv * 2.2 + lat * 1.4, lat * 6.5 - nv * 1.8) + vec2(time * 0.008, 0.0));
      float bandCoord = lat * 9.5 + (swirl - 0.5) * 1.35;
      float band1 = sin(bandCoord * 2.4) * 0.5 + 0.5;
      float band2 = cos(bandCoord * 5.2 + swirl * 2.2) * 0.5 + 0.5;

      vec3 pBase = mix(vec3(0.11, 0.24, 0.44), vec3(0.28, 0.58, 0.72), band1);
      pBase = mix(pBase, vec3(0.74, 0.56, 0.76), smoothstep(0.55, 0.92, band2) * 0.55);
      pBase = mix(pBase, vec3(0.92, 0.72, 0.52), smoothstep(0.68, 0.95, swirl) * 0.35);

      // Real shadow of the tilted rings cast onto the planet's clouds!
      float ringShad = 1.0;
      float denomSL = dot(pLight, ringN);
      if (abs(denomSL) > 1e-4) {
        float tSR = -dot(hp - pCenter, ringN) / denomSL;
        if (tSR > 0.0) {
          float rHit = length((hp - pCenter) + pLight * tSR);
          if (rHit > rInner && rHit < rOuter) {
            float rn = (rHit - rInner) / (rOuter - rInner);
            float gap = smoothstep(0.575, 0.595, rn) * (1.0 - smoothstep(0.640, 0.662, rn));
            float rOcc = smoothstep(0.0, 0.12, rn) * (1.0 - smoothstep(0.88, 1.0, rn)) * (1.0 - gap * 0.85);
            ringShad = 1.0 - rOcc * 0.72;
          }
        }
      }

      float ndl = smoothstep(-0.10, 0.78, dot(N, pLight));
      float rim = pow(1.0 - max(dot(N, -rd), 0.0), 3.6);
      vec3 litPlanet = pBase * (0.045 + 1.48 * ndl * ringShad);
      // Glowing cerulean-cyan Rayleigh atmospheric limb on sunlit crescent!
      litPlanet += vec3(0.24, 0.78, 1.05) * rim * (0.28 + 1.15 * max(dot(N, pLight) + 0.35, 0.0));
      // Blend softly into atmospheric horizon haze if planet nears horizon
      float horizClip = smoothstep(-0.01, 0.07, rd.y);
      sky = mix(sky, litPlanet, horizClip);
    }

    // Front half of rings renders cleanly IN FRONT OF the planet!
    if (hitRing && hitPlanet && tRing < tPlanet) {
      float horizClip = smoothstep(-0.01, 0.06, rd.y);
      sky = mix(sky, ringCol, ringAlpha * horizClip);
    }

    // Small glowing companion ice moon near upper-left of the ring plane
    vec3 moonDir2 = normalize(vec3(-0.22, 0.48, 0.848));
    float mAng = acos(clamp(dot(rd, moonDir2), -1.0, 1.0));
    if (mAng < 0.022) {
      float mDisc = smoothstep(0.020, 0.017, mAng);
      vec3 mR = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir2));
      vec3 mU = cross(moonDir2, mR);
      vec2 mUV = vec2(dot(rd - moonDir2, mR), dot(rd - moonDir2, mU)) / 0.020;
      float mPhase = smoothstep(-0.3, 0.65, -mUV.x * 0.8 + mUV.y * 0.45);
      sky = mix(sky, vec3(0.55, 0.88, 1.0) * (0.25 + 1.7 * mPhase), mDisc);
    }
  }

  if (rd.y < 0.0) {
    sky = mix(sky, vec3(0.010, 0.026, 0.044), smoothstep(0.0, -0.15, rd.y));
  }

  return sky;
}

// ---------------------------------------------------------------------------
// Unified Multi-World Sky Dome (Worlds 0, 1 & 2 — 100% Seam-Free 360°!)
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

  // Provence Lavender world adds a subtle poetic lilac-rose atmospheric perfume to the horizon
  if (worldId == WORLD_LAVENDER) {
    zenith = mix(zenith, zenith * vec3(1.06, 0.94, 1.18), 0.35);
    horizon = mix(horizon, horizon * vec3(1.04, 0.92, 1.14), 0.35);
  }

  float horizPow = pow(1.0 - y, 3.6);
  vec3 sky = mix(zenith, horizon, horizPow);

  float goldBell = smoothstep(-0.14, 0.04, sunDir.y) * (1.0 - smoothstep(0.18, 0.45, sunDir.y));
  float warmBand = exp(-y * 9.0) * (0.42 + 0.58 * smoothstep(-0.2, 0.9, cosSun));
  vec3 bandTint = (worldId == WORLD_LAVENDER) ? vec3(0.56, 0.24, 0.34) : vec3(0.56, 0.22, 0.065);
  sky += bandTint * warmBand * goldBell;

  if (sunVis > 0.001) {
    float mieWide  = pow(cosSunClamped, 6.0) * mix(0.60, 0.22, smoothstep(0.16, 0.55, sunDir.y));
    float mieMid   = pow(cosSunClamped, 36.0) * mix(1.15, 0.48, smoothstep(0.16, 0.55, sunDir.y));
    float mieTight = pow(cosSunClamped, 240.0) * 2.5;
    vec3 sunTint = normalize(getSunColor(sunDir) + 1e-4);
    sky += sunTint * (mieWide * vec3(1.0, 0.78, 0.50) + mieMid * vec3(1.0, 0.84, 0.58) + mieTight) * sunVis;
  }

  // Seamless 3D Starfield + Milky Way + Luminous Moon!
  float starVis = smoothstep(0.08, -0.06, sunDir.y);
  if (starVis > 0.01 && rd.y > 0.0) {
    float mwBand = exp(-pow((rd.x * 0.65 - rd.z * 0.45 + 0.15), 2.0) * 5.5) * smoothstep(0.02, 0.45, rd.y);
    float mwDust = fbm2(vec2(rd.x * 3.1 + rd.z * 1.4, rd.y * 3.4 - rd.z * 2.1));
    sky += vec3(0.030, 0.042, 0.084) * mwBand * mwDust * starVis;

    sky += renderSeamlessStars(rd, time, starVis);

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

// Legacy alias kept for BikeOverlay convenience
vec3 renderSky(vec3 rd, vec3 sunDir, vec3 moonDir, float time, bool includeDiscs) {
  return renderWorldSky(rd, WORLD_SUNFLOWER, sunDir, moonDir, time, includeDiscs);
}

// ---------------------------------------------------------------------------
// Multi-World Volumetric Aerial Perspective Haze
// ---------------------------------------------------------------------------
vec3 applyWorldHaze(vec3 col, float dist, vec3 rd, vec3 ro, int worldId, vec3 sunDir, vec3 moonDir) {
  float avgY = ro.y + rd.y * min(dist, 120.0) * 0.5;
  float lowMist = exp(-max(avgY - 0.5, 0.0) * 0.14);
  float density = 0.0019 + 0.0024 * lowMist;
  float fogAmt = 1.0 - exp(-dist * density);

  if (worldId == WORLD_ALIEN) {
    vec3 alienFog = vec3(0.022, 0.088, 0.125) + vec3(0.04, 0.02, 0.08) * (0.5 + 0.5 * rd.x);
    return mix(col, alienFog, clamp(fogAmt, 0.0, 0.90));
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

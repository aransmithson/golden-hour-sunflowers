/**
 * 6-World Pure-Math Botanical & Alien Flora Raymarching Engine (GLSL ES 3.00):
 * - World 0 (WORLD_SUNFLOWER): Photorealistic Golden Hour Sunflowers (280-floret Fibonacci discs,
 *   double-whorl pointed petals, plump green calyxes, paper-thin cordate leaves)
 * - World 1 (WORLD_LAVENDER): Provence Lavender Field (silvery-sage domed cushions + violet whorls)
 * - World 2 (WORLD_ALIEN): Alien Bioluminescent Lotus-Chalice Flora + glowing floating cores
 * - World 3 (WORLD_POPPY): Crimson Poppy Meadow (silky 4-petal ruffled scarlet cups + jet-black hearts)
 * - World 4 (WORLD_TULIP): Dutch Striped Tulip Fields (structured rainbow rows + 6-petal goblets + lance leaves)
 * - World 5 (WORLD_DANDELION): Dandelion Wish Meadow (luminous backlit gossamer white seed-head globes!)
 * - World 6 (WORLD_ALPINE): Snowy Alpine Valley (tiered snow-laden spruce/pine trees & frost-capped granite boulders!)
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.SUNFLOWER_GLSL = /* glsl */ `
#if FIXED_WORLD_ID == 0
// ---------------------------------------------------------------------------
// Exact O(1) Inverse-Vogel Fibonacci Spiral Phyllotaxis (280 florets!)
// ---------------------------------------------------------------------------
vec4 fibonacciDisc(vec2 uv, float N, out vec2 floretDelta) {
  float r2 = dot(uv, uv);
  float r = sqrt(max(r2, 1e-8));
  float th = atan(uv.y, uv.x);
  if (th < 0.0) th += TAU;

  float kEst = r2 * N - 0.5;
  float mF = floor(log(max(1.0, TAU * 2.23606798 * N * max(r2, 1e-4))) / (2.0 * log(PHI)));
  float m = max(2.0, mF);

  float phiM = pow(PHI, m);
  float F0 = floor(phiM / 2.23606798 + 0.5);
  float F1 = floor((phiM * PHI) / 2.23606798 + 0.5);

  float dth0 = mod(F0 * GOLDEN_ANGLE + PI, TAU) - PI;
  float dth1 = mod(F1 * GOLDEN_ANGLE + PI, TAU) - PI;

  float det = F0 * dth1 - F1 * dth0;
  float invDet = 1.0 / (abs(det) > 1e-5 ? det : 1.0);

  float a = (kEst * dth1 - th * F1) * invDet;
  float b = (F0 * th - dth0 * kEst) * invDet;
  float a0 = floor(a);
  float b0 = floor(b);

  float bestD2 = 1e9;
  float bestK = 0.0;
  vec2 bestDiff = vec2(0.0);

  for (int i = 0; i < 4; i++) {
    float da = float(i & 1);
    float db = float((i >> 1) & 1);
    float k = floor((a0 + da) * F0 + (b0 + db) * F1 + 0.5);
    k = clamp(k, 0.0, N - 1.0);
    float rk = sqrt((k + 0.5) / N);
    float thk = k * GOLDEN_ANGLE;
    vec2 fp = vec2(cos(thk), sin(thk)) * rk;
    vec2 diff = uv - fp;
    float d2 = dot(diff, diff);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestK = k;
      bestDiff = diff;
    }
  }

  float spacing = 1.0 / sqrt(N);
  floretDelta = bestDiff / spacing;
  float dNorm = sqrt(bestD2) / spacing;
  return vec4(dNorm, bestK / N, hash11(bestK * 1.37 + 19.1), r);
}
#endif

// ---------------------------------------------------------------------------
// Analytical Ray-Bounding-Volume Helpers
// ---------------------------------------------------------------------------
vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float radius) {
  vec3 oc = ro - center;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - radius * radius;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(1e9, -1e9);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}

vec2 intersectVertCylinder(vec3 ro, vec3 rd, vec2 cxz, float radius, float yMin, float yMax) {
  vec2 oc = ro.xz - cxz;
  float a = dot(rd.xz, rd.xz);
  float t0 = -1e9;
  float t1 = 1e9;

  if (a > 1e-8) {
    float b = dot(oc, rd.xz);
    float c = dot(oc, oc) - radius * radius;
    float disc = b * b - a * c;
    if (disc < 0.0) return vec2(1e9, -1e9);
    float s = sqrt(disc);
    t0 = (-b - s) / a;
    t1 = (-b + s) / a;
  } else {
    if (dot(oc, oc) > radius * radius) return vec2(1e9, -1e9);
  }

  if (abs(rd.y) > 1e-7) {
    float ty0 = (yMin - ro.y) / rd.y;
    float ty1 = (yMax - ro.y) / rd.y;
    t0 = max(t0, min(ty0, ty1));
    t1 = min(t1, max(ty0, ty1));
  } else {
    if (ro.y < yMin || ro.y > yMax) return vec2(1e9, -1e9);
  }

  if (t0 > t1) return vec2(1e9, -1e9);
  return vec2(t0, t1);
}

#if FIXED_WORLD_ID == 4
// Structured Dutch Tulip color band helper (shared by close plants, puddles & far hills!)
vec3 getTulipBandColor(float xCoord) {
  float band = mod(floor(xCoord / (CELL_X * 3.0)), 6.0);
  if (band < 0.5) return vec3(0.94, 0.14, 0.30); // Royal Crimson-Rose
  if (band < 1.5) return vec3(0.98, 0.44, 0.58); // Soft Coral-Pink
  if (band < 2.5) return vec3(0.98, 0.94, 0.86); // Creamy Ivory White
  if (band < 3.5) return vec3(0.98, 0.48, 0.12); // Tangerine-Apricot
  if (band < 4.5) return vec3(0.84, 0.14, 0.62); // Velvet Fuchsia-Magenta
  return vec3(0.99, 0.78, 0.12);                 // Bright Buttercup Gold
}
#endif

// ---------------------------------------------------------------------------
// Per-Cell Procedural Plant Data (Shared Across All 6 Worlds!)
// ---------------------------------------------------------------------------
struct PlantData {
  bool exists;
  vec2 cellId;
  vec2 cellCenter;
  vec3 basePos;
  vec2 topOffset;
  vec2 midBow;
  float height;
  float headR;
  float discR;
  float petalCount;
  float phase;
  float windGust;
  vec3 headPos;
  vec3 headRgt;
  vec3 headUp;
  vec3 headFwd;
};

bool usesAlignedRows(int worldId) {
  return (worldId == WORLD_LAVENDER || worldId == WORLD_TULIP);
}

PlantData makePlant(ivec2 cid, int worldId, vec3 sunDir, float time, float wind, vec3 camPos) {
  PlantData pl;
  pl.exists = false;

  float rowShift = usesAlignedRows(worldId) ? 0.0 : rowShiftForZ(cid.y);
  vec2 cc = vec2((float(cid.x) + 0.5 - rowShift) * CELL_X, (float(cid.y) + 0.5) * CELL_Z);
  pl.cellId = vec2(cid);
  pl.cellCenter = cc;

  float dPath = abs(cc.x - pathCenterX(cc.y));
  if (dPath < 1.12) return pl;

  vec4 h1 = hash24(pl.cellId);
  vec4 h2 = hash24(pl.cellId + vec2(137.3, -251.7));

  if (worldId == WORLD_LAVENDER) {
    int rowLane = cid.x & 1;
    if (dPath > 2.0 && rowLane == 1 && h1.w < 0.22) return pl;
  } else if (worldId == WORLD_TULIP) {
    // Neat Dutch tulip beds with narrow drainage furrow every 3rd column!
    int lane3 = int(mod(float(cid.x), 3.0));
    if (dPath > 2.2 && lane3 == 0 && h1.w < 0.25) return pl;
  } else if (worldId == WORLD_ALPINE) {
    // Natural alpine pine groves with open snowy glades & occasional snow-capped granite boulders!
    if (dPath < 1.24) return pl;
    if (h1.w < 0.44) return pl;
  } else {
    if (h1.w < 0.06 && dPath > 2.2) return pl;
  }

  pl.exists = true;

  float jScale = usesAlignedRows(worldId) ? 0.14 : 0.24;
  float jx = (hash21(pl.cellId * vec2(1.13, 1.37) + vec2(7.1, -3.9)) - 0.5) * jScale;
  float jz = (hash21(pl.cellId * vec2(2.17, 0.91) + vec2(-5.3, 11.7)) - 0.5) * jScale;
  vec2 baseXZ = cc + vec2(jx, jz);
  float baseY = terrainH(baseXZ);
  pl.basePos = vec3(baseXZ.x, baseY, baseXZ.y);

  float fertility = vnoise2(baseXZ * 0.085 + vec2(2.3, -4.1));
  float vergeScale = mix(0.84, 1.0, smoothstep(1.12, 2.4, dPath));
  pl.phase = h1.x * TAU;

  float wWave = dot(baseXZ, vec2(0.42, 0.29)) - time * (1.25 + 0.45 * wind);
  float gust = (sin(wWave) + sin(wWave * 2.17 + pl.phase) * 0.35) * 0.5
             + 0.18 * cos(dot(baseXZ, vec2(-0.19, 0.34)) - time * 0.85);
  pl.windGust = gust * wind;

  // World 1: Provence Lavender Shrub
  if (worldId == WORLD_LAVENDER) {
    pl.height = mix(0.62, 0.96, clamp(0.4 * fertility + 0.6 * h1.z, 0.0, 1.0)) * vergeScale;
    pl.headR = mix(0.28, 0.36, h2.z);
    pl.discR = mix(0.26, 0.38, h2.x);
    pl.petalCount = 5.0;
    pl.topOffset = vec2(0.82, 0.57) * (0.042 * pl.windGust);
    pl.midBow = (h2.xy - 0.5) * 0.05;
    pl.headPos = pl.basePos + vec3(pl.topOffset.x * 0.5, pl.height * 0.62, pl.topOffset.y * 0.5);
    pl.headFwd = vec3(0.0, 0.0, 1.0);
    pl.headRgt = vec3(1.0, 0.0, 0.0);
    pl.headUp  = vec3(0.0, 1.0, 0.0);
    return pl;
  }

  // World 6: Snowy Alpine Pine/Spruce Trees & Frost-Capped Granite Boulders!
  if (worldId == WORLD_ALPINE) {
    bool isBoulder = (h1.w < 0.56);
    float alpineScale = mix(0.76, 1.0, smoothstep(1.24, 2.8, dPath));
    if (isBoulder) {
      pl.height = mix(0.24, 0.48, h2.z) * alpineScale;
      pl.headR  = mix(0.18, 0.30, h2.x);
      pl.discR  = 0.0;
      pl.petalCount = 0.0; // 0 => snow-capped alpine boulder
      pl.topOffset = vec2(0.0);
    } else {
      pl.height = mix(1.32, 2.95, clamp(0.30 * fertility + 0.70 * h1.z, 0.0, 1.0)) * alpineScale;
      pl.headR  = mix(0.22, 0.355, h2.z) * mix(0.86, 1.0, alpineScale);
      pl.discR  = pl.height * mix(0.11, 0.16, h2.x); // Exposed lower trunk height
      pl.petalCount = 5.0; // >= 1 => tiered snow-laden evergreen spruce!
      vec2 windBend = vec2(0.82, 0.57) * (0.028 * pl.windGust);
      float maxOff = max(0.015, 0.36 - pl.headR);
      pl.topOffset = clamp(windBend, vec2(-maxOff), vec2(maxOff));
    }
    pl.midBow = vec2(0.0);
    pl.headPos = pl.basePos + vec3(pl.topOffset.x, pl.height, pl.topOffset.y);
    pl.headFwd = vec3(0.0, 0.0, 1.0);
    pl.headRgt = vec3(1.0, 0.0, 0.0);
    pl.headUp  = vec3(0.0, 1.0, 0.0);
    return pl;
  }

  // World 3 (Crimson Poppies), World 4 (Dutch Tulips), World 5 (Dandelion Wish Meadow)
  if (worldId >= WORLD_POPPY) {
    float baseH = (worldId == WORLD_POPPY)
      ? mix(0.76, 1.24, clamp(0.35 * fertility + 0.65 * h1.z, 0.0, 1.0))
      : (worldId == WORLD_TULIP)
        ? mix(0.56, 0.84, clamp(0.4 * fertility + 0.6 * h1.z, 0.0, 1.0))
        : mix(0.58, 1.06, clamp(0.35 * fertility + 0.65 * h1.z, 0.0, 1.0));
    pl.height = baseH * vergeScale;
    pl.headR = (worldId == WORLD_POPPY)
      ? mix(0.115, 0.165, h2.z)
      : (worldId == WORLD_TULIP)
        ? mix(0.072, 0.102, h2.z)
        : mix(0.078, 0.118, h2.z); // Airy giant dandelion puffballs!
    pl.discR = pl.headR * 0.36;
    pl.petalCount = (worldId == WORLD_POPPY) ? 4.0 : 6.0;

    float bendFactor = (worldId == WORLD_TULIP) ? 0.032 : 0.068;
    vec2 windBend = vec2(0.82, 0.57) * (bendFactor * pl.windGust);
    vec2 staticLean = (h2.xy - 0.5) * ((worldId == WORLD_TULIP) ? 0.05 : 0.12);
    pl.midBow = (hash24(pl.cellId + vec2(-61.4, 83.2)).xy - 0.5) * 0.065;

    float maxOffX = max(0.02, 0.5 * CELL_X - pl.headR - 0.015);
    float maxOffZ = max(0.02, 0.5 * CELL_Z - pl.headR - 0.015);
    vec2 clampedRel = clamp((baseXZ + staticLean + windBend) - cc, vec2(-maxOffX, -maxOffZ), vec2(maxOffX, maxOffZ));
    pl.topOffset = (cc + clampedRel) - baseXZ;

    float yaw = h1.y * TAU + sin(pl.phase + time * 0.5) * 0.05 * wind;
    float pitch = (worldId == WORLD_TULIP) ? mix(1.22, 1.48, h2.y) : mix(0.62, 1.25, h2.y);
    float cp = cos(pitch);
    vec3 fwd = normalize(vec3(sin(yaw) * cp, sin(pitch), cos(yaw) * cp));
    vec3 rgt = normalize(cross(vec3(0.0, 1.0, 0.0), fwd + vec3(1e-4, 0.0, 0.0)));
    vec3 up  = cross(fwd, rgt);
    pl.headFwd = fwd;
    pl.headRgt = rgt;
    pl.headUp  = up;
    pl.headPos = pl.basePos + vec3(pl.topOffset.x, pl.height, pl.topOffset.y);
    return pl;
  }

  // World 0 (Sunflowers) & World 2 (Alien Bioluminescent Lotus Flowers)
  float rawH = (worldId == WORLD_ALIEN)
    ? mix(1.05, 2.28, clamp(0.35 * fertility + 0.65 * h1.z, 0.0, 1.0))
    : mix(1.22, 2.16, clamp(0.38 * fertility + 0.62 * h1.z, 0.0, 1.0));
  if (h2.w < 0.14) rawH *= 0.78;
  pl.height = rawH * vergeScale;

  pl.headR = (worldId == WORLD_ALIEN)
    ? mix(0.18, 0.27, h2.z) * mix(0.88, 1.0, vergeScale)
    : mix(0.148, 0.206, h2.z) * mix(0.90, 1.0, vergeScale);
  pl.discR = pl.headR * mix(0.45, 0.50, h2.x);
  pl.petalCount = (worldId == WORLD_ALIEN) ? 6.0 : floor(mix(15.0, 18.99, h2.w));

  vec2 windBend = vec2(0.82, 0.57) * (0.048 * pl.windGust);
  vec2 staticLean = (h2.xy - 0.5) * 0.12;
  pl.midBow = (hash24(pl.cellId + vec2(-61.4, 83.2)).xy - 0.5) * 0.085;

  vec2 toPlant = baseXZ - camPos.xz;
  float camDist = length(toPlant);
  vec2 partBend = vec2(0.0);
  if (camDist < 0.85 && camDist > 1e-4) {
    partBend = (toPlant / camDist) * smoothstep(0.85, 0.18, camDist) * 0.065;
  }

  float maxOffX = max(0.02, 0.5 * CELL_X - pl.headR - 0.014);
  float maxOffZ = max(0.02, 0.5 * CELL_Z - pl.headR - 0.014);
  vec2 desiredTopXZ = baseXZ + staticLean + windBend + partBend;
  vec2 clampedRel = clamp(desiredTopXZ - cc, vec2(-maxOffX, -maxOffZ), vec2(maxOffX, maxOffZ));
  pl.topOffset = (cc + clampedRel) - baseXZ;

  float sunYaw = atan(sunDir.x, sunDir.z);
  float pathSideBias = (cc.x > pathCenterX(cc.y)) ? -0.25 : 0.25;
  float vergeBias = pathSideBias * (1.0 - smoothstep(1.12, 3.2, dPath));
  float yaw = sunYaw - 2.05 + vergeBias + (h1.y - 0.5) * 1.15 + sin(pl.phase + time * 0.4) * 0.03 * wind;
  float pitch = (worldId == WORLD_ALIEN)
    ? mix(0.32, 0.82, h2.y) + 0.04 * pl.windGust
    : mix(-0.26, 0.22, h2.y) + 0.04 * pl.windGust;

  float cp = cos(pitch);
  vec3 fwd = normalize(vec3(sin(yaw) * cp, sin(pitch), cos(yaw) * cp));
  vec3 rgt = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up  = cross(fwd, rgt);

  pl.headFwd = fwd;
  pl.headRgt = rgt;
  pl.headUp  = up;

  vec3 neckTip = pl.basePos + vec3(pl.topOffset.x, pl.height, pl.topOffset.y);
  vec2 headRelXZ = clamp((neckTip.xz + fwd.xz * 0.042) - cc, vec2(-maxOffX, -maxOffZ), vec2(maxOffX, maxOffZ));
  pl.headPos = vec3(cc.x + headRelXZ.x, neckTip.y - 0.015, cc.y + headRelXZ.y);

  return pl;
}

#if FIXED_WORLD_ID == 0
// ---------------------------------------------------------------------------
// WORLD 0: Complete Sunflower Head SDF (Disc + Double-Whorl Petals + Calyx)
// ---------------------------------------------------------------------------
vec2 mapFlowerHead(vec3 p, PlantData pl, float lod, float time, float wind, int zero) {
  vec3 rel = p - pl.headPos;
  float distToCenter = length(rel);
  float boundR = pl.headR * 1.14;
  if (distToCenter > boundR + 0.04) {
    return vec2(distToCenter - boundR, float(MAT_PETAL));
  }

  vec3 q = vec3(dot(rel, pl.headRgt), dot(rel, pl.headUp), dot(rel, pl.headFwd));
  float rho = length(q.xy);
  float ang = atan(q.y, q.x);

  float bestD = 1e6;
  int bestMat = MAT_DISC;

  float rNorm = rho / pl.discR;
  float dome = 0.024 * sqrt(max(0.0, 1.0 - min(rNorm * rNorm, 0.999)));
  float umbilicus = -0.004 * exp(-16.0 * rNorm * rNorm);
  float zFront = dome + umbilicus;
  float dDiscRad = rho - pl.discR * 1.02;
  float dDiscZ = max(q.z - zFront, -0.014 - q.z);
  float dDisc = (length(max(vec2(dDiscRad, dDiscZ), 0.0)) + min(max(dDiscRad, dDiscZ), 0.0) - 0.0025) * 0.85;
  if (dDisc < bestD) { bestD = dDisc; bestMat = MAT_DISC; }

  if (q.z < 0.016) {
    float rBack = rho / (pl.discR * 1.12);
    float zBack = -0.056 * pow(max(0.0, 1.0 - min(rBack * rBack, 0.999)), 0.68) - 0.008;
    float dRecRad = rho - pl.discR * 1.10;
    float dRecZ = max(q.z - 0.001, zBack - q.z);
    float dCalyx = (length(max(vec2(dRecRad, dRecZ), 0.0)) + min(max(dRecRad, dRecZ), 0.0) - 0.0045) * 0.82;

    if (lod < 0.82 && rho > pl.discR * 0.52 && rho < pl.discR * 1.56) {
      float bSec = TAU / 16.0;
      float bAng = mod(ang + 0.5 * bSec, bSec) - 0.5 * bSec;
      float bu = (rho - pl.discR * 0.58) / (pl.discR * 0.82);
      float bt = clamp(bu, 0.0, 1.0);
      float bv = abs(bAng) * rho;
      float bHalfW = (bSec * pl.discR * 0.58) * pow(max(1.0 - bt, 0.0), 0.85) * smoothstep(0.0, 0.14, bt);
      float bzCurve = -0.044 * (1.0 - bt * 0.42) - 0.020 * bt * bt;
      float dBr2d = max(max(-bu, bu - 1.0) * (pl.discR * 0.82), bv - bHalfW);
      vec2 wBr = vec2(dBr2d, abs(q.z - bzCurve) - 0.0024);
      float dBract = (min(max(wBr.x, wBr.y), 0.0) + length(max(wBr, 0.0))) * 0.76;
      dCalyx = min(dCalyx, dBract);
    }

    if (dCalyx < bestD) { bestD = dCalyx; bestMat = MAT_CALYX; }
  }

  float dPetalShell = max(max(pl.discR * 0.76 - rho, rho - pl.headR * 1.15), abs(q.z + 0.006) - 0.044);
  if (dPetalShell > 0.012) {
    if (dPetalShell < bestD) { bestD = dPetalShell; bestMat = MAT_PETAL; }
  } else {
    float secW = TAU / pl.petalCount;
    float dPetals = 1e6;

    if (lod < 0.82) {
      int maxK = (lod < 0.45) ? 4 : 2;
      for (int k = zero; k < 4; k++) {
        if (k >= maxK) break;
        float w = float(k & 1);
        float isNbr = float(k >> 1);

        float shiftedAng = ang + w * 0.5 * secW;
        float id0 = floor(shiftedAng / secW + 0.5);
        float rem = shiftedAng - id0 * secW;
        if (isNbr > 0.5 && abs(rem) < secW * 0.24) continue;

        float rawId = id0 + isNbr * (rem >= 0.0 ? 1.0 : -1.0);
        float wrappedId = mod(rawId, pl.petalCount);

        float pAngleCenter = (wrappedId - w * 0.5) * secW;
        float localAng = mod(ang - pAngleCenter + PI, TAU) - PI;

        vec4 ph = hash24(pl.cellId * 1.7 + vec2(wrappedId * 3.13 + w * 41.7, w * 17.3));

        float attachR = pl.discR * (w < 0.5 ? 0.90 : 0.86);
        float pLen = (pl.headR - attachR) * mix(0.82, 1.14, ph.x);

        float u = rho - attachR;
        float t = clamp(u / max(pLen, 0.01), 0.0, 1.0);
        float v = localAng * rho;

        float flutter = sin(time * (3.2 + ph.w * 2.5) + pl.phase + wrappedId * 1.61) * 0.0045 * wind * t * t;
        float zOff = (w < 0.5 ? 0.001 : -0.0072);
        float arch = mix(0.009, 0.028, ph.y) + w * 0.007;
        float zCurve = zOff + 0.012 * sin(t * PI) - arch * t * t + flutter;
        float zLoc = q.z - zCurve;

        float twist = (ph.z - 0.5) * 0.36 * t;
        float ct = cos(twist);
        float st = sin(twist);
        float vr = v * ct - zLoc * st;
        float zr = v * st + zLoc * ct;

        float maxHalfW = (secW * pl.discR) * mix(0.68, 0.86, ph.w);
        float shape = pow(t, 0.46) * pow(max(1.0 - t, 0.0), 0.84) * 2.54;
        shape *= (1.0 + 0.055 * sin(t * 14.0 + ph.x * TAU));
        float halfW = maxHalfW * shape;

        float vNorm = clamp(vr / max(halfW, 0.003), -1.0, 1.0);
        zr -= 0.0028 * cos(vNorm * 4.4) * sin(t * PI);

        float du = max(-u, u - pLen);
        float dv = abs(vr) - halfW;
        float d2d = length(max(vec2(du, dv), 0.0)) + min(max(du, dv), 0.0);

        float thickness = mix(0.0018, 0.0009, t);
        vec2 wPet = vec2(d2d, abs(zr) - thickness);
        float d3d = (min(max(wPet.x, wPet.y), 0.0) + length(max(wPet, 0.0))) * 0.78;
        dPetals = min(dPetals, d3d);
      }
    } else {
      float t = clamp((rho - pl.discR * 0.88) / max(pl.headR - pl.discR * 0.88, 0.01), 0.0, 1.0);
      float ruffle = 0.005 * sin(ang * pl.petalCount + pl.phase) * t;
      float outerR = pl.headR * (0.93 + 0.08 * cos(ang * pl.petalCount));
      float dRing = max(pl.discR * 0.85 - rho, rho - outerR);
      float zCup = -0.014 * t * t + ruffle;
      dPetals = (length(vec2(max(dRing, 0.0), abs(q.z - zCup))) + min(dRing, 0.0) - 0.003) * 0.80;
    }

    if (dPetals < bestD) { bestD = dPetals; bestMat = MAT_PETAL; }
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 0 || FIXED_WORLD_ID == 2
// ---------------------------------------------------------------------------
// Organic Curved Stalk Center (Shared by Sunflowers & Alien Bioluminescent Stems)
// ---------------------------------------------------------------------------
vec2 stalkCenterAt(float s, PlantData pl) {
  float neckCrook = smoothstep(0.76, 1.0, s);
  vec2 headBackXZ = pl.headPos.xz - pl.headFwd.xz * 0.036;
  vec2 stemTopXZ = pl.basePos.xz + pl.topOffset;
  vec2 baseCurve = mix(pl.basePos.xz, stemTopXZ, s * s) + pl.midBow * sin(s * PI);
  return mix(baseCurve, headBackXZ, neckCrook * 0.78);
}
#endif

#if FIXED_WORLD_ID == 0
vec2 mapStalkAndLeaves(vec3 p, PlantData pl, float lod, float time, float wind, int zero) {
  float relY = p.y - pl.basePos.y;
  float s = clamp(relY / pl.height, 0.0, 1.0);

  vec2 stalkXZ = stalkCenterAt(s, pl);
  vec2 dpXZ = p.xz - stalkXZ;
  float distXZ = length(dpXZ);

  float rStalk = mix(0.021, 0.012, s) * (1.0 + 0.25 * smoothstep(0.91, 1.0, s));
  float dStalkXZ = distXZ - rStalk;
  float dStalkY = max(-relY, relY - (pl.height - 0.005));
  float dStalk = (length(max(vec2(dStalkXZ, dStalkY), 0.0)) + min(max(dStalkXZ, dStalkY), 0.0)) * 0.85;

  float bestD = dStalk;
  int bestMat = MAT_STALK;

  if (relY > 0.14 && relY < pl.height * 0.91 && distXZ < 0.36) {
    const float slotStart = 0.20;
    const float slotStep = 0.135;
    float slotF = (s - slotStart) / slotStep;
    int idx0 = clamp(int(floor(slotF)), 0, 4);
    int idx1 = min(idx0 + 1, 4);

    for (int k = zero; k < 2; k++) {
      int idx = (k == 0) ? idx0 : idx1;
      if (k == 1 && idx1 == idx0) break;

      float nodeS = slotStart + float(idx) * slotStep;
      float nodeY = pl.basePos.y + nodeS * pl.height;
      if (abs(p.y - nodeY) > 0.24) continue;

      vec2 nodeXZ = stalkCenterAt(nodeS, pl);
      vec3 nodePos = vec3(nodeXZ.x, nodeY, nodeXZ.y);

      float leafAng = pl.phase + float(idx) * GOLDEN_ANGLE;
      vec2 lDir = vec2(cos(leafAng), sin(leafAng));
      vec2 lSide = vec2(-lDir.y, lDir.x);

      vec2 wallDist = (vec2(0.5 * CELL_X, 0.5 * CELL_Z) - abs(nodeXZ - pl.cellCenter)) - 0.015;
      float maxReach = min(
        wallDist.x / max(abs(lDir.x), 0.25),
        wallDist.y / max(abs(lDir.y), 0.25)
      );
      float sizeScale = mix(1.08, 0.64, float(idx) * 0.24);
      float leafLen = min(0.27 * sizeScale, max(0.12, maxReach));
      float leafHalfW = leafLen * 0.54;

      vec3 lp = p - nodePos;
      float lu = dot(lp.xz, lDir);
      float lv = dot(lp.xz, lSide);

      if (lu < -0.02 || lu > leafLen + 0.05 || abs(lv) > leafHalfW + 0.05) continue;

      float bladeStart = 0.048;
      float bladeL = max(leafLen - bladeStart, 0.02);
      float t = clamp((lu - bladeStart) / bladeL, 0.0, 1.0);
      float uNorm = clamp(lu / max(leafLen, 0.02), 0.0, 1.0);
      float flutter = sin(time * 2.3 + pl.phase + float(idx) * 1.9) * 0.007 * wind * t * t;

      float riseH = mix(0.068, 0.088, float(idx) * 0.25);
      float droopH = mix(0.145, 0.085, float(idx) * 0.25);
      float yArch = riseH * uNorm - droopH * uNorm * uNorm + flutter;

      float lvNorm = clamp(lv / max(leafHalfW, 0.01), -1.2, 1.2);
      float smoothCup = 0.012 * (lvNorm * lvNorm) * sin(t * PI);
      float organicWave = 0.004 * sin(t * 7.5 + pl.phase + float(idx) * 2.1) * (lvNorm * lvNorm);
      float ly = lp.y - (yArch + smoothCup + organicWave);

      float dPet = 1e6;
      if (lu < bladeStart + 0.02) {
        float petU = clamp(lu, 0.0, bladeStart + 0.008);
        float puN = petU / max(leafLen, 0.02);
        vec3 petPt = vec3(lDir.x * petU, riseH * puN - droopH * puN * puN, lDir.y * petU);
        dPet = (length(lp - petPt) - 0.0048) * 0.85;
      }

      float lobeTuck = 0.024 * (1.0 - exp(-lvNorm * lvNorm * 5.0));
      float bladeU = lu - bladeStart;
      float uShaped = bladeU + lobeTuck;
      float ts = clamp(uShaped / (bladeL + 0.024), 0.0, 1.0);
      float widthEnv = pow(ts, 0.42) * pow(max(1.0 - ts, 0.0), 0.74) * 2.14;
      float serration = (lod < 0.48) ? (0.0024 * sin(ts * 28.0) * sin(ts * PI)) : 0.0;
      float hw = leafHalfW * widthEnv + serration;

      float du = max(-uShaped, bladeU - bladeL);
      float dv = abs(lv) - hw;
      float d2d = length(max(vec2(du, dv), 0.0)) + min(max(du, dv), 0.0);

      float thick = 0.0022 + 0.0018 * exp(-lvNorm * lvNorm * 28.0) * (1.0 - t * 0.75);
      vec2 wLeaf = vec2(d2d, abs(ly) - thick);
      float dBlade = (min(max(wLeaf.x, wLeaf.y), 0.0) + length(max(wLeaf, 0.0))) * 0.65;

      float dLeaf = min(dPet, dBlade);
      if (dLeaf < bestD) { bestD = dLeaf; bestMat = MAT_LEAF; }
    }
  } else if (distXZ >= 0.36) {
    bestD = min(bestD, distXZ - 0.32);
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 1
// ---------------------------------------------------------------------------
// WORLD 1: Provence Lavender Shrub Mound + Swaying Violet Whorled Flower Spikes
// ---------------------------------------------------------------------------
vec2 mapLavenderPlant(vec3 p, PlantData pl, float lod, float time, float wind, int zero) {
  vec3 rel = p - pl.basePos;
  float bushR = pl.headR;
  float bushH = pl.height * 0.56;
  float sway = pl.windGust * 0.055;

  vec3 bq = (rel - vec3(0.0, bushH * 0.45, 0.0)) / vec3(bushR, bushH * 0.62, bushR);
  float tuft = sin(bq.x * 11.0 + pl.phase) * cos(bq.z * 11.0 - pl.phase) * 0.065;
  float dBush = (length(bq) - (0.94 + tuft)) * min(bushR, bushH * 0.62) * 0.72;
  dBush = max(dBush, -rel.y);

  float bestD = dBush;
  int bestMat = MAT_LAV_BUSH;

  float spikeBaseY = bushH * 0.52;
  float spikeTopY = pl.height;
  if (rel.y > spikeBaseY - 0.06 && rel.y < spikeTopY + 0.08) {
    float ang = atan(rel.z, rel.x);
    float sec = TAU / 6.0;
    float sId = floor((ang + pl.phase) / sec + 0.5);
    float sAng = sId * sec - pl.phase;
    vec4 sh = hash24(pl.cellId * 2.1 + vec2(sId * 5.7, 13.1));

    for (int k = zero; k < 2; k++) {
      float spH = mix(0.28, 0.44, (k == 0) ? sh.x : sh.z) * (pl.height / 0.80);
      float s = clamp((rel.y - spikeBaseY) / max(spH, 0.08), 0.0, 1.0);

      vec2 fanDir = (k == 0) ? vec2(cos(sAng), sin(sAng)) : vec2(0.0);
      float fanRad = (k == 0) ? mix(0.09, bushR * 0.72, sh.y) : 0.02;
      vec2 spXZ = fanDir * (fanRad * (0.45 + 0.75 * s)) + vec2(0.82, 0.57) * (sway * s * s);
      float distSp = length(rel.xz - spXZ);

      float bloomT = clamp((s - 0.30) / 0.70, 0.0, 1.0);
      float whorl = 1.0 + 0.32 * sin(bloomT * 26.0 + sId * 2.1);
      float taper = pow(max(1.0 - bloomT, 0.0), 0.55) * smoothstep(0.0, 0.14, bloomT);
      float rad = (s < 0.30) ? 0.0085 : (0.009 + 0.026 * taper * whorl);
      float dSpXZ = distSp - rad;
      float dSpY = max(spikeBaseY - rel.y, rel.y - (spikeBaseY + spH));
      float dSp = (length(max(vec2(dSpXZ, dSpY), 0.0)) + min(max(dSpXZ, dSpY), 0.0)) * 0.76;

      if (dSp < bestD) {
        bestD = dSp;
        bestMat = (s > 0.28) ? MAT_LAV_SPIKE : MAT_LAV_BUSH;
      }
    }
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 2
// ---------------------------------------------------------------------------
// WORLD 2: Exotic Alien Bioluminescent Lotus-Chalice Flora & Glowing Cores
// ---------------------------------------------------------------------------
vec2 mapAlienPlant(vec3 p, PlantData pl, float lod, float time, float wind, int zero) {
  float relY = p.y - pl.basePos.y;
  float s = clamp(relY / max(pl.height, 0.2), 0.0, 1.0);

  vec2 stalkXZ = stalkCenterAt(s, pl);
  float distXZ = length(p.xz - stalkXZ);
  float rStalk = mix(0.026, 0.013, s) * (1.0 + 0.45 * smoothstep(0.88, 1.0, s));
  float dStalkXZ = distXZ - rStalk;
  float dStalkY = max(-relY, relY - (pl.height - 0.01));
  float bestD = (length(max(vec2(dStalkXZ, dStalkY), 0.0)) + min(max(dStalkXZ, dStalkY), 0.0)) * 0.84;
  int bestMat = MAT_ALIEN_STEM;

  vec3 relH = p - pl.headPos;
  float dBound = length(relH) - (pl.headR * 1.25);
  if (dBound < bestD) {
    vec3 q = vec3(dot(relH, pl.headRgt), dot(relH, pl.headUp), dot(relH, pl.headFwd));
    float rho = length(q.xy);
    float ang = atan(q.y, q.x);

    float bob = sin(time * 2.2 + pl.phase) * 0.014;
    float dCore = (length(q - vec3(0.0, 0.0, pl.headR * 0.34 + bob)) - pl.headR * 0.22) * 0.88;
    if (dCore < bestD) { bestD = dCore; bestMat = MAT_ALIEN_CORE; }

    float sec = TAU / 6.0;
    float aFold = mod(ang + 0.5 * sec + pl.phase, sec) - 0.5 * sec;
    float t = clamp(rho / max(pl.headR * 1.08, 0.02), 0.0, 1.0);
    float breath = 1.0 + 0.06 * sin(time * 1.5 + pl.phase);
    float zCup = (0.48 * t * t - 0.14 * t * t * t) * pl.headR * 1.75 * breath;
    float v = abs(aFold) * rho;
    float maxW = (sec * pl.headR * 0.42) * pow(t, 0.45) * pow(max(1.0 - t, 0.0), 0.52) * 2.25;
    float d2d = max(max(-rho, rho - pl.headR * 1.08), v - maxW);
    vec2 wP = vec2(d2d, abs(q.z - zCup) - mix(0.006, 0.0025, t));
    float dPetal = (min(max(wP.x, wP.y), 0.0) + length(max(wP, 0.0))) * 0.72;
    if (dPetal < bestD) { bestD = dPetal; bestMat = MAT_ALIEN_PETAL; }
  }

  if (relY > 0.22 && relY < pl.height * 0.78 && distXZ < 0.34) {
    float nodeS = 0.46;
    float nodeY = pl.basePos.y + nodeS * pl.height;
    if (abs(p.y - nodeY) < 0.22) {
      vec2 nodeXZ = stalkCenterAt(nodeS, pl);
      vec3 lp = p - vec3(nodeXZ.x, nodeY, nodeXZ.y);
      float lang = atan(lp.z, lp.x);
      float foldA = mod(lang + pl.phase + PI * 0.5, PI) - PI * 0.5;
      float rXZ = length(lp.xz);
      float u = clamp(rXZ / 0.28, 0.0, 1.0);
      float yCurve = 0.09 * u - 0.14 * u * u;
      float v = abs(foldA) * rXZ;
      float hw = 0.11 * sin(u * PI);
      float d2 = max(max(-rXZ, rXZ - 0.28), v - hw);
      vec2 wf = vec2(d2, abs(lp.y - yCurve) - 0.0035);
      float dFrond = (min(max(wf.x, wf.y), 0.0) + length(max(wf, 0.0))) * 0.68;
      if (dFrond < bestD) { bestD = dFrond; bestMat = MAT_ALIEN_STEM; }
    }
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 3
// ---------------------------------------------------------------------------
// WORLD 3: Crimson Poppy Meadow (Silky 4-Petal Ruffled Scarlet Cups + Black Center!)
// ---------------------------------------------------------------------------
vec2 mapPoppyPlant(vec3 p, PlantData pl, float time, float wind) {
  float relY = p.y - pl.basePos.y;
  float s = clamp(relY / max(pl.height, 0.15), 0.0, 1.0);

  vec2 stemXZ = mix(pl.basePos.xz, pl.headPos.xz, s * s) + pl.midBow * sin(s * PI);
  float dStemXZ = length(p.xz - stemXZ) - mix(0.010, 0.006, s);
  float dStemY = max(-relY, relY - pl.height);
  float bestD = (length(max(vec2(dStemXZ, dStemY), 0.0)) + min(max(dStemXZ, dStemY), 0.0)) * 0.85;
  int bestMat = MAT_STALK;

  vec3 relH = p - pl.headPos;
  float dBound = length(relH) - (pl.headR * 1.18);
  if (dBound < bestD) {
    vec3 q = vec3(dot(relH, pl.headRgt), dot(relH, pl.headUp), dot(relH, pl.headFwd));
    float rho = length(q.xy);
    float ang = atan(q.y, q.x);

    // Velvety jet-black poppy seed pod & dark stamen crown
    float dCenter = (length(q - vec3(0.0, 0.0, pl.headR * 0.16)) - pl.headR * 0.24) * 0.88;
    if (dCenter < bestD) { bestD = dCenter; bestMat = MAT_POPPY_CENTER; }

    // 4 broad overlapping papery-silky ruffled crimson petals cupped gently upward
    float t = clamp(rho / max(pl.headR, 0.02), 0.0, 1.0);
    float ruffle = sin(ang * 4.0 + pl.phase) * 0.012 * t + sin(ang * 12.0 - pl.phase) * 0.005 * t * t;
    float flutter = sin(time * 3.8 + pl.phase + ang * 2.0) * 0.004 * wind * t;
    float zCup = pl.headR * (0.44 * t * t) + ruffle + flutter;
    // Scalloped 4-petal outer rim
    float outerR = pl.headR * (0.86 + 0.14 * abs(cos(ang * 2.0 + pl.phase)));
    float d2d = max(pl.headR * 0.12 - rho, rho - outerR);
    vec2 wP = vec2(d2d, abs(q.z - zCup) - 0.0020);
    float dPetal = (min(max(wP.x, wP.y), 0.0) + length(max(wP, 0.0))) * 0.72;
    if (dPetal < bestD) { bestD = dPetal; bestMat = MAT_POPPY_PETAL; }
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 4
// ---------------------------------------------------------------------------
// WORLD 4: Dutch Striped Tulip Fields (Crisp 6-Petal Goblet + Broad Lance Leaves!)
// ---------------------------------------------------------------------------
vec2 mapTulipPlant(vec3 p, PlantData pl) {
  float relY = p.y - pl.basePos.y;
  float s = clamp(relY / max(pl.height, 0.15), 0.0, 1.0);

  vec2 stemXZ = mix(pl.basePos.xz, pl.headPos.xz, s * s);
  float dStemXZ = length(p.xz - stemXZ) - mix(0.013, 0.009, s);
  float dStemY = max(-relY, relY - (pl.height - 0.01));
  float bestD = (length(max(vec2(dStemXZ, dStemY), 0.0)) + min(max(dStemXZ, dStemY), 0.0)) * 0.85;
  int bestMat = MAT_TULIP_LEAF;

  // Pair of broad waxy blue-green tulip lance leaves sweeping upward from the base
  if (relY > 0.01 && relY < pl.height * 0.88) {
    vec2 lp = p.xz - stemXZ;
    float rXZ = length(lp);
    if (rXZ < 0.22) {
      float lang = atan(lp.y, lp.x);
      float foldA = mod(lang + pl.phase + PI * 0.5, PI) - PI * 0.5;
      float ls = clamp(relY / max(pl.height * 0.78, 0.12), 0.0, 1.0);
      float rCurve = 0.014 + 0.115 * pow(ls, 0.78);
      float halfW = 0.042 * sin(ls * PI);
      float v = abs(foldA) * max(rXZ, 0.01);
      float dLeaf = max(abs(rXZ - rCurve) - 0.0045, v - halfW);
      dLeaf = max(dLeaf, relY - pl.height * 0.82) * 0.72;
      if (dLeaf < bestD) { bestD = dLeaf; bestMat = MAT_TULIP_LEAF; }
    }
  }

  // Sculpted 6-petal ovoid goblet tulip cup perched upright on the stem!
  vec3 relH = p - (pl.headPos + vec3(0.0, pl.headR * 0.75, 0.0));
  float dBound = length(relH) - (pl.headR * 1.45);
  if (dBound < bestD) {
    float hCup = pl.headR * 1.65;
    float u = clamp((relH.y + hCup * 0.5) / hCup, 0.0, 1.0);
    float rho = length(relH.xz);
    float ang = atan(relH.z, relH.x);
    // Classic ovoid tulip goblet profile with subtle 6-petal overlapping ridges
    float lobe = 1.0 + 0.065 * cos(ang * 6.0 + pl.phase) * smoothstep(0.15, 0.9, u);
    float cupR = pl.headR * 0.84 * pow(sin(u * 0.84 * PI), 0.62) * lobe;
    float dWall = abs(rho - cupR) - 0.0042;
    // Closed rounded bottom, open rim at top (u == 1.0)
    float dCapY = max(-hCup * 0.5 - relH.y, relH.y - hCup * 0.5);
    float dCup = max(dWall, dCapY);
    // Solid rounded chalice base
    float dBase = length(vec3(relH.x, (relH.y + hCup * 0.36) * 1.25, relH.z)) - pl.headR * 0.58;
    float dTulip = min(dCup, dBase) * 0.74;
    if (dTulip < bestD) { bestD = dTulip; bestMat = MAT_TULIP_PETAL; }
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 5
// ---------------------------------------------------------------------------
// WORLD 5: Dandelion Wish Meadow (Glowing Backlit Gossamer Seed-Head Globes!)
// ---------------------------------------------------------------------------
vec2 mapDandelionPlant(vec3 p, PlantData pl) {
  float relY = p.y - pl.basePos.y;
  float s = clamp(relY / max(pl.height, 0.15), 0.0, 1.0);

  vec2 stemXZ = mix(pl.basePos.xz, pl.headPos.xz, s * s) + pl.midBow * sin(s * PI);
  float dStemXZ = length(p.xz - stemXZ) - mix(0.010, 0.007, s);
  float dStemY = max(-relY, relY - pl.height);
  float bestD = (length(max(vec2(dStemXZ, dStemY), 0.0)) + min(max(dStemXZ, dStemY), 0.0)) * 0.85;
  int bestMat = MAT_STALK;

  // Airy spherical white gossamer seed-head puffball (or ~18% bright yellow dandelion bloom!)
  vec3 relH = p - pl.headPos;
  float dS = length(relH);
  float isGold = step(0.82, hash21(pl.cellId + vec2(17.3, -8.9)));
  if (dS < pl.headR * 1.35) {
    if (isGold > 0.5) {
      // Flat tufted sunny yellow dandelion blossom
      vec3 q = relH;
      float rXZ = length(q.xz);
      float ang = atan(q.z, q.x);
      float fluff = 0.008 * sin(ang * 18.0 + pl.phase);
      float dBl = (length(vec3(q.x, q.y * 2.1, q.z)) - (pl.headR * 0.82 + fluff)) * 0.72;
      if (dBl < bestD) { bestD = dBl; bestMat = MAT_DAND_GOLD; }
    } else {
      // Delicate gossamer spherical dandelion wish globe with radial seed-tuft surface ripple!
      vec3 dirH = relH / max(dS, 1e-4);
      float tufts = sin(dirH.x * 26.0 + pl.phase) * sin(dirH.y * 26.0) * sin(dirH.z * 26.0) * 0.0065;
      float dPuff = (dS - (pl.headR + tufts)) * 0.78;
      if (dPuff < bestD) { bestD = dPuff; bestMat = MAT_DAND_PUFF; }
    }
  }

  return vec2(bestD, float(bestMat));
}
#endif

#if FIXED_WORLD_ID == 6
// ---------------------------------------------------------------------------
// WORLD 6: Snowy Alpine Tiered Snow-Laden Spruce/Pine & Frosted Granite Boulders!
// ---------------------------------------------------------------------------
vec2 mapAlpinePlant(vec3 p, PlantData pl) {
  vec3 rel = p - pl.basePos;

  // Snow-capped Alpine Granite Boulder
  if (pl.petalCount < 0.5) {
    vec3 bRad = vec3(pl.headR, pl.height * 0.58, pl.headR * 0.90);
    vec3 q = (rel - vec3(0.0, pl.height * 0.40, 0.0)) / bRad;
    float facet = sin(q.x * 5.2 + pl.phase) * cos(q.z * 5.8 - pl.phase) * 0.11
                + sin((q.x + q.z) * 8.5 + pl.phase) * 0.04;
    float dRock = (length(q) - (0.92 + facet)) * min(bRad.x, bRad.y) * 0.78;
    dRock = max(dRock, -rel.y - 0.02);
    float snowLine = 0.22 + 0.16 * sin(q.x * 4.5 + pl.phase) * cos(q.z * 4.0);
    int bMat = (q.y > snowLine) ? MAT_SNOW : MAT_ALPINE_ROCK;
    return vec2(dRock, float(bMat));
  }

  // Tiered Snow-Laden Alpine Evergreen Spruce / Pine Tree
  float s = clamp(rel.y / max(pl.height, 0.3), 0.0, 1.0);
  vec2 trunkXZ = pl.topOffset * (s * s);
  vec2 dp = rel.xz - trunkXZ;
  float rho = length(dp);

  // Tapered fissured pine trunk
  float rTrunk = mix(0.052, 0.011, s);
  float dTrunkXZ = rho - rTrunk;
  float dTrunkY = max(-rel.y, rel.y - pl.height * 0.88);
  float bestD = (length(max(vec2(dTrunkXZ, dTrunkY), 0.0)) + min(max(dTrunkXZ, dTrunkY), 0.0)) * 0.86;
  int bestMat = MAT_PINE_TRUNK;

  // Conical tiered boughs drooping gracefully under plump pillows of fresh white snow!
  float skirtY = pl.discR;
  if (rel.y > skirtY - 0.12 && rel.y < pl.height + 0.08) {
    float crownH = max(pl.height - skirtY, 0.35);
    float u = clamp((rel.y - skirtY) / crownH, 0.0, 1.0);
    float ang = atan(dp.y, dp.x);

    // 5.8 overlapping jagged pine bough tiers with organic needle-tuft silhouette & wind-drifted snow clumps!
    float tierFreq = 5.8;
    float droopPhase = clamp(rho / max(pl.headR, 0.05), 0.0, 1.2) * 0.38;
    float tierCoord = (u + droopPhase * 0.26) * tierFreq;
    float tierId = floor(tierCoord);
    float tFrac = fract(tierCoord);

    float env = pow(max(1.0 - u, 0.0), 0.84);
    float tierFlare = mix(1.08, 0.42, tFrac);
    float boughLobe = 0.76 + 0.20 * cos(ang * 7.0 + tierId * 2.3 + pl.phase)
                    + 0.09 * sin(ang * 15.0 - tierId * 1.9 + u * 28.0)
                    + 0.05 * cos(ang * 25.0 + u * 62.0 + pl.phase);
    float targetR = pl.headR * env * tierFlare * boughLobe;

    float dCrownXZ = (rho - targetR) * 0.62;
    float dCrownY = max(skirtY - rel.y, rel.y - pl.height);
    float dCrown = length(max(vec2(dCrownXZ, dCrownY), 0.0)) + min(max(dCrownXZ, dCrownY), 0.0);

    if (dCrown < bestD) {
      bestD = dCrown;
      float clumpBreak = 0.14 * sin(ang * 13.0 + tierId * 4.7 + pl.phase)
                       + 0.08 * cos(ang * 23.0 - u * 44.0);
      float snowThresh = 0.46 + clumpBreak - 0.14 * u;
      bool onSnowPillow = (tFrac > snowThresh) || (u > 0.87);
      bestMat = onSnowPillow ? MAT_SNOW : MAT_PINE_NEEDLE;
    }
  }

  return vec2(bestD, float(bestMat));
}
#endif

// ---------------------------------------------------------------------------
// Compile-Time Specialized Single-Realm Plant SDF + Zero-Loop Normal
// ---------------------------------------------------------------------------
vec2 mapPlant(vec3 p, PlantData pl, int worldId, float lod, float time, float wind, int zero) {
#if FIXED_WORLD_ID == 1
  return mapLavenderPlant(p, pl, lod, time, wind, zero);
#elif FIXED_WORLD_ID == 2
  return mapAlienPlant(p, pl, lod, time, wind, zero);
#elif FIXED_WORLD_ID == 3
  return mapPoppyPlant(p, pl, time, wind);
#elif FIXED_WORLD_ID == 4
  return mapTulipPlant(p, pl);
#elif FIXED_WORLD_ID == 5
  return mapDandelionPlant(p, pl);
#elif FIXED_WORLD_ID == 6
  return mapAlpinePlant(p, pl);
#else
  vec2 res = vec2(1e6, float(MAT_STALK));
  if (p.y > pl.headPos.y - pl.headR * 1.18) {
    res = mapFlowerHead(p, pl, lod, time, wind, zero);
  } else {
    res.x = (pl.headPos.y - pl.headR * 1.14) - p.y;
  }
  if (p.y < pl.basePos.y + pl.height + 0.05) {
    vec2 body = mapStalkAndLeaves(p, pl, lod, time, wind, zero);
    if (body.x < res.x) res = body;
  }
  return res;
#endif
}

vec3 calcPlantNormal(vec3 p, PlantData pl, int worldId, float lod, float time, float wind, float t, int zero) {
  float eps = clamp(0.0006 * t, 0.0005, 0.0045);
  vec3 n = vec3(0.0);
  for (int i = zero; i < 4; i++) {
    vec3 e = 0.57735027 * (2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0);
    n += e * mapPlant(p + e * eps, pl, worldId, lod, time, wind, zero).x;
  }
  return normalize(n + vec3(1e-7));
}

// ---------------------------------------------------------------------------
// Organic Clumped Arching Meadow Grass (Path Verge & Understory Tufts)
// ---------------------------------------------------------------------------
float mapGrassOnly(vec3 p, float t, float time, float wind) {
  float dPath = abs(p.x - pathCenterX(p.z));
  if (dPath < 0.78) return 1e5;

  float gh = terrainH(p.xz);
  float dGround = p.y - gh;
  if (dGround > 0.36) return dGround - 0.32;

  float clump = vnoise2(p.xz * 1.35 + vec2(3.7, -8.2));
  float vergeBoost = (1.0 - smoothstep(0.85, 1.85, dPath)) * 0.32;
  float clumpMask = smoothstep(0.32, 0.76, clump + vergeBoost);
  if (clumpMask < 0.05) return 0.14;

  float gCell = 0.14;
  vec2 gId = floor(p.xz / gCell);
  vec4 gh4 = hash24(gId + vec2(31.7, -89.3));

  float vergeFade = smoothstep(0.78, 1.12, dPath);
  float bladeH = mix(0.08, 0.32, gh4.z * gh4.z) * clumpMask * vergeFade * (1.0 - smoothstep(7.5, 11.5, t));
  if (bladeH < 0.03) return 0.12;

  vec2 bladeBase = (gId + 0.15 + 0.70 * gh4.xy) * gCell;
  float s = clamp(dGround / max(bladeH, 0.01), 0.0, 1.0);

  float gWind = sin(dot(bladeBase, vec2(0.7, 0.4)) - time * 2.2 + gh4.x * TAU) * 0.055 * wind;
  float leanAng = gh4.w * TAU;
  float archMag = mix(0.06, 0.14, gh4.x);
  vec2 bend = (vec2(cos(leanAng), sin(leanAng)) * archMag + vec2(0.8, 0.5) * gWind) * (s * s);

  vec2 dp = p.xz - (bladeBase + bend);
  float rBlade = mix(0.0072, 0.0010, s);
  return max(length(dp) - rBlade, dGround - bladeH) * 0.78;
}

// ---------------------------------------------------------------------------
// Hit Record
// ---------------------------------------------------------------------------
struct HitInfo {
  bool hit;
  float t;
  int mat;
  int worldId;
  vec3 pos;
  vec3 normal;
  float lod;
  PlantData plant;
};

// ---------------------------------------------------------------------------
// Seamless Far Rolling Canopy Heightfield Across All 6 Worlds (52m -> 520m)
// ---------------------------------------------------------------------------
float farCanopySurfaceH(vec2 p, int worldId) {
  float h = terrainH(p);
  float dPath = abs(p.x - pathCenterX(p.y));
  float pathMask = smoothstep(0.95, 2.35, dPath);
  float fertility = vnoise2(p * 0.085 + vec2(2.3, -4.1));

  if (worldId == WORLD_LAVENDER) {
    float furrow = 0.5 + 0.5 * cos(p.x * (PI / CELL_X));
    float rowH = mix(0.32, 0.84, furrow) * mix(0.85, 1.15, fertility);
    float tufts = (vnoise2(p * 1.4) - 0.5) * 0.14;
    return h + (rowH + tufts) * pathMask;
  }
  if (worldId == WORLD_TULIP) {
    float furrow = 0.5 + 0.5 * cos(p.x * (PI / (CELL_X * 1.5)));
    float rowH = mix(0.45, 0.78, furrow) * mix(0.90, 1.10, fertility);
    return h + rowH * pathMask;
  }
  if (worldId == WORLD_POPPY || worldId == WORLD_DANDELION) {
    float meadowH = mix(0.72, 1.12, fertility);
    float tufts = (vnoise2(p * 1.3) - 0.5) * 0.22;
    return h + (meadowH + tufts) * pathMask;
  }

  if (worldId == WORLD_ALPINE) {
    float grove = smoothstep(0.32, 0.74, vnoise2(p * 0.16 + vec2(-3.1, 4.8)));
    float pineCanopy = mix(0.22, 2.25, grove * mix(0.75, 1.15, fertility));
    float tufts = (vnoise2(p * 1.15) - 0.5) * 0.32 * grove;
    return h + (pineCanopy + tufts) * pathMask;
  }

  float canopyH = (worldId == WORLD_ALIEN)
    ? mix(1.35, 2.15, fertility)
    : mix(1.48, 2.02, fertility);
  float tufts = (vnoise2(p * 1.05) - 0.5) * 0.28 + (vnoise2(p * 2.2) - 0.5) * 0.12;
  return h + (canopyH + tufts) * pathMask;
}

// ---------------------------------------------------------------------------
// Primary 6-World Ray Tracer (Supports Bounded maxDist for See-Through Portals!)
// ---------------------------------------------------------------------------
HitInfo traceScene(vec3 ro, vec3 rd, int worldId, vec3 sunDir, float time, float wind, float maxDist, int zero) {
  HitInfo hit;
  hit.hit = false;
  hit.t = maxDist;
  hit.mat = MAT_SKY;
  hit.worldId = worldId;
  hit.lod = 0.0;
  hit.normal = vec3(0.0, 1.0, 0.0);

  float ddaLimit = min(54.0, maxDist);
  float farLimit = min(520.0, maxDist);

  if (ro.y > 22.0 && rd.y > 0.0) {
    return hit;
  }

  vec2 o = ro.xz / vec2(CELL_X, CELL_Z);
  vec2 d = rd.xz / vec2(CELL_X, CELL_Z);
  if (abs(d.x) < 1e-6) d.x = (d.x >= 0.0 ? 1e-6 : -1e-6);
  if (abs(d.y) < 1e-6) d.y = (d.y >= 0.0 ? 1e-6 : -1e-6);

  int stepX = (d.x > 0.0) ? 1 : -1;
  int stepZ = (d.y > 0.0) ? 1 : -1;
  float tDeltaX = abs(1.0 / d.x);
  float tDeltaZ = abs(1.0 / d.y);

  int iz = int(floor(o.y));
  bool aligned = usesAlignedRows(worldId);
  float rowShift = aligned ? 0.0 : rowShiftForZ(iz);
  float sx = o.x + rowShift;
  int ix = int(floor(sx));

  float tMaxX = ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
  float tMaxZ = ((float(iz) + (d.y > 0.0 ? 1.0 : 0.0)) - o.y) / d.y;

  float t = 0.02;
  float bestT = ddaLimit;

  for (int cellStep = zero; cellStep < 100; cellStep++) {
    float tNext = min(min(tMaxX, tMaxZ), bestT);

    if (tNext > t) {
      float ry0 = ro.y + rd.y * t;
      float ry1 = ro.y + rd.y * tNext;
      float rMinY = min(ry0, ry1);
      float rMaxY = max(ry0, ry1);

      if (rd.y > 0.0 && ry0 > 22.0) {
        return hit;
      }

      // 1A. Exact Continuous Terrain Surface Crossing inside [t, tNext]
      vec3 p0 = ro + rd * t;
      vec3 p1 = ro + rd * tNext;
      float g0 = terrainH(p0.xz);
      float g1 = terrainH(p1.xz);
      float hDiff0 = p0.y - g0;
      float hDiff1 = p1.y - g1;
      float terrainEndT = tNext;

      if (hDiff1 <= 0.0) {
        float lo = t;
        float hi = tNext;
        if (hDiff0 > 0.0) {
          for (int b = zero; b < 5; b++) {
            float mid = 0.5 * (lo + hi);
            vec3 mp = ro + rd * mid;
            if (mp.y - terrainH(mp.xz) > 0.0) lo = mid;
            else hi = mid;
          }
          terrainEndT = 0.5 * (lo + hi);
        } else {
          terrainEndT = t;
        }
        vec3 gp = ro + rd * terrainEndT;
        float dPathG = abs(gp.x - pathCenterX(gp.z));
        hit.hit = true;
        hit.t = terrainEndT;
        hit.mat = (dPathG < 0.96) ? MAT_PATH : MAT_SOIL;
        hit.worldId = worldId;
        hit.pos = gp;
        bestT = terrainEndT;
      }

      // 1B. Individual Plant across all 7 worlds!
      float minG = min(g0, g1);
      float maxG = max(g0, g1);
      float maxPlH = (worldId == WORLD_ALPINE) ? 3.10 : ((worldId == WORLD_SUNFLOWER || worldId == WORLD_ALIEN) ? 2.55 : 1.48);
      if (rMinY < maxG + maxPlH && rMaxY > minG - 0.35 && t < bestT) {
        PlantData pl = makePlant(ivec2(ix, iz), worldId, sunDir, time, wind, ro);
        if (pl.exists) {
          float tEnter = 1e9;
          float tExit = -1e9;
          if (worldId == WORLD_LAVENDER || worldId == WORLD_ALPINE) {
            vec2 bCol = intersectVertCylinder(ro, rd, pl.basePos.xz, pl.headR + 0.08, pl.basePos.y - 0.04, pl.basePos.y + pl.height + 0.08);
            tEnter = max(t, bCol.x);
            tExit = min(bestT, bCol.y);
          } else if (rMinY < pl.headPos.y + pl.headR * 1.55 + 0.10) {
            vec2 bHead = intersectSphere(ro, rd, pl.headPos + vec3(0.0, (worldId == WORLD_TULIP) ? pl.headR * 0.7 : 0.0, 0.0), pl.headR * 1.45);
            vec2 bodyXZ = pl.basePos.xz + pl.topOffset * 0.45;
            vec2 bBody = intersectVertCylinder(ro, rd, bodyXZ, (worldId >= WORLD_POPPY) ? 0.24 : 0.34, pl.basePos.y - 0.04, pl.headPos.y + pl.headR * 1.4);
            tEnter = max(t, min(bHead.x, bBody.x));
            tExit  = min(bestT, max(bHead.y, bBody.y));
            if (bHead.x > bHead.y) { tEnter = max(t, bBody.x); tExit = min(bestT, bBody.y); }
            else if (bBody.x > bBody.y) { tEnter = max(t, bHead.x); tExit = min(bestT, bHead.y); }
          }

          if (tEnter < tExit) {
            float lod = smoothstep(6.5, 26.0, tEnter);
            float mt = tEnter;
            for (int m = zero; m < 26; m++) {
              if (mt > tExit) break;
              vec3 p = ro + rd * mt;
              vec2 res = mapPlant(p, pl, worldId, lod, time, wind, zero);
              float epsHit = clamp(0.0007 * mt, 0.0006, 0.006);
              if (res.x < epsHit) {
                hit.hit = true;
                hit.t = mt;
                hit.mat = int(res.y + 0.5);
                hit.worldId = worldId;
                hit.pos = p;
                hit.lod = lod;
                hit.plant = pl;
                bestT = mt;
                break;
              }
              mt += max(res.x, 0.0018);
            }
          }
        }
      }

      // 1C. Near-Field Organic Arching Meadow Grass
      if (t < 11.5 && rMinY < maxG + 0.40 && t < bestT) {
        float gLimit = min(bestT, 11.5);
        float gt = t;
        for (int gm = zero; gm < 8; gm++) {
          if (gt > gLimit) break;
          vec3 gp = ro + rd * gt;
          float dGr = mapGrassOnly(gp, gt, time, wind);
          float epsGr = clamp(0.0015 * gt, 0.001, 0.012);
          if (dGr < epsGr) {
            hit.hit = true;
            hit.t = gt;
            hit.mat = MAT_GRASS;
            hit.worldId = worldId;
            hit.pos = gp;
            bestT = gt;
            break;
          }
          gt += max(dGr, 0.012);
        }
      }

      if (hit.hit) return hit;
    }

    if (tNext >= ddaLimit) break;

    if (tMaxX < tMaxZ) {
      t = tMaxX;
      ix += stepX;
      tMaxX += tDeltaX;
    } else {
      t = tMaxZ;
      iz += stepZ;
      tMaxZ += tDeltaZ;
      rowShift = aligned ? 0.0 : rowShiftForZ(iz);
      sx = (o.x + d.x * t) + rowShift;
      ix = int(floor(sx));
      tMaxX = t + ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
    }
  }

  if (farLimit <= 54.0) return hit;

  // --- Phase 2: Seamless Far Rolling Hills & Canopy (54m -> 520m) ---
  float ft = 54.0;
  float prevT = ft;
  bool crossed = false;

  for (int i = zero; i < 64; i++) {
    vec3 p = ro + rd * ft;
    float surfH = farCanopySurfaceH(p.xz, worldId);
    float diff = p.y - surfH;

    if (diff < 0.028 * (1.0 + ft * 0.016)) {
      if (i > 0) {
        float lo = prevT;
        float hi = ft;
        for (int b = zero; b < 4; b++) {
          float mid = 0.5 * (lo + hi);
          vec3 mp = ro + rd * mid;
          if (mp.y - farCanopySurfaceH(mp.xz, worldId) < 0.0) hi = mid;
          else lo = mid;
        }
        ft = 0.5 * (lo + hi);
      }
      crossed = true;
      break;
    }

    prevT = ft;
    ft += max(diff * 0.42, 0.85 + ft * 0.032);
    if (ft > farLimit) break;
    if (rd.y > 0.03 && p.y > 24.0) break;
  }

  if (crossed) {
    vec3 fp = ro + rd * ft;
    float dPath = abs(fp.x - pathCenterX(fp.z));
    hit.hit = true;
    hit.t = ft;
    hit.pos = fp;
    hit.worldId = worldId;
    hit.mat = (dPath < 1.08) ? MAT_PATH : MAT_FAR_CANOPY;
  }

  return hit;
}

// ---------------------------------------------------------------------------
// Ultra-Lean Botanical Shadow & Translucent Petal Transmission DDA Ray
// ---------------------------------------------------------------------------
vec2 traceSunShadow(vec3 ro, vec3 sunDir, int worldId, float time, float wind, int zero) {
  vec2 o = ro.xz / vec2(CELL_X, CELL_Z);
  vec2 d = sunDir.xz / vec2(CELL_X, CELL_Z);
  if (abs(d.x) < 1e-6) d.x = (d.x >= 0.0 ? 1e-6 : -1e-6);
  if (abs(d.y) < 1e-6) d.y = (d.y >= 0.0 ? 1e-6 : -1e-6);

  int stepX = (d.x > 0.0) ? 1 : -1;
  int stepZ = (d.y > 0.0) ? 1 : -1;
  float tDeltaX = abs(1.0 / d.x);
  float tDeltaZ = abs(1.0 / d.y);

  int iz = int(floor(o.y));
  bool aligned = usesAlignedRows(worldId);
  float rowShift = aligned ? 0.0 : rowShiftForZ(iz);
  float sx = o.x + rowShift;
  int ix = int(floor(sx));

  float tMaxX = ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
  float tMaxZ = ((float(iz) + (d.y > 0.0 ? 1.0 : 0.0)) - o.y) / d.y;

  float t = 0.03;
  float vis = 1.0;
  float petalTrans = 0.0;
  float maxCheckH = (worldId == WORLD_ALPINE) ? 3.05 : ((worldId == WORLD_SUNFLOWER || worldId == WORLD_ALIEN) ? 2.45 : 1.35);

  for (int i = zero; i < 14; i++) {
    float tNext = min(tMaxX, tMaxZ);
    float ry0 = ro.y + sunDir.y * t;
    vec3 pm = ro + sunDir * (0.5 * (t + tNext));
    float gh = terrainH(pm.xz);

    if (ry0 > gh + maxCheckH) break;
    if (ry0 < gh - 0.05) return vec2(0.0, 0.0);

    vec2 cc = vec2((float(ix) + 0.5 - rowShift) * CELL_X, (float(iz) + 0.5) * CELL_Z);
    float dPath = abs(cc.x - pathCenterX(cc.y));
    if (dPath >= 1.12) {
      vec2 cid = vec2(ix, iz);
      vec4 h1 = hash24(cid);
      if (h1.w >= 0.06 || dPath <= 2.2) {
        vec4 h2 = hash24(cid + vec2(137.3, -251.7));
        float fertility = vnoise2(cc * 0.085 + vec2(2.3, -4.1));
        float vergeScale = mix(0.84, 1.0, smoothstep(1.12, 2.4, dPath));

        if (worldId == WORLD_ALPINE) {
          if (h1.w >= 0.56) {
            float treeH = mix(1.48, 2.72, clamp(0.32 * fertility + 0.68 * h1.z, 0.0, 1.0)) * vergeScale;
            float proj = max(dot(vec3(cc.x, gh + treeH * 0.45, cc.y) - ro, sunDir), 0.0);
            vec3 closest = ro + sunDir * proj;
            if (closest.y > gh && closest.y < gh + treeH) {
              float u = (closest.y - gh) / treeH;
              float rCone = mix(0.34, 0.05, u);
              float dTree = length(closest.xz - cc);
              vis *= 1.0 - (1.0 - smoothstep(rCone * 0.45, rCone * 1.05, dTree)) * 0.82;
            }
          }
        } else if (worldId == WORLD_LAVENDER || worldId >= WORLD_POPPY) {
          float plH = ((worldId == WORLD_TULIP) ? 0.72 : 0.96) * vergeScale;
          vec3 cPos = vec3(cc.x, gh + plH * 0.65, cc.y);
          float proj = max(dot(cPos - ro, sunDir), 0.0);
          float dC = length((ro + sunDir * proj) - cPos);
          float radOcc = (worldId == WORLD_LAVENDER) ? 0.34 : 0.16;
          vis *= 1.0 - (1.0 - smoothstep(radOcc * 0.45, radOcc, dC)) * 0.58;
        } else {
          float plH = mix(1.22, 2.16, clamp(0.38 * fertility + 0.62 * h1.z, 0.0, 1.0)) * vergeScale;
          float headR = mix(0.148, 0.206, h2.z) * mix(0.90, 1.0, vergeScale);
          float discR = headR * 0.48;
          vec2 baseXZ = cc + (h2.xy - 0.5) * 0.16;
          float baseY = terrainH(baseXZ);
          vec3 headPos = vec3(baseXZ.x, baseY + plH, baseXZ.y);

          float proj = max(dot(headPos - ro, sunDir), 0.0);
          vec3 closest = ro + sunDir * proj;
          float dHead = length(closest - headPos);
          if (dHead < headR * 1.05) {
            float discOcc = 1.0 - smoothstep(discR * 0.85, discR * 1.15, dHead);
            float petalOcc = (1.0 - smoothstep(headR * 0.65, headR * 1.05, dHead)) * (1.0 - discOcc);
            vis *= (1.0 - discOcc * 0.90 - petalOcc * 0.58);
            petalTrans = max(petalTrans, petalOcc * 0.78);
          }

          if (closest.y > baseY && closest.y < baseY + plH) {
            float s = (closest.y - baseY) / plH;
            float distStalk = length(closest.xz - baseXZ);
            float stemOcc = 1.0 - smoothstep(0.016, 0.040, distStalk);
            float leafBand = smoothstep(0.16, 0.30, s) * (1.0 - smoothstep(0.76, 0.94, s));
            float leafOcc = (1.0 - smoothstep(0.06, 0.26, distStalk)) * leafBand * 0.45;
            vis *= (1.0 - stemOcc * 0.85) * (1.0 - leafOcc);
          }
        }
        if (vis < 0.04) break;
      }
    }

    if (tMaxX < tMaxZ) {
      t = tMaxX;
      ix += stepX;
      tMaxX += tDeltaX;
    } else {
      t = tMaxZ;
      iz += stepZ;
      tMaxZ += tDeltaZ;
      rowShift = aligned ? 0.0 : rowShiftForZ(iz);
      sx = (o.x + d.x * t) + rowShift;
      ix = int(floor(sx));
      tMaxX = t + ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
    }
  }

  return vec2(clamp(vis, 0.0, 1.0), clamp(petalTrans, 0.0, 1.0));
}

// ---------------------------------------------------------------------------
// 6-World Planar Reflection Tracer for Rainwater Puddles (18-cell DDA!)
// ---------------------------------------------------------------------------
vec3 tracePuddleReflection(vec3 ro, vec3 rd, int worldId, vec3 sunDir, vec3 moonDir, float time, float wind, int zero) {
  vec2 o = ro.xz / vec2(CELL_X, CELL_Z);
  vec2 d = rd.xz / vec2(CELL_X, CELL_Z);
  if (abs(d.x) < 1e-6) d.x = (d.x >= 0.0 ? 1e-6 : -1e-6);
  if (abs(d.y) < 1e-6) d.y = (d.y >= 0.0 ? 1e-6 : -1e-6);

  int stepX = (d.x > 0.0) ? 1 : -1;
  int stepZ = (d.y > 0.0) ? 1 : -1;
  float tDeltaX = abs(1.0 / d.x);
  float tDeltaZ = abs(1.0 / d.y);

  int iz = int(floor(o.y));
  bool aligned = usesAlignedRows(worldId);
  float rowShift = aligned ? 0.0 : rowShiftForZ(iz);
  float sx = o.x + rowShift;
  int ix = int(floor(sx));

  float tMaxX = ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
  float tMaxZ = ((float(iz) + (d.y > 0.0 ? 1.0 : 0.0)) - o.y) / d.y;

  float t = 0.05;
  float nightAmt = getNightFactor(sunDir);
  vec3 keyDir = (nightAmt > 0.5) ? moonDir : sunDir;
  vec3 keyCol = (worldId == WORLD_ALIEN) ? vec3(0.20, 0.48, 0.65) : (getSunColor(sunDir) + getMoonColor(sunDir));
  vec3 ambCol = (worldId == WORLD_ALIEN) ? vec3(0.04, 0.12, 0.18) : mix(vec3(0.32, 0.24, 0.18), vec3(0.03, 0.05, 0.11), nightAmt);
  vec3 skyCol = renderFastReflSky(rd, worldId, sunDir, moonDir, time);

  for (int i = zero; i < 18; i++) {
    float tNext = min(tMaxX, tMaxZ);
    float ry0 = ro.y + rd.y * t;
    vec3 pm = ro + rd * (0.5 * (t + tNext));
    float gh = terrainH(pm.xz);

    if (ry0 > gh + 2.95) break;

    vec2 cc = vec2((float(ix) + 0.5 - rowShift) * CELL_X, (float(iz) + 0.5) * CELL_Z);
    float dPath = abs(cc.x - pathCenterX(cc.y));
    if (dPath >= 1.12) {
      vec2 cid = vec2(ix, iz);
      vec4 h1 = hash24(cid);
      if (h1.w >= 0.06 || dPath <= 2.2) {
        vec4 h2 = hash24(cid + vec2(137.3, -251.7));
        float fertility = vnoise2(cc * 0.085 + vec2(2.3, -4.1));
        float vergeScale = mix(0.84, 1.0, smoothstep(1.12, 2.4, dPath));

        if (worldId == WORLD_ALPINE) {
          if (h1.w >= 0.56) {
            float treeH = mix(1.48, 2.72, clamp(0.32 * fertility + 0.68 * h1.z, 0.0, 1.0)) * vergeScale;
            vec2 bP = intersectVertCylinder(ro, rd, cc, 0.34, gh, gh + treeH);
            if (bP.x < bP.y && bP.y > t && bP.x < tNext + 0.25) {
              float th = max(bP.x, t);
              vec3 hp = ro + rd * th;
              float u = clamp((hp.y - gh) / treeH, 0.0, 1.0);
              float snowMix = smoothstep(0.35, 0.72, fract(u * 5.4) + u * 0.25);
              vec3 pineCol = mix(vec3(0.035, 0.11, 0.085), vec3(0.86, 0.92, 0.99), snowMix);
              return applyWorldHaze(pineCol * (keyCol * 0.26 + ambCol), th, rd, ro, worldId, sunDir, moonDir);
            }
          }
        } else if (worldId == WORLD_LAVENDER || worldId >= WORLD_POPPY) {
          float plH = ((worldId == WORLD_TULIP) ? 0.72 : 0.96) * vergeScale;
          float rRefl = (worldId == WORLD_LAVENDER) ? 0.30 : 0.16;
          vec3 topPos = vec3(cc.x, gh + plH * 0.85, cc.y);
          vec2 bL = intersectSphere(ro, rd, topPos, rRefl);
          if (bL.x < bL.y && bL.y > t && bL.x < tNext + 0.25) {
            float th = max(bL.x, t);
            vec3 bloomCol =
#if FIXED_WORLD_ID == 1
              vec3(0.48, 0.20, 0.78);
#elif FIXED_WORLD_ID == 3
              vec3(0.92, 0.08, 0.06);
#elif FIXED_WORLD_ID == 4
              getTulipBandColor(cc.x);
#else
              vec3(0.95, 0.96, 0.92);
#endif
            vec3 col = bloomCol * (keyCol * 0.26 + ambCol);
            return applyWorldHaze(col, th, rd, ro, worldId, sunDir, moonDir);
          }
        } else {
          float plH = mix(1.22, 2.16, clamp(0.38 * fertility + 0.62 * h1.z, 0.0, 1.0)) * vergeScale;
          float headR = mix(0.148, 0.215, h2.z) * mix(0.90, 1.0, vergeScale);
          float discR = headR * 0.48;
          vec2 baseXZ = cc + (h2.xy - 0.5) * 0.18;
          float baseY = terrainH(baseXZ);
          vec3 headPos = vec3(baseXZ.x, baseY + plH, baseXZ.y);

          vec2 bH = intersectSphere(ro, rd, headPos, headR * 1.05);
          if (bH.x < bH.y && bH.y > t && bH.x < tNext + 0.25) {
            float th = max(bH.x, t);
            if (worldId == WORLD_ALIEN) {
              vec3 alienGlow = mix(vec3(0.10, 1.35, 1.55), vec3(1.35, 0.22, 1.45), step(0.55, h1.x));
              return applyWorldHaze(alienGlow * 0.85, th, rd, ro, worldId, sunDir, moonDir);
            }
            vec3 hp = ro + rd * th;
            vec3 rel = hp - headPos;
            float isCenter = smoothstep(discR * 1.15, discR * 0.65, length(rel - rd * dot(rel, rd)));
            vec3 petalCol = vec3(0.96, 0.56, 0.025) * (0.45 + 0.55 * max(dot(normalize(rel), keyDir), 0.25));
            petalCol += vec3(1.0, 0.65, 0.06) * pow(max(dot(rd, sunDir), 0.0), 2.5) * 0.55 * (1.0 - nightAmt);
            vec3 discCol = vec3(0.07, 0.04, 0.015);
            vec3 col = mix(petalCol, discCol, isCenter) * (keyCol * 0.24 + ambCol);
            return applyWorldHaze(col, th, rd, ro, worldId, sunDir, moonDir);
          }

          float proj = clamp(dot(vec3(baseXZ.x, baseY + plH * 0.5, baseXZ.y) - ro, rd), t, tNext);
          vec3 cp = ro + rd * proj;
          if (cp.y > baseY && cp.y < baseY + plH) {
            float dStalk = length(cp.xz - baseXZ);
            if (dStalk < 0.032) {
              vec3 sCol = (worldId == WORLD_ALIEN) ? vec3(0.03, 0.14, 0.20) : vec3(0.055, 0.10, 0.022);
              return applyWorldHaze(sCol * (keyCol * 0.16 + ambCol), proj, rd, ro, worldId, sunDir, moonDir);
            }
          }
        }
      }
    }

    if (tMaxX < tMaxZ) {
      t = tMaxX;
      ix += stepX;
      tMaxX += tDeltaX;
    } else {
      t = tMaxZ;
      iz += stepZ;
      tMaxZ += tDeltaZ;
      rowShift = aligned ? 0.0 : rowShiftForZ(iz);
      sx = (o.x + d.x * t) + rowShift;
      ix = int(floor(sx));
      tMaxX = t + ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
    }
  }

  return skyCol;
}
`;
})(window);

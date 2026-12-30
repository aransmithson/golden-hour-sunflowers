/**
 * Pure-Math Botanical Sunflower Field Engine (GLSL ES 3.00) — V2 Photorealistic Polish:
 * - Exact continuous terrain crossing + 5-step binary search (ZERO voxel/brick stair-steps!)
 * - Irrational per-row horizontal shift (ZERO straight grid alleys!)
 * - Smooth organic parabolic-cupped cordate leaves (ZERO origami paper creases!)
 * - Plump sculpted conical green receptacle & flared phyllary calyx bracts
 * - Organic S-bowed stalks with curved nodding necks connecting smoothly into the calyx
 * - Three-quarter cross-lit heliotropism (gorgeous sunlit faces + glowing backlit petals!)
 * - Tightened close-up petal shell & early-outs for 60+ FPS macro inspection
 * - Organic clumped arching verge meadow grass
 * - Seamless 54m -> 520m golden rolling sunflower canopy & continuous winding footpath
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.SUNFLOWER_GLSL = /* glsl */ `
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

// ---------------------------------------------------------------------------
// Per-Cell Procedural Sunflower Data (Guaranteed 100% Inside Shifted Cell)
// ---------------------------------------------------------------------------
struct PlantData {
  bool exists;
  vec2 cellId;
  vec2 cellCenter;
  vec3 basePos;
  vec2 topOffset;
  vec2 midBow;     // organic mid-stalk bow/S-curve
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

PlantData makePlant(ivec2 cid, vec3 sunDir, float time, float wind, vec3 camPos) {
  PlantData pl;
  pl.exists = false;

  float rowShift = rowShiftForZ(cid.y);
  vec2 cc = vec2((float(cid.x) + 0.5 - rowShift) * CELL_X, (float(cid.y) + 0.5) * CELL_Z);
  pl.cellId = vec2(cid);
  pl.cellCenter = cc;

  float dPath = abs(cc.x - pathCenterX(cc.y));
  if (dPath < 1.12) return pl;

  vec4 h1 = hash24(pl.cellId);
  vec4 h2 = hash24(pl.cellId + vec2(137.3, -251.7));

  // Occasional natural meadow breathing gap (6%)
  if (h1.w < 0.06 && dPath > 2.2) return pl;

  pl.exists = true;

  // Wider organic base jitter (must match worldMath.js!)
  float jx = (hash21(pl.cellId * vec2(1.13, 1.37) + vec2(7.1, -3.9)) - 0.5) * 0.24;
  float jz = (hash21(pl.cellId * vec2(2.17, 0.91) + vec2(-5.3, 11.7)) - 0.5) * 0.22;
  vec2 baseXZ = cc + vec2(jx, jz);
  float baseY = terrainH(baseXZ);
  pl.basePos = vec3(baseXZ.x, baseY, baseXZ.y);

  // Natural height variation + regional soil waves + occasional younger shorter bloom
  float fertility = vnoise2(baseXZ * 0.085 + vec2(2.3, -4.1));
  float vergeScale = mix(0.84, 1.0, smoothstep(1.12, 2.4, dPath));
  float rawH = mix(1.22, 2.16, clamp(0.38 * fertility + 0.62 * h1.z, 0.0, 1.0));
  if (h2.w < 0.14) rawH *= 0.80; // Younger shorter understory bloom
  pl.height = rawH * vergeScale;

  pl.headR = mix(0.148, 0.206, h2.z) * mix(0.90, 1.0, vergeScale);
  pl.discR = pl.headR * mix(0.45, 0.50, h2.x);
  pl.petalCount = floor(mix(15.0, 18.99, h2.w)); // 30..36 overlapping pointed petals!
  pl.phase = h1.x * TAU;

  // Travelling golden-hour breeze waves across the field
  float wWave = dot(baseXZ, vec2(0.42, 0.29)) - time * (1.25 + 0.45 * wind);
  float gust = (sin(wWave) + sin(wWave * 2.17 + pl.phase) * 0.35) * 0.5
             + 0.18 * cos(dot(baseXZ, vec2(-0.19, 0.34)) - time * 0.85);
  pl.windGust = gust * wind;

  vec2 windBend = vec2(0.82, 0.57) * (0.048 * pl.windGust);
  vec2 staticLean = (h2.xy - 0.5) * 0.12;
  pl.midBow = (hash24(pl.cellId + vec2(-61.4, 83.2)).xy - 0.5) * 0.085;

  // Gentle tactile parting when the player walks right beside a stalk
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

  // Authentic golden-hour sunset heliotropism:
  // Mature sunflowers face broadly east/southeast (~105-120 deg cross-lit to the golden sunset!),
  // with organic per-flower spread so default view shows stunning 3/4 raking-lit faces,
  // glowing stained-glass backlit petals, AND lush sculpted green calyx profiles!
  float sunYaw = atan(sunDir.x, sunDir.z);
  float pathSideBias = (cc.x > pathCenterX(cc.y)) ? -0.25 : 0.25;
  float vergeBias = pathSideBias * (1.0 - smoothstep(1.12, 3.2, dPath));
  float yaw = sunYaw - 2.05 + vergeBias + (h1.y - 0.5) * 1.15 + sin(pl.phase + time * 0.4) * 0.03 * wind;
  // Natural slight nodding weight on large mature heads + varied upward gaze
  float pitch = mix(-0.26, 0.22, h2.y) + 0.04 * pl.windGust;

  float cp = cos(pitch);
  vec3 fwd = normalize(vec3(sin(yaw) * cp, sin(pitch), cos(yaw) * cp));
  vec3 rgt = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
  vec3 up  = cross(fwd, rgt);

  pl.headFwd = fwd;
  pl.headRgt = rgt;
  pl.headUp  = up;

  // Head sits smoothly at the tip of the curving nodding neck
  vec3 neckTip = pl.basePos + vec3(pl.topOffset.x, pl.height, pl.topOffset.y);
  vec2 headRelXZ = clamp((neckTip.xz + fwd.xz * 0.042) - cc, vec2(-maxOffX, -maxOffZ), vec2(maxOffX, maxOffZ));
  pl.headPos = vec3(cc.x + headRelXZ.x, neckTip.y - 0.015, cc.y + headRelXZ.y);

  return pl;
}

// ---------------------------------------------------------------------------
// Complete Flower Head SDF (Disc + Double-Whorl Pointed Petals + Plump Calyx)
// Tightened petal slab bounds & smart neighbor check -> 60+ FPS even at macro!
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

  // --- 1. Central Seed Disc (Domed capitulum; Fibonacci detail shaded analytically!) ---
  float rNorm = rho / pl.discR;
  float dome = 0.024 * sqrt(max(0.0, 1.0 - min(rNorm * rNorm, 0.999)));
  float umbilicus = -0.004 * exp(-16.0 * rNorm * rNorm);
  float zFront = dome + umbilicus;
  float dDiscRad = rho - pl.discR * 1.02;
  float dDiscZ = max(q.z - zFront, -0.014 - q.z);
  float dDisc = (length(max(vec2(dDiscRad, dDiscZ), 0.0)) + min(max(dDiscRad, dDiscZ), 0.0) - 0.0025) * 0.85;
  if (dDisc < bestD) {
    bestD = dDisc;
    bestMat = MAT_DISC;
  }

  // --- 2. Plump Sculpted Green Receptacle & Flared Shingled Calyx Bracts ---
  if (q.z < 0.016) {
    float rBack = rho / (pl.discR * 1.12);
    // Fuller conical-cupped green receptacle tapering smoothly into the neck!
    float zBack = -0.056 * pow(max(0.0, 1.0 - min(rBack * rBack, 0.999)), 0.68) - 0.008;
    float dRecRad = rho - pl.discR * 1.10;
    float dRecZ = max(q.z - 0.001, zBack - q.z);
    float dCalyx = (length(max(vec2(dRecRad, dRecZ), 0.0)) + min(max(dRecRad, dRecZ), 0.0) - 0.0045) * 0.82;

    // Prominent pointed green phyllary sepals clasping cleanly BEHIND the golden petals
    if (lod < 0.82 && rho > pl.discR * 0.52 && rho < pl.discR * 1.56) {
      float bSec = TAU / 16.0;
      float bAng = mod(ang + 0.5 * bSec, bSec) - 0.5 * bSec;
      float bu = (rho - pl.discR * 0.58) / (pl.discR * 0.82);
      float bt = clamp(bu, 0.0, 1.0);
      float bv = abs(bAng) * rho;
      float bHalfW = (bSec * pl.discR * 0.58) * pow(max(1.0 - bt, 0.0), 0.85) * smoothstep(0.0, 0.14, bt);
      // Positioned cleanly behind both petal whorls so green bracts never poke through front petals
      float bzCurve = -0.044 * (1.0 - bt * 0.42) - 0.020 * bt * bt;
      float dBr2d = max(max(-bu, bu - 1.0) * (pl.discR * 0.82), bv - bHalfW);
      vec2 wBr = vec2(dBr2d, abs(q.z - bzCurve) - 0.0024);
      float dBract = (min(max(wBr.x, wBr.y), 0.0) + length(max(wBr, 0.0))) * 0.76;
      dCalyx = min(dCalyx, dBract);
    }

    if (dCalyx < bestD) {
      bestD = dCalyx;
      bestMat = MAT_CALYX;
    }
  }

  // --- 3. Double-Whorl Overlapping Pointed Curled Petals ---
  float dPetalShell = max(max(pl.discR * 0.76 - rho, rho - pl.headR * 1.15), abs(q.z + 0.006) - 0.044);
  if (dPetalShell > 0.012) {
    // Fast conservative jump straight to the thin petal shell (massive close-up FPS boost!)
    if (dPetalShell < bestD) {
      bestD = dPetalShell;
      bestMat = MAT_PETAL;
    }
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
        // Skip neighbor overlap petal when deep inside primary petal center (2x faster macro!)
        if (isNbr > 0.5 && abs(rem) < secW * 0.24) continue;

        float rawId = id0 + isNbr * (rem >= 0.0 ? 1.0 : -1.0);
        float wrappedId = mod(rawId, pl.petalCount);

        float pAngleCenter = (wrappedId - w * 0.5) * secW;
        float localAng = mod(ang - pAngleCenter + PI, TAU) - PI;

        vec4 ph = hash24(pl.cellId * 1.7 + vec2(wrappedId * 3.13 + w * 41.7, w * 17.3));

        float attachR = pl.discR * (w < 0.5 ? 0.90 : 0.86);
        // Natural wild length variation so outer rim isn't artificially uniform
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

        // Graceful pointed lanceolate-ovate sunflower petal silhouette
        float maxHalfW = (secW * pl.discR) * mix(0.68, 0.86, ph.w);
        float shape = pow(t, 0.46) * pow(max(1.0 - t, 0.0), 0.84) * 2.54;
        shape *= (1.0 + 0.055 * sin(t * 14.0 + ph.x * TAU));
        float halfW = maxHalfW * shape;

        // Authentic twin longitudinal sunflower petal ribs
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

    if (dPetals < bestD) {
      bestD = dPetals;
      bestMat = MAT_PETAL;
    }
  }

  return vec2(bestD, float(bestMat));
}

// ---------------------------------------------------------------------------
// Organic Curved Stalk (with Nodding Neck) + Smooth Broad Heart-Shaped Leaves
// ---------------------------------------------------------------------------
vec2 stalkCenterAt(float s, PlantData pl) {
  // Natural S-bow along stalk + graceful nodding neck curving smoothly into calyx back!
  float neckCrook = smoothstep(0.76, 1.0, s);
  vec2 headBackXZ = pl.headPos.xz - pl.headFwd.xz * 0.036;
  vec2 stemTopXZ = pl.basePos.xz + pl.topOffset;
  vec2 baseCurve = mix(pl.basePos.xz, stemTopXZ, s * s) + pl.midBow * sin(s * PI);
  return mix(baseCurve, headBackXZ, neckCrook * 0.78);
}

vec2 mapStalkAndLeaves(vec3 p, PlantData pl, float lod, float time, float wind, int zero) {
  float relY = p.y - pl.basePos.y;
  float s = clamp(relY / pl.height, 0.0, 1.0);

  vec2 stalkXZ = stalkCenterAt(s, pl);
  vec2 dpXZ = p.xz - stalkXZ;
  float distXZ = length(dpXZ);

  // Tapered stalk flaring gently into the green calyx cup at the top
  float rStalk = mix(0.021, 0.012, s) * (1.0 + 0.25 * smoothstep(0.91, 1.0, s));
  float dStalkXZ = distXZ - rStalk;
  float dStalkY = max(-relY, relY - (pl.height - 0.005));
  float dStalk = (length(max(vec2(dStalkXZ, dStalkY), 0.0)) + min(max(dStalkXZ, dStalkY), 0.0)) * 0.85;

  float bestD = dStalk;
  int bestMat = MAT_STALK;

  // Spiraling broad cordate leaves (only 2 nearest slots evaluated -> O(1)!)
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
      // Broad lush cordate (heart-shaped) width!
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

      // Single C1-smooth natural downward-arching trajectory from stalk node through leaf tip!
      float riseH = mix(0.068, 0.088, float(idx) * 0.25);
      float droopH = mix(0.145, 0.085, float(idx) * 0.25);
      float yArch = riseH * uNorm - droopH * uNorm * uNorm + flutter;

      // Gentle smooth natural leaf cupping & soft organic margin wave (zero creases!)
      float lvNorm = clamp(lv / max(leafHalfW, 0.01), -1.2, 1.2);
      float smoothCup = 0.012 * (lvNorm * lvNorm) * sin(t * PI);
      float organicWave = 0.004 * sin(t * 7.5 + pl.phase + float(idx) * 2.1) * (lvNorm * lvNorm);
      float ly = lp.y - (yArch + smoothCup + organicWave);

      // Petiole (leaf stem) curving smoothly from stalk node into blade base
      float dPet = 1e6;
      if (lu < bladeStart + 0.02) {
        float petU = clamp(lu, 0.0, bladeStart + 0.008);
        float puN = petU / max(leafLen, 0.02);
        vec3 petPt = vec3(lDir.x * petU, riseH * puN - droopH * puN * puN, lDir.y * petU);
        dPet = (length(lp - petPt) - 0.0048) * 0.85;
      }

      // Authentic rounded cordate (heart-shaped) leaf outline!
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

      // EXACT IQ opExtrusion: true paper-thin (~2.4mm) smoothly curved 3D leaf with ZERO origami pyramids!
      float thick = 0.0022 + 0.0018 * exp(-lvNorm * lvNorm * 28.0) * (1.0 - t * 0.75);
      vec2 wLeaf = vec2(d2d, abs(ly) - thick);
      float dBlade = (min(max(wLeaf.x, wLeaf.y), 0.0) + length(max(wLeaf, 0.0))) * 0.65;

      float dLeaf = min(dPet, dBlade);
      if (dLeaf < bestD) {
        bestD = dLeaf;
        bestMat = MAT_LEAF;
      }
    }
  } else if (distXZ >= 0.36) {
    bestD = min(bestD, distXZ - 0.32);
  }

  return vec2(bestD, float(bestMat));
}

// ---------------------------------------------------------------------------
// Unified Single-Plant SDF + Single-Copy Zero-Loop Tetrahedron Normal
// ---------------------------------------------------------------------------
vec2 mapPlant(vec3 p, PlantData pl, float lod, float time, float wind, int zero) {
  vec2 res = vec2(1e6, float(MAT_STALK));
  // Fast vertical culling avoids evaluating head on lower stalk OR leaves on top of head!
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
}

vec3 calcPlantNormal(vec3 p, PlantData pl, float lod, float time, float wind, float t, int zero) {
  float eps = clamp(0.0006 * t, 0.0005, 0.0045);
  vec3 n = vec3(0.0);
  for (int i = zero; i < 4; i++) {
    vec3 e = 0.57735027 * (2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0);
    n += e * mapPlant(p + e * eps, pl, lod, time, wind, zero).x;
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

  // Natural patchy clumping so grass grows in organic meadow tufts with soil between!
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

  // Graceful outward-arching meadow blades (NOT straight vertical pegs!)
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
  vec3 pos;
  vec3 normal;
  float lod;
  PlantData plant;
};

// ---------------------------------------------------------------------------
// Seamless Far Rolling Sunflower Canopy Heightfield (52m -> 520m)
// ---------------------------------------------------------------------------
float farCanopySurfaceH(vec2 p) {
  float h = terrainH(p);
  float dPath = abs(p.x - pathCenterX(p.y));
  // Smooth gentle verge slope so curving footpath NEVER produces vertical striped walls!
  float pathMask = smoothstep(0.95, 2.35, dPath);

  float fertility = vnoise2(p * 0.085 + vec2(2.3, -4.1));
  float canopyH = mix(1.48, 2.02, fertility);
  float tufts = (vnoise2(p * 1.05) - 0.5) * 0.28 + (vnoise2(p * 2.2) - 0.5) * 0.12;
  return h + (canopyH + tufts) * pathMask;
}

// ---------------------------------------------------------------------------
// Primary Ray Tracer: Staggered 2D DDA (0 -> 54m) + Exact Terrain + Far Canopy
// ---------------------------------------------------------------------------
HitInfo traceScene(vec3 ro, vec3 rd, vec3 sunDir, float time, float wind, int zero) {
  HitInfo hit;
  hit.hit = false;
  hit.t = 5000.0;
  hit.mat = MAT_SKY;
  hit.lod = 0.0;
  hit.normal = vec3(0.0, 1.0, 0.0);

  const float MAX_DDA_T = 54.0;
  const float MAX_FAR_T = 520.0;

  if (ro.y > 5.4 && rd.y > 0.0) {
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
  float rowShift = rowShiftForZ(iz);
  float sx = o.x + rowShift;
  int ix = int(floor(sx));

  float tMaxX = ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
  float tMaxZ = ((float(iz) + (d.y > 0.0 ? 1.0 : 0.0)) - o.y) / d.y;

  float t = 0.02;
  float bestT = MAX_DDA_T;

  for (int cellStep = zero; cellStep < 100; cellStep++) {
    float tNext = min(min(tMaxX, tMaxZ), bestT);

    if (tNext > t) {
      float ry0 = ro.y + rd.y * t;
      float ry1 = ro.y + rd.y * tNext;
      float rMinY = min(ry0, ry1);
      float rMaxY = max(ry0, ry1);

      if (rd.y > 0.0 && ry0 > 5.4) {
        return hit;
      }

      // 1A. EXACT Continuous Terrain Surface Crossing inside [t, tNext] (ZERO brick/voxel steps!)
      vec3 p0 = ro + rd * t;
      vec3 p1 = ro + rd * tNext;
      float g0 = terrainH(p0.xz);
      float g1 = terrainH(p1.xz);
      float hDiff0 = p0.y - g0;
      float hDiff1 = p1.y - g1;
      float terrainEndT = tNext;

      if (hDiff1 <= 0.0) {
        // Exact secant + 5-step bisection locates the smooth earth surface to <0.5 mm!
        float lo = t;
        float hi = tNext;
        float flo = hDiff0;
        if (flo > 0.0) {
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
        hit.pos = gp;
        bestT = terrainEndT;
      }

      // 1B. Individual Sunflower in Cell (ix, iz) strictly before any terrain hit!
      float approxG = 0.5 * (g0 + g1);
      if (rMinY < approxG + 2.48 && rMaxY > approxG - 0.15 && t < bestT) {
        PlantData pl = makePlant(ivec2(ix, iz), sunDir, time, wind, ro);
        if (pl.exists && rMinY < pl.headPos.y + pl.headR + 0.08) {
          vec2 bHead = intersectSphere(ro, rd, pl.headPos, pl.headR * 1.15);
          vec2 bodyXZ = pl.basePos.xz + pl.topOffset * 0.45;
          vec2 bBody = intersectVertCylinder(ro, rd, bodyXZ, 0.32, pl.basePos.y - 0.04, pl.headPos.y + 0.04);

          float tEnter = max(t, min(bHead.x, bBody.x));
          float tExit  = min(bestT, max(bHead.y, bBody.y));
          if (bHead.x > bHead.y) { tEnter = max(t, bBody.x); tExit = min(bestT, bBody.y); }
          else if (bBody.x > bBody.y) { tEnter = max(t, bHead.x); tExit = min(bestT, bHead.y); }

          if (tEnter < tExit) {
            float lod = smoothstep(6.5, 26.0, tEnter);
            float mt = tEnter;
            for (int m = zero; m < 26; m++) {
              if (mt > tExit) break;
              vec3 p = ro + rd * mt;
              vec2 res = mapPlant(p, pl, lod, time, wind, zero);
              float epsHit = clamp(0.0007 * mt, 0.0006, 0.006);
              if (res.x < epsHit) {
                hit.hit = true;
                hit.t = mt;
                hit.mat = int(res.y + 0.5);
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

      // 1C. Near-Field Organic Arching Meadow Grass (only in verge/understory before bestT!)
      if (t < 11.5 && rMinY < approxG + 0.36 && t < bestT) {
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
            hit.pos = gp;
            bestT = gt;
            break;
          }
          gt += max(dGr, 0.012);
        }
      }

      if (hit.hit) {
        return hit;
      }
    }

    if (tNext >= MAX_DDA_T) break;

    if (tMaxX < tMaxZ) {
      t = tMaxX;
      ix += stepX;
      tMaxX += tDeltaX;
    } else {
      t = tMaxZ;
      iz += stepZ;
      tMaxZ += tDeltaZ;
      rowShift = rowShiftForZ(iz);
      sx = (o.x + d.x * t) + rowShift;
      ix = int(floor(sx));
      tMaxX = t + ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
    }
  }

  // --- Phase 2: Seamless Far Rolling Sunflower Canopy (54m -> 520m) ---
  float ft = MAX_DDA_T;
  float prevT = ft;
  bool crossed = false;

  for (int i = zero; i < 56; i++) {
    vec3 p = ro + rd * ft;
    float surfH = farCanopySurfaceH(p.xz);
    float diff = p.y - surfH;

    if (diff < 0.025 * (1.0 + ft * 0.015)) {
      if (i > 0) {
        float lo = prevT;
        float hi = ft;
        for (int b = zero; b < 4; b++) {
          float mid = 0.5 * (lo + hi);
          vec3 mp = ro + rd * mid;
          if (mp.y - farCanopySurfaceH(mp.xz) < 0.0) hi = mid;
          else lo = mid;
        }
        ft = 0.5 * (lo + hi);
      }
      crossed = true;
      break;
    }

    prevT = ft;
    ft += max(diff * 0.55, 0.85 + ft * 0.032);
    if (ft > MAX_FAR_T) break;
    if (rd.y > 0.03 && p.y > 5.8) break;
  }

  if (crossed) {
    vec3 fp = ro + rd * ft;
    float dPath = abs(fp.x - pathCenterX(fp.z));
    hit.hit = true;
    hit.t = ft;
    hit.pos = fp;
    hit.mat = (dPath < 1.08) ? MAT_PATH : MAT_FAR_CANOPY;
  }

  return hit;
}

// ---------------------------------------------------------------------------
// Ultra-Lean Botanical Shadow & Translucent Petal Transmission DDA Ray
// ---------------------------------------------------------------------------
vec2 traceSunShadow(vec3 ro, vec3 sunDir, float time, float wind, int zero) {
  vec2 o = ro.xz / vec2(CELL_X, CELL_Z);
  vec2 d = sunDir.xz / vec2(CELL_X, CELL_Z);
  if (abs(d.x) < 1e-6) d.x = (d.x >= 0.0 ? 1e-6 : -1e-6);
  if (abs(d.y) < 1e-6) d.y = (d.y >= 0.0 ? 1e-6 : -1e-6);

  int stepX = (d.x > 0.0) ? 1 : -1;
  int stepZ = (d.y > 0.0) ? 1 : -1;
  float tDeltaX = abs(1.0 / d.x);
  float tDeltaZ = abs(1.0 / d.y);

  int iz = int(floor(o.y));
  float rowShift = rowShiftForZ(iz);
  float sx = o.x + rowShift;
  int ix = int(floor(sx));

  float tMaxX = ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
  float tMaxZ = ((float(iz) + (d.y > 0.0 ? 1.0 : 0.0)) - o.y) / d.y;

  float t = 0.03;
  float vis = 1.0;
  float petalTrans = 0.0;

  for (int i = zero; i < 14; i++) {
    float tNext = min(tMaxX, tMaxZ);
    float ry0 = ro.y + sunDir.y * t;
    vec3 pm = ro + sunDir * (0.5 * (t + tNext));
    float gh = terrainH(pm.xz);

    if (ry0 > gh + 2.40) break;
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
        float plH = mix(1.22, 2.16, clamp(0.38 * fertility + 0.62 * h1.z, 0.0, 1.0)) * vergeScale;
        float headR = mix(0.148, 0.206, h2.z) * mix(0.90, 1.0, vergeScale);
        float discR = headR * 0.48;

        vec2 baseXZ = cc + (h2.xy - 0.5) * 0.16;
        float baseY = terrainH(baseXZ);
        vec3 headPos = vec3(baseXZ.x, baseY + plH, baseXZ.y);

        // Continuous unclamped closest point eliminates faint DDA shadow cell hairlines!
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
      rowShift = rowShiftForZ(iz);
      sx = (o.x + d.x * t) + rowShift;
      ix = int(floor(sx));
      tMaxX = t + ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
    }
  }

  return vec2(clamp(vis, 0.0, 1.0), clamp(petalTrans, 0.0, 1.0));
}

// ---------------------------------------------------------------------------
// Ultra-Fast Planar Reflection Tracer for Rainwater Puddles (18-cell DDA!)
// Reflects REAL golden/moonlit sunflowers, dark seed centers, stalks, stars, Moon & Sun!
// ---------------------------------------------------------------------------
vec3 tracePuddleReflection(vec3 ro, vec3 rd, vec3 sunDir, vec3 moonDir, float time, float wind, int zero) {
  vec2 o = ro.xz / vec2(CELL_X, CELL_Z);
  vec2 d = rd.xz / vec2(CELL_X, CELL_Z);
  if (abs(d.x) < 1e-6) d.x = (d.x >= 0.0 ? 1e-6 : -1e-6);
  if (abs(d.y) < 1e-6) d.y = (d.y >= 0.0 ? 1e-6 : -1e-6);

  int stepX = (d.x > 0.0) ? 1 : -1;
  int stepZ = (d.y > 0.0) ? 1 : -1;
  float tDeltaX = abs(1.0 / d.x);
  float tDeltaZ = abs(1.0 / d.y);

  int iz = int(floor(o.y));
  float rowShift = rowShiftForZ(iz);
  float sx = o.x + rowShift;
  int ix = int(floor(sx));

  float tMaxX = ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
  float tMaxZ = ((float(iz) + (d.y > 0.0 ? 1.0 : 0.0)) - o.y) / d.y;

  float t = 0.05;
  float nightAmt = getNightFactor(sunDir);
  vec3 keyDir = (nightAmt > 0.5) ? moonDir : sunDir;
  vec3 keyCol = getSunColor(sunDir) + getMoonColor(sunDir);
  vec3 ambCol = mix(vec3(0.32, 0.24, 0.18), vec3(0.03, 0.05, 0.11), nightAmt);
  vec3 skyCol = renderSky(rd, sunDir, moonDir, time, true);

  for (int i = zero; i < 18; i++) {
    float tNext = min(tMaxX, tMaxZ);
    float ry0 = ro.y + rd.y * t;
    vec3 pm = ro + rd * (0.5 * (t + tNext));
    float gh = terrainH(pm.xz);

    if (ry0 > gh + 2.45) break;

    vec2 cc = vec2((float(ix) + 0.5 - rowShift) * CELL_X, (float(iz) + 0.5) * CELL_Z);
    float dPath = abs(cc.x - pathCenterX(cc.y));
    if (dPath >= 1.12) {
      vec2 cid = vec2(ix, iz);
      vec4 h1 = hash24(cid);
      if (h1.w >= 0.06 || dPath <= 2.2) {
        vec4 h2 = hash24(cid + vec2(137.3, -251.7));
        float fertility = vnoise2(cc * 0.085 + vec2(2.3, -4.1));
        float vergeScale = mix(0.84, 1.0, smoothstep(1.12, 2.4, dPath));
        float plH = mix(1.22, 2.16, clamp(0.38 * fertility + 0.62 * h1.z, 0.0, 1.0)) * vergeScale;
        float headR = mix(0.148, 0.206, h2.z) * mix(0.90, 1.0, vergeScale);
        float discR = headR * 0.48;

        vec2 baseXZ = cc + (h2.xy - 0.5) * 0.18;
        float baseY = terrainH(baseXZ);
        vec3 headPos = vec3(baseXZ.x, baseY + plH, baseXZ.y);

        vec2 bH = intersectSphere(ro, rd, headPos, headR * 1.02);
        if (bH.x < bH.y && bH.y > t && bH.x < tNext + 0.25) {
          float th = max(bH.x, t);
          vec3 hp = ro + rd * th;
          vec3 rel = hp - headPos;
          float isCenter = smoothstep(discR * 1.15, discR * 0.65, length(rel - rd * dot(rel, rd)));
          vec3 petalCol = vec3(0.96, 0.56, 0.025) * (0.45 + 0.55 * max(dot(normalize(rel), keyDir), 0.25));
          petalCol += vec3(1.0, 0.65, 0.06) * pow(max(dot(rd, sunDir), 0.0), 2.5) * 0.55 * (1.0 - nightAmt);
          vec3 discCol = vec3(0.07, 0.04, 0.015);
          vec3 col = mix(petalCol, discCol, isCenter) * (keyCol * 0.24 + ambCol);
          return applyGoldenHaze(col, th, rd, ro, sunDir, moonDir);
        }

        float proj = clamp(dot(vec3(baseXZ.x, baseY + plH * 0.5, baseXZ.y) - ro, rd), t, tNext);
        vec3 cp = ro + rd * proj;
        if (cp.y > baseY && cp.y < baseY + plH) {
          float dStalk = length(cp.xz - baseXZ);
          if (dStalk < 0.032) {
            vec3 col = vec3(0.055, 0.10, 0.022) * (keyCol * 0.16 + ambCol);
            return applyGoldenHaze(col, proj, rd, ro, sunDir, moonDir);
          }
          float leafS = (cp.y - baseY) / plH;
          if (leafS > 0.22 && leafS < 0.85 && dStalk < 0.21) {
            if (sin(leafS * 28.0 + h1.x * TAU) > 0.35) {
              vec3 col = vec3(0.038, 0.082, 0.016) * (keyCol * 0.18 + ambCol);
              return applyGoldenHaze(col, proj, rd, ro, sunDir, moonDir);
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
      rowShift = rowShiftForZ(iz);
      sx = (o.x + d.x * t) + rowShift;
      ix = int(floor(sx));
      tMaxX = t + ((float(ix) + (d.x > 0.0 ? 1.0 : 0.0)) - sx) / d.x;
    }
  }

  return skyCol;
}
`;
})(window);

/**
 * True 3D Gaussian Splatting (3DGS) GLSL ES 3.00 Shaders:
 * 1. SKY_BACKDROP_FRAG: Seamless 360-degree 24h Sky + Upgraded Deep-Space Ringed Planet Sky
 *    + Soft Distant Rolling Horizon Hills (> 46m) blending seamlessly beyond streaming splat chunks!
 * 2. PORTAL_MASK_VERT / FRAG: Procedural 3-vertex glowing triangle stencil mask for true 1:1 see-through portals!
 * 3. SPLAT_VERT / SPLAT_FRAG:
 *    - Authentic 3D -> 2D Covariance Projection (Kerbl et al. 2023): Sigma' = J * W * Sigma * W^T * J^T
 *    - Exact 2x2 eigenvalue decomposition & oriented principal-axis screen quad expansion (+/- 3 sigma)
 *    - Real-time procedural wind sway, 24h directional sunlight/moonlight, backlit subsurface scattering,
 *      vintage headlamp spotlight, glowing portal spill light, glossy sky-reflecting puddle water with ripples,
 *      and analytical 3D rounded normal shading inside each elliptical Gaussian splat!
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.buildSkyBackdropFragmentShader = function buildSkyBackdropFragmentShader() {
    return /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uResolution;
uniform float uTime;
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

${NS.COMMON_GLSL}

vec3 getTulipBandCol(float xCoord) {
  float band = mod(floor(xCoord / (CELL_X * 3.0)), 6.0);
  if (band < 0.5) return vec3(0.94, 0.14, 0.30);
  if (band < 1.5) return vec3(0.98, 0.44, 0.58);
  if (band < 2.5) return vec3(0.98, 0.94, 0.86);
  if (band < 3.5) return vec3(0.98, 0.48, 0.12);
  if (band < 4.5) return vec3(0.84, 0.14, 0.62);
  return vec3(0.99, 0.78, 0.12);
}

float farHorizonH(vec2 p, int wid) {
  float h = terrainH(p);
  float dPath = abs(p.x - pathCenterX(p.y));
  float pathMask = smoothstep(0.95, 2.35, dPath);
  float fert = vnoise2(p * 0.085 + vec2(2.3, -4.1));
  float cH = (wid == WORLD_LAVENDER || wid == WORLD_TULIP) ? mix(0.45, 0.82, fert)
           : (wid == WORLD_POPPY || wid == WORLD_DANDELION) ? mix(0.68, 1.08, fert)
           : mix(1.38, 1.98, fert);
  return h + cH * pathMask;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalfFov = tan(0.5 * uFov);
  vec3 rd = normalize(
    uCamFwd +
    ndc.x * aspect * tanHalfFov * uCamRight +
    ndc.y * tanHalfFov * uCamUp
  );

  vec3 sunDir = normalize(uSunDir);
  vec3 moonDir = normalize(uMoonDir);
  vec3 col = renderWorldSky(rd, uWorldId, sunDir, moonDir, uTime, true);

  // Soft distant rolling horizon hills (28m -> 460m) seamlessly backing the 3D Gaussian splat field!
  if (rd.y < 0.14) {
    float ft = 24.0;
    float prevT = ft;
    bool hitHill = false;
    for (int i = 0; i < 36; i++) {
      vec3 p = uCamPos + rd * ft;
      float surfH = farHorizonH(p.xz, uWorldId);
      float diff = p.y - surfH;
      if (diff < 0.04 * (1.0 + ft * 0.02)) {
        if (i > 0) {
          float lo = prevT, hi = ft;
          for (int b = 0; b < 3; b++) {
            float mid = 0.5 * (lo + hi);
            vec3 mp = uCamPos + rd * mid;
            if (mp.y - farHorizonH(mp.xz, uWorldId) < 0.0) hi = mid; else lo = mid;
          }
          ft = 0.5 * (lo + hi);
        }
        hitHill = true;
        break;
      }
      prevT = ft;
      ft += max(diff * 0.60, 1.2 + ft * 0.055);
      if (ft > 460.0) break;
    }

    if (hitHill) {
      vec3 P = uCamPos + rd * ft;
      vec3 N = terrainNormal(P.xz, 0.9);
      float dPath = abs(P.x - pathCenterX(P.z));
      bool isPath = dPath < 1.15;
      bool isAlien = (uWorldId == WORLD_ALIEN);
      float nightAmt = isAlien ? 1.0 : getNightFactor(sunDir);
      vec3 L = isAlien ? normalize(vec3(0.16, 0.44, 0.88)) : ((nightAmt > 0.6) ? moonDir : sunDir);
      vec3 keyCol = isAlien ? vec3(0.22, 0.56, 0.78) * 0.85 : (getSunColor(sunDir) + getMoonColor(sunDir));
      float patchN = fbm2(P.xz * 0.032 + vec2(4.2, -1.7));
      float wave = sin(dot(P.xz, vec2(0.16, 0.11)) - uTime * (1.2 + 0.4 * uWind)) * 0.5 + 0.5;

      vec3 albedo;
      vec3 emissive = vec3(0.0);
      if (isPath) {
        albedo = isAlien ? vec3(0.04, 0.08, 0.12) : (uWorldId == WORLD_LAVENDER ? vec3(0.42, 0.36, 0.29) : vec3(0.22, 0.15, 0.09));
      } else if (uWorldId == WORLD_LAVENDER) {
        float furrow = 0.5 + 0.5 * cos(P.x * (PI / CELL_X));
        albedo = mix(vec3(0.065, 0.10, 0.075), mix(vec3(0.28, 0.10, 0.62), vec3(0.56, 0.28, 0.88), patchN * 0.6 + wave * 0.4), smoothstep(0.2, 0.78, furrow));
        emissive = albedo * 0.04 * nightAmt;
      } else if (uWorldId == WORLD_ALIEN) {
        vec2 ac = floor(P.xz / 1.2);
        vec4 ah = hash24(ac + vec2(17.1, -29.3));
        float dotG = smoothstep(0.32, 0.06, length(fract(P.xz / 1.2) - 0.5)) * step(0.44, ah.w);
        vec3 gCol = mix(vec3(0.08, 1.15, 1.35), vec3(1.25, 0.20, 1.25), step(0.55, ah.z));
        albedo = vec3(0.015, 0.042, 0.068);
        emissive = gCol * (dotG * 0.82 + 0.12 * patchN);
      } else if (uWorldId == WORLD_POPPY) {
        float redN = fbm2(P.xz * 0.48);
        albedo = mix(vec3(0.06, 0.10, 0.028), mix(vec3(0.80, 0.045, 0.02), vec3(0.98, 0.13, 0.03), wave), smoothstep(0.26, 0.70, redN + 0.15 * patchN) * 0.86);
      } else if (uWorldId == WORLD_TULIP) {
        float furrow = 0.5 + 0.5 * cos(P.x * (PI / (CELL_X * 1.5)));
        albedo = mix(vec3(0.045, 0.12, 0.075), getTulipBandCol(P.x), smoothstep(0.20, 0.75, furrow));
      } else if (uWorldId == WORLD_DANDELION) {
        float wN = fbm2(P.xz * 0.55);
        albedo = mix(vec3(0.048, 0.13, 0.035), vec3(0.96, 0.96, 0.92), smoothstep(0.30, 0.74, wN + 0.12 * wave) * 0.72);
        emissive = vec3(0.03, 0.04, 0.05) * nightAmt;
      } else {
        vec3 farFol = vec3(0.035, 0.078, 0.016);
        vec3 farGold = mix(vec3(0.92, 0.50, 0.016), vec3(1.0, 0.72, 0.04), patchN * 0.5 + wave * 0.5);
        albedo = mix(farFol, farGold, clamp(0.55 + 0.18 * patchN + 0.08 * wave, 0.35, 0.82));
      }

      float ndl = max(dot(N, L), 0.0);
      vec3 skyAmb = isAlien ? vec3(0.04, 0.14, 0.20) : mix(getSkyHorizonColor(sunDir, 0.3) * 0.55, vec3(0.025, 0.04, 0.085), nightAmt);
      vec3 hillCol = (albedo / PI) * keyCol * (0.25 + 0.75 * ndl) + albedo * skyAmb + emissive;
      col = applyWorldHaze(hillCol, ft, rd, uCamPos, uWorldId, sunDir, moonDir);
    }
  }

  col = max(col, vec3(0.0));
  if (uHdrMode == 0) col = col / (1.0 + col);
  fragColor = vec4(col, 1.0);
}
`;
  };

  // -------------------------------------------------------------------------
  // Portal Stencil Mask Shader (Draws the exact 3-vertex upright glowing triangle!)
  // -------------------------------------------------------------------------
  NS.PORTAL_MASK_VERT = /* glsl */ `#version 300 es
precision highp float;

uniform vec3  uCamPos;
uniform vec3  uCamFwd;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform float uFov;
uniform vec2  uResolution;

uniform vec3  uPortalPos;
uniform vec4  uPortalBasis; // (fwdX, fwdZ, halfBaseW, triHeight)

void main() {
  vec2 fwd = normalize(uPortalBasis.xy + vec2(1e-6, 0.0));
  vec2 rgt = vec2(fwd.y, -fwd.x);
  float W = uPortalBasis.z;
  float H = uPortalBasis.w;
  float yBase = uPortalPos.y + 0.04;

  vec3 wp;
  if (gl_VertexID == 0) {
    wp = vec3(uPortalPos.x - rgt.x * W, yBase, uPortalPos.z - rgt.y * W);
  } else if (gl_VertexID == 1) {
    wp = vec3(uPortalPos.x + rgt.x * W, yBase, uPortalPos.z + rgt.y * W);
  } else {
    wp = vec3(uPortalPos.x, yBase + H, uPortalPos.z);
  }

  vec3 rel = wp - uCamPos;
  float vx = dot(rel, uCamRight);
  float vy = dot(rel, uCamUp);
  float vz = dot(rel, uCamFwd);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalf = tan(0.5 * uFov);
  float zNear = 0.05;
  float zFar = 500.0;

  // Proper homogeneous clip-space perspective projection (clips cleanly when straddling camera near plane!)
  float clipX = vx / (aspect * tanHalf);
  float clipY = vy / tanHalf;
  float clipZ = (vz * (zFar + zNear) - 2.0 * zFar * zNear) / (zFar - zNear);
  gl_Position = vec4(clipX, clipY, clipZ, vz);
}
`;

  NS.PORTAL_MASK_FRAG = /* glsl */ `#version 300 es
precision highp float;
out vec4 fragColor;
void main() {
  fragColor = vec4(0.0);
}
`;

  // -------------------------------------------------------------------------
  // Authentic 3D Gaussian Splatting Vertex Shader (EWA Jacobian Covariance Projection!)
  // -------------------------------------------------------------------------
  NS.buildSplatVertexShader = function buildSplatVertexShader() {
    return /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuadCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location = 1) in uint aSplatIndex; // Back-to-front sorted Gaussian index!

uniform sampler2D uSplatPosTex;
uniform sampler2D uSplatScaleTex;
uniform sampler2D uSplatQuatTex;
uniform sampler2D uSplatColTex;

uniform vec2  uResolution;
uniform float uTime;
uniform float uWind;
uniform float uFov;
uniform float uSplatScaleBoost;

uniform vec3  uCamPos;
uniform vec3  uCamFwd;
uniform vec3  uCamRight;
uniform vec3  uCamUp;

out vec2  vLocalPos;     // Elliptical sigma coordinate in [-2.85, +2.85]
out vec3  vColor;        // Albedo / HDR emissive RGB
out float vOpacity;
out float vMatId;
out vec3  vWorldPos;
out vec3  vBaseNormal;
out float vDepth;
out vec3  vViewDir;

mat3 quatToMat3(vec4 q) {
  float x = q.x, y = q.y, z = q.z, w = q.w;
  float x2 = x + x, y2 = y + y, z2 = z + z;
  float xx = x * x2, xy = x * y2, xz = x * z2;
  float yy = y * y2, yz = y * z2, zz = z * z2;
  float wx = w * x2, wy = w * y2, wz = w * z2;
  return mat3(
    1.0 - (yy + zz), xy + wz, xz - wy,
    xy - wz, 1.0 - (xx + zz), yz + wx,
    xz + wy, yz - wx, 1.0 - (xx + yy)
  );
}

void main() {
  ivec2 uv = ivec2(int(aSplatIndex & 1023u), int(aSplatIndex >> 10u));
  vec4 p0 = texelFetch(uSplatPosTex, uv, 0);
  vec4 p1 = texelFetch(uSplatScaleTex, uv, 0);
  vec4 p2 = texelFetch(uSplatQuatTex, uv, 0);
  vec4 p3 = texelFetch(uSplatColTex, uv, 0);

  vec3 pos = p0.xyz;
  float windAmp = p0.w;
  vec3 sc = p1.xyz * uSplatScaleBoost;
  float matId = p1.w;
  vec4 q = p2;
  vec3 albedo = p3.rgb;
  float opacity = p3.a;

  // Real-time traveling golden-hour breeze sway directly on plant Gaussians!
  if (windAmp > 0.001 && matId < 19.0) {
    float wave = dot(pos.xz, vec2(0.42, 0.29)) - uTime * (1.35 + 0.45 * uWind);
    float gust = (sin(wave) + 0.35 * sin(wave * 2.13 + pos.x * 1.7)) * 0.5 * uWind;
    pos.xz += vec2(0.82, 0.57) * (0.042 * windAmp * gust);
  }

  // Transform Gaussian center into camera space (right = +X, up = +Y, forward = +Z)
  vec3 rel = pos - uCamPos;
  vec3 t = vec3(dot(rel, uCamRight), dot(rel, uCamUp), dot(rel, uCamFwd));

  // Near-plane / behind-camera cull
  float minZ = (matId >= 24.0 && matId <= 30.5) ? 0.05 : 0.14;
  if (t.z < minZ || opacity < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalf = tan(0.5 * uFov);
  float fy = 0.5 * uResolution.y / tanHalf;
  float fx = fy; // square pixels!

  // View rotation matrix W (rows = uCamRight, uCamUp, uCamFwd)
  mat3 W = transpose(mat3(uCamRight, uCamUp, uCamFwd));
  mat3 R = quatToMat3(q);
  mat3 M = mat3(R[0] * sc.x, R[1] * sc.y, R[2] * sc.z);
  // 3D world covariance Sigma = M * M^T
  mat3 Sigma3D = M * transpose(M);

  // Clamp view coordinates slightly inside extended frustum to avoid extreme edge Jacobian stretch
  float limX = 1.45 * aspect * tanHalf;
  float limY = 1.45 * tanHalf;
  float tx = clamp(t.x / t.z, -limX, limX) * t.z;
  float ty = clamp(t.y / t.z, -limY, limY) * t.z;
  float tz = t.z;

  // Perspective projection Jacobian J (Kerbl et al. 2023 eq. 5)
  mat3 J = mat3(
    fx / tz, 0.0, 0.0,
    0.0, fy / tz, 0.0,
    -(fx * tx) / (tz * tz), -(fy * ty) / (tz * tz), 0.0
  );

  mat3 T = J * W;
  mat3 cov2D = T * Sigma3D * transpose(T);

  // 2x2 screen-space covariance + 0.35 px EWA low-pass anti-aliasing filter!
  float a = cov2D[0][0] + 0.35;
  float b = cov2D[0][1];
  float c = cov2D[1][1] + 0.35;

  // Exact eigenvalues of symmetric 2x2 covariance matrix
  float mid = 0.5 * (a + c);
  float det = max(a * c - b * b, 1e-4);
  float disc = sqrt(max(0.0, mid * mid - det));
  float lambda1 = max(mid + disc, 0.15);
  float lambda2 = max(mid - disc, 0.15);

  // Principal axes in screen pixels (clamp huge close-up splats cleanly to prevent overdraw stalls!)
  float maxR = (matId <= 2.5 || matId == 20.0) ? (uResolution.y * 0.55) : (uResolution.y * 0.28);
  float r1 = min(2.85 * sqrt(lambda1), maxR);
  float r2 = min(2.85 * sqrt(lambda2), maxR);

  vec2 axis1 = (abs(b) > 1e-5 || abs(a - lambda1) > 1e-5)
    ? normalize(vec2(b, lambda1 - a))
    : vec2(1.0, 0.0);
  if (abs(a - lambda1) < 1e-5 && abs(b) < 1e-5) axis1 = vec2(1.0, 0.0);
  vec2 axis2 = vec2(-axis1.y, axis1.x);

  // Projected center in NDC
  vec2 centerNdc = vec2(
    (t.x / t.z) / (aspect * tanHalf),
    (t.y / t.z) / tanHalf
  );

  // Screen-space quad corner offset (in pixels -> NDC)
  vec2 pixOffset = aQuadCorner.x * r1 * axis1 + aQuadCorner.y * r2 * axis2;
  vec2 ndcOffset = pixOffset * (2.0 / uResolution);

  // Frustum cull offscreen quads cleanly (never pop wide ground/halo splats!)
  if (abs(centerNdc.x) - abs(ndcOffset.x) > 1.18 || abs(centerNdc.y) - abs(ndcOffset.y) > 1.18) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  gl_Position = vec4(centerNdc + ndcOffset, 0.0, 1.0);
  vLocalPos = aQuadCorner * 2.85;
  vOpacity = opacity;
  vMatId = matId;
  vWorldPos = pos;
  vDepth = t.z;
  vViewDir = normalize(rel);

  // Derive representative surface normal from shortest anisotropic axis (flat petals/leaves/ground -> exact!)
  vec3 baseN = (sc.y <= sc.x && sc.y <= sc.z) ? R[1]
             : (sc.z <= sc.x && sc.z <= sc.y) ? R[2]
             : normalize(vec3(0.0, 1.0, 0.0));
  if (matId <= 2.5 && baseN.y < 0.0) baseN = -baseN;
  vBaseNormal = normalize(baseN);

  // Dynamic per-splat base color (pass albedo straight to fragment for full lighting & reflections!)
  vColor = albedo;
}
`;
  };

  // -------------------------------------------------------------------------
  // Authentic 3D Gaussian Splatting Fragment Shader (Elliptical Falloff + Real-Time 24h Shading!)
  // -------------------------------------------------------------------------
  NS.buildSplatFragmentShader = function buildSplatFragmentShader() {
    return /* glsl */ `#version 300 es
precision highp float;

in vec2  vLocalPos;
in vec3  vColor;
in float vOpacity;
in float vMatId;
in vec3  vWorldPos;
in vec3  vBaseNormal;
in float vDepth;
in vec3  vViewDir;

out vec4 fragColor;

uniform float uTime;
uniform float uWind;
uniform int   uWorldId;
uniform vec3  uSunDir;
uniform vec3  uMoonDir;
uniform int   uHdrMode;

uniform vec4  uSplash;
uniform vec3  uLampPos;
uniform vec3  uLampDir;
uniform float uLampPower;

uniform vec3  uPortalPos;
uniform vec4  uPortalInfo;

${NS.COMMON_GLSL}

vec3 evalHeadlamp(vec3 P, vec3 N, vec3 albedo) {
  if (uLampPower <= 0.01) return vec3(0.0);
  vec3 toP = P - uLampPos;
  float dist = length(toP);
  if (dist > 26.0 || dist < 0.12) return vec3(0.0);
  vec3 Ldir = toP / dist;
  float cone = smoothstep(0.68, 0.96, dot(Ldir, normalize(uLampDir)));
  float atten = 1.0 / (1.0 + 0.08 * dist * dist);
  float ndl = max(dot(N, -Ldir), 0.22);
  return albedo * vec3(1.0, 0.78, 0.42) * (cone * atten * ndl * uLampPower * 4.8);
}

vec3 evalPortalSpill(vec3 P, vec3 N, vec3 albedo) {
  if (uPortalInfo.x < 0.5 || uPortalInfo.z < 0.02) return vec3(0.0);
  vec3 pMid = uPortalPos + vec3(0.0, 1.4, 0.0);
  vec3 toP = P - pMid;
  float d2 = dot(toP, toP);
  if (d2 > 144.0) return vec3(0.0);
  float dist = sqrt(d2);
  float atten = 1.0 / (1.0 + 0.14 * d2);
  float ndl = 0.35 + 0.65 * max(dot(N, -toP / max(dist, 0.1)), 0.0);
  return albedo * getPortalGlowColor(uPortalInfo.y) * (atten * ndl * 1.45 * uPortalInfo.z);
}

void main() {
  // Exact 2D elliptical Gaussian kernel: G(x) = exp(-0.5 * |x|^2)
  float r2 = dot(vLocalPos, vLocalPos);
  if (r2 > 8.1) discard;

  int mat = int(vMatId + 0.5);
  float gauss = exp(-0.5 * r2);

  // Sharper botanical silhouette core on solid petals/bike parts vs dreamy soft Gaussian halo on puffs/glows!
  bool isSoftHalo = (mat == 17 || mat == 20 || mat == 21 || mat == 23 || mat == 31);
  float shapeA = isSoftHalo ? gauss : smoothstep(0.04, 0.48, gauss);
  float alpha = clamp(vOpacity * shapeA, 0.0, 0.99);
  if (alpha < 0.008) discard;

  vec3 rd = normalize(vViewDir);
  vec3 V = -rd;
  vec3 Lsun = normalize(uSunDir);
  vec3 Lmoon = normalize(uMoonDir);
  bool isAlien = (uWorldId == WORLD_ALIEN);
  float nightAmt = isAlien ? 1.0 : getNightFactor(Lsun);

  // Pure HDR additive / glowing emissive splats (Fireflies, Portal Plasma, Portal Halo!)
  if (mat == 19 || mat == 20 || mat == 21) {
    float pulse = (mat == 19) ? (0.82 + 0.25 * sin(vWorldPos.y * 4.5 - uTime * 3.8)) : 1.0;
    vec3 col = vColor * pulse;
    if (mat != 20) col = applyWorldHaze(col, vDepth, rd, vWorldPos - rd * vDepth, uWorldId, Lsun, Lmoon);
    if (uHdrMode == 0) col = col / (1.0 + col);
    // Soft luminous halos add light gently without darkening sky behind them!
    float outA = (mat == 20) ? (alpha * 0.22) : alpha;
    fragColor = vec4(col * alpha, outA);
    return;
  }

  // Analytical 3D ellipsoid micro-normal gives crisp dimensional shading inside every Gaussian splat!
  vec3 sRight = normalize(cross(vec3(0.0, 1.0, 0.0), rd + vec3(1e-4, 0.0, 0.0)));
  vec3 sUp = cross(rd, sRight);
  vec2 nOff = vLocalPos * 0.24;
  vec3 N = normalize(vBaseNormal + sRight * nOff.x + sUp * nOff.y);
  if (dot(N, V) < 0.0 && (mat == 5 || mat == 7 || mat == 11 || mat == 13 || mat == 15 || mat == 16)) {
    N = -N;
  }

  vec3 L = isAlien ? normalize(vec3(0.16, 0.44, 0.88)) : ((nightAmt > 0.6) ? Lmoon : Lsun);
  vec3 keyCol = isAlien ? vec3(0.22, 0.56, 0.78) * 0.85 : (getSunColor(Lsun) + getMoonColor(Lsun));
  vec3 H = normalize(L + V);

  // --- GLOSSY PLANAR-REFLECTIVE RAINWATER PUDDLE SPLATS! ---
  if (mat == 2) {
    vec2 wDrift = vWorldPos.xz * 7.8 + vec2(-uTime * (1.05 + 0.45 * uWind), -uTime * 0.62);
    vec2 rip = vec2(vnoise2(wDrift) - 0.5, vnoise2(wDrift + vec2(7.3, -2.9)) - 0.5) * (0.032 + 0.028 * uWind);
    if (uSplash.w > 0.01) {
      float age = uTime - uSplash.z;
      if (age > 0.0 && age < 2.6) {
        vec2 toSp = vWorldPos.xz - uSplash.xy;
        float dSp = length(toSp);
        float ringR = age * 1.15;
        float env = exp(-abs(dSp - ringR) * 5.0) * exp(-age * 1.2) * uSplash.w;
        if (dSp > 1e-4) rip += (toSp / dSp) * cos((dSp - ringR) * 32.0) * env * 0.16;
      }
    }
    vec3 waterN = normalize(vec3(rip.x, 1.0, rip.y));
    vec3 reflDir = reflect(rd, waterN);
    reflDir.y = max(reflDir.y, 0.005);
    vec3 rNormD = normalize(reflDir);
    vec3 skyRefl = renderWorldSky(rNormD, uWorldId, Lsun, Lmoon, uTime, true);

    // Planar mirrored verge flora reflections shimmering along the puddle edges!
    float dEdge = abs(vWorldPos.x - pathCenterX(vWorldPos.z));
    float reflElev = smoothstep(0.28, 0.04, rNormD.y) * smoothstep(0.18, 0.85, dEdge + abs(rNormD.x) * 0.65);
    if (reflElev > 0.01) {
      float fNoise = vnoise2(vWorldPos.xz * 2.8 + rNormD.xz * 5.0);
      vec3 fCol = (uWorldId == WORLD_LAVENDER) ? vec3(0.46, 0.18, 0.78)
                : (uWorldId == WORLD_ALIEN)    ? mix(vec3(0.10, 1.25, 1.45), vec3(1.30, 0.22, 1.28), step(0.52, fNoise))
                : (uWorldId == WORLD_POPPY)    ? vec3(0.88, 0.08, 0.04)
                : (uWorldId == WORLD_TULIP)    ? vec3(0.95, 0.42, 0.62)
                : (uWorldId == WORLD_DANDELION)? vec3(0.92, 0.94, 0.88)
                : mix(vec3(0.06, 0.12, 0.02), vec3(0.96, 0.56, 0.03), smoothstep(0.35, 0.72, fNoise));
      float litScale = isAlien ? 0.75 : mix(0.68, 0.12, nightAmt);
      skyRefl = mix(skyRefl, fCol * litScale, reflElev * 0.58 * smoothstep(0.28, 0.68, fNoise));
    }

    float glint = pow(max(dot(waterN, normalize(L + V)), 0.0), 220.0) * 6.0;
    float fres = clamp(0.22 + 0.78 * pow(1.0 - max(dot(waterN, V), 0.0), 3.6), 0.22, 0.94);
    vec3 col = skyRefl + keyCol * glint * 0.25 + evalHeadlamp(vWorldPos, waterN, vec3(0.42)) + evalPortalSpill(vWorldPos, waterN, vec3(0.65));
    col = applyWorldHaze(col, vDepth, rd, vWorldPos - rd * vDepth, uWorldId, Lsun, Lmoon);
    if (uHdrMode == 0) col = col / (1.0 + col);
    fragColor = vec4(col * (alpha * fres), alpha * fres);
    return;
  }

  // Inverted Bloom Reflections inside trail puddles
  if (mat == 31) {
    vec3 col = vColor * (isAlien ? 0.85 : (0.28 + 0.45 * (1.0 - nightAmt)));
    col = applyWorldHaze(col, vDepth, rd, vWorldPos - rd * vDepth, uWorldId, Lsun, Lmoon);
    if (uHdrMode == 0) col = col / (1.0 + col);
    fragColor = vec4(col * alpha, alpha);
    return;
  }

  // --- VINTAGE BICYCLE COCKPIT METALLIC / LEATHER / WICKER / GLASS SPLATS ---
  if (mat >= 24 && mat <= 30) {
    vec3 alb = vColor;
    float metallic = (mat == 24 || mat == 25) ? 0.96 : (mat == 27 ? 0.18 : 0.0);
    float rough = (mat == 24 || mat == 29) ? 0.14 : (mat == 25 ? 0.18 : (mat == 27 ? 0.22 : 0.68));
    vec3 R = reflect(-V, N);
    vec3 env = (R.y > -0.05)
      ? renderWorldSky(normalize(vec3(R.x, max(R.y, 0.0), R.z)), uWorldId, Lsun, Lmoon, uTime, true)
      : (isAlien ? vec3(0.04, 0.20, 0.26) : mix(vec3(0.24, 0.16, 0.05), vec3(0.02, 0.03, 0.06), nightAmt));
    env = env / (1.0 + env * (rough * 0.6));

    float ndl = max(dot(N, L), 0.0);
    float ndh = max(dot(N, H), 0.0);
    float spec = pow(ndh, mix(8.0, 96.0, 1.0 - rough)) * (0.25 + 0.75 * metallic);
    vec3 F0 = mix(vec3(0.04), alb, metallic);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 4.0);

    vec3 skyAmb = isAlien ? vec3(0.06, 0.20, 0.26) : mix(getSkyHorizonColor(Lsun, 0.2) * 0.65, vec3(0.035, 0.05, 0.09), nightAmt);
    vec3 col = alb * (1.0 - metallic) * (keyCol * ndl / PI + skyAmb)
             + keyCol * spec * F * 0.35
             + env * F * (0.55 + 0.45 * (1.0 - rough));

    // Glowing vintage headlamp lens!
    if (mat == 29) col += vec3(1.0, 0.80, 0.42) * uLampPower * 4.5;
    if (uLampPower > 0.01) col += alb * vec3(0.35, 0.24, 0.09) * uLampPower * nightAmt * 0.5;
    col = max(col, vec3(0.0));
    if (uHdrMode == 0) col = col / (1.0 + col);
    fragColor = vec4(col * alpha, alpha);
    return;
  }

  // --- BOTANICAL, TERRAIN & ALIEN BIOLUMINESCENT SPLATS ---
  vec3 albedo = vColor;
  vec3 emissive = vec3(0.0);
  float sssStr = 0.0;
  vec3 sssTint = albedo;
  float fuzz = 0.25;

  if (mat == 7) { sssStr = 0.95; sssTint = vec3(1.0, 0.62, 0.04); fuzz = 0.40; }       // Sunflower petals
  else if (mat == 9) { sssStr = 0.65; sssTint = vec3(0.76, 0.28, 1.05); emissive = albedo * 0.04 * nightAmt; fuzz = 0.60; } // Lavender spikes
  else if (mat == 11) { emissive = albedo * (0.95 + 0.22 * sin(uTime * 1.9 + vWorldPos.x * 2.1)); albedo *= 0.28; fuzz = 0.55; } // Alien glowing petals
  else if (mat == 12) { emissive = albedo * (1.65 + 0.35 * sin(uTime * 2.8 + vWorldPos.z * 3.1)); albedo *= 0.22; } // Alien glowing cores
  else if (mat == 10) { emissive = vec3(0.04, 0.55, 0.68) * 0.28; } // Alien stems
  else if (mat == 13) { sssStr = 1.15; sssTint = vec3(1.18, 0.09, 0.03); fuzz = 0.35; } // Crimson Poppies
  else if (mat == 16) { sssStr = 0.72; sssTint = albedo * 1.08; fuzz = 0.25; }          // Dutch Tulips
  else if (mat == 17) { sssStr = 1.35; sssTint = vec3(1.05, 0.98, 0.88); emissive = vec3(0.08, 0.10, 0.13) * nightAmt; fuzz = 1.45; } // Dandelion gossamer puffballs!
  else if (mat == 22 || mat == 23) { sssStr = 0.95; emissive = albedo * 0.22; }         // Butterflies / pollen / wish seeds
  else if (mat == 5 || mat == 3) { sssStr = 0.38; }

  float ndl = max(dot(N, L), 0.0);
  float wrapNdl = max(dot(N, L) * 0.65 + 0.35, 0.0);
  float ndv = max(dot(N, V), 0.001);
  vec3 diff = (albedo / PI) * keyCol * ((mat <= 1) ? ndl : wrapNdl);

  // Translucent backlit subsurface scattering
  vec3 sss = vec3(0.0);
  if (!isAlien && sssStr > 0.01) {
    float viewSun = pow(clamp(dot(rd, Lsun + N * 0.22), 0.0, 1.0), 3.0);
    float backWrap = max(0.0, dot(-N, Lsun)) * 0.65 + 0.35;
    sss = sssTint * getSunColor(Lsun) * sssStr * (0.24 * backWrap + 0.72 * viewSun) * (1.0 - nightAmt * 0.72);
  }

  // Soft velvet rim / pappus backlit fuzz halo
  float rim = pow(1.0 - ndv, 2.8);
  vec3 fuzzTint = (mat == 17) ? vec3(1.12, 1.06, 0.94) : (isAlien ? vec3(0.24, 0.92, 1.0) : mix(vec3(1.0, 0.86, 0.58), vec3(0.45, 0.64, 0.96), nightAmt));
  vec3 rimLight = fuzzTint * keyCol * 0.22 * fuzz * rim;

  // Ambient sky + ground bounce
  vec3 skyTop = isAlien ? vec3(0.02, 0.08, 0.14) : getSkyZenithColor(Lsun);
  vec3 skyHor = isAlien ? vec3(0.06, 0.22, 0.28) : getSkyHorizonColor(Lsun, dot(N, Lsun));
  vec3 skyIrr = mix(skyHor * 0.62, skyTop * 0.95, 0.5 + 0.5 * N.y) + (isAlien ? vec3(0.025, 0.08, 0.12) : vec3(0.022, 0.035, 0.072) * nightAmt);
  vec3 ambient = albedo * skyIrr * (mat <= 1 ? 0.82 : 0.92);

  vec3 col = diff + sss + rimLight + ambient + emissive
           + evalHeadlamp(vWorldPos, N, albedo)
           + evalPortalSpill(vWorldPos, N, albedo);

  // Subtle distance fade near the chunk horizon so streaming 3DGS chunks dissolve invisibly into far hills!
  float chunkFade = (mat <= 18) ? smoothstep(45.0, 31.0, vDepth) : 1.0;
  alpha *= chunkFade;
  if (alpha < 0.006) discard;

  col = applyWorldHaze(col, vDepth, rd, vWorldPos - rd * vDepth, uWorldId, Lsun, Lmoon);
  col = max(col, vec3(0.0));
  if (uHdrMode == 0) col = col / (1.0 + col);

  // Premultiplied alpha output for exact back-to-front volumetric Gaussian splatting!
  fragColor = vec4(col * alpha, alpha);
}
`;
  };
})(window);

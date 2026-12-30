/**
 * Full-Screen Post-Processing Shaders (Zero 3D Models — Single Procedural Fullscreen Triangle):
 * 1. FULLSCREEN_VERT
 * 2. TAA_FRAG: Exact depth-reprojected TAA with TRUE INFINITE-SKY DIRECTION REPROJECTION
 *    (guarantees seamless 360-degree sky wrapping on iPhone portrait & RGBA8/RGBA16F!)
 * 3. BLOOM_PREFILTER / BLOOM_DOWN / BLOOM_UP: 4-level Jimenez HDR Golden & Bioluminescent Bloom
 * 4. COMPOSITE_FRAG: Optical sun halation (daylight only!), ACES Filmic Tonemapping, micro grain & sRGB
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  NS.POST_SHADERS = {
    FULLSCREEN_VERT: /* glsl */ `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`,

    TAA_FRAG: /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uHistoryTex;
uniform vec2  uResolution;
uniform float uFov;

uniform vec3 uCamPos;
uniform vec3 uCamFwd;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

uniform vec3 uPrevCamPos;
uniform vec3 uPrevCamFwd;
uniform vec3 uPrevCamRight;
uniform vec3 uPrevCamUp;

uniform int uResetHistory;
uniform int uEnableTAA;
uniform int uHdrMode;

vec3 rgbToYCoCg(vec3 c) {
  return vec3(
     0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
     0.5  * c.r             - 0.5  * c.b,
    -0.25 * c.r + 0.5 * c.g - 0.25 * c.b
  );
}

vec3 yCoCgToRgb(vec3 ycc) {
  float tmp = ycc.x - ycc.z;
  return vec3(tmp + ycc.y, ycc.x + ycc.z, tmp - ycc.y);
}

vec3 compressHDR(vec3 c) {
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c / (1.0 + lum);
}

vec3 decompressHDR(vec3 c) {
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c / max(1.0 - lum, 0.002);
}

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  ivec2 maxPix = ivec2(uResolution) - ivec2(1);
  vec4 currSample = texelFetch(uSceneTex, clamp(pix, ivec2(0), maxPix), 0);

  if (uEnableTAA == 0 || uResetHistory == 1) {
    fragColor = currSample;
    return;
  }

  vec2 uv0 = gl_FragCoord.xy / uResolution;
  vec2 ndc = uv0 * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tanHalfFov = tan(0.5 * uFov);

  vec3 rdUnjit = normalize(
    uCamFwd +
    ndc.x * aspect * tanHalfFov * uCamRight +
    ndc.y * tanHalfFov * uCamUp
  );

  float rawDepth = currSample.a;
  bool isBike = (uHdrMode == 1) ? (rawDepth < 0.0) : (rawDepth <= 0.002);
  bool isSky  = (uHdrMode == 1) ? (rawDepth > 4000.0) : (rawDepth >= 0.992);
  float depth = (uHdrMode == 1) ? rawDepth : (rawDepth * 500.0);

  vec2 prevUv;
  float minAlpha = 0.11;

  if (isBike) {
    prevUv = uv0;
    minAlpha = 0.30;
  } else {
    // True infinite-direction reprojection for sky -> 100% seamless spherical wrap on mobile & desktop!
    vec3 relPrev = isSky ? rdUnjit : ((uCamPos + rdUnjit * depth) - uPrevCamPos);

    float px = dot(relPrev, uPrevCamRight);
    float py = dot(relPrev, uPrevCamUp);
    float pz = dot(relPrev, uPrevCamFwd);

    if (pz <= 0.001) {
      fragColor = currSample;
      return;
    }

    vec2 prevNdc = vec2(px / (pz * aspect * tanHalfFov), py / (pz * tanHalfFov));
    prevUv = prevNdc * 0.5 + 0.5;

    if (prevUv.x < 0.0 || prevUv.x > 1.0 || prevUv.y < 0.0 || prevUv.y > 1.0) {
      fragColor = currSample;
      return;
    }
  }

  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec3 s = texelFetch(uSceneTex, clamp(pix + ivec2(dx, dy), ivec2(0), maxPix), 0).rgb;
      vec3 ycc = rgbToYCoCg(compressHDR(max(s, vec3(0.0))));
      m1 += ycc;
      m2 += ycc * ycc;
    }
  }
  vec3 mean = m1 / 9.0;
  vec3 sigma = sqrt(max(m2 / 9.0 - mean * mean, vec3(0.0)));
  float gamma = 1.15;
  vec3 boxMin = mean - gamma * sigma;
  vec3 boxMax = mean + gamma * sigma;

  vec3 currC = compressHDR(max(currSample.rgb, vec3(0.0)));
  vec3 histRaw = texture(uHistoryTex, prevUv).rgb;
  vec3 histYcc = clamp(rgbToYCoCg(compressHDR(max(histRaw, vec3(0.0)))), boxMin, boxMax);
  vec3 histC = max(yCoCgToRgb(histYcc), vec3(0.0));

  float uvSpeed = length((prevUv - uv0) * uResolution);
  float alpha = mix(minAlpha, 0.36, clamp(uvSpeed * 0.08, 0.0, 1.0));

  vec3 resolved = decompressHDR(mix(histC, currC, alpha));
  if (any(isnan(resolved)) || any(isinf(resolved))) {
    resolved = currSample.rgb;
  }

  fragColor = vec4(max(resolved, vec3(0.0)), rawDepth);
}
`,

    BLOOM_PREFILTER_FRAG: /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSourceTex;
uniform vec2 uTexelSize;

vec3 softThreshold(vec3 c) {
  float lum = max(c.r, max(c.g, c.b));
  float threshold = 0.88;
  float knee = 0.52;
  float soft = clamp(lum - threshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 1e-5);
  float contrib = max(soft, lum - threshold) / max(lum, 1e-4);
  vec3 bright = c * contrib;
  return bright / (1.0 + 0.08 * max(bright.r, max(bright.g, bright.b)));
}

void main() {
  vec2 d = uTexelSize;
  vec3 c0 = texture(uSourceTex, vUv + vec2(-d.x, -d.y)).rgb;
  vec3 c1 = texture(uSourceTex, vUv + vec2( d.x, -d.y)).rgb;
  vec3 c2 = texture(uSourceTex, vUv + vec2(-d.x,  d.y)).rgb;
  vec3 c3 = texture(uSourceTex, vUv + vec2( d.x,  d.y)).rgb;
  vec3 avg = 0.25 * (softThreshold(c0) + softThreshold(c1) + softThreshold(c2) + softThreshold(c3));
  fragColor = vec4(max(avg, vec3(0.0)), 1.0);
}
`,

    BLOOM_DOWN_FRAG: /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSourceTex;
uniform vec2 uTexelSize;

void main() {
  vec2 d = uTexelSize;
  vec3 a  = texture(uSourceTex, vUv + vec2(-2.0,  2.0) * d).rgb;
  vec3 b  = texture(uSourceTex, vUv + vec2( 0.0,  2.0) * d).rgb;
  vec3 c  = texture(uSourceTex, vUv + vec2( 2.0,  2.0) * d).rgb;
  vec3 d0 = texture(uSourceTex, vUv + vec2(-2.0,  0.0) * d).rgb;
  vec3 e  = texture(uSourceTex, vUv).rgb;
  vec3 f  = texture(uSourceTex, vUv + vec2( 2.0,  0.0) * d).rgb;
  vec3 g  = texture(uSourceTex, vUv + vec2(-2.0, -2.0) * d).rgb;
  vec3 h  = texture(uSourceTex, vUv + vec2( 0.0, -2.0) * d).rgb;
  vec3 i  = texture(uSourceTex, vUv + vec2( 2.0, -2.0) * d).rgb;

  vec3 j  = texture(uSourceTex, vUv + vec2(-1.0,  1.0) * d).rgb;
  vec3 k  = texture(uSourceTex, vUv + vec2( 1.0,  1.0) * d).rgb;
  vec3 l  = texture(uSourceTex, vUv + vec2(-1.0, -1.0) * d).rgb;
  vec3 m  = texture(uSourceTex, vUv + vec2( 1.0, -1.0) * d).rgb;

  vec3 sum = e * 0.125;
  sum += (a + c + g + i) * 0.03125;
  sum += (b + d0 + f + h) * 0.0625;
  sum += (j + k + l + m) * 0.125;

  fragColor = vec4(max(sum, vec3(0.0)), 1.0);
}
`,

    BLOOM_UP_FRAG: /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSourceTex;
uniform vec2 uTexelSize;
uniform float uBlend;

void main() {
  vec2 d = uTexelSize * 1.15;
  vec3 sum = texture(uSourceTex, vUv).rgb * 4.0;
  sum += (
    texture(uSourceTex, vUv + vec2(-d.x,  0.0)).rgb +
    texture(uSourceTex, vUv + vec2( d.x,  0.0)).rgb +
    texture(uSourceTex, vUv + vec2( 0.0, -d.y)).rgb +
    texture(uSourceTex, vUv + vec2( 0.0,  d.y)).rgb
  ) * 2.0;
  sum += (
    texture(uSourceTex, vUv + vec2(-d.x, -d.y)).rgb +
    texture(uSourceTex, vUv + vec2( d.x, -d.y)).rgb +
    texture(uSourceTex, vUv + vec2(-d.x,  d.y)).rgb +
    texture(uSourceTex, vUv + vec2( d.x,  d.y)).rgb
  );
  fragColor = vec4((sum / 16.0) * uBlend, 1.0);
}
`,

    COMPOSITE_FRAG: /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uColorTex;
uniform sampler2D uBloomTex;
uniform vec2  uResolution;
uniform float uTime;

uniform vec3  uCamFwd;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform float uFov;
uniform vec3  uSunDir;

uniform float uExposure;
uniform int   uEnableBloom;
uniform int   uHdrMode;
uniform int   uWorldId;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec3 col = texture(uColorTex, vUv).rgb;

  if (uHdrMode == 0) {
    col = col / max(1.0 - col, 0.01);
  }

  if (uEnableBloom == 1) {
    vec3 bloom = texture(uBloomTex, vUv).rgb;
    vec3 bloomTint = (uWorldId == 2) ? vec3(0.92, 1.04, 1.12) : vec3(1.05, 0.96, 0.84);
    col += bloom * bloomTint * ((uWorldId == 2) ? 0.42 : 0.32);
  }

  // Optical golden solar veil ONLY when Sun is actually above the horizon in Earth worlds!
  vec3 sunDir = normalize(uSunDir);
  float sunAbove = smoothstep(-0.02, 0.08, sunDir.y);
  float sunFront = dot(sunDir, uCamFwd);
  if (uWorldId != 2 && sunAbove > 0.01 && sunFront > 0.15) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    float tanHalfFov = tan(0.5 * uFov);
    vec2 sunNdc = vec2(
      dot(sunDir, uCamRight) / (sunFront * aspect * tanHalfFov),
      dot(sunDir, uCamUp)    / (sunFront * tanHalfFov)
    );
    vec2 sunUv = sunNdc * 0.5 + 0.5;
    vec2 delta = (vUv - sunUv) * vec2(aspect, 1.0);
    float dSun = length(delta);

    float veil = exp(-dSun * 2.6) * 0.14 * smoothstep(0.15, 0.75, sunFront);
    float streak = exp(-abs(delta.y) * 28.0) * exp(-abs(delta.x) * 2.4) * 0.05 * smoothstep(0.45, 0.92, sunFront);
    col += vec3(1.0, 0.68, 0.30) * (veil + streak) * sunAbove;
  }

  col *= uExposure;
  col = acesFilm(col);
  col = pow(col, vec3(0.99, 1.00, 1.022));

  vec2 q = vUv - 0.5;
  float vig = 1.0 - dot(q, q) * 0.30;
  col *= clamp(vig, 0.72, 1.0);

  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5) * 0.011;
  col = clamp(col + grain, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}
`,
  };
})(window);

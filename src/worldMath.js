/**
 * Exact JavaScript mirror of the GLSL terrain heightfield, winding country trail,
 * irregular rainwater puddle basins, and staggered sunflower grid!
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  const CELL_X = 0.80;
  const CELL_Z = 0.74;

  function fract(x) {
    return x - Math.floor(x);
  }

  function hash11(p) {
    let x = fract(p * 0.1031);
    x *= x + 33.33;
    x *= x + x;
    return fract(x);
  }

  function hash21(px, pz) {
    let x = fract(px * 0.1031);
    let y = fract(pz * 0.1031);
    let z = x;
    const dot = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
    x += dot;
    y += dot;
    z += dot;
    return fract((x + y) * z);
  }

  function rowShiftForZ(iz) {
    return hash11(iz * 1.73 + 3.1);
  }

  function valueNoise2D(px, pz) {
    const ix = Math.floor(px);
    const iz = Math.floor(pz);
    const fx = px - ix;
    const fz = pz - iz;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uz = fz * fz * (3.0 - 2.0 * fz);

    const a = hash21(ix, iz);
    const b = hash21(ix + 1, iz);
    const c = hash21(ix, iz + 1);
    const d = hash21(ix + 1, iz + 1);

    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0.0, Math.min(1.0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3.0 - 2.0 * t);
  }

  function pathCenterX(z) {
    return 4.2 * Math.sin(z * 0.045) + 1.9 * Math.cos(z * 0.105 + 0.7);
  }

  function pathSlopeX(z) {
    return 4.2 * 0.045 * Math.cos(z * 0.045) - 1.9 * 0.105 * Math.sin(z * 0.105 + 0.7);
  }

  function terrainH(x, z) {
    let h = 0.0;
    // Sweeping macro hills, rolling alpine ridges & undulating countryside contours!
    h += 10.5 * (valueNoise2D(x * 0.0085 + 4.1, z * 0.0085 - 2.7) - 0.5);
    h += 4.6  * (valueNoise2D(x * 0.021 - 1.9, z * 0.021 + 5.3) - 0.5);
    h += 1.45 * (valueNoise2D(x * 0.052 + 8.2, z * 0.052 + 1.4) - 0.5);

    const dPath = Math.abs(x - pathCenterX(z));
    const pathTrough = 1.0 - smoothstep(0.35, 1.35, dPath);
    h -= 0.065 * pathTrough;

    // Dramatic rising valley hillsides flanking both sides of the winding trail!
    const valleyWalls =
      smoothstep(5.5, 38.0, dPath) *
      (3.6 + 2.8 * valueNoise2D(x * 0.016 - 6.3, z * 0.016 + 2.9));
    h += valleyWalls;
    return h;
  }

  /**
   * Exact JS mirror of puddleField(vec2 p) in common.glsl.js — irregular organic shorelines!
   */
  function puddleAmount(x, z) {
    const dPath = Math.abs(x - pathCenterX(z));
    if (dPath > 1.15) return 0.0;

    const rutMask = 0.62 + 0.38 * (1.0 - smoothstep(0.0, 0.42, Math.abs(dPath - 0.28)));
    const edgeFade = 1.0 - smoothstep(0.54, 1.02, dPath);
    const n1 = valueNoise2D(x * 0.24 + 5.1, z * 0.16 - 2.3);
    const n2 = valueNoise2D(x * 0.68 - 3.4, z * 0.48 + 7.8);
    const n3 = valueNoise2D(x * 2.1 + 1.7, z * 1.9 - 6.2);
    const basin = (n1 * 0.56 + n2 * 0.28 + n3 * 0.16) * rutMask * edgeFade;
    return smoothstep(0.49, 0.61, basin);
  }

  /**
   * Compute realistic 24-hour sun & moon vectors from timeOfDay in hours [0..24].
   *   6:00 = Sunrise (east), 12:30 = High Sun (south), 18:18 = Golden Hour,
   *   19:25 = Sunset, 20:00+ = Starry Moonlit Night with fireflies!
   */
  function computeCelestialState(timeOfDayHours, azimuthOffsetDeg = 0) {
    // Solar hour angle: noon at 12.5h, sunrise ~6.0h, sunset ~19.0h
    const phase = ((timeOfDayHours - 6.0) / 24.0) * Math.PI * 2.0;
    const rawElev = Math.sin(phase); // +1 at 12:00, 0 at 6:00 & 18:00? Wait: shift so 18:18 is ~8.5 deg!
    // Make day slightly longer (summer golden-hour: sunrise 5:45, sunset 19:15 -> +0.16 bias)
    const sunElevRad = Math.asin(Math.max(-0.85, Math.min(0.88, rawElev * 0.78 + 0.16)));
    // Azimuth sweeps smoothly from East (-65 deg) -> South -> West (+22 deg at golden hour)
    const baseAzim = Math.atan2(Math.cos(phase), -0.35 + Math.sin(phase) * 0.5);
    const azimRad = 0.38 - (timeOfDayHours - 18.3) * 0.14 + (azimuthOffsetDeg * Math.PI) / 180.0;

    const cosE = Math.cos(sunElevRad);
    const sunDir = [
      Math.sin(azimRad) * cosE,
      Math.sin(sunElevRad),
      Math.cos(azimRad) * cosE,
    ];

    // Luminous Moon rises gracefully opposite the sun during twilight & night!
    const moonElevRad = Math.max(0.18, Math.min(0.72, -sunElevRad * 0.75 + 0.28));
    const moonAzim = azimRad + 0.55; // Visible right ahead in the night valley sky!
    const cosME = Math.cos(moonElevRad);
    const moonDir = [
      Math.sin(moonAzim) * cosME,
      Math.sin(moonElevRad),
      Math.cos(moonAzim) * cosME,
    ];

    // Night factor: 0 during bright day/golden hour, smoothly ramps to 1 after sunset!
    const sunY = sunDir[1];
    const nightAmt = smoothstep(0.06, -0.10, sunY);
    const duskAmt = smoothstep(0.16, -0.04, sunY);
    const dayAmt = smoothstep(-0.02, 0.22, sunY);

    return { sunDir, moonDir, sunY, nightAmt, duskAmt, dayAmt };
  }

  function formatTimeOfDay(hours) {
    const hNorm = ((hours % 24) + 24) % 24;
    const h24 = Math.floor(hNorm);
    const mins = Math.floor((hNorm - h24) * 60);
    const suffix = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
  }

  function getTimePeriodLabel(hours) {
    const h = ((hours % 24) + 24) % 24;
    if (h >= 5.2 && h < 7.3) return 'Dawn';
    if (h >= 7.3 && h < 16.5) return 'Sunny Day';
    if (h >= 16.5 && h < 19.1) return 'Golden Hour';
    if (h >= 19.1 && h < 20.4) return 'Twilight';
    return 'Firefly Night';
  }

  function resolveStalkPush(x, z) {
    const iz0 = Math.floor(z / CELL_Z);
    let ox = x;
    let oz = z;

    for (let dz = -1; dz <= 1; dz++) {
      const iz = iz0 + dz;
      const rowShift = rowShiftForZ(iz);
      const ix0 = Math.floor(x / CELL_X + rowShift);

      for (let dx = -1; dx <= 1; dx++) {
        const ix = ix0 + dx;
        const cx = (ix + 0.5 - rowShift) * CELL_X;
        const cz = (iz + 0.5) * CELL_Z;

        const dPath = Math.abs(cx - pathCenterX(cz));
        if (dPath < 1.12) continue;

        const h1 = hash21(ix * 1.13 + 7.1, iz * 1.37 - 3.9);
        const h2 = hash21(ix * 2.17 - 5.3, iz * 0.91 + 11.7);
        const sx = cx + (h1 - 0.5) * 0.24;
        const sz = cz + (h2 - 0.5) * 0.22;

        const rx = ox - sx;
        const rz = oz - sz;
        const dist = Math.hypot(rx, rz);
        const minR = 0.18;
        if (dist < minR && dist > 1e-5) {
          const push = (minR - dist) * 0.35;
          ox += (rx / dist) * push;
          oz += (rz / dist) * push;
        }
      }
    }

    return { x: ox, z: oz };
  }

  NS.worldMath = {
    CELL_X,
    CELL_Z,
    hash11,
    rowShiftForZ,
    pathCenterX,
    pathSlopeX,
    terrainH,
    puddleAmount,
    computeCelestialState,
    formatTimeOfDay,
    getTimePeriodLabel,
    smoothstep,
    resolveStalkPush,
  };
})(window);

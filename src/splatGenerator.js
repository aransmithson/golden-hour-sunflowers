/**
 * Pure-Math Procedural 3D Gaussian Splatting Synthesizer (`SplatGenerator`):
 * Zero 3D polygon models, zero external .ply files, zero external image textures!
 * Synthesizes explicit anisotropic 3D Gaussian ellipsoids (position, scale, quaternion, color, opacity, material)
 * for all 6 realms, rainwater puddles, inverted puddle reflections, the glowing triangular portal,
 * drifting fireflies/spores/petals/dandelion wish seeds, and the first-person vintage bicycle cockpit!
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});
  const {
    CELL_X,
    CELL_Z,
    hash11,
    rowShiftForZ,
    pathCenterX,
    terrainH,
    puddleAmount,
  } = NS.worldMath;

  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const GOLDEN_ANGLE = 2.39996322973;

  // Material IDs encoded into scaleTex.w (matches splat.glsl.js!)
  const MAT = {
    GROUND:        0,
    PATH:          1,
    PUDDLE:        2,
    GRASS:         3,
    STALK:         4,
    LEAF:          5,
    SUN_DISC:      6,
    SUN_PETAL:     7,
    LAV_BUSH:      8,
    LAV_SPIKE:     9,
    ALIEN_STEM:   10,
    ALIEN_PETAL:  11,
    ALIEN_CORE:   12,
    POPPY_PETAL:  13,
    POPPY_CENTER: 14,
    TULIP_LEAF:   15,
    TULIP_PETAL:  16,
    DAND_PUFF:    17,
    DAND_GOLD:    18,
    PORTAL_EDGE:  19,
    PORTAL_HALO:  20,
    FIREFLY:      21,
    BUTTERFLY:    22,
    POLLEN:       23,
    BIKE_CHROME:  24,
    BIKE_BRASS:   25,
    BIKE_LEATHER: 26,
    BIKE_PAINT:   27,
    BIKE_TIRE:    28,
    BIKE_GLASS:   29,
    BIKE_WICKER:  30,
    REFL_BLOOM:   31,
  };

  function fract(x) { return x - Math.floor(x); }
  function hash21(px, pz) {
    let x = fract(px * 0.1031);
    let y = fract(pz * 0.1031);
    let z = x;
    const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
    x += d; y += d; z += d;
    return fract((x + y) * z);
  }
  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  // Build unit quaternion aligning local +Y axis to arbitrary direction (dx, dy, dz), with optional twist around local Y
  function quatFromDirY(dx, dy, dz, twistRad = 0) {
    const len = Math.hypot(dx, dy, dz) || 1;
    const x = dx / len, y = dy / len, z = dz / len;
    let qx, qy, qz, qw;
    if (y > 0.9999) {
      qx = 0; qy = 0; qz = 0; qw = 1;
    } else if (y < -0.9999) {
      qx = 1; qy = 0; qz = 0; qw = 0;
    } else {
      // cross((0,1,0), (x,y,z)) = (z, 0, -x)
      qx = z;
      qy = 0;
      qz = -x;
      qw = 1 + y;
      const ql = Math.hypot(qx, qy, qz, qw) || 1;
      qx /= ql; qy /= ql; qz /= ql; qw /= ql;
    }
    if (twistRad !== 0) {
      const s = Math.sin(twistRad * 0.5);
      const c = Math.cos(twistRad * 0.5);
      // q * (0, s, 0, c)
      const rx = qx * c - qz * s;
      const ry = qy * c + qw * s;
      const rz = qz * c + qx * s;
      const rw = qw * c - qy * s;
      return [rx, ry, rz, rw];
    }
    return [qx, qy, qz, qw];
  }

  // Build unit quaternion from full orthonormal right/up/fwd basis (columns R, U, F)
  function quatFromBasis(rx, ry, rz, ux, uy, uz, fx, fy, fz) {
    const trace = rx + uy + fz;
    let qx, qy, qz, qw;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1.0);
      qw = 0.25 / s;
      qx = (uz - fy) * s;
      qy = (fx - rz) * s;
      qz = (ry - ux) * s;
    } else if (rx > uy && rx > fz) {
      const s = 2.0 * Math.sqrt(1.0 + rx - uy - fz);
      qw = (uz - fy) / s;
      qx = 0.25 * s;
      qy = (ux + ry) / s;
      qz = (fx + rz) / s;
    } else if (uy > fz) {
      const s = 2.0 * Math.sqrt(1.0 + uy - rx - fz);
      qw = (fx - rz) / s;
      qx = (ux + ry) / s;
      qy = 0.25 * s;
      qz = (fy + uz) / s;
    } else {
      const s = 2.0 * Math.sqrt(1.0 + fz - rx - uy);
      qw = (ry - ux) / s;
      qx = (fx + rz) / s;
      qy = (fy + uz) / s;
      qz = 0.25 * s;
    }
    const l = Math.hypot(qx, qy, qz, qw) || 1;
    return [qx / l, qy / l, qz / l, qw / l];
  }

  function getTulipBandColor(xCoord) {
    const band = ((Math.floor(xCoord / (CELL_X * 3.0)) % 6) + 6) % 6;
    if (band === 0) return [0.94, 0.14, 0.30]; // Royal Crimson-Rose
    if (band === 1) return [0.98, 0.44, 0.58]; // Coral-Pink
    if (band === 2) return [0.98, 0.94, 0.86]; // Creamy Ivory White
    if (band === 3) return [0.98, 0.48, 0.12]; // Tangerine-Apricot
    if (band === 4) return [0.84, 0.14, 0.62]; // Velvet Magenta
    return [0.99, 0.78, 0.12];                 // Buttercup Gold
  }

  // Reusable flat typed-array writer for zero-GC chunk synthesis
  class SplatWriter {
    constructor(maxSplats) {
      this.max = maxSplats;
      this.count = 0;
      this.pos = new Float32Array(maxSplats * 4);   // x, y, z, windFlag (packed: phase + swayAmp)
      this.scale = new Float32Array(maxSplats * 4); // sx, sy, sz, matId
      this.quat = new Float32Array(maxSplats * 4);  // qx, qy, qz, qw
      this.col = new Float32Array(maxSplats * 4);   // r, g, b, opacity
    }

    reset() {
      this.count = 0;
    }

    // windAmp: 0 = static, >0 = wind sway amplitude (height above base)
    add(x, y, z, sx, sy, sz, qx, qy, qz, qw, r, g, b, opacity, matId, windAmp = 0) {
      if (this.count >= this.max) return;
      const o = this.count * 4;
      this.pos[o]     = x;
      this.pos[o + 1] = y;
      this.pos[o + 2] = z;
      this.pos[o + 3] = windAmp;
      this.scale[o]     = sx;
      this.scale[o + 1] = sy;
      this.scale[o + 2] = sz;
      this.scale[o + 3] = matId;
      this.quat[o]     = qx;
      this.quat[o + 1] = qy;
      this.quat[o + 2] = qz;
      this.quat[o + 3] = qw;
      this.col[o]     = r;
      this.col[o + 1] = g;
      this.col[o + 2] = b;
      this.col[o + 3] = opacity;
      this.count++;
    }

    addSegment(x0, y0, z0, x1, y1, z1, radius, r, g, b, opacity, matId, windAmp = 0) {
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const q = quatFromDirY(dx, dy, dz);
      this.add(
        (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5,
        radius, len * 0.54, radius,
        q[0], q[1], q[2], q[3],
        r, g, b, opacity, matId, windAmp
      );
    }
  }

  function terrainNormalJS(x, z) {
    const eps = 0.25;
    const hL = terrainH(x - eps, z);
    const hR = terrainH(x + eps, z);
    const hD = terrainH(x, z - eps);
    const hU = terrainH(x, z + eps);
    const nx = hL - hR, ny = 2 * eps, nz = hD - hU;
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  // =========================================================================
  // 1. Streaming Chunk Synthesizer (All 6 Realms: Terrain + Puddles + Flora!)
  // =========================================================================
  const CHUNK_SIZE = 6.0; // 6m x 6m spatial tile -> always fits comfortably inside 1024-splat GPU row!

  function generateChunkSplats(cx, cz, worldId, writer, densityScale = 1.0) {
    writer.reset();
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;

    // --- A. Seamless Rolling Terrain & Winding Country Trail Carpet + Rainwater Puddles ---
    const groundSteps = 6;
    const gStep = CHUNK_SIZE / groundSteps;
    for (let gz = 0; gz < groundSteps; gz++) {
      for (let gx = 0; gx < groundSteps; gx++) {
        const px = x0 + (gx + 0.5) * gStep;
        const pz = z0 + (gz + 0.5) * gStep;
        const py = terrainH(px, pz);
        const n = terrainNormalJS(px, pz);
        const q = quatFromDirY(n[0], n[1], n[2]);

        const dPath = Math.abs(px - pathCenterX(pz));
        const onPath = dPath < 1.18;
        const h = hash21(px * 3.1 + 7.2, pz * 2.9 - 4.1);
        const pud = onPath ? puddleAmount(px, pz) : 0;

        let r, g, b;
        if (worldId === 1) { // Lavender: cream-limestone gravel + terracotta soil
          if (onPath) { r = 0.44 + h * 0.12; g = 0.39 + h * 0.10; b = 0.31 + h * 0.08; }
          else { r = 0.19 + h * 0.06; g = 0.14 + h * 0.05; b = 0.095 + h * 0.03; }
        } else if (worldId === 2) { // Alien: obsidian slate trail + glowing veined teal soil
          if (onPath) { r = 0.045 + h * 0.03; g = 0.082 + h * 0.04; b = 0.118 + h * 0.05; }
          else { r = 0.018 + h * 0.015; g = 0.052 + h * 0.04; b = 0.078 + h * 0.05; }
        } else if (worldId === 3) { // Poppies: warm Tuscan terracotta path + olive meadow floor
          if (onPath) { r = 0.30 + h * 0.10; g = 0.17 + h * 0.06; b = 0.095 + h * 0.04; }
          else { r = 0.07 + h * 0.04; g = 0.085 + h * 0.04; b = 0.028 + h * 0.02; }
        } else if (worldId === 4) { // Dutch Tulips: damp sandy polder path + dark peat soil
          if (onPath) { r = 0.20 + h * 0.07; g = 0.15 + h * 0.05; b = 0.105 + h * 0.04; }
          else { r = 0.045 + h * 0.025; g = 0.034 + h * 0.02; b = 0.024 + h * 0.015; }
        } else if (worldId === 5) { // Dandelion Meadow: sandy woodland lane + mossy emerald floor
          if (onPath) { r = 0.30 + h * 0.09; g = 0.26 + h * 0.08; b = 0.19 + h * 0.06; }
          else { r = 0.048 + h * 0.03; g = 0.11 + h * 0.05; b = 0.032 + h * 0.02; }
        } else { // Sunflowers: golden loam dirt trail + rich dark soil
          if (onPath) { r = 0.22 + h * 0.08; g = 0.15 + h * 0.06; b = 0.085 + h * 0.035; }
          else { r = 0.068 + h * 0.04; g = 0.048 + h * 0.03; b = 0.022 + h * 0.015; }
        }

        // Capillary damp earth darkening right around rainwater puddles
        if (pud > 0.02) {
          const damp = smoothstep(0.02, 0.22, pud);
          r *= 1 - damp * 0.58;
          g *= 1 - damp * 0.60;
          b *= 1 - damp * 0.62;
        }

        // Overlapping ground Gaussian disk guarantees 0 holes across hills
        writer.add(
          px, py - 0.02, pz,
          gStep * 0.82, 0.07, gStep * 0.82,
          q[0], q[1], q[2], q[3],
          r, g, b, 0.98, onPath ? MAT.PATH : MAT.GROUND, 0
        );

        // Glossy sky-reflecting rainwater puddle splats right on top of wet trail basins!
        if (pud > 0.08) {
          const pRad = gStep * (0.48 + 0.38 * smoothstep(0.08, 0.55, pud));
          const pAlpha = smoothstep(0.08, 0.38, pud) * 0.92;
          writer.add(
            px, py + 0.015, pz,
            pRad, 0.015, pRad,
            0, 0, 0, 1,
            0.5, 0.6, 0.7, pAlpha, MAT.PUDDLE, 0
          );
        }
      }
    }

    // --- B. Individual Procedural Botanical / Alien 3D Gaussian Plants ---
    const aligned = (worldId === 1 || worldId === 4);
    const izMin = Math.floor(z0 / CELL_Z);
    const izMax = Math.floor((z0 + CHUNK_SIZE) / CELL_Z);

    for (let iz = izMin; iz < izMax; iz++) {
      const rowShift = aligned ? 0.0 : rowShiftForZ(iz);
      const ixMin = Math.floor(x0 / CELL_X + rowShift);
      const ixMax = Math.floor((x0 + CHUNK_SIZE) / CELL_X + rowShift);

      for (let ix = ixMin; ix < ixMax; ix++) {
        const ccx = (ix + 0.5 - rowShift) * CELL_X;
        const ccz = (iz + 0.5) * CELL_Z;
        if (ccx < x0 || ccx >= x0 + CHUNK_SIZE || ccz < z0 || ccz >= z0 + CHUNK_SIZE) continue;

        const dPath = Math.abs(ccx - pathCenterX(ccz));
        if (dPath < 1.12) continue;

        const h1 = hash21(ix * 1.13 + 7.1, iz * 1.37 - 3.9);
        const h2 = hash21(ix * 2.17 - 5.3, iz * 0.91 + 11.7);
        const h3 = hash21(ix * 3.71 + 19.3, iz * 2.41 - 13.7);
        const h4 = hash21(ix * 0.77 - 23.1, iz * 4.13 + 5.9);

        // Adaptive density culling on mobile or far from path
        const keepProb = dPath < 4.8 ? densityScale : densityScale * 0.78;
        if (h4 > keepProb) continue;
        if (h1 < 0.06 && dPath > 2.2) continue;

        const jScale = aligned ? 0.14 : 0.24;
        const bx = ccx + (h1 - 0.5) * jScale;
        const bz = ccz + (h2 - 0.5) * jScale;
        const by = terrainH(bx, bz);
        const vergeScale = 0.84 + 0.16 * smoothstep(1.12, 2.4, dPath);
        const phase = h1 * TAU;
        const nearPath = dPath < 4.5;

        // Add subtle arching verge meadow grass splats near the trail edge!
        if (dPath < 2.2 && h3 > 0.25) {
          const gAng = h2 * TAU;
          const gh = 0.16 + 0.16 * h3;
          const gx1 = bx + Math.cos(gAng) * 0.14;
          const gz1 = bz + Math.sin(gAng) * 0.14;
          const gc = worldId === 2 ? [0.02, 0.24, 0.30] : worldId === 5 ? [0.08, 0.18, 0.05] : [0.08, 0.12, 0.028];
          writer.addSegment(bx, by, bz, gx1, by + gh, gz1, 0.022, gc[0], gc[1], gc[2], 0.86, MAT.GRASS, 0.25);
        }

        // Dispatch per-world pure-math 3D Gaussian plant synthesizer!
        if (worldId === 0) {
          emitSunflowerSplats(writer, bx, by, bz, vergeScale, h1, h2, h3, h4, nearPath, ccx > pathCenterX(ccz));
        } else if (worldId === 1) {
          emitLavenderSplats(writer, bx, by, bz, vergeScale, h1, h2, h3, nearPath);
        } else if (worldId === 2) {
          emitAlienSplats(writer, bx, by, bz, vergeScale, h1, h2, h3, nearPath);
        } else if (worldId === 3) {
          emitPoppySplats(writer, bx, by, bz, vergeScale, h1, h2, h3, nearPath);
        } else if (worldId === 4) {
          emitTulipSplats(writer, bx, by, bz, ccx, vergeScale, h1, h2, h3, nearPath);
        } else {
          emitDandelionSplats(writer, bx, by, bz, vergeScale, h1, h2, h3, h4, nearPath);
        }
      }
    }
  }

  // --- WORLD 0: Photorealistic 3D Gaussian Sunflower ---
  function emitSunflowerSplats(w, bx, by, bz, vergeScale, h1, h2, h3, h4, nearPath, isRightSide) {
    const H = (1.28 + h3 * 0.88) * vergeScale * (h4 < 0.14 ? 0.82 : 1.0);
    const leanX = (h1 - 0.5) * 0.16;
    const leanZ = (h2 - 0.5) * 0.16;
    const mx = bx + leanX * 0.45 + (h3 - 0.5) * 0.06;
    const mz = bz + leanZ * 0.45 + (h4 - 0.5) * 0.06;
    const tx = bx + leanX;
    const tz = bz + leanZ;

    // 2-segment organically bowed green stalk
    w.addSegment(bx, by, bz, mx, by + H * 0.52, mz, 0.022, 0.055, 0.102, 0.022, 0.96, MAT.STALK, H * 0.35);
    w.addSegment(mx, by + H * 0.52, mz, tx, by + H, tz, 0.017, 0.068, 0.128, 0.026, 0.96, MAT.STALK, H * 0.82);

    // Broad paper-thin heart-shaped leaves spiraling up the stalk
    const leafCount = nearPath ? 4 : 2;
    for (let i = 0; i < leafCount; i++) {
      const s = 0.24 + i * 0.17;
      const ly = by + H * s;
      const sx = bx + leanX * s * s;
      const sz = bz + leanZ * s * s;
      const lAng = h1 * TAU + i * GOLDEN_ANGLE;
      const lLen = (0.14 - i * 0.018);
      const lx = sx + Math.cos(lAng) * lLen;
      const lz = sz + Math.sin(lAng) * lLen;
      const qL = quatFromDirY(Math.cos(lAng) * 0.45, 0.88, Math.sin(lAng) * 0.45, lAng);
      w.add(
        lx, ly - 0.02, lz,
        lLen * 0.72, 0.012, lLen * 0.92,
        qL[0], qL[1], qL[2], qL[3],
        0.042 + 0.016 * h2, 0.092 + 0.022 * h3, 0.018, 0.94, MAT.LEAF, H * s
      );
    }

    // Three-quarter cross-lit flower head basis
    const yaw = -1.75 + (isRightSide ? -0.35 : 0.35) + (h2 - 0.5) * 1.15;
    const pitch = -0.22 + h3 * 0.42;
    const cp = Math.cos(pitch);
    const fx = Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = Math.cos(yaw) * cp;
    let rx = fz, ry = 0, rz = -fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx;
    const qHead = quatFromBasis(rx, ry, rz, ux, uy, uz, fx, fy, fz);

    const headR = (0.155 + h2 * 0.055) * (0.9 + 0.1 * vergeScale);
    const discR = headR * 0.47;
    const hx = tx + fx * 0.035, hy = by + H - 0.01, hz = tz + fz * 0.035;

    // Green sculpted calyx cup behind the disc
    w.add(
      hx - fx * 0.026, hy - fy * 0.026, hz - fz * 0.026,
      discR * 1.08, discR * 1.08, 0.032,
      qHead[0], qHead[1], qHead[2], qHead[3],
      0.082, 0.155, 0.028, 0.97, MAT.LEAF, H
    );

    // Rich dark espresso-brown center seed disc + golden-saffron pollen ring!
    w.add(
      hx + fx * 0.004, hy + fy * 0.004, hz + fz * 0.004,
      discR * 0.96, discR * 0.96, 0.022,
      qHead[0], qHead[1], qHead[2], qHead[3],
      0.072, 0.042, 0.016, 0.99, MAT.SUN_DISC, H
    );
    if (nearPath) {
      // Golden-saffron Fibonacci pollen ring micro-splats around outer capitulum!
      for (let k = 0; k < 6; k++) {
        const a = k * (TAU / 6) + h1 * TAU;
        const pr = discR * 0.68;
        const ox = (rx * Math.cos(a) + ux * Math.sin(a)) * pr + fx * 0.014;
        const oy = (ry * Math.cos(a) + uy * Math.sin(a)) * pr + fy * 0.014;
        const oz = (rz * Math.cos(a) + uz * Math.sin(a)) * pr + fz * 0.014;
        w.add(
          hx + ox, hy + oy, hz + oz,
          discR * 0.30, discR * 0.30, 0.014,
          qHead[0], qHead[1], qHead[2], qHead[3],
          0.92, 0.48, 0.025, 0.85, MAT.SUN_DISC, H
        );
      }
    }

    // Radiating elongated pointed golden-yellow sunflower petals!
    const petalCount = nearPath ? 12 : 7;
    const pLen = (headR - discR * 0.84) * 0.64;
    const pWid = (TAU * discR / petalCount) * 0.72;
    for (let k = 0; k < petalCount; k++) {
      const a = (k / petalCount) * TAU + h3 * 0.5;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Petal radial direction in world space (curled gently backward for natural 3D depth)
      const dx = rx * ca + ux * sa - fx * 0.16;
      const dy = ry * ca + uy * sa - fy * 0.16;
      const dz = rz * ca + uz * sa - fz * 0.16;
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const pdx = dx / dLen, pdy = dy / dLen, pdz = dz / dLen;
      // Tangent across petal width
      const txp = -rx * sa + ux * ca, typ = -ry * sa + uy * ca, tzp = -rz * sa + uz * ca;
      const nxp = typ * pdz - tzp * pdy, nyp = tzp * pdx - txp * pdz, nzp = txp * pdy - typ * pdx;
      const qPet = quatFromBasis(txp, typ, tzp, pdx, pdy, pdz, nxp, nyp, nzp);

      const dist = discR * 0.84 + pLen * 0.88;
      const px = hx + (rx * ca + ux * sa) * dist - fx * (0.008 + (k & 1) * 0.008);
      const py = hy + (ry * ca + uy * sa) * dist - fy * (0.008 + (k & 1) * 0.008);
      const pz = hz + (rz * ca + uz * sa) * dist - fz * (0.008 + (k & 1) * 0.008);
      const shade = 0.90 + 0.16 * hash11(k * 7.3 + h1 * 19.0);
      w.add(
        px, py, pz,
        pWid, pLen * 1.12, 0.008,
        qPet[0], qPet[1], qPet[2], qPet[3],
        1.0 * shade, (0.60 + 0.14 * (k & 1)) * shade, 0.022, 0.95, MAT.SUN_PETAL, H
      );
    }
  }

  // --- WORLD 1: Provence Lavender Bush + Violet Whorled Spikes ---
  function emitLavenderSplats(w, bx, by, bz, vergeScale, h1, h2, h3, nearPath) {
    const H = (0.64 + h3 * 0.34) * vergeScale;
    const bushR = (0.28 + h2 * 0.09);

    // Lush silvery-sage rounded cushion mounds
    const mCount = nearPath ? 3 : 2;
    for (let i = 0; i < mCount; i++) {
      const a = h1 * TAU + i * (TAU / mCount);
      const ox = i === 0 ? 0 : Math.cos(a) * bushR * 0.42;
      const oz = i === 0 ? 0 : Math.sin(a) * bushR * 0.42;
      w.add(
        bx + ox, by + H * 0.28, bz + oz,
        bushR * 0.85, H * 0.34, bushR * 0.85,
        0, 0, 0, 1,
        0.082 + h2 * 0.04, 0.135 + h3 * 0.04, 0.102 + h1 * 0.03, 0.95, MAT.LAV_BUSH, H * 0.35
      );
    }

    // Swaying vertical royal-violet & amethyst lavender flower spikes fanning from the crown!
    const spikes = nearPath ? 9 : 5;
    for (let k = 0; k < spikes; k++) {
      const a = (k / spikes) * TAU + h2 * TAU;
      const rOff = k === 0 ? 0.02 : bushR * (0.28 + 0.48 * hash11(k * 5.3 + h1 * 17.0));
      const tilt = k === 0 ? 0.04 : 0.22 + 0.15 * hash11(k * 3.1 + h3 * 13.0);
      const spH = H * (0.42 + 0.22 * hash11(k * 9.1 + h2 * 23.0));
      const sx0 = bx + Math.cos(a) * rOff;
      const sz0 = bz + Math.sin(a) * rOff;
      const sy0 = by + H * 0.44;
      const sx1 = sx0 + Math.cos(a) * spH * tilt;
      const sz1 = sz0 + Math.sin(a) * spH * tilt;
      const sy1 = sy0 + spH;

      const hv = hash11(k * 11.7 + h1 * 31.0);
      const cr = 0.30 + hv * 0.32;
      const cg = 0.10 + hv * 0.18;
      const cb = 0.64 + hv * 0.32;
      w.addSegment(sx0, sy0, sz0, sx1, sy1, sz1, 0.032, cr, cg, cb, 0.95, MAT.LAV_SPIKE, H);
    }
  }

  // --- WORLD 2: Alien Bioluminescent Lotus-Chalice Flora ---
  function emitAlienSplats(w, bx, by, bz, vergeScale, h1, h2, h3, nearPath) {
    const H = (1.12 + h3 * 1.15) * vergeScale;
    const leanX = (h1 - 0.5) * 0.22;
    const leanZ = (h2 - 0.5) * 0.22;
    const mx = bx + leanX * 0.4, mz = bz + leanZ * 0.4;
    const tx = bx + leanX, tz = bz + leanZ;

    // Luminous dark teal-indigo curved stem
    w.addSegment(bx, by, bz, mx, by + H * 0.52, mz, 0.025, 0.02, 0.10, 0.15, 0.96, MAT.ALIEN_STEM, H * 0.35);
    w.addSegment(mx, by + H * 0.52, mz, tx, by + H, tz, 0.018, 0.03, 0.16, 0.22, 0.96, MAT.ALIEN_STEM, H * 0.85);

    // 3 harmonious HDR bioluminescent color morphs (electric cyan, neon orchid, bioluminescent mint)
    let pr, pg, pb, cr, cg, cb;
    if (h1 < 0.46) {
      pr = 0.10; pg = 1.25; pb = 1.48;
      cr = 0.35; cg = 1.85; cb = 2.10;
    } else if (h1 < 0.80) {
      pr = 1.42; pg = 0.22; pb = 1.28;
      cr = 1.95; cg = 0.48; cb = 1.65;
    } else {
      pr = 0.22; pg = 1.42; pb = 0.88;
      cr = 0.55; cg = 1.95; cb = 1.25;
    }

    const headR = (0.18 + h2 * 0.09) * vergeScale;
    const hy = by + H;

    // Glowing floating bioluminescent orb core nestled in the chalice!
    w.add(
      tx, hy + headR * 0.42, tz,
      headR * 0.28, headR * 0.28, headR * 0.28,
      0, 0, 0, 1,
      cr, cg, cb, 0.95, MAT.ALIEN_CORE, H
    );

    // 6 flared radiant lotus-chalice petals opening upward toward the giant ringed planet!
    const petals = nearPath ? 6 : 4;
    for (let k = 0; k < petals; k++) {
      const a = (k / petals) * TAU + h2 * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const qP = quatFromDirY(ca * 0.68, 0.73, sa * 0.68, a);
      w.add(
        tx + ca * headR * 0.62, hy + headR * 0.34, tz + sa * headR * 0.62,
        headR * 0.34, headR * 0.68, 0.018,
        qP[0], qP[1], qP[2], qP[3],
        pr, pg, pb, 0.90, MAT.ALIEN_PETAL, H
      );
    }

    // Sweeping glowing-veined alien frond
    if (nearPath) {
      const fa = h3 * TAU;
      const qF = quatFromDirY(Math.cos(fa) * 0.55, 0.82, Math.sin(fa) * 0.55, fa);
      w.add(
        mx + Math.cos(fa) * 0.16, by + H * 0.48, mz + Math.sin(fa) * 0.16,
        0.09, 0.015, 0.18,
        qF[0], qF[1], qF[2], qF[3],
        0.04, 0.32, 0.42, 0.92, MAT.ALIEN_STEM, H * 0.48
      );
    }
  }

  // --- WORLD 3: Crimson Poppy Meadow (Silky 4-Petal Scarlet Cups + Black Center!) ---
  function emitPoppySplats(w, bx, by, bz, vergeScale, h1, h2, h3, nearPath) {
    const H = (0.74 + h3 * 0.48) * vergeScale;
    const leanX = (h1 - 0.5) * 0.16;
    const leanZ = (h2 - 0.5) * 0.16;
    const tx = bx + leanX, tz = bz + leanZ, hy = by + H;

    // Slender arching olive-green hairy stem
    w.addSegment(bx, by, bz, tx, hy, tz, 0.011, 0.068, 0.105, 0.026, 0.94, MAT.STALK, H * 0.75);

    const headR = (0.115 + h2 * 0.052);
    // Jet-black velvet poppy seed pod center
    w.add(
      tx, hy + 0.022, tz,
      headR * 0.28, headR * 0.24, headR * 0.28,
      0, 0, 0, 1,
      0.018, 0.012, 0.016, 0.98, MAT.POPPY_CENTER, H
    );

    // 4 broad ruffled translucent vermilion-crimson silk petals cupped gently upward + secondary bud!
    const petals = nearPath ? 5 : 4;
    for (let k = 0; k < petals; k++) {
      const a = (k / petals) * TAU + h1 * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const qP = quatFromDirY(ca * 0.48, 0.88, sa * 0.48, a);
      const shade = 0.88 + 0.18 * hash11(k * 9.3 + h2 * 13.0);
      w.add(
        tx + ca * headR * 0.48, hy + headR * 0.22, tz + sa * headR * 0.48,
        headR * 0.68, 0.014, headR * 0.62,
        qP[0], qP[1], qP[2], qP[3],
        0.96 * shade, (0.06 + 0.04 * h3) * shade, 0.022, 0.95, MAT.POPPY_PETAL, H
      );
    }
    if (nearPath) {
      // Delicate meadow wheat spear beside poppy
      const ga = h3 * TAU;
      w.addSegment(bx, by, bz, bx + Math.cos(ga) * 0.22, by + H * 0.72, bz + Math.sin(ga) * 0.22, 0.012, 0.18, 0.19, 0.045, 0.85, MAT.GRASS, H * 0.6);
    }
  }

  // --- WORLD 4: Dutch Striped Tulip Fields (Keukenhof Rainbow Color Bands!) ---
  function emitTulipSplats(w, bx, by, bz, ccx, vergeScale, h1, h2, h3, nearPath) {
    const H = (0.56 + h3 * 0.28) * vergeScale;
    const tx = bx + (h1 - 0.5) * 0.06;
    const tz = bz + (h2 - 0.5) * 0.06;
    const hy = by + H;

    // Crisp upright stem
    w.addSegment(bx, by, bz, tx, hy, tz, 0.014, 0.055, 0.145, 0.088, 0.96, MAT.TULIP_LEAF, H * 0.5);

    // Pair of sweeping waxy blue-green lance leaves
    for (let i = 0; i < 2; i++) {
      const a = h1 * TAU + i * PI;
      const ca = Math.cos(a), sa = Math.sin(a);
      const qL = quatFromDirY(ca * 0.34, 0.94, sa * 0.34, a);
      w.add(
        bx + ca * 0.065, by + H * 0.42, bz + sa * 0.065,
        0.045, H * 0.38, 0.010,
        qL[0], qL[1], qL[2], qL[3],
        0.052, 0.145, 0.095, 0.95, MAT.TULIP_LEAF, H * 0.45
      );
    }

    // Sculpted 6-petal egg-cup tulip goblet colored by structured Keukenhof rainbow stripe!
    const col = getTulipBandColor(ccx);
    const headR = 0.078 + h2 * 0.026;
    const petals = nearPath ? 6 : 4;
    for (let k = 0; k < petals; k++) {
      const a = (k / petals) * TAU + h2 * 0.6;
      const ca = Math.cos(a), sa = Math.sin(a);
      const qP = quatFromDirY(ca * 0.16, 0.98, sa * 0.16, a);
      const shade = 0.90 + 0.15 * hash11(k * 7.1 + h3 * 11.0);
      w.add(
        tx + ca * headR * 0.45, hy + headR * 0.62, tz + sa * headR * 0.45,
        headR * 0.48, headR * 0.85, 0.018,
        qP[0], qP[1], qP[2], qP[3],
        col[0] * shade, col[1] * shade, col[2] * shade, 0.96, MAT.TULIP_PETAL, H
      );
    }
  }

  // --- WORLD 5: Dandelion Wish Meadow (Glowing Gossamer White Seed Globes!) ---
  function emitDandelionSplats(w, bx, by, bz, vergeScale, h1, h2, h3, h4, nearPath) {
    const H = (0.58 + h3 * 0.48) * vergeScale;
    const tx = bx + (h1 - 0.5) * 0.14;
    const tz = bz + (h2 - 0.5) * 0.14;
    const hy = by + H;

    w.addSegment(bx, by, bz, tx, hy, tz, 0.011, 0.072, 0.142, 0.036, 0.94, MAT.STALK, H * 0.72);

    const headR = 0.082 + h2 * 0.042;
    if (h4 > 0.82) {
      // Bright sunny golden dandelion bloom nestled among the white wish clocks!
      w.add(
        tx, hy + 0.015, tz,
        headR * 0.92, headR * 0.48, headR * 0.92,
        0, 0, 0, 1,
        1.0, 0.76, 0.04, 0.96, MAT.DAND_GOLD, H
      );
    } else {
      // Tiny dark central seed core + airy layered translucent snowy-white gossamer puffball halo!
      w.add(
        tx, hy, tz,
        headR * 0.24, headR * 0.24, headR * 0.24,
        0, 0, 0, 1,
        0.18, 0.14, 0.09, 0.96, MAT.STALK, H
      );
      const puffs = nearPath ? 7 : 4;
      for (let k = 0; k < puffs; k++) {
        const yOff = 1 - (k / Math.max(puffs - 1, 1)) * 2;
        const rRing = Math.sqrt(Math.max(0, 1 - yOff * yOff));
        const th = k * GOLDEN_ANGLE + h1 * TAU;
        const off = headR * 0.42;
        w.add(
          tx + Math.cos(th) * rRing * off,
          hy + yOff * off,
          tz + Math.sin(th) * rRing * off,
          headR * 0.74, headR * 0.74, headR * 0.74,
          0, 0, 0, 1,
          0.98, 0.98, 0.95, 0.46, MAT.DAND_PUFF, H
        );
      }
    }
  }

  // =========================================================================
  // 2. Glowing Triangular Portal 3D Gaussian Splats (All 3 Luminous Sides!)
  // =========================================================================
  function generatePortalSplats(portalPos, portalBasis, destWorld, fade, writer) {
    writer.reset();
    if (fade < 0.02) return;

    const fx = portalBasis[0], fz = portalBasis[1];
    const fl = Math.hypot(fx, fz) || 1;
    const nfx = fx / fl, nfz = fz / fl;
    const rx = nfz, rz = -nfx;
    const W = portalBasis[2]; // half base width (~1.68m)
    const H = portalBasis[3]; // apex height (~3.25m)
    const yBase = portalPos[1] + 0.05;

    // 3 vertices of the upright glowing isosceles triangle!
    const vL = [portalPos[0] - rx * W, yBase, portalPos[2] - rz * W];
    const vR = [portalPos[0] + rx * W, yBase, portalPos[2] + rz * W];
    const vT = [portalPos[0], yBase + H, portalPos[2]];

    // Portal glow color palette per destination realm
    let c1, c2;
    if (destWorld === 5)      { c1 = [1.20, 1.42, 1.30]; c2 = [1.55, 1.42, 0.85]; } // Dandelion
    else if (destWorld === 4) { c1 = [1.55, 0.45, 0.88]; c2 = [1.60, 0.96, 0.44]; } // Tulips
    else if (destWorld === 3) { c1 = [1.70, 0.24, 0.18]; c2 = [1.60, 0.74, 0.22]; } // Poppies
    else if (destWorld === 2) { c1 = [0.16, 1.42, 1.68]; c2 = [1.38, 0.24, 1.58]; } // Alien
    else if (destWorld === 1) { c1 = [0.95, 0.44, 1.52]; c2 = [1.50, 0.86, 0.46]; } // Lavender
    else                      { c1 = [1.60, 0.98, 0.24]; c2 = [1.50, 1.24, 0.68]; } // Sunflowers

    const edges = [
      [vL, vT], // Left diagonal rising to apex
      [vR, vT], // Right diagonal rising to apex
      [vL, vR], // Glowing horizontal threshold bar across trail
    ];

    for (let e = 0; e < 3; e++) {
      const a = edges[e][0], b = edges[e][1];
      const steps = 28;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const tm = (t0 + t1) * 0.5;
        const mx = a[0] + (b[0] - a[0]) * tm;
        const my = a[1] + (b[1] - a[1]) * tm;
        const mz = a[2] + (b[2] - a[2]) * tm;

        const blend = 0.5 + 0.5 * Math.sin(tm * PI * 3 + e * 2.1);
        const cr = c1[0] * (1 - blend * 0.4) + c2[0] * (blend * 0.4);
        const cg = c1[1] * (1 - blend * 0.4) + c2[1] * (blend * 0.4);
        const cb = c1[2] * (1 - blend * 0.4) + c2[2] * (blend * 0.4);

        const x0 = a[0] + (b[0] - a[0]) * t0, y0 = a[1] + (b[1] - a[1]) * t0, z0 = a[2] + (b[2] - a[2]) * t0;
        const x1 = a[0] + (b[0] - a[0]) * t1, y1 = a[1] + (b[1] - a[1]) * t1, z1 = a[2] + (b[2] - a[2]) * t1;

        // 1. Sleek obsidian-core glowing bevel rib
        writer.addSegment(x0, y0, z0, x1, y1, z1, 0.085, cr * 1.4, cg * 1.4, cb * 1.4, 0.96 * fade, MAT.PORTAL_EDGE, tm);
        // 2. White-hot inner neon plasma core
        writer.addSegment(x0, y0, z0, x1, y1, z1, 0.036, 1.8 + cr * 0.6, 1.8 + cg * 0.6, 1.9 + cb * 0.6, 0.92 * fade, MAT.PORTAL_EDGE, tm);
        // 3. Soft wide volumetric HDR bloom aura splat every 2nd segment!
        if ((i & 1) === 0) {
          writer.add(
            mx, my, mz,
            0.34, 0.34, 0.34,
            0, 0, 0, 1,
            cr * 0.52, cg * 0.52, cb * 0.52, 0.32 * fade, MAT.PORTAL_HALO, tm
          );
        }
      }
    }
  }

  // =========================================================================
  // 3. First-Person Vintage Touring Bicycle Cockpit 3D Gaussian Splats (~420!)
  // =========================================================================
  function generateBikeSplats(bikeOrigin, bikeFwd, bikeRight, bikeUp, bikeParams, lampPower, writer) {
    writer.reset();
    const steer = bikeParams[0];
    const wheelSpin = bikeParams[1];
    const bellHit = bikeParams[3];

    const cs = Math.cos(steer), ss = Math.sin(steer);

    // Transform local steered point (lx, ly, lz) -> world (wx, wy, wz)
    function toWorld(lx, ly, lz, steered = true) {
      let sx = lx, sy = ly, sz = lz;
      if (steered) {
        sx = lx * cs + lz * ss;
        sz = -lx * ss + lz * cs;
      }
      return [
        bikeOrigin[0] + bikeRight[0] * sx + bikeUp[0] * sy + bikeFwd[0] * sz,
        bikeOrigin[1] + bikeRight[1] * sx + bikeUp[1] * sy + bikeFwd[1] * sz,
        bikeOrigin[2] + bikeRight[2] * sx + bikeUp[2] * sy + bikeFwd[2] * sz,
      ];
    }

    function addTube(p0, p1, rad, r, g, b, mat, steered = true, steps = 2) {
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const a = toWorld(p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0, p0[2] + (p1[2] - p0[2]) * t0, steered);
        const c = toWorld(p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1, p0[2] + (p1[2] - p0[2]) * t1, steered);
        const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-4) continue;
        const q = quatFromDirY(dx, dy, dz);
        // Generous 0.72 overlap makes every chrome handlebar, grip & rattan reed completely smooth and continuous!
        writer.add(
          (a[0] + c[0]) * 0.5, (a[1] + c[1]) * 0.5, (a[2] + c[2]) * 0.5,
          rad, len * 0.72, rad,
          q[0], q[1], q[2], q[3],
          r, g, b, 0.99, mat, 0
        );
      }
    }

    // 1. Burgundy head tube + steering stem + chrome quill neck
    addTube([0, -0.22, 0.074], [0, -0.02, 0.006], 0.022, 0.24, 0.026, 0.028, MAT.BIKE_PAINT, false, 3);
    addTube([0, -0.02, 0.006], [0, 0.165, -0.020], 0.015, 0.92, 0.91, 0.89, MAT.BIKE_CHROME, true, 3);
    addTube([0, 0.165, -0.020], [0, 0.195, 0.048], 0.017, 0.92, 0.91, 0.89, MAT.BIKE_CHROME, true, 2);

    // 2. Swept vintage touring chrome handlebars + cognac leather stitched grips + bar-end caps!
    for (const side of [-1, 1]) {
      const pStem  = [0, 0.195, 0.048];
      const pBend1 = [side * 0.15, 0.220, 0.046];
      const pBend2 = [side * 0.25, 0.238, -0.025];
      const pGripE = [side * 0.365, 0.242, -0.155];
      addTube(pStem, pBend1, 0.014, 0.92, 0.91, 0.89, MAT.BIKE_CHROME, true, 4);
      addTube(pBend1, pBend2, 0.014, 0.92, 0.91, 0.89, MAT.BIKE_CHROME, true, 4);
      // Cognac leather grips (dense warm overlapping ellipsoids)
      addTube(pBend2, pGripE, 0.020, 0.34, 0.135, 0.042, MAT.BIKE_LEATHER, true, 7);
      // Gleaming rounded chrome bar-end dome cap
      const cap = toWorld(pGripE[0] + side * 0.008, pGripE[1], pGripE[2] - 0.008, true);
      writer.add(cap[0], cap[1], cap[2], 0.021, 0.021, 0.021, 0, 0, 0, 1, 0.94, 0.93, 0.90, 0.99, MAT.BIKE_CHROME, 0);
    }

    // 3. Gleaming Golden-Brass Bicycle Bell on right bar
    const bellC = toWorld(0.115, 0.236, 0.048, true);
    writer.add(bellC[0], bellC[1], bellC[2], 0.029, 0.024, 0.029, 0, 0, 0, 1, 0.96, 0.72, 0.24, 0.99, MAT.BIKE_BRASS, 0);
    const strikerAngle = bellHit * 0.45;
    const stP = toWorld(0.115 - 0.030 * Math.cos(strikerAngle), 0.228, 0.028 - 0.020 * Math.sin(strikerAngle), true);
    writer.add(stP[0], stP[1], stP[2], 0.008, 0.006, 0.014, 0, 0, 0, 1, 0.92, 0.88, 0.80, 0.98, MAT.BIKE_CHROME, 0);

    // 4. Handcrafted Woven Rattan Wicker Front Basket (open-top basket walls + braided rim + chrome stays!)
    const bY0 = 0.015, bY1 = 0.215, bZ0 = 0.088, bZ1 = 0.285;
    const bW0 = 0.125, bW1 = 0.165;
    // Horizontal woven rattan bands around all 4 sides
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const y = bY0 + (bY1 - bY0) * t;
      const hw = bW0 + (bW1 - bW0) * t;
      const zBack = bZ0 - t * 0.012;
      const zFront = bZ1 + t * 0.022;
      const colR = 0.36 + 0.08 * (r & 1);
      const colG = 0.22 + 0.05 * (r & 1);
      const colB = 0.08 + 0.03 * (r & 1);
      const rad = r === rows - 1 ? 0.016 : 0.013; // Thicker braided top rim!
      addTube([-hw, y, zBack], [hw, y, zBack], rad, colR, colG, colB, MAT.BIKE_WICKER, true, 5);
      addTube([-hw, y, zFront], [hw, y, zFront], rad, colR, colG, colB, MAT.BIKE_WICKER, true, 5);
      addTube([-hw, y, zBack], [-hw, y, zFront], rad, colR, colG, colB, MAT.BIKE_WICKER, true, 4);
      addTube([hw, y, zBack], [hw, y, zFront], rad, colR, colG, colB, MAT.BIKE_WICKER, true, 4);
    }
    // Vertical rattan weave ribs
    for (let i = -2; i <= 2; i++) {
      const f = i / 2;
      addTube([f * bW0, bY0, bZ0], [f * bW1, bY1, bZ0 - 0.012], 0.011, 0.31, 0.18, 0.065, MAT.BIKE_WICKER, true, 3);
      addTube([f * bW0, bY0, bZ1], [f * bW1, bY1, bZ1 + 0.022], 0.011, 0.31, 0.18, 0.065, MAT.BIKE_WICKER, true, 3);
    }
    // Basket floor slats & chrome bracket stays
    addTube([-bW0, bY0, (bZ0 + bZ1) * 0.5], [bW0, bY0, (bZ0 + bZ1) * 0.5], 0.022, 0.24, 0.14, 0.05, MAT.BIKE_WICKER, true, 4);
    addTube([-0.05, 0.01, 0.09], [-0.04, -0.18, 0.08], 0.007, 0.90, 0.90, 0.88, MAT.BIKE_CHROME, true, 2);
    addTube([0.05, 0.01, 0.09], [0.04, -0.18, 0.08], 0.007, 0.90, 0.90, 0.88, MAT.BIKE_CHROME, true, 2);

    // 5. Bolted Vintage Round Chrome Headlamp (glows HDR tungsten amber at night!)
    addTube([0, -0.05, 0.13], [0, -0.05, 0.22], 0.032, 0.92, 0.91, 0.89, MAT.BIKE_CHROME, true, 2);
    const lensP = toWorld(0, -0.05, 0.232, true);
    writer.add(
      lensP[0], lensP[1], lensP[2],
      0.034, 0.034, 0.014,
      0, 0, 0, 1,
      0.95 + lampPower * 3.5, 0.82 + lampPower * 2.4, 0.55 + lampPower * 0.9,
      0.98, MAT.BIKE_GLASS, 0
    );

    // 6. Burgundy Fork Crown, Twin Fork Blades, Curved Fender & Spinning 18-Spoke Front Wheel!
    const wCenter = [0, -0.515, 0.255];
    const wRad = 0.345;
    addTube([-0.052, -0.215, 0.074], [0.052, -0.215, 0.074], 0.018, 0.24, 0.026, 0.028, MAT.BIKE_PAINT, true, 2);
    addTube([-0.052, -0.215, 0.074], [-0.048, wCenter[1], wCenter[2]], 0.013, 0.24, 0.026, 0.028, MAT.BIKE_PAINT, true, 4);
    addTube([0.052, -0.215, 0.074], [0.048, wCenter[1], wCenter[2]], 0.013, 0.24, 0.026, 0.028, MAT.BIKE_PAINT, true, 4);

    // Rubber tire + chrome rim (24 smooth segments around the wheel!)
    const tireSegs = 24;
    for (let i = 0; i < tireSegs; i++) {
      const a0 = (i / tireSegs) * TAU;
      const a1 = ((i + 1) / tireSegs) * TAU;
      const p0 = [0, wCenter[1] + Math.cos(a0) * wRad, wCenter[2] + Math.sin(a0) * wRad];
      const p1 = [0, wCenter[1] + Math.cos(a1) * wRad, wCenter[2] + Math.sin(a1) * wRad];
      addTube(p0, p1, 0.022, 0.042, 0.038, 0.034, MAT.BIKE_TIRE, true, 1);
    }
    // Burgundy fender hugging the top arc of the front tire
    for (let i = 0; i < 8; i++) {
      const a0 = -0.95 + (i / 8) * 1.85;
      const a1 = -0.95 + ((i + 1) / 8) * 1.85;
      const fR = wRad + 0.032;
      addTube(
        [0, wCenter[1] + Math.cos(a0) * fR, wCenter[2] + Math.sin(a0) * fR],
        [0, wCenter[1] + Math.cos(a1) * fR, wCenter[2] + Math.sin(a1) * fR],
        0.026, 0.24, 0.026, 0.028, MAT.BIKE_PAINT, true, 1
      );
    }
    // 12 Spinning chrome spokes rotating live with wheelSpin!
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + wheelSpin;
      const pRim = [0, wCenter[1] + Math.cos(a) * (wRad - 0.02), wCenter[2] + Math.sin(a) * (wRad - 0.02)];
      addTube([0, wCenter[1], wCenter[2]], pRim, 0.004, 0.88, 0.88, 0.86, MAT.BIKE_CHROME, true, 1);
    }
  }

  // =========================================================================
  // 4. Living Volumetric Particle 3D Gaussian Splats (Fireflies / Spores / Petals / Butterflies!)
  // =========================================================================
  function generateParticleSplats(camPos, worldId, nightAmt, time, wind, writer) {
    writer.reset();
    const isAlien = worldId === 2;
    const isDand  = worldId === 5;
    const isPoppy = worldId === 3;
    const isNight = isAlien || nightAmt > 0.20;

    // 1. Bioluminescent Night Fireflies OR Alien Floating Spores (wrapped 28m box around camera!)
    if (isNight) {
      const count = isAlien ? 240 : 180;
      const span = 26.0;
      const strength = isAlien ? 1.0 : smoothstep(0.20, 0.72, nightAmt);
      for (let i = 0; i < count; i++) {
        const h1 = hash11(i * 13.71 + 4.1);
        const h2 = hash11(i * 29.37 - 8.3);
        const h3 = hash11(i * 47.19 + 15.7);
        const ph = h1 * TAU;

        const baseX = h1 * span + Math.sin(time * (0.45 + 0.35 * h2) + ph) * 0.85;
        const baseZ = h2 * span + Math.cos(time * (0.40 + 0.35 * h3) + ph) * 0.85;
        const wx = camPos[0] + ((((baseX - camPos[0]) % span) + span) % span) - span * 0.5;
        const wz = camPos[2] + ((((baseZ - camPos[2]) % span) + span) % span) - span * 0.5;
        const gh = terrainH(wx, wz);
        const rise = isAlien ? ((time * (0.18 + 0.14 * h3) + h3 * 3.8) % 3.8) : (0.35 + h3 * 2.25 + Math.sin(time * 0.9 + ph) * 0.22);
        const wy = gh + 0.25 + rise;

        const blinkWave = Math.sin(time * (1.4 + h2 * 1.6) + h1 * 40.0);
        const pulse = isAlien ? (0.48 + 0.52 * Math.max(blinkWave, 0)) : (Math.pow(Math.max(blinkWave, 0), 2.2) * 0.92 + 0.08);
        const alpha = pulse * strength;
        if (alpha < 0.04) continue;

        let cr, cg, cb;
        if (isAlien) {
          if (h1 < 0.55) { cr = 0.25; cg = 1.65; cb = 1.95; }
          else { cr = 1.75; cg = 0.32; cb = 1.65; }
        } else if (worldId === 1) {
          cr = 1.45; cg = 1.15; cb = 1.35;
        } else if (worldId === 3) {
          cr = 1.65; cg = 0.82; cb = 0.28;
        } else if (worldId === 5) {
          cr = 1.35; cg = 1.45; cb = 1.55;
        } else {
          cr = 1.55; cg = 1.48; cb = 0.32;
        }

        const rCore = 0.022 + 0.016 * h3;
        writer.add(wx, wy, wz, rCore, rCore, rCore, 0, 0, 0, 1, cr * 2.2, cg * 2.2, cb * 2.2, Math.min(1, alpha), MAT.FIREFLY, 0);
        writer.add(wx, wy, wz, rCore * 3.8, rCore * 3.8, rCore * 3.8, 0, 0, 0, 1, cr * 0.55, cg * 0.55, cb * 0.55, alpha * 0.34, MAT.PORTAL_HALO, 0);
      }
    }

    // 2. Daytime Pollen, Drifting Crimson Poppy Petals, Floating Dandelion Wish Seeds & Butterflies!
    if (!isAlien && (isDand || nightAmt < 0.72)) {
      const vis = isDand ? 1.0 : (1.0 - smoothstep(0.15, 0.72, nightAmt));
      const span = 22.0;
      const moteCount = isDand ? 160 : 95;
      for (let i = 0; i < moteCount; i++) {
        const h1 = hash11(i * 19.13 + 7.4);
        const h2 = hash11(i * 37.91 - 3.2);
        const h3 = hash11(i * 61.33 + 11.1);
        const bx = h1 * span + time * (0.42 + 0.25 * wind);
        const bz = h2 * span + time * 0.22;
        const wx = camPos[0] + ((((bx - camPos[0]) % span) + span) % span) - span * 0.5;
        const wz = camPos[2] + ((((bz - camPos[2]) % span) + span) % span) - span * 0.5;
        const gh = terrainH(wx, wz);
        const wy = gh + 0.35 + h3 * 2.6 + Math.sin(time * 0.9 + h1 * TAU) * 0.25;

        if (isDand) {
          writer.add(wx, wy, wz, 0.036, 0.036, 0.036, 0, 0, 0, 1, 1.15, 1.14, 1.08, 0.58 * vis, MAT.POLLEN, 0);
        } else if (isPoppy && h3 > 0.42) {
          const q = quatFromDirY(Math.sin(time * 2 + i), 0.5, Math.cos(time * 1.7 + i));
          writer.add(wx, wy, wz, 0.042, 0.008, 0.032, q[0], q[1], q[2], q[3], 1.1, 0.12, 0.04, 0.85 * vis, MAT.POLLEN, 0);
        } else {
          writer.add(wx, wy, wz, 0.018, 0.018, 0.018, 0, 0, 0, 1, 1.25, 1.02, 0.55, 0.48 * vis, MAT.POLLEN, 0);
        }
      }

      // Fluttering 2-wing Gaussian butterflies bobbing above sunlit blooms!
      if (nightAmt < 0.55) {
        const bfVis = 1.0 - nightAmt * 1.8;
        for (let i = 0; i < 18; i++) {
          const h1 = hash11(i * 43.1 + 1.9);
          const h2 = hash11(i * 71.7 - 9.4);
          const h3 = hash11(i * 23.3 + 5.2);
          const bt = time * (1.1 + 0.4 * h3) + h1 * TAU;
          const wx = camPos[0] + ((((h1 * 24 - camPos[0]) % 24) + 24) % 24) - 12 + Math.sin(bt) * 0.9;
          const wz = camPos[2] + ((((h2 * 24 - camPos[2]) % 24) + 24) % 24) - 12 + Math.cos(bt * 0.8) * 0.9;
          const wy = terrainH(wx, wz) + 1.25 + h3 * 1.2 + Math.sin(bt * 2.4) * 0.22;
          const flap = 0.25 + 0.75 * Math.abs(Math.sin(time * (13 + h2 * 5) + h1 * TAU));
          const bc = worldId === 1 ? [1.05, 0.88, 1.18] : worldId === 4 ? [1.18, 0.58, 0.85] : [1.18, 0.84, 0.16];
          writer.add(wx, wy, wz, 0.048 * flap, 0.032, 0.012, 0, 0, 0, 1, bc[0], bc[1], bc[2], 0.90 * bfVis, MAT.BUTTERFLY, 0);
        }
      }
    }
  }

  NS.SplatGenerator = {
    MAT,
    CHUNK_SIZE,
    SplatWriter,
    generateChunkSplats,
    generatePortalSplats,
    generateBikeSplats,
    generateParticleSplats,
  };
})(window);

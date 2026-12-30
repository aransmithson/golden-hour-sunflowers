/**
 * Real-Time Procedural 3D Gaussian Splatting WebGL2 Renderer (`SunflowerRenderer`):
 * - 100% Pure-Code 3DGS Pipeline (Zero 3D Models, Zero External .ply / Image Textures!)
 * - Streaming 8m x 8m spatial chunk atlas in 4x RGBA32F GPU textures (1024 x 128 = 131,072 splats!)
 * - Blazing-fast O(N) frustum culling + 11-bit counting sort (2048 depth buckets, back-to-front!)
 * - True 1:1 See-Through Glowing Triangular Dimensional Portals via WebGL2 Stencil Masking:
 *     1. Current World Sky + Horizon Hills
 *     2. Portal Triangle -> Stencil = 1
 *     3. Current World Splats BEHIND portal plane (stencil == 0)
 *     4. Destination World Sky + Horizon + Destination Splats BEHIND portal plane (stencil == 1)
 *     5. Glowing Triangular Portal Edge & Halo Splats (all pixels)
 *     6. Current World Splats IN FRONT OF portal plane (naturally occluding the portal!)
 *     7. First-Person Vintage Bicycle Cockpit Splats (sorted cleanly right in front of the rider!)
 *     8. 4-Level Jimenez HDR Bloom + ACES Filmic Composite -> Screen
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});
  const {
    CHUNK_SIZE,
    SplatWriter,
    generateChunkSplats,
    generatePortalSplats,
    generateBikeSplats,
    generateParticleSplats,
  } = NS.SplatGenerator;

  const TEX_W = 1024;
  const TEX_H = 128; // 128 rows * 1024 = 131,072 Gaussian splat slots!
  const CUR_CHUNK_START = 0;
  const CUR_CHUNK_ROWS  = 76;  // Rows 0..75: Current World streaming chunks
  const DEST_CHUNK_START = 76;
  const DEST_CHUNK_ROWS  = 48; // Rows 76..123: Destination World chunks visible through portal!
  const ROW_PORTAL       = 124;
  const ROW_CUR_PARTS    = 125;
  const ROW_DEST_PARTS   = 126;
  const ROW_BIKE         = 127;

  const BUCKETS = 2048;

  class ChunkPool {
    constructor(startRow, maxRows) {
      this.startRow = startRow;
      this.maxRows = maxRows;
      this.worldId = -1;
      this.density = -1;
      this.chunks = new Map(); // "cx,cz" -> { cx, cz, row, count, lastUsed }
      this.freeRows = [];
      for (let i = maxRows - 1; i >= 0; i--) this.freeRows.push(startRow + i);
      this.tickId = 0;
    }

    clear(worldId, density) {
      this.worldId = worldId;
      this.density = density;
      this.chunks.clear();
      this.freeRows.length = 0;
      for (let i = this.maxRows - 1; i >= 0; i--) this.freeRows.push(this.startRow + i);
    }

    allocateRow() {
      if (this.freeRows.length > 0) return this.freeRows.pop();
      // Evict least-recently-used chunk cleanly
      let oldestKey = null;
      let oldestTick = Infinity;
      for (const [k, info] of this.chunks.entries()) {
        if (info.lastUsed < oldestTick) {
          oldestTick = info.lastUsed;
          oldestKey = k;
        }
      }
      if (oldestKey !== null) {
        const info = this.chunks.get(oldestKey);
        this.chunks.delete(oldestKey);
        return info.row;
      }
      return this.startRow;
    }
  }

  class SunflowerRenderer {
    constructor(canvas, initialScale = 1.0, isMobile = false) {
      this.canvas = canvas;
      this.isMobile = isMobile;
      this.densityScale = isMobile ? 0.65 : 1.0;

      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });

      if (!gl) {
        throw new Error('WebGL2 is not supported in this browser or device.');
      }

      this.gl = gl;
      this.extFloat =
        gl.getExtension('EXT_color_buffer_float') ||
        gl.getExtension('EXT_color_buffer_half_float');
      this.extParallel = gl.getExtension('KHR_parallel_shader_compile');
      this.useFloatFB = Boolean(this.extFloat);

      this.startTimeMs = performance.now();
      this.ready = false;

      const post = NS.POST_SHADERS;
      this.pendingPrograms = [
        this._beginProgram('SkyBackdrop', post.FULLSCREEN_VERT, NS.buildSkyBackdropFragmentShader()),
        this._beginProgram('PortalMask', NS.PORTAL_MASK_VERT, NS.PORTAL_MASK_FRAG),
        this._beginProgram('GaussianSplat', NS.buildSplatVertexShader(), NS.buildSplatFragmentShader()),
        this._beginProgram('BloomPrefilter', post.FULLSCREEN_VERT, post.BLOOM_PREFILTER_FRAG),
        this._beginProgram('BloomDown', post.FULLSCREEN_VERT, post.BLOOM_DOWN_FRAG),
        this._beginProgram('BloomUp', post.FULLSCREEN_VERT, post.BLOOM_UP_FRAG),
        this._beginProgram('Composite', post.FULLSCREEN_VERT, post.COMPOSITE_FRAG),
      ];

      // Fullscreen triangle VAO
      this.emptyVao = gl.createVertexArray();

      // Instanced Gaussian Splat VAO (4-vertex unit quad + dynamic sorted Uint32 splat indices!)
      this.splatVao = gl.createVertexArray();
      gl.bindVertexArray(this.splatVao);

      this.quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      this.indexBufCapacity = TEX_W * TEX_H;
      this.indexBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.indexBufCapacity * 4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0);
      gl.vertexAttribDivisor(1, 1);

      gl.bindVertexArray(null);

      // 4 RGBA32F GPU Splat Atlas Textures (core WebGL2 — zero extensions needed!)
      this.texPos   = this._createSplatAtlasTex();
      this.texScale = this._createSplatAtlasTex();
      this.texQuat  = this._createSplatAtlasTex();
      this.texCol   = this._createSplatAtlasTex();

      // CPU mirror of Gaussian positions (x, y, z, matId) for blazing-fast frustum cull & bucket depth sort!
      this.cpuPos = new Float32Array(TEX_W * TEX_H * 4);
      this.tmpWriter = new SplatWriter(TEX_W);

      // Streaming chunk pools & dynamic layer counts
      this.curPool = new ChunkPool(CUR_CHUNK_START, CUR_CHUNK_ROWS);
      this.destPool = new ChunkPool(DEST_CHUNK_START, DEST_CHUNK_ROWS);
      this.portalSplatCount = 0;
      this.portalStamp = '';
      this.curPartCount = 0;
      this.destPartCount = 0;
      this.bikeSplatCount = 0;
      this.lastVisibleSplats = 0;

      // Pre-allocated zero-GC O(N) bucket radix sort buffers
      this.counts = new Int32Array(BUCKETS);
      this.offsets = new Int32Array(BUCKETS);
      this.tempKeys = new Uint16Array(TEX_W * TEX_H);
      this.tempIdx = new Uint32Array(TEX_W * TEX_H);
      this.sortedBehindCur = new Uint32Array(CUR_CHUNK_ROWS * TEX_W + TEX_W);
      this.sortedFrontCur  = new Uint32Array(CUR_CHUNK_ROWS * TEX_W + TEX_W);
      this.sortedDest      = new Uint32Array(DEST_CHUNK_ROWS * TEX_W + TEX_W);
      this.sortedPortal    = new Uint32Array(TEX_W);
      this.sortedBike      = new Uint32Array(TEX_W);

      this.renderScale = initialScale;
      this.width = 0;
      this.height = 0;
      this.canvasW = 0;
      this.canvasH = 0;
      this.fbHDR = null;
      this.fbBloom = [];

      const cw = canvas.clientWidth || window.innerWidth;
      const ch = canvas.clientHeight || window.innerHeight;
      this.resize(cw, ch, this.renderScale);
    }

    _beginProgram(label, vertSrc, fragSrc) {
      const gl = this.gl;
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, vertSrc);
      gl.compileShader(vs);

      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, fragSrc);
      gl.compileShader(fs);

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      return { label, prog, vs, fs };
    }

    _createSplatAtlasTex() {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEX_W, TEX_H, 0, gl.RGBA, gl.FLOAT, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return tex;
    }

    _uploadRow(row, writer) {
      const gl = this.gl;
      const count = writer.count;
      // Copy positions into CPU sort mirror
      const dstOff = row * TEX_W * 4;
      const pSrc = writer.pos;
      const sSrc = writer.scale;
      for (let i = 0; i < count; i++) {
        const o = i * 4;
        this.cpuPos[dstOff + o]     = pSrc[o];
        this.cpuPos[dstOff + o + 1] = pSrc[o + 1];
        this.cpuPos[dstOff + o + 2] = pSrc[o + 2];
        this.cpuPos[dstOff + o + 3] = sSrc[o + 3]; // matId
      }
      if (count === 0) return;

      // Upload single aligned row directly into all 4 RGBA32F textures!
      gl.bindTexture(gl.TEXTURE_2D, this.texPos);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, TEX_W, 1, gl.RGBA, gl.FLOAT, writer.pos);
      gl.bindTexture(gl.TEXTURE_2D, this.texScale);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, TEX_W, 1, gl.RGBA, gl.FLOAT, writer.scale);
      gl.bindTexture(gl.TEXTURE_2D, this.texQuat);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, TEX_W, 1, gl.RGBA, gl.FLOAT, writer.quat);
      gl.bindTexture(gl.TEXTURE_2D, this.texCol);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, TEX_W, 1, gl.RGBA, gl.FLOAT, writer.col);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    pollReady() {
      if (this.ready) return true;
      const gl = this.gl;

      if (this.extParallel) {
        for (const item of this.pendingPrograms) {
          if (!gl.getProgramParameter(item.prog, this.extParallel.COMPLETION_STATUS_KHR)) {
            return false;
          }
        }
      }

      const map = {};
      for (const item of this.pendingPrograms) {
        if (!gl.getProgramParameter(item.prog, gl.LINK_STATUS)) {
          const vsLog = gl.getShaderInfoLog(item.vs) || '';
          const fsLog = gl.getShaderInfoLog(item.fs) || '';
          const linkLog = gl.getProgramInfoLog(item.prog) || '';
          throw new Error(`[${item.label}] Shader compile/link failed:\n${vsLog}\n${fsLog}\n${linkLog}`);
        }
        gl.deleteShader(item.vs);
        gl.deleteShader(item.fs);
        map[item.label] = item.prog;
      }

      this.progSky = map.SkyBackdrop;
      this.progMask = map.PortalMask;
      this.progSplat = map.GaussianSplat;
      this.progBloomPre = map.BloomPrefilter;
      this.progBloomDown = map.BloomDown;
      this.progBloomUp = map.BloomUp;
      this.progComposite = map.Composite;

      this.skyU = this._getUniforms(this.progSky, [
        'uResolution', 'uTime', 'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp', 'uFov',
        'uWorldId', 'uSunDir', 'uMoonDir', 'uWind', 'uHdrMode',
      ]);

      this.maskU = this._getUniforms(this.progMask, [
        'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp', 'uFov', 'uResolution',
        'uPortalPos', 'uPortalBasis',
      ]);

      this.splatU = this._getUniforms(this.progSplat, [
        'uSplatPosTex', 'uSplatScaleTex', 'uSplatQuatTex', 'uSplatColTex',
        'uResolution', 'uTime', 'uWind', 'uFov', 'uSplatScaleBoost',
        'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp',
        'uWorldId', 'uSunDir', 'uMoonDir', 'uHdrMode',
        'uSplash', 'uLampPos', 'uLampDir', 'uLampPower',
        'uPortalPos', 'uPortalInfo',
      ]);

      this.bloomPreU = this._getUniforms(this.progBloomPre, ['uSourceTex', 'uTexelSize']);
      this.bloomDownU = this._getUniforms(this.progBloomDown, ['uSourceTex', 'uTexelSize']);
      this.bloomUpU = this._getUniforms(this.progBloomUp, ['uSourceTex', 'uTexelSize', 'uBlend']);

      this.compU = this._getUniforms(this.progComposite, [
        'uColorTex', 'uBloomTex', 'uResolution', 'uTime',
        'uCamFwd', 'uCamRight', 'uCamUp', 'uFov', 'uSunDir',
        'uExposure', 'uEnableBloom', 'uHdrMode', 'uWorldId',
      ]);

      this.ready = true;
      const ms = Math.round(performance.now() - this.startTimeMs);
      console.info(
        `[Golden Hour] 3D Gaussian Splatting WebGL2 shaders ready in ${ms} ms (HDR float=${this.useFloatFB}, mobile=${this.isMobile})`
      );
      return true;
    }

    _getUniforms(prog, names) {
      const gl = this.gl;
      const map = {};
      for (const name of names) map[name] = gl.getUniformLocation(prog, name);
      return map;
    }

    _createRenderTarget(w, h, withStencil = false) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);

      const internalFormat = this.useFloatFB ? gl.RGBA16F : gl.RGBA8;
      const type = this.useFloatFB ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      let rbo = null;
      if (withStencil) {
        rbo = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rbo);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, rbo);
      }

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE && this.useFloatFB) {
        this.useFloatFB = false;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      return { fbo, tex, rbo, w, h };
    }

    _destroyTarget(target) {
      if (!target) return;
      const gl = this.gl;
      gl.deleteFramebuffer(target.fbo);
      gl.deleteTexture(target.tex);
      if (target.rbo) gl.deleteRenderbuffer(target.rbo);
    }

    invalidateHistory() {
      // No TAA history to flush in 3DGS — instant crisp realm switches!
    }

    setDensityScale(d) {
      this.densityScale = d;
    }

    resize(cssWidth, cssHeight, renderScale = this.renderScale) {
      this.renderScale = renderScale;
      const safeW = Math.max(2, cssWidth || window.innerWidth);
      const safeH = Math.max(2, cssHeight || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
      const canvasW = Math.max(2, Math.floor(safeW * dpr));
      const canvasH = Math.max(2, Math.floor(safeH * dpr));

      // Hardware rasterized 3DGS easily renders native/high resolution on desktop & iPhone!
      let w = Math.max(64, Math.floor(safeW * Math.min(dpr, 1.75) * renderScale));
      let h = Math.max(64, Math.floor(safeH * Math.min(dpr, 1.75) * renderScale));
      const maxPixels = this.isMobile ? 1080 * 720 : 1920 * 1080;
      if (w * h > maxPixels) {
        const shrink = Math.sqrt(maxPixels / (w * h));
        w = Math.max(64, Math.floor(w * shrink));
        h = Math.max(64, Math.floor(h * shrink));
      }

      if (this.canvasW !== canvasW || this.canvasH !== canvasH) {
        this.canvas.width = canvasW;
        this.canvas.height = canvasH;
        this.canvasW = canvasW;
        this.canvasH = canvasH;
      }

      if (w === this.width && h === this.height && this.fbHDR) return;

      this.width = w;
      this.height = h;

      this._destroyTarget(this.fbHDR);
      for (const rt of this.fbBloom) this._destroyTarget(rt);
      this.fbBloom = [];

      this.fbHDR = this._createRenderTarget(w, h, true);

      let bw = Math.max(2, w >> 1);
      let bh = Math.max(2, h >> 1);
      for (let i = 0; i < 4; i++) {
        this.fbBloom.push(this._createRenderTarget(bw, bh, false));
        bw = Math.max(2, bw >> 1);
        bh = Math.max(2, bh >> 1);
      }
    }

    // Stream 8m x 8m Gaussian Splat chunks around center (focusX, focusZ)
    _updateChunkPool(pool, worldId, focusX, focusZ, fwdX, fwdZ, rSide, rBack, rFwd, maxNewPerFrame) {
      if (pool.worldId !== worldId || Math.abs(pool.density - this.densityScale) > 0.01) {
        pool.clear(worldId, this.densityScale);
      }
      pool.tickId++;

      const baseCx = Math.floor(focusX / CHUNK_SIZE);
      const baseCz = Math.floor(focusZ / CHUNK_SIZE);
      const dirZ = fwdZ >= -0.2 ? 1 : -1;

      // Mark needed chunks first so we never evict currently visible chunks
      const missing = [];
      for (let dz = -rBack; dz <= rFwd; dz++) {
        const cz = baseCz + dz * dirZ;
        const pathCx = Math.floor(NS.worldMath.pathCenterX((cz + 0.5) * CHUNK_SIZE) / CHUNK_SIZE);
        const cxCenter = Math.abs(dz) <= 1 ? baseCx : pathCx;
        for (let dx = -rSide; dx <= rSide; dx++) {
          const cx = cxCenter + dx;
          const key = `${cx},${cz}`;
          const existing = pool.chunks.get(key);
          if (existing) {
            existing.lastUsed = pool.tickId;
          } else {
            const dist2 = dx * dx + dz * dz;
            missing.push({ cx, cz, key, dist2 });
          }
        }
      }

      if (missing.length === 0) return;
      missing.sort((a, b) => a.dist2 - b.dist2);

      // Build closest missing chunks immediately (unlimited on world reset/cold start, throttled while riding!)
      const limit = pool.chunks.size < 12 ? missing.length : maxNewPerFrame;
      for (let i = 0; i < Math.min(limit, missing.length); i++) {
        const m = missing[i];
        const row = pool.allocateRow();
        generateChunkSplats(m.cx, m.cz, worldId, this.tmpWriter, this.densityScale);
        this._uploadRow(row, this.tmpWriter);
        pool.chunks.set(m.key, {
          cx: m.cx,
          cz: m.cz,
          row,
          count: this.tmpWriter.count,
          lastUsed: pool.tickId,
        });
      }
    }

    // O(N) 11-bit Bucket Counting Sort (back-to-front by camera-space depth!)
    _sortRowRanges(rowList, camPos, camFwd, camRight, maxTanX, outArray, portalFilter = null) {
      const counts = this.counts;
      const offsets = this.offsets;
      const tempKeys = this.tempKeys;
      const tempIdx = this.tempIdx;
      const cpuPos = this.cpuPos;

      counts.fill(0);

      const cx = camPos[0], cy = camPos[1], cz = camPos[2];
      const fx = camFwd[0], fy = camFwd[1], fz = camFwd[2];
      const rx = camRight[0], ry = camRight[1], rz = camRight[2];

      const usePortal = portalFilter !== null;
      const px = usePortal ? portalFilter.px : 0;
      const pz = usePortal ? portalFilter.pz : 0;
      const pfx = usePortal ? portalFilter.pfx : 0;
      const pfz = usePortal ? portalFilter.pfz : 0;
      const wantSign = usePortal ? portalFilter.wantSign : 0; // +1 = same side as cam (front), -1 = far side (behind)

      let visCount = 0;
      for (let r = 0; r < rowList.length; r++) {
        const entry = rowList[r];
        const baseIdx = entry.row * TEX_W;
        const n = entry.count;
        for (let i = 0; i < n; i++) {
          const splatId = baseIdx + i;
          const o = splatId * 4;
          const wx = cpuPos[o];
          const wy = cpuPos[o + 1];
          const wz = cpuPos[o + 2];

          if (usePortal) {
            const side = (wx - px) * pfx + (wz - pz) * pfz;
            if (wantSign > 0) {
              if (side < -0.02) continue;
            } else {
              if (side >= 0.02) continue;
            }
          }

          const dx = wx - cx, dy = wy - cy, dz = wz - cz;
          const vz = dx * fx + dy * fy + dz * fz;
          if (vz < 0.04 || vz > 62.0) continue;

          // Fast horizontal frustum rejection (huge overdraw & sort speedup!)
          const vx = dx * rx + dy * ry + dz * rz;
          if (Math.abs(vx) > vz * maxTanX + 1.45) continue;

          // Back-to-front non-linear depth quantization (high precision close to rider!)
          let b = (BUCKETS - 1) - ((Math.sqrt(vz * 0.01613) * (BUCKETS - 1)) | 0);
          if (b < 0) b = 0;
          else if (b >= BUCKETS) b = BUCKETS - 1;

          counts[b]++;
          tempKeys[visCount] = b;
          tempIdx[visCount] = splatId;
          visCount++;
        }
      }

      if (visCount === 0) return 0;

      let acc = 0;
      for (let b = 0; b < BUCKETS; b++) {
        offsets[b] = acc;
        acc += counts[b];
      }

      for (let i = 0; i < visCount; i++) {
        const b = tempKeys[i];
        outArray[offsets[b]++] = tempIdx[i];
      }

      return visCount;
    }

    _drawSkyBackdrop(state, worldId, sunDir, moonDir) {
      const gl = this.gl;
      gl.disable(gl.BLEND);
      gl.useProgram(this.progSky);
      gl.bindVertexArray(this.emptyVao);
      const su = this.skyU;
      gl.uniform2f(su.uResolution, this.width, this.height);
      gl.uniform1f(su.uTime, state.time);
      gl.uniform3fv(su.uCamPos, state.camPos);
      gl.uniform3fv(su.uCamFwd, state.camFwd);
      gl.uniform3fv(su.uCamRight, state.camRight);
      gl.uniform3fv(su.uCamUp, state.camUp);
      gl.uniform1f(su.uFov, state.fov);
      gl.uniform1i(su.uWorldId, worldId);
      gl.uniform3fv(su.uSunDir, sunDir);
      gl.uniform3fv(su.uMoonDir, moonDir);
      gl.uniform1f(su.uWind, state.wind);
      gl.uniform1i(su.uHdrMode, this.useFloatFB ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    _bindSplatProgram(state, worldId, sunDir, moonDir, scaleBoost = 1.0) {
      const gl = this.gl;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.progSplat);
      gl.bindVertexArray(this.splatVao);

      const u = this.splatU;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texPos);   gl.uniform1i(u.uSplatPosTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texScale); gl.uniform1i(u.uSplatScaleTex, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texQuat);  gl.uniform1i(u.uSplatQuatTex, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.texCol);   gl.uniform1i(u.uSplatColTex, 3);

      gl.uniform2f(u.uResolution, this.width, this.height);
      gl.uniform1f(u.uTime, state.time);
      gl.uniform1f(u.uWind, state.wind);
      gl.uniform1f(u.uFov, state.fov);
      gl.uniform1f(u.uSplatScaleBoost, scaleBoost);
      gl.uniform3fv(u.uCamPos, state.camPos);
      gl.uniform3fv(u.uCamFwd, state.camFwd);
      gl.uniform3fv(u.uCamRight, state.camRight);
      gl.uniform3fv(u.uCamUp, state.camUp);
      gl.uniform1i(u.uWorldId, worldId);
      gl.uniform3fv(u.uSunDir, sunDir);
      gl.uniform3fv(u.uMoonDir, moonDir);
      gl.uniform1i(u.uHdrMode, this.useFloatFB ? 1 : 0);
      gl.uniform4fv(u.uSplash, state.splash);
      gl.uniform3fv(u.uLampPos, state.lampPos);
      gl.uniform3fv(u.uLampDir, state.lampDir);
      gl.uniform1f(u.uLampPower, state.lampPower);
      gl.uniform3fv(u.uPortalPos, state.portalPos);
      gl.uniform4fv(u.uPortalInfo, state.portalInfo);
    }

    _drawSortedSplats(indexArray, count) {
      if (count <= 0) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, indexArray.subarray(0, count));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    render(state) {
      if (!this.ready) return;
      const gl = this.gl;
      const {
        time, camPos, camFwd, camRight, camUp, fov,
        worldId, sunDir, moonDir, wind, exposure, enableBloom,
        bikeOrigin, bikeFwd, bikeRight, bikeUp, bikeParams,
        lampPower, portalPos, portalBasis, portalInfo, destSunDir, destMoonDir,
      } = state;

      // 1. Stream Current World 6m x 6m Gaussian Splat chunks!
      const rSide = this.isMobile ? 2 : 3;
      const rBack = this.isMobile ? 1 : 2;
      const rFwd  = this.isMobile ? 6 : 7;
      this._updateChunkPool(this.curPool, worldId, camPos[0], camPos[2], camFwd[0], camFwd[2], rSide, rBack, rFwd, 6);

      // 2. Check if Glowing Triangular Portal is active & visible in front of camera
      const portalDist = Math.hypot(portalPos[0] - camPos[0], portalPos[2] - camPos[2]);
      const portalActive = portalInfo[0] > 0.5 && portalInfo[2] > 0.02 && portalDist < 120.0;
      const destWorld = Math.round(portalInfo[1]);

      if (portalActive) {
        // Stream Destination World chunks centered just beyond the portal so you see straight through!
        const dSide = this.isMobile ? 2 : 2;
        this._updateChunkPool(this.destPool, destWorld, portalPos[0], portalPos[2], camFwd[0], camFwd[2], dSide, 2, 5, 5);

        const pStamp = `${portalPos[0].toFixed(2)},${portalPos[2].toFixed(2)},${destWorld},${portalInfo[2].toFixed(2)}`;
        if (pStamp !== this.portalStamp) {
          this.portalStamp = pStamp;
          generatePortalSplats(portalPos, portalBasis, destWorld, portalInfo[2], this.tmpWriter);
          this.portalSplatCount = this.tmpWriter.count;
          this._uploadRow(ROW_PORTAL, this.tmpWriter);
        }
      } else {
        this.portalSplatCount = 0;
      }

      // 3. Update dynamic Living Particle Splats (fireflies, glowing alien spores, petals, wish seeds!)
      const nightAmt = worldId === 2 ? 1.0 : Math.max(0, Math.min(1, (0.06 - sunDir[1]) / 0.16));
      generateParticleSplats(camPos, worldId, nightAmt, time, wind, this.tmpWriter);
      this.curPartCount = this.tmpWriter.count;
      this._uploadRow(ROW_CUR_PARTS, this.tmpWriter);

      if (portalActive && portalDist < 65.0) {
        const destNight = destWorld === 2 ? 1.0 : Math.max(0, Math.min(1, (0.06 - destSunDir[1]) / 0.16));
        generateParticleSplats(portalPos, destWorld, destNight, time, wind, this.tmpWriter);
        this.destPartCount = this.tmpWriter.count;
        this._uploadRow(ROW_DEST_PARTS, this.tmpWriter);
      } else {
        this.destPartCount = 0;
      }

      // 4. Update First-Person Vintage Bicycle Cockpit Splats
      generateBikeSplats(bikeOrigin, bikeFwd, bikeRight, bikeUp, bikeParams, lampPower, this.tmpWriter);
      this.bikeSplatCount = this.tmpWriter.count;
      this._uploadRow(ROW_BIKE, this.tmpWriter);

      // Collect row ranges for sorting
      const curRows = [];
      for (const info of this.curPool.chunks.values()) curRows.push(info);
      if (this.curPartCount > 0) curRows.push({ row: ROW_CUR_PARTS, count: this.curPartCount });

      const aspect = this.width / Math.max(this.height, 1);
      const maxTanX = aspect * Math.tan(0.5 * fov) * 1.15;

      // Determine camera side relative to portal plane (supports BOTH front & back viewing!)
      let pFx = portalBasis[0], pFz = portalBasis[1];
      const pFl = Math.hypot(pFx, pFz) || 1;
      pFx /= pFl; pFz /= pFl;
      const camPlaneSide = (camPos[0] - portalPos[0]) * pFx + (camPos[2] - portalPos[2]) * pFz;
      const camSign = camPlaneSide >= 0 ? 1.0 : -1.0;
      // Oriented normal pointing FROM portal TOWARD camera side
      const pfFront = { px: portalPos[0], pz: portalPos[2], pfx: pFx * camSign, pfz: pFz * camSign, wantSign: +1 };
      const pfBehind = { px: portalPos[0], pz: portalPos[2], pfx: pFx * camSign, pfz: pFz * camSign, wantSign: -1 };

      // 5. O(N) Depth-Sort Splats Back-to-Front!
      let countBehindCur = 0;
      let countFrontCur = 0;
      let countDest = 0;
      let countPortal = 0;

      if (portalActive) {
        countBehindCur = this._sortRowRanges(curRows, camPos, camFwd, camRight, maxTanX, this.sortedBehindCur, pfBehind);
        countFrontCur  = this._sortRowRanges(curRows, camPos, camFwd, camRight, maxTanX, this.sortedFrontCur, pfFront);

        const destRows = [];
        for (const info of this.destPool.chunks.values()) destRows.push(info);
        if (this.destPartCount > 0) destRows.push({ row: ROW_DEST_PARTS, count: this.destPartCount });
        countDest = this._sortRowRanges(destRows, camPos, camFwd, camRight, maxTanX, this.sortedDest, pfBehind);

        countPortal = this._sortRowRanges([{ row: ROW_PORTAL, count: this.portalSplatCount }], camPos, camFwd, camRight, maxTanX, this.sortedPortal, null);
      } else {
        countFrontCur = this._sortRowRanges(curRows, camPos, camFwd, camRight, maxTanX, this.sortedFrontCur, null);
      }

      const countBike = this._sortRowRanges([{ row: ROW_BIKE, count: this.bikeSplatCount }], camPos, camFwd, camRight, maxTanX * 1.4, this.sortedBike, null);
      this.lastVisibleSplats = countBehindCur + countFrontCur + countDest + countPortal + countBike;

      // =====================================================================
      // GPU MULTI-PASS 3D GAUSSIAN SPLATTING + STENCIL SEE-THROUGH PORTAL!
      // =====================================================================
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbHDR.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);

      gl.clearStencil(0);
      gl.clear(gl.STENCIL_BUFFER_BIT);

      // PASS 1: Current World Sky + Distant Rolling Horizon Hills
      gl.disable(gl.STENCIL_TEST);
      this._drawSkyBackdrop(state, worldId, sunDir, moonDir);

      if (portalActive) {
        // PASS 2: Rasterize the exact 3-vertex Portal Triangle into Stencil = 1 (color write OFF)
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        gl.stencilMask(0xff);
        gl.colorMask(false, false, false, false);
        gl.disable(gl.BLEND);

        gl.useProgram(this.progMask);
        gl.bindVertexArray(this.emptyVao);
        const mu = this.maskU;
        gl.uniform3fv(mu.uCamPos, camPos);
        gl.uniform3fv(mu.uCamFwd, camFwd);
        gl.uniform3fv(mu.uCamRight, camRight);
        gl.uniform3fv(mu.uCamUp, camUp);
        gl.uniform1f(mu.uFov, fov);
        gl.uniform2f(mu.uResolution, this.width, this.height);
        gl.uniform3fv(mu.uPortalPos, portalPos);
        gl.uniform4fv(mu.uPortalBasis, portalBasis);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.colorMask(true, true, true, true);
        gl.stencilMask(0x00);

        // PASS 3: Current World 3D Gaussian Splats BEHIND portal plane -> ONLY outside triangle (stencil == 0)
        gl.stencilFunc(gl.EQUAL, 0, 0xff);
        this._bindSplatProgram(state, worldId, sunDir, moonDir, 1.0);
        this._drawSortedSplats(this.sortedBehindCur, countBehindCur);

        // PASS 4: Destination World Sky + Horizon + 3D Gaussian Splats -> ONLY inside triangle (stencil == 1)!
        gl.stencilFunc(gl.EQUAL, 1, 0xff);
        this._drawSkyBackdrop(state, destWorld, destSunDir, destMoonDir);
        this._bindSplatProgram(state, destWorld, destSunDir, destMoonDir, 1.0);
        this._drawSortedSplats(this.sortedDest, countDest);

        // PASS 5: Glowing Triangular Portal Edge & Aura Splats (visible across the seam!)
        gl.disable(gl.STENCIL_TEST);
        this._bindSplatProgram(state, worldId, sunDir, moonDir, 1.0);
        this._drawSortedSplats(this.sortedPortal, countPortal);
      }

      // PASS 6: Current World 3D Gaussian Splats IN FRONT OF portal plane (naturally occlude the triangle!)
      gl.disable(gl.STENCIL_TEST);
      this._bindSplatProgram(state, worldId, sunDir, moonDir, 1.0);
      this._drawSortedSplats(this.sortedFrontCur, countFrontCur);

      // PASS 7: First-Person Vintage Bicycle Cockpit 3D Gaussian Splats!
      this._drawSortedSplats(this.sortedBike, countBike);

      // =====================================================================
      // PASS 8: 4-Level Jimenez HDR Bloom Pyramid
      // =====================================================================
      gl.bindVertexArray(this.emptyVao);
      gl.disable(gl.BLEND);
      if (enableBloom) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbBloom[0].fbo);
        gl.viewport(0, 0, this.fbBloom[0].w, this.fbBloom[0].h);
        gl.useProgram(this.progBloomPre);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.fbHDR.tex);
        gl.uniform1i(this.bloomPreU.uSourceTex, 0);
        gl.uniform2f(this.bloomPreU.uTexelSize, 1.0 / this.width, 1.0 / this.height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.useProgram(this.progBloomDown);
        for (let i = 1; i < this.fbBloom.length; i++) {
          const src = this.fbBloom[i - 1];
          const dst = this.fbBloom[i];
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
          gl.viewport(0, 0, dst.w, dst.h);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, src.tex);
          gl.uniform1i(this.bloomDownU.uSourceTex, 0);
          gl.uniform2f(this.bloomDownU.uTexelSize, 1.0 / src.w, 1.0 / src.h);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        gl.useProgram(this.progBloomUp);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = this.fbBloom.length - 1; i >= 1; i--) {
          const src = this.fbBloom[i];
          const dst = this.fbBloom[i - 1];
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
          gl.viewport(0, 0, dst.w, dst.h);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, src.tex);
          gl.uniform1i(this.bloomUpU.uSourceTex, 0);
          gl.uniform2f(this.bloomUpU.uTexelSize, 1.0 / src.w, 1.0 / src.h);
          gl.uniform1f(this.bloomUpU.uBlend, 0.74);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.disable(gl.BLEND);
      }

      // =====================================================================
      // PASS 9: Filmic ACES Composite -> Screen
      // =====================================================================
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvasW, this.canvasH);
      gl.useProgram(this.progComposite);

      const cu = this.compU;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fbHDR.tex);
      gl.uniform1i(cu.uColorTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.fbBloom[0].tex);
      gl.uniform1i(cu.uBloomTex, 1);

      gl.uniform2f(cu.uResolution, this.canvasW, this.canvasH);
      gl.uniform1f(cu.uTime, time);
      gl.uniform3fv(cu.uCamFwd, camFwd);
      gl.uniform3fv(cu.uCamRight, camRight);
      gl.uniform3fv(cu.uCamUp, camUp);
      gl.uniform1f(cu.uFov, fov);
      gl.uniform3fv(cu.uSunDir, sunDir);
      gl.uniform1f(cu.uExposure, exposure);
      gl.uniform1i(cu.uEnableBloom, enableBloom ? 1 : 0);
      gl.uniform1i(cu.uHdrMode, this.useFloatFB ? 1 : 0);
      gl.uniform1i(cu.uWorldId, worldId);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  NS.SunflowerRenderer = SunflowerRenderer;
})(window);

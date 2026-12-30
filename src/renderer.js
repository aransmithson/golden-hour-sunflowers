/**
 * Modular 6-Pass Pure-Math WebGL2 Engine (`SunflowerRenderer`):
 *   Pass 1: SceneWorld     — 3 Worlds (Sunflowers, Lavender, Alien Bioluminescence) + See-Through Triangular Portals
 *   Pass 2: VolumetricPass — Half-Res Portal Glow Halo, God-Rays, Fireflies, Alien Spores & Butterflies
 *   Pass 3: BikeOverlay    — Chrome Handlebars, Woven Wicker Basket & Multi-World Sky Reflections
 *   Pass 4: TAA            — Exact Depth Reprojection + Infinite-Sky Spherical Wrap (iPhone-safe!)
 *   Pass 5: Jimenez Bloom  — 4-Level HDR Golden, Portal & Bioluminescent Glow Pyramid
 *   Pass 6: Filmic Output  — Optical Sun Veil (daylight Earth only), ACES Tonemapping & sRGB
 */
(function (global) {
  'use strict';

  const NS = (global.Sunflowers = global.Sunflowers || {});

  function halton(index, base) {
    let f = 1.0;
    let r = 0.0;
    let i = index;
    while (i > 0) {
      f /= base;
      r += f * (i % base);
      i = Math.floor(i / base);
    }
    return r;
  }

  const HALTON_JITTER = Array.from({ length: 16 }, (_, idx) => {
    const n = idx + 1;
    return [halton(n, 2) - 0.5, halton(n, 3) - 0.5];
  });

  class SunflowerRenderer {
    constructor(canvas, initialScale = 0.85, isMobile = false) {
      this.canvas = canvas;
      this.isMobile = isMobile;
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

      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);

      const post = NS.POST_SHADERS;
      this.post = post;
      this.startTimeMs = performance.now();
      this.ready = false;

      this.worldProgs = new Map();
      this.worldPending = new Map();
      this.lastReadyWorldId = 0;

      // Only compile World 0 (Sunflower Valley) as split Trace + Shade upfront -> ~2s cold startup!
      // All other realms compile non-blocking on demand via KHR_parallel_shader_compile.
      this.pendingPrograms = [
        this._beginProgram('SceneTrace_0', post.FULLSCREEN_VERT, NS.buildSceneTraceFragmentShader(0)),
        this._beginProgram('SceneShade_0', post.FULLSCREEN_VERT, NS.buildSceneShadeFragmentShader(0)),
        this._beginProgram('Volumetric', post.FULLSCREEN_VERT, NS.buildVolumetricFragmentShader()),
        this._beginProgram('BikeOverlay', post.FULLSCREEN_VERT, NS.buildBikeOverlayFragmentShader()),
        this._beginProgram('TAA', post.FULLSCREEN_VERT, post.TAA_FRAG),
        this._beginProgram('BloomPrefilter', post.FULLSCREEN_VERT, post.BLOOM_PREFILTER_FRAG),
        this._beginProgram('BloomDown', post.FULLSCREEN_VERT, post.BLOOM_DOWN_FRAG),
        this._beginProgram('BloomUp', post.FULLSCREEN_VERT, post.BLOOM_UP_FRAG),
        this._beginProgram('Composite', post.FULLSCREEN_VERT, post.COMPOSITE_FRAG),
      ];

      this.renderScale = initialScale;
      this.width = 0;
      this.height = 0;
      this.volW = 0;
      this.volH = 0;
      this.canvasW = 0;
      this.canvasH = 0;

      this.frameCount = 0;
      this.historyIndex = 0;
      this.resetHistory = true;

      this.prevCam = null;
      this.fbGbuf = null;
      this.fbWorld = null;
      this.fbVol = null;
      this.fbScene = null;
      this.fbHistory = [null, null];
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

      this.worldProgs.set(0, this._wrapWorldPair(map.SceneTrace_0, map.SceneShade_0));
      this.progVol = map.Volumetric;
      this.progBike = map.BikeOverlay;
      this.progTAA = map.TAA;
      this.progBloomPre = map.BloomPrefilter;
      this.progBloomDown = map.BloomDown;
      this.progBloomUp = map.BloomUp;
      this.progComposite = map.Composite;

      this.volU = this._getUniforms(this.progVol, [
        'uWorldTex', 'uResolution', 'uTime', 'uFrame',
        'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp', 'uFov',
        'uWorldId', 'uSunDir', 'uMoonDir', 'uWind', 'uHdrMode',
        'uPortalPos', 'uPortalBasis', 'uPortalInfo', 'uDestSunDir', 'uDestMoonDir',
      ]);

      this.bikeU = this._getUniforms(this.progBike, [
        'uWorldTex', 'uVolTex', 'uResolution', 'uTime', 'uFrame', 'uJitter',
        'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp', 'uFov',
        'uWorldId', 'uSunDir', 'uMoonDir', 'uWind', 'uHdrMode',
        'uBikeOrigin', 'uBikeFwd', 'uBikeRight', 'uBikeUp', 'uBikeParams',
        'uLampPower',
      ]);

      this.taaU = this._getUniforms(this.progTAA, [
        'uSceneTex', 'uHistoryTex', 'uResolution', 'uFov',
        'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp',
        'uPrevCamPos', 'uPrevCamFwd', 'uPrevCamRight', 'uPrevCamUp',
        'uResetHistory', 'uEnableTAA', 'uHdrMode',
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
        `[Golden Hour] Split G-Buffer WebGL2 shaders ready in ${ms} ms (HDR float=${this.useFloatFB}, mobile=${this.isMobile})`
      );
      return true;
    }

    _wrapWorldPair(traceProg, shadeProg) {
      return {
        traceProg,
        traceU: this._getUniforms(traceProg, [
          'uPrevWorldTex', 'uPortalPass',
          'uResolution', 'uTime', 'uFrame', 'uJitter',
          'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp', 'uFov',
          'uSunDir', 'uWind', 'uHdrMode',
          'uPortalPos', 'uPortalBasis', 'uPortalInfo',
        ]),
        shadeProg,
        shadeU: this._getUniforms(shadeProg, [
          'uGbufTex', 'uPrevWorldTex', 'uPortalPass', 'uPortalDestReady',
          'uResolution', 'uTime', 'uFrame', 'uJitter',
          'uCamPos', 'uCamFwd', 'uCamRight', 'uCamUp', 'uFov',
          'uWorldId', 'uSunDir', 'uMoonDir', 'uWind', 'uHdrMode',
          'uSplash', 'uLampPos', 'uLampDir', 'uLampPower',
          'uPortalPos', 'uPortalBasis', 'uPortalInfo', 'uDestSunDir', 'uDestMoonDir',
        ]),
      };
    }

    _ensureWorldProgram(worldId) {
      const wid = Math.max(0, Math.min(6, worldId | 0));
      if (this.worldProgs.has(wid)) return this.worldProgs.get(wid);

      const gl = this.gl;
      let pair = this.worldPending.get(wid);
      if (!pair) {
        pair = {
          trace: this._beginProgram(`SceneTrace_${wid}`, this.post.FULLSCREEN_VERT, NS.buildSceneTraceFragmentShader(wid)),
          shade: this._beginProgram(`SceneShade_${wid}`, this.post.FULLSCREEN_VERT, NS.buildSceneShadeFragmentShader(wid)),
        };
        this.worldPending.set(wid, pair);
      }

      if (this.extParallel) {
        if (
          !gl.getProgramParameter(pair.trace.prog, this.extParallel.COMPLETION_STATUS_KHR) ||
          !gl.getProgramParameter(pair.shade.prog, this.extParallel.COMPLETION_STATUS_KHR)
        ) {
          return null;
        }
      }

      this.worldPending.delete(wid);
      for (const item of [pair.trace, pair.shade]) {
        if (!gl.getProgramParameter(item.prog, gl.LINK_STATUS)) {
          const fsLog = gl.getShaderInfoLog(item.fs) || '';
          const linkLog = gl.getProgramInfoLog(item.prog) || '';
          console.error(`[${item.label}] Compile/link failed:\n${fsLog}\n${linkLog}`);
          gl.deleteShader(pair.trace.vs); gl.deleteShader(pair.trace.fs); gl.deleteProgram(pair.trace.prog);
          gl.deleteShader(pair.shade.vs); gl.deleteShader(pair.shade.fs); gl.deleteProgram(pair.shade.prog);
          return null;
        }
      }
      gl.deleteShader(pair.trace.vs); gl.deleteShader(pair.trace.fs);
      gl.deleteShader(pair.shade.vs); gl.deleteShader(pair.shade.fs);

      const wrapped = this._wrapWorldPair(pair.trace.prog, pair.shade.prog);
      this.worldProgs.set(wid, wrapped);
      this.resetHistory = true;
      console.info(`[Golden Hour] Realm #${wid} split shaders ready`);
      return wrapped;
    }

    _runRealmPass(pair, targetFbo, prevWorldTex, state, hdrFlag, jitter, passIdx, destReadyFlag, sunVec, moonVec, activeWid) {
      const gl = this.gl;

      // Step 1: Trace -> fbGbuf
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbGbuf.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(pair.traceProg);
      const tu = pair.traceU;
      if (prevWorldTex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, prevWorldTex);
        gl.uniform1i(tu.uPrevWorldTex, 0);
      }
      gl.uniform1i(tu.uPortalPass, passIdx);
      gl.uniform2f(tu.uResolution, this.width, this.height);
      gl.uniform1f(tu.uTime, state.time);
      gl.uniform1i(tu.uFrame, this.frameCount);
      gl.uniform2f(tu.uJitter, jitter[0], jitter[1]);
      gl.uniform3fv(tu.uCamPos, state.camPos);
      gl.uniform3fv(tu.uCamFwd, state.camFwd);
      gl.uniform3fv(tu.uCamRight, state.camRight);
      gl.uniform3fv(tu.uCamUp, state.camUp);
      gl.uniform1f(tu.uFov, state.fov);
      gl.uniform3fv(tu.uSunDir, sunVec);
      gl.uniform1f(tu.uWind, state.wind);
      gl.uniform1i(tu.uHdrMode, hdrFlag);
      gl.uniform3fv(tu.uPortalPos, state.portalPos);
      gl.uniform4fv(tu.uPortalBasis, state.portalBasis);
      gl.uniform4fv(tu.uPortalInfo, state.portalInfo);
      this._drawFullscreen();

      // Step 2: Shade (reads fbGbuf + optional prevWorldTex) -> targetFbo
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(pair.shadeProg);
      const su = pair.shadeU;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fbGbuf.tex);
      gl.uniform1i(su.uGbufTex, 0);
      if (prevWorldTex) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, prevWorldTex);
        gl.uniform1i(su.uPrevWorldTex, 1);
      }
      gl.uniform1i(su.uPortalPass, passIdx);
      gl.uniform1i(su.uPortalDestReady, destReadyFlag);
      gl.uniform2f(su.uResolution, this.width, this.height);
      gl.uniform1f(su.uTime, state.time);
      gl.uniform1i(su.uFrame, this.frameCount);
      gl.uniform2f(su.uJitter, jitter[0], jitter[1]);
      gl.uniform3fv(su.uCamPos, state.camPos);
      gl.uniform3fv(su.uCamFwd, state.camFwd);
      gl.uniform3fv(su.uCamRight, state.camRight);
      gl.uniform3fv(su.uCamUp, state.camUp);
      gl.uniform1f(su.uFov, state.fov);
      gl.uniform1i(su.uWorldId, activeWid);
      gl.uniform3fv(su.uSunDir, sunVec);
      gl.uniform3fv(su.uMoonDir, moonVec);
      gl.uniform1f(su.uWind, state.wind);
      gl.uniform1i(su.uHdrMode, hdrFlag);
      gl.uniform4fv(su.uSplash, state.splash);
      gl.uniform3fv(su.uLampPos, state.lampPos);
      gl.uniform3fv(su.uLampDir, state.lampDir);
      gl.uniform1f(su.uLampPower, state.lampPower);
      gl.uniform3fv(su.uPortalPos, state.portalPos);
      gl.uniform4fv(su.uPortalBasis, state.portalBasis);
      gl.uniform4fv(su.uPortalInfo, state.portalInfo);
      gl.uniform3fv(su.uDestSunDir, state.destSunDir);
      gl.uniform3fv(su.uDestMoonDir, state.destMoonDir);
      this._drawFullscreen();
    }

    _getUniforms(prog, names) {
      const gl = this.gl;
      const map = {};
      for (const name of names) map[name] = gl.getUniformLocation(prog, name);
      return map;
    }

    _createRenderTarget(w, h, nearest = false) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);

      const internalFormat = this.useFloatFB ? gl.RGBA16F : gl.RGBA8;
      const type = this.useFloatFB ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      const filter = nearest ? gl.NEAREST : gl.LINEAR;
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE && this.useFloatFB) {
        this.useFloatFB = false;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { fbo, tex, w, h };
    }

    _destroyTarget(target) {
      if (!target) return;
      const gl = this.gl;
      gl.deleteFramebuffer(target.fbo);
      gl.deleteTexture(target.tex);
    }

    invalidateHistory() {
      this.resetHistory = true;
    }

    resize(cssWidth, cssHeight, renderScale = this.renderScale) {
      this.renderScale = renderScale;
      const safeW = Math.max(2, cssWidth || window.innerWidth);
      const safeH = Math.max(2, cssHeight || window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
      const canvasW = Math.max(2, Math.floor(safeW * dpr));
      const canvasH = Math.max(2, Math.floor(safeH * dpr));

      const baseScale = renderScale * Math.min(dpr, this.isMobile ? 1.0 : 1.25);
      let w = Math.max(64, Math.floor(safeW * baseScale));
      let h = Math.max(64, Math.floor(safeH * baseScale));
      const budgetBase = this.isMobile ? 840 * 480 : 1536 * 864;
      const refScale = this.isMobile ? 0.60 : 0.85;
      const maxPixels = Math.round(budgetBase * Math.pow(renderScale / refScale, 2));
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

      if (w === this.width && h === this.height && this.fbWorld) return;

      this.width = w;
      this.height = h;
      this.volW = Math.max(32, w >> 1);
      this.volH = Math.max(32, h >> 1);

      this._destroyTarget(this.fbGbuf);
      this._destroyTarget(this.fbWorld);
      this._destroyTarget(this.fbVol);
      this._destroyTarget(this.fbScene);
      this._destroyTarget(this.fbHistory[0]);
      this._destroyTarget(this.fbHistory[1]);
      for (const rt of this.fbBloom) this._destroyTarget(rt);
      this.fbBloom = [];

      this.fbGbuf = this._createRenderTarget(w, h, true);
      this.fbWorld = this._createRenderTarget(w, h);
      this.fbVol = this._createRenderTarget(this.volW, this.volH);
      this.fbScene = this._createRenderTarget(w, h);
      this.fbHistory[0] = this._createRenderTarget(w, h);
      this.fbHistory[1] = this._createRenderTarget(w, h);

      let bw = Math.max(2, w >> 1);
      let bh = Math.max(2, h >> 1);
      for (let i = 0; i < 4; i++) {
        this.fbBloom.push(this._createRenderTarget(bw, bh));
        bw = Math.max(2, bw >> 1);
        bh = Math.max(2, bh >> 1);
      }

      this.resetHistory = true;
    }

    _drawFullscreen() {
      this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    }

    render(state) {
      if (!this.ready) return;

      const gl = this.gl;
      const {
        time, camPos, camFwd, camRight, camUp, fov,
        worldId, sunDir, moonDir, wind, exposure, enableTAA, enableBloom,
        bikeOrigin, bikeFwd, bikeRight, bikeUp, bikeParams,
        splash, lampPos, lampDir, lampPower,
        portalPos, portalBasis, portalInfo, destSunDir, destMoonDir,
      } = state;

      const hdrFlag = this.useFloatFB ? 1 : 0;
      const jitter = enableTAA
        ? HALTON_JITTER[this.frameCount % HALTON_JITTER.length]
        : [0.0, 0.0];

      gl.bindVertexArray(this.vao);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      // Ensure current realm & active portal destination realm shaders are compiled (non-blocking!)
      const activeProg = this._ensureWorldProgram(worldId) || this.worldProgs.get(this.lastReadyWorldId) || this.worldProgs.get(0);
      if (this.worldProgs.has(worldId)) this.lastReadyWorldId = worldId;

      const portalActive = portalInfo[0] > 0.5 && portalInfo[2] > 0.02;
      const destWorldId = Math.max(0, Math.min(6, Math.round(portalInfo[1])));
      const destProg = portalActive ? this._ensureWorldProgram(destWorldId) : null;
      const runPortalSubPass = Boolean(portalActive && destProg);

      // PASS 1A: Primary Realm World (Trace -> G-Buffer -> Shade!)
      const primaryTarget = runPortalSubPass ? this.fbScene : this.fbWorld;
      this._runRealmPass(
        activeProg, primaryTarget, null, state, hdrFlag, jitter,
        0, runPortalSubPass ? 1 : 0, sunDir, moonDir, worldId
      );

      // PASS 1B: See-Through Glowing Triangular Portal Destination Realm (traces ONLY open portal pixels!)
      if (runPortalSubPass) {
        this._runRealmPass(
          destProg, this.fbWorld, primaryTarget.tex, state, hdrFlag, jitter,
          1, 1, destSunDir, destMoonDir, destWorldId
        );
      }

      // PASS 2: Half-Res Volumetric Rays, Portal Glow Halo, Fireflies & Alien Spores
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbVol.fbo);
      gl.viewport(0, 0, this.volW, this.volH);
      gl.useProgram(this.progVol);

      const vu = this.volU;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fbWorld.tex);
      gl.uniform1i(vu.uWorldTex, 0);
      gl.uniform2f(vu.uResolution, this.volW, this.volH);
      gl.uniform1f(vu.uTime, time);
      gl.uniform1i(vu.uFrame, this.frameCount);
      gl.uniform3fv(vu.uCamPos, camPos);
      gl.uniform3fv(vu.uCamFwd, camFwd);
      gl.uniform3fv(vu.uCamRight, camRight);
      gl.uniform3fv(vu.uCamUp, camUp);
      gl.uniform1f(vu.uFov, fov);
      gl.uniform1i(vu.uWorldId, worldId);
      gl.uniform3fv(vu.uSunDir, sunDir);
      gl.uniform3fv(vu.uMoonDir, moonDir);
      gl.uniform1f(vu.uWind, wind);
      gl.uniform1i(vu.uHdrMode, hdrFlag);
      gl.uniform3fv(vu.uPortalPos, portalPos);
      gl.uniform4fv(vu.uPortalBasis, portalBasis);
      gl.uniform4fv(vu.uPortalInfo, portalInfo);
      gl.uniform3fv(vu.uDestSunDir, destSunDir);
      gl.uniform3fv(vu.uDestMoonDir, destMoonDir);
      this._drawFullscreen();

      // PASS 3: Dedicated BikeOverlay
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbScene.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(this.progBike);

      const bu = this.bikeU;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fbWorld.tex);
      gl.uniform1i(bu.uWorldTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.fbVol.tex);
      gl.uniform1i(bu.uVolTex, 1);

      gl.uniform2f(bu.uResolution, this.width, this.height);
      gl.uniform1f(bu.uTime, time);
      gl.uniform1i(bu.uFrame, this.frameCount);
      gl.uniform2f(bu.uJitter, jitter[0], jitter[1]);
      gl.uniform3fv(bu.uCamPos, camPos);
      gl.uniform3fv(bu.uCamFwd, camFwd);
      gl.uniform3fv(bu.uCamRight, camRight);
      gl.uniform3fv(bu.uCamUp, camUp);
      gl.uniform1f(bu.uFov, fov);
      gl.uniform1i(bu.uWorldId, worldId);
      gl.uniform3fv(bu.uSunDir, sunDir);
      gl.uniform3fv(bu.uMoonDir, moonDir);
      gl.uniform1f(bu.uWind, wind);
      gl.uniform1i(bu.uHdrMode, hdrFlag);
      gl.uniform3fv(bu.uBikeOrigin, bikeOrigin);
      gl.uniform3fv(bu.uBikeFwd, bikeFwd);
      gl.uniform3fv(bu.uBikeRight, bikeRight);
      gl.uniform3fv(bu.uBikeUp, bikeUp);
      gl.uniform4fv(bu.uBikeParams, bikeParams);
      gl.uniform1f(bu.uLampPower, lampPower);
      this._drawFullscreen();

      // PASS 4: TAA (with Infinite-Sky Direction Reprojection!)
      const readIdx = this.historyIndex;
      const writeIdx = 1 - readIdx;
      const prev = this.prevCam || {
        pos: camPos, fwd: camFwd, right: camRight, up: camUp,
      };

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbHistory[writeIdx].fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(this.progTAA);

      const tu = this.taaU;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fbScene.tex);
      gl.uniform1i(tu.uSceneTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.fbHistory[readIdx].tex);
      gl.uniform1i(tu.uHistoryTex, 1);

      gl.uniform2f(tu.uResolution, this.width, this.height);
      gl.uniform1f(tu.uFov, fov);
      gl.uniform3fv(tu.uCamPos, camPos);
      gl.uniform3fv(tu.uCamFwd, camFwd);
      gl.uniform3fv(tu.uCamRight, camRight);
      gl.uniform3fv(tu.uCamUp, camUp);
      gl.uniform3fv(tu.uPrevCamPos, prev.pos);
      gl.uniform3fv(tu.uPrevCamFwd, prev.fwd);
      gl.uniform3fv(tu.uPrevCamRight, prev.right);
      gl.uniform3fv(tu.uPrevCamUp, prev.up);
      gl.uniform1i(tu.uResetHistory, this.resetHistory ? 1 : 0);
      gl.uniform1i(tu.uEnableTAA, enableTAA ? 1 : 0);
      gl.uniform1i(tu.uHdrMode, hdrFlag);
      this._drawFullscreen();

      const resolvedTex = this.fbHistory[writeIdx].tex;

      // PASS 5: 4-Level Jimenez HDR Bloom
      if (enableBloom) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbBloom[0].fbo);
        gl.viewport(0, 0, this.fbBloom[0].w, this.fbBloom[0].h);
        gl.useProgram(this.progBloomPre);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, resolvedTex);
        gl.uniform1i(this.bloomPreU.uSourceTex, 0);
        gl.uniform2f(this.bloomPreU.uTexelSize, 1.0 / this.width, 1.0 / this.height);
        this._drawFullscreen();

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
          this._drawFullscreen();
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
          this._drawFullscreen();
        }
        gl.disable(gl.BLEND);
      }

      // PASS 6: Filmic ACES Composite -> Screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvasW, this.canvasH);
      gl.useProgram(this.progComposite);

      const cu = this.compU;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, resolvedTex);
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
      gl.uniform1i(cu.uHdrMode, hdrFlag);
      gl.uniform1i(cu.uWorldId, worldId);
      this._drawFullscreen();

      this.prevCam = {
        pos: [camPos[0], camPos[1], camPos[2]],
        fwd: [camFwd[0], camFwd[1], camFwd[2]],
        right: [camRight[0], camRight[1], camRight[2]],
        up: [camUp[0], camUp[1], camUp[2]],
      };
      this.historyIndex = writeIdx;
      this.resetHistory = false;
      this.frameCount++;
    }
  }

  NS.SunflowerRenderer = SunflowerRenderer;
})(window);

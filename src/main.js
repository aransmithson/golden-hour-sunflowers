/**
 * Golden Hour — Pure Serene Multi-World Procedural Bicycle Ride
 * - 3 Pure-Math Procedural Realms:
 *     0: Sunflower Valley (24h cycle, fireflies at night, puddles with planar reflections)
 *     1: Provence Lavender Field (always glimpsed & entered at the OPPOSITE time of day!)
 *     2: Alien Bioluminescent World (glowing cyan/magenta flora & huge 3D ringed gas giant planet!)
 * - Occasional TRUE SEE-THROUGH GLOWING TRIANGULAR PORTALS along the winding path
 * - Seamless 360° sky wrapping & full-bleed iPhone visualViewport canvas handling
 * - Zero-overlap mobile flex header + multi-touch steering/pedaling/swipe-to-look
 */
(function (global) {
  'use strict';

  const NS = global.Sunflowers;
  const { SunflowerRenderer, BikeAudio } = NS;
  const {
    pathCenterX,
    pathSlopeX,
    terrainH,
    puddleAmount,
    computeCelestialState,
    formatTimeOfDay,
    getTimePeriodLabel,
    resolveStalkPush,
  } = NS.worldMath;

  const WORLD_SUNFLOWER = 0;
  const WORLD_LAVENDER  = 1;
  const WORLD_ALIEN     = 2;
  const WORLD_POPPY     = 3;
  const WORLD_TULIP     = 4;
  const WORLD_DANDELION = 5;
  const REALM_NAMES = [
    'Sunflower Valley',
    'Lavender Field',
    'Alien World',
    'Crimson Poppies',
    'Dutch Tulips',
    'Dandelion Meadow',
  ];
  const REALM_SHORT = ['Sunflowers', 'Lavender', 'Alien', 'Poppies', 'Tulips', 'Dandelions'];

  const isMobileDevice =
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    'ontouchstart' in window ||
    window.innerWidth <= 820;

  // DOM Elements
  const canvas = document.getElementById('glcanvas');
  const titleScreen = document.getElementById('title-screen');
  const enterBtn = document.getElementById('enter-btn');
  const enterAutoBtn = document.getElementById('enter-auto-btn');
  const hud = document.getElementById('hud');
  const reticle = document.getElementById('reticle');
  const errorOverlay = document.getElementById('error-overlay');
  const errorText = document.getElementById('error-text');

  const togglePanelBtn = document.getElementById('toggle-panel-btn');
  const closePanelBtn = document.getElementById('close-panel-btn');
  const settingsPanel = document.getElementById('settings-panel');
  const wanderBtn = document.getElementById('wander-btn');
  const wanderStateEl = document.getElementById('wander-state');
  const bellBtn = document.getElementById('bell-btn');
  const audioBtn = document.getElementById('audio-btn');
  const audioStateEl = document.getElementById('audio-state');
  const lockBtn = document.getElementById('lock-btn');
  const titleBtn = document.getElementById('title-btn');
  const resetPosBtn = document.getElementById('reset-pos-btn');
  const panelTitleBtn = document.getElementById('panel-title-btn');
  const summonPortalBtn = document.getElementById('summon-portal-btn');

  const timePill = document.getElementById('time-pill');
  const timeIcon = document.getElementById('time-icon');
  const timeClockEl = document.getElementById('time-clock');
  const timePeriodEl = document.getElementById('time-period');
  const speedDisplay = document.getElementById('speed-display');
  const fpsDisplay = document.getElementById('fps-display');
  const controlsBar = document.getElementById('controls-bar');

  const valRealm = document.getElementById('val-realm');
  const ctrlTime = document.getElementById('ctrl-time');
  const ctrlCycle = document.getElementById('ctrl-cycle');
  const ctrlCycleSpeed = document.getElementById('ctrl-cycle-speed');
  const ctrlWind = document.getElementById('ctrl-wind');
  const ctrlExp = document.getElementById('ctrl-exp');
  const ctrlScale = document.getElementById('ctrl-scale');
  const ctrlMusic = document.getElementById('ctrl-music');
  const ctrlAmbience = document.getElementById('ctrl-ambience');
  const ctrlLamp = document.getElementById('ctrl-lamp');
  const ctrlTouch = document.getElementById('ctrl-touch');
  const ctrlDensity = document.getElementById('ctrl-density');
  const ctrlBloom = document.getElementById('ctrl-bloom');

  const valTime = document.getElementById('val-time');
  const valCycleSpeed = document.getElementById('val-cycle-speed');
  const valWind = document.getElementById('val-wind');
  const valExp = document.getElementById('val-exp');
  const valScale = document.getElementById('val-scale');
  const valMusic = document.getElementById('val-music');
  const valAmbience = document.getElementById('val-ambience');
  const valDensity = document.getElementById('val-density');

  const todPills = Array.from(document.querySelectorAll('.tod-pill'));
  const realmPills = Array.from(document.querySelectorAll('.realm-pill'));

  // Mobile Touch Controls Elements
  const mobileControls = document.getElementById('mobile-controls');
  const steerPad = document.getElementById('steer-pad');
  const steerKnob = document.getElementById('steer-knob');
  const btnPedal = document.getElementById('btn-pedal');
  const btnBrake = document.getElementById('btn-brake');
  const btnSprint = document.getElementById('btn-sprint');
  const btnMobBell = document.getElementById('btn-mob-bell');
  const btnMobLamp = document.getElementById('btn-mob-lamp');

  function showError(err) {
    console.error(err);
    errorOverlay.classList.remove('hidden');
    errorText.textContent = err instanceof Error ? err.message : String(err);
  }

  function normalize3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }

  function wrapAngle(a) {
    let r = (a + Math.PI) % (Math.PI * 2);
    if (r < 0) r += Math.PI * 2;
    return r - Math.PI;
  }

  // ==========================================================================
  // Bicycle, Rider, Multi-World & Occasional Triangular Portal State
  // ==========================================================================
  const WHEEL_RADIUS = 0.345;
  const WHEELBASE = 1.06;
  const startZ = 2.0;
  const startX = pathCenterX(startZ) + 0.08;
  const startHeading = Math.atan2(pathSlopeX(startZ), 1.0);

  const bike = {
    x: startX,
    z: startZ,
    y: terrainH(startX, startZ),
    heading: startHeading,
    speed: 0.0,
    steerAngle: 0.0,
    roll: 0.0,
    pitchSlope: 0.0,
    wheelSpin: 0.0,
    pedalPhase: 0.0,
    pedalEffort: 0.0,
    brakePull: 0.0,
    bellHit: 0.0,
    tuck: 0.0,
    trailVib: 0.0,
  };

  const rider = {
    lookYaw: 0.0,
    lookPitch: -0.10,
    lastMouseTime: -10,
  };

  const settings = {
    worldId: WORLD_SUNFLOWER,
    timeOfDay: 18.1,         // 6:06 PM Molten Golden Hour!
    azimuthOffset: 0.0,
    dayNightCycle: true,
    cycleSpeed: 1.0,
    wind: 1.0,
    exposure: 1.05,
    renderScale: isMobileDevice ? 0.85 : 1.0,
    splatDensity: isMobileDevice ? 0.65 : 1.0,
    musicVolume: 0.65,
    ambienceVolume: 0.75,
    lampManual: false,
    touchControls: isMobileDevice,
    enableBloom: true,
    autoRide: false,
    soundEnabled: true,
    hudVisible: true,
    entered: false,
  };

  ctrlScale.value = settings.renderScale.toFixed(2);
  valScale.textContent = `${settings.renderScale.toFixed(2)}x`;
  ctrlDensity.value = settings.splatDensity.toFixed(2);
  valDensity.textContent = `${Math.round(settings.splatDensity * 100)}%`;
  ctrlTouch.checked = settings.touchControls;

  // Occasional Bidirectional Glowing Triangular Dimensional Portal State
  const PORTAL_JOURNEY = [
    WORLD_LAVENDER,
    WORLD_POPPY,
    WORLD_ALIEN,
    WORLD_TULIP,
    WORLD_DANDELION,
    WORLD_SUNFLOWER,
    WORLD_ALIEN,
  ];

  const portal = {
    active: false,
    x: 0,
    y: 0,
    z: 108,
    fwdX: 0,
    fwdZ: 1,
    halfBaseW: 1.68,
    triHeight: 3.25,
    destWorld: WORLD_LAVENDER,
    fade: 1.0,
    hasBeenCrossed: false,
    lastCrossTime: -10,
    prevSignedDist: -999,
    encounterCount: 0,
    savedEarthTime: 18.1,
  };

  function chooseNextDestWorld(fromWorld, count) {
    let pick = PORTAL_JOURNEY[(Math.max(0, count - 1)) % PORTAL_JOURNEY.length];
    if (pick === fromWorld) {
      pick = PORTAL_JOURNEY[count % PORTAL_JOURNEY.length];
    }
    if (pick === fromWorld) {
      pick = (fromWorld + 1) % 6;
    }
    return pick;
  }

  function getRiderEyeXZ() {
    return [
      bike.x - Math.sin(bike.heading) * 0.44,
      bike.z - Math.cos(bike.heading) * 0.44,
    ];
  }

  function spawnPortalAtZ(targetZ, forcedDestWorld = null) {
    portal.encounterCount++;
    const dest =
      forcedDestWorld !== null
        ? forcedDestWorld
        : chooseNextDestWorld(settings.worldId, portal.encounterCount);
    const px = pathCenterX(targetZ);
    const py = terrainH(px, targetZ);
    const slope = pathSlopeX(targetZ);
    const len = Math.hypot(slope, 1.0) || 1.0;

    portal.active = true;
    portal.x = px;
    portal.y = py;
    portal.z = targetZ;
    portal.fwdX = slope / len;
    portal.fwdZ = 1.0 / len;
    portal.destWorld = dest;
    portal.fade = 1.0;
    portal.hasBeenCrossed = false;
    const [ex, ez] = getRiderEyeXZ();
    portal.prevSignedDist = (ex - px) * portal.fwdX + (ez - targetZ) * portal.fwdZ;
  }

  function summonPortalAhead(forcedDestWorld = null, distMeters = 15.0) {
    const dirZ = Math.cos(bike.heading) >= -0.25 ? 1 : -1;
    const pz = bike.z + dirZ * distMeters;
    spawnPortalAtZ(pz, forcedDestWorld);
    if (dirZ < 0) {
      portal.fwdX = -portal.fwdX;
      portal.fwdZ = -portal.fwdZ;
    }
    const [ex, ez] = getRiderEyeXZ();
    portal.prevSignedDist = (ex - portal.x) * portal.fwdX + (ez - portal.z) * portal.fwdZ;
  }

  function computeDestTimeOfDay(curTime, fromWorld, destWorld) {
    if (destWorld === WORLD_ALIEN) return 22.4;
    if (fromWorld === WORLD_ALIEN) return portal.savedEarthTime;
    // Crossing between Earth flower fields always flips to the OPPOSITE time of day (+12h)!
    return (curTime + 12.0) % 24.0;
  }

  // Spread-out first portal (~106m down the trail so Sunflower Valley breathes before the first crossing!)
  spawnPortalAtZ(108.0, WORLD_LAVENDER);

  let splash = [0, 0, -10, 0];
  let lastSplashTime = -10;

  const touchInput = {
    steer: 0.0,
    steerPointerId: null,
    pedal: false,
    pedalPointerId: null,
    brake: false,
    brakePointerId: null,
    sprint: false,
    lookPointerId: null,
    lastLookX: 0,
    lastLookY: 0,
  };

  const audio = new BikeAudio();
  const keys = new Set();
  let isDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let pointerLocked = false;
  let elapsed = 0;
  let lampPowerCurrent = 0.0;
  let lastCssW = 0;
  let lastCssH = 0;

  function syncTouchControlsVisibility() {
    const show = settings.touchControls && settings.entered;
    mobileControls.classList.toggle('hidden', !show);
    controlsBar.classList.toggle('hidden', settings.touchControls);
  }

  function updateRealmUI() {
    valRealm.textContent = REALM_NAMES[settings.worldId] || REALM_NAMES[0];
    for (const pill of realmPills) {
      const wid = parseInt(pill.dataset.world, 10);
      pill.classList.toggle('active', wid === settings.worldId);
    }
  }

  function updateTimeUI() {
    const h = ((settings.timeOfDay % 24) + 24) % 24;
    const clockStr = formatTimeOfDay(h);
    const period =
      settings.worldId === WORLD_ALIEN
        ? 'Deep Space · Alien'
        : settings.worldId === WORLD_SUNFLOWER
          ? getTimePeriodLabel(h)
          : `${getTimePeriodLabel(h)} · ${REALM_SHORT[settings.worldId]}`;

    timeClockEl.textContent = settings.worldId === WORLD_ALIEN ? 'Alien' : clockStr;
    timePeriodEl.textContent = period;
    valTime.textContent = `${clockStr} · ${getTimePeriodLabel(h)}`;
    ctrlTime.value = h.toFixed(2);

    const isNightish = settings.worldId === WORLD_ALIEN || h >= 19.3 || h < 5.3;
    timeIcon.innerHTML = settings.worldId === WORLD_ALIEN ? '&#10022;' : isNightish ? '&#9790;' : '&#9728;';

    let closestPillHour = null;
    let bestDiff = 1.6;
    for (const pill of todPills) {
      const ph = parseFloat(pill.dataset.hour);
      let d = Math.abs(h - ph);
      if (d > 12) d = 24 - d;
      if (d < bestDiff) {
        bestDiff = d;
        closestPillHour = ph;
      }
    }
    for (const pill of todPills) {
      const ph = parseFloat(pill.dataset.hour);
      pill.classList.toggle('active', closestPillHour !== null && Math.abs(ph - closestPillHour) < 0.01);
    }
  }

  function setTimeOfDay(hours) {
    settings.timeOfDay = ((hours % 24) + 24) % 24;
    updateTimeUI();
    if (renderer) renderer.invalidateHistory();
  }

  function setWorld(worldId) {
    settings.worldId = Math.max(0, Math.min(5, worldId | 0));
    updateRealmUI();
    updateTimeUI();
    if (renderer) renderer.invalidateHistory();
  }

  function computeBikeBasis(heading, pitchSlope, roll) {
    const sh = Math.sin(heading);
    const ch = Math.cos(heading);
    const cp = Math.cos(pitchSlope);
    const sp = Math.sin(pitchSlope);

    const fwd = [sh * cp, sp, ch * cp];
    const flatRight = [ch, 0.0, -sh];
    const flatUp = normalize3(cross3(fwd, flatRight));

    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const right = [
      flatRight[0] * cr - flatUp[0] * sr,
      flatRight[1] * cr - flatUp[1] * sr,
      flatRight[2] * cr - flatUp[2] * sr,
    ];
    const up = [
      flatUp[0] * cr + flatRight[0] * sr,
      flatUp[1] * cr + flatRight[1] * sr,
      flatUp[2] * cr + flatRight[2] * sr,
    ];
    return { fwd, right, up };
  }

  function computeRiderCamera(bikeBasis, bikeOrigin) {
    const { fwd: bFwd, right: bRight, up: bUp } = bikeBasis;

    const tuckDrop = bike.tuck * 0.14;
    const tuckFwd = bike.tuck * 0.08;
    const pedalBobY = Math.sin(bike.pedalPhase * 2.0) * 0.011 * bike.pedalEffort;
    const pedalSwayX = Math.sin(bike.pedalPhase) * 0.014 * bike.pedalEffort;
    const roadVibY = Math.sin(bike.trailVib) * 0.0032 * Math.min(1.0, Math.abs(bike.speed) / 6.0);

    const eyeLX = pedalSwayX;
    const eyeLY = 0.54 - tuckDrop + pedalBobY + roadVibY;
    const eyeLZ = -0.44 + tuckFwd;

    const camPos = [
      bikeOrigin[0] + bRight[0] * eyeLX + bUp[0] * eyeLY + bFwd[0] * eyeLZ,
      bikeOrigin[1] + bRight[1] * eyeLX + bUp[1] * eyeLY + bFwd[1] * eyeLZ,
      bikeOrigin[2] + bRight[2] * eyeLX + bUp[2] * eyeLY + bFwd[2] * eyeLZ,
    ];

    const titleSwayYaw = settings.entered ? 0.0 : Math.sin(elapsed * 0.24) * 0.14;
    const titleSwayPitch = settings.entered ? 0.0 : 0.055 + Math.sin(elapsed * 0.17) * 0.025;

    const worldYaw = bike.heading + rider.lookYaw + titleSwayYaw;
    const worldPitch = Math.max(
      -0.82,
      Math.min(0.84, bike.pitchSlope * 0.65 + rider.lookPitch + titleSwayPitch)
    );

    const cp = Math.cos(worldPitch);
    const sp = Math.sin(worldPitch);
    const sy = Math.sin(worldYaw);
    const cy = Math.cos(worldYaw);

    const camFwd = [sy * cp, sp, cy * cp];
    const baseRight = [cy, 0.0, -sy];
    const baseUp = normalize3(cross3(camFwd, baseRight));

    const camRoll = bike.roll * 0.55;
    const cr = Math.cos(camRoll);
    const sr = Math.sin(camRoll);
    const camRight = [
      baseRight[0] * cr - baseUp[0] * sr,
      baseRight[1] * cr - baseUp[1] * sr,
      baseRight[2] * cr - baseUp[2] * sr,
    ];
    const camUp = [
      baseUp[0] * cr + baseRight[0] * sr,
      baseUp[1] * cr + baseRight[1] * sr,
      baseUp[2] * cr + baseRight[2] * sr,
    ];

    return { camPos, camFwd, camRight, camUp };
  }

  function resetToFootpath() {
    bike.z = 2.0;
    bike.x = pathCenterX(bike.z) + 0.08;
    bike.y = terrainH(bike.x, bike.z);
    bike.heading = Math.atan2(pathSlopeX(bike.z), 1.0);
    bike.speed = 0.0;
    bike.steerAngle = 0.0;
    bike.roll = 0.0;
    bike.brakePull = 0.0;
    rider.lookYaw = 0.0;
    rider.lookPitch = -0.10;
    portal.encounterCount = 0;
    spawnPortalAtZ(108.0, settings.worldId === WORLD_SUNFLOWER ? WORLD_LAVENDER : WORLD_SUNFLOWER);
    if (renderer) renderer.invalidateHistory();
  }

  function toggleAutoRide(forceState) {
    settings.autoRide = typeof forceState === 'boolean' ? forceState : !settings.autoRide;
    wanderStateEl.textContent = settings.autoRide ? 'On' : 'Off';
    wanderBtn.classList.toggle('active', settings.autoRide);
  }

  function toggleAudio(forceState) {
    settings.soundEnabled = typeof forceState === 'boolean' ? forceState : !settings.soundEnabled;
    audio.setMuted(!settings.soundEnabled);
    audioStateEl.textContent = settings.soundEnabled ? 'On' : 'Off';
    audioBtn.classList.toggle('active', settings.soundEnabled);
  }

  function toggleLamp(forceState) {
    settings.lampManual = typeof forceState === 'boolean' ? forceState : !settings.lampManual;
    ctrlLamp.checked = settings.lampManual;
    btnMobLamp.classList.toggle('active', settings.lampManual);
  }

  function ringBicycleBell() {
    bike.bellHit = 1.0;
    audio.ringBell();
  }

  function safeRequestPointerLock() {
    if (isMobileDevice) return;
    try {
      const p = canvas.requestPointerLock && canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }

  function startRide(autoCruise = false) {
    if (!rendererReady) return;
    settings.entered = true;
    titleScreen.classList.add('fade-out');
    hud.classList.remove('hud-hidden');
    syncTouchControlsVisibility();
    audio.init();
    audio.setVolumes(settings.musicVolume, settings.ambienceVolume);
    toggleAutoRide(autoCruise);
    if (bike.speed < 0.8) bike.speed = autoCruise ? 4.4 : 2.6;
  }

  function showTitleScreen() {
    settings.entered = false;
    settingsPanel.classList.add('collapsed');
    titleScreen.classList.remove('fade-out');
    hud.classList.add('hud-hidden');
    mobileControls.classList.add('hidden');
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
    touchInput.steer = 0;
    touchInput.pedal = false;
    touchInput.brake = false;
    touchInput.sprint = false;
    updateSteerKnobUI(0);
  }

  function syncViewportSize() {
    if (!renderer) return;
    const cw = Math.round(canvas.clientWidth || window.innerWidth);
    const ch = Math.round(canvas.clientHeight || window.innerHeight);
    if (cw > 0 && ch > 0 && (cw !== lastCssW || ch !== lastCssH)) {
      lastCssW = cw;
      lastCssH = ch;
      renderer.resize(cw, ch, settings.renderScale);
    }
  }

  // ==========================================================================
  // Non-Blocking Parallel WebGL2 Initialization
  // ==========================================================================
  let renderer = null;
  let rendererReady = false;

  function startRendererInit() {
    try {
      renderer = new SunflowerRenderer(canvas, settings.renderScale, isMobileDevice);
      syncViewportSize();
    } catch (err) {
      showError(err);
    }
  }

  // ==========================================================================
  // Title Screen, Realm & HUD Wiring
  // ==========================================================================
  enterBtn.addEventListener('click', () => startRide(false));
  enterAutoBtn.addEventListener('click', () => startRide(true));

  for (const pill of todPills) {
    pill.addEventListener('click', () => {
      const h = parseFloat(pill.dataset.hour);
      if (!Number.isNaN(h)) setTimeOfDay(h);
    });
  }

  for (const pill of realmPills) {
    pill.addEventListener('click', () => {
      const wid = parseInt(pill.dataset.world, 10);
      if (!Number.isNaN(wid)) {
        setWorld(wid);
        if (portal.active && portal.destWorld === wid) {
          portal.destWorld = chooseNextDestWorld(wid, portal.encounterCount);
        }
      }
    });
  }

  summonPortalBtn.addEventListener('click', () => {
    summonPortalAhead(null, 15.0);
    settingsPanel.classList.add('collapsed');
  });

  timePill.addEventListener('click', () => settingsPanel.classList.toggle('collapsed'));
  togglePanelBtn.addEventListener('click', () => settingsPanel.classList.toggle('collapsed'));
  closePanelBtn.addEventListener('click', () => settingsPanel.classList.add('collapsed'));
  wanderBtn.addEventListener('click', () => toggleAutoRide());
  bellBtn.addEventListener('click', () => ringBicycleBell());
  audioBtn.addEventListener('click', () => {
    audio.init();
    toggleAudio();
  });
  titleBtn.addEventListener('click', () => showTitleScreen());
  panelTitleBtn.addEventListener('click', () => showTitleScreen());
  resetPosBtn.addEventListener('click', () => resetToFootpath());

  lockBtn.addEventListener('click', () => {
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock && document.exitPointerLock();
    } else {
      safeRequestPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
    reticle.classList.toggle('hidden', !pointerLocked);
    lockBtn.classList.toggle('active', pointerLocked);
    lockBtn.textContent = pointerLocked ? 'Locked (Esc)' : 'Free Look';
  });

  ctrlTime.addEventListener('input', () => setTimeOfDay(parseFloat(ctrlTime.value)));
  ctrlCycle.addEventListener('change', () => { settings.dayNightCycle = ctrlCycle.checked; });
  ctrlCycleSpeed.addEventListener('input', () => {
    settings.cycleSpeed = parseFloat(ctrlCycleSpeed.value);
    valCycleSpeed.textContent = `${settings.cycleSpeed.toFixed(1)}x`;
  });
  ctrlWind.addEventListener('input', () => {
    settings.wind = parseFloat(ctrlWind.value);
    valWind.textContent = settings.wind.toFixed(2);
  });
  ctrlExp.addEventListener('input', () => {
    settings.exposure = parseFloat(ctrlExp.value);
    valExp.textContent = settings.exposure.toFixed(2);
  });
  ctrlScale.addEventListener('input', () => {
    settings.renderScale = parseFloat(ctrlScale.value);
    valScale.textContent = `${settings.renderScale.toFixed(2)}x`;
    lastCssW = 0;
    syncViewportSize();
  });
  ctrlMusic.addEventListener('input', () => {
    settings.musicVolume = parseFloat(ctrlMusic.value);
    valMusic.textContent = `${Math.round(settings.musicVolume * 100)}%`;
    audio.setVolumes(settings.musicVolume, settings.ambienceVolume);
  });
  ctrlAmbience.addEventListener('input', () => {
    settings.ambienceVolume = parseFloat(ctrlAmbience.value);
    valAmbience.textContent = `${Math.round(settings.ambienceVolume * 100)}%`;
    audio.setVolumes(settings.musicVolume, settings.ambienceVolume);
  });
  ctrlLamp.addEventListener('change', () => toggleLamp(ctrlLamp.checked));
  ctrlTouch.addEventListener('change', () => {
    settings.touchControls = ctrlTouch.checked;
    syncTouchControlsVisibility();
  });
  ctrlDensity.addEventListener('input', () => {
    settings.splatDensity = parseFloat(ctrlDensity.value);
    valDensity.textContent = `${Math.round(settings.splatDensity * 100)}%`;
    if (renderer) renderer.setDensityScale(settings.splatDensity);
  });
  ctrlBloom.addEventListener('change', () => { settings.enableBloom = ctrlBloom.checked; });

  // ==========================================================================
  // Desktop Mouse & Keyboard Input (360° Seamless Yaw Wrap!)
  // ==========================================================================
  canvas.addEventListener('mousedown', (e) => {
    if (!settings.entered) return;
    audio.init();
    if (e.button === 0 && !pointerLocked) {
      isDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  });

  window.addEventListener('mouseup', () => { isDragging = false; });

  window.addEventListener('mousemove', (e) => {
    if (!settings.entered) return;
    let dx = 0, dy = 0;
    if (pointerLocked) {
      dx = e.movementX; dy = e.movementY;
    } else if (isDragging) {
      dx = e.clientX - lastMouseX; dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX; lastMouseY = e.clientY;
    } else {
      return;
    }
    const sensitivity = pointerLocked ? 0.0020 : 0.0036;
    rider.lookYaw = wrapAngle(rider.lookYaw + dx * sensitivity);
    rider.lookPitch = Math.max(-0.76, Math.min(0.76, rider.lookPitch - dy * sensitivity));
    rider.lastMouseTime = elapsed;
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const code = e.code;
    const wasDown = keys.has(code);
    keys.add(code);

    if (settings.entered) {
      audio.init();
      if (code === 'Space') {
        e.preventDefault();
        if (!wasDown) ringBicycleBell();
      } else if (code === 'KeyB' && !wasDown) {
        ringBicycleBell();
      } else if (code === 'KeyL' && !wasDown) {
        toggleLamp();
      } else if (code === 'KeyT' && !wasDown) {
        const presets = [5.8, 12.5, 18.1, 19.15, 22.5];
        const next = presets.find((h) => h > settings.timeOfDay + 0.4) ?? presets[0];
        setTimeOfDay(next);
      } else if (code === 'KeyN' && !wasDown) {
        summonPortalAhead(null, 15.0);
      }
    }

    if (code === 'KeyH') {
      settings.hudVisible = !settings.hudVisible;
      hud.classList.toggle('hud-hidden', !settings.hudVisible);
    } else if (code === 'KeyR' && settings.entered) {
      toggleAutoRide();
    } else if (code === 'KeyM') {
      audio.init();
      toggleAudio();
    } else if (code === 'KeyG' && settings.entered) {
      settingsPanel.classList.toggle('collapsed');
    } else if (code === 'Escape' && !settingsPanel.classList.contains('collapsed')) {
      settingsPanel.classList.add('collapsed');
    }
  });

  window.addEventListener('keyup', (e) => { keys.delete(e.code); });

  // ==========================================================================
  // Multi-Touch Mobile Controls (Simultaneous Steer + Pedal + Seamless 360° Swipe Look!)
  // ==========================================================================
  function updateSteerKnobUI(normVal) {
    const maxPx = Math.max(24, (steerPad.clientWidth - 62) * 0.5);
    steerKnob.style.transform = `translateX(${(normVal * maxPx).toFixed(1)}px)`;
    steerPad.setAttribute('aria-valuenow', normVal.toFixed(2));
  }

  function applySteerFromClientX(clientX) {
    const rect = steerPad.getBoundingClientRect();
    const half = Math.max(rect.width * 0.5, 1);
    const raw = (clientX - (rect.left + half)) / (half - 16);
    const clamped = Math.max(-1.0, Math.min(1.0, raw));
    const shaped = Math.abs(clamped) < 0.08 ? 0.0 : clamped;
    touchInput.steer = shaped;
    updateSteerKnobUI(shaped);
  }

  steerPad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.init();
    touchInput.steerPointerId = e.pointerId;
    steerPad.classList.add('active');
    if (steerPad.setPointerCapture) {
      try { steerPad.setPointerCapture(e.pointerId); } catch (_) {}
    }
    applySteerFromClientX(e.clientX);
  });

  steerPad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touchInput.steerPointerId) return;
    e.preventDefault();
    applySteerFromClientX(e.clientX);
  });

  function releaseSteer(e) {
    if (e.pointerId !== touchInput.steerPointerId) return;
    touchInput.steerPointerId = null;
    touchInput.steer = 0.0;
    steerPad.classList.remove('active');
    updateSteerKnobUI(0.0);
  }
  steerPad.addEventListener('pointerup', releaseSteer);
  steerPad.addEventListener('pointercancel', releaseSteer);

  function bindHoldButton(btn, propName, pointerProp) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.init();
      touchInput[pointerProp] = e.pointerId;
      touchInput[propName] = true;
      btn.classList.add('pressed');
      if (btn.setPointerCapture) {
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    const end = (e) => {
      if (e.pointerId !== touchInput[pointerProp]) return;
      touchInput[pointerProp] = null;
      touchInput[propName] = false;
      btn.classList.remove('pressed');
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
  }

  bindHoldButton(btnPedal, 'pedal', 'pedalPointerId');
  bindHoldButton(btnBrake, 'brake', 'brakePointerId');

  btnSprint.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.init();
    touchInput.sprint = !touchInput.sprint;
    btnSprint.classList.toggle('active', touchInput.sprint);
  });

  btnMobBell.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btnMobBell.classList.add('pressed');
    ringBicycleBell();
  });
  btnMobBell.addEventListener('pointerup', () => btnMobBell.classList.remove('pressed'));
  btnMobBell.addEventListener('pointercancel', () => btnMobBell.classList.remove('pressed'));

  btnMobLamp.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.init();
    toggleLamp();
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (!settings.entered || e.pointerType === 'mouse') return;
    audio.init();
    if (touchInput.lookPointerId === null) {
      touchInput.lookPointerId = e.pointerId;
      touchInput.lastLookX = e.clientX;
      touchInput.lastLookY = e.clientY;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touchInput.lookPointerId) return;
    const dx = e.clientX - touchInput.lastLookX;
    const dy = e.clientY - touchInput.lastLookY;
    touchInput.lastLookX = e.clientX;
    touchInput.lastLookY = e.clientY;
    rider.lookYaw = wrapAngle(rider.lookYaw + dx * 0.0045);
    rider.lookPitch = Math.max(-0.76, Math.min(0.76, rider.lookPitch - dy * 0.0042));
    rider.lastMouseTime = elapsed;
  });

  function releaseLook(e) {
    if (e.pointerId === touchInput.lookPointerId) touchInput.lookPointerId = null;
  }
  canvas.addEventListener('pointerup', releaseLook);
  canvas.addEventListener('pointercancel', releaseLook);

  // Full-bleed iPhone Safari resize & orientation listeners
  window.addEventListener('resize', syncViewportSize);
  window.addEventListener('orientationchange', () => setTimeout(syncViewportSize, 120));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportSize);
  }

  // ==========================================================================
  // Bicycle Physics, 24h Day/Night & See-Through Triangular Portal Crossing!
  // ==========================================================================
  function updatePortalLifecycle(dt) {
    if (!portal.active) return;

    // Track exact eye position so BOTH front-entry and back-entry transitions are 100% seamless!
    const [eyeX, eyeZ] = getRiderEyeXZ();
    const dx = eyeX - portal.x;
    const dz = eyeZ - portal.z;
    const signedDist = dx * portal.fwdX + dz * portal.fwdZ;
    const rgtX = portal.fwdZ;
    const rgtZ = -portal.fwdX;
    const lateralDist = Math.abs(dx * rgtX + dz * rgtZ);
    const totalDist = Math.hypot(dx, dz);

    // TRUE BIDIRECTIONAL CROSSING: works seamlessly entering from the FRONT or the BACK!
    const crossedFromFront = portal.prevSignedDist < 0.0 && signedDist >= 0.0;
    const crossedFromBack  = portal.prevSignedDist > 0.0 && signedDist <= 0.0;
    if (
      (crossedFromFront || crossedFromBack) &&
      lateralDist < portal.halfBaseW + 0.45 &&
      elapsed - portal.lastCrossTime > 0.35
    ) {
      const prevWorld = settings.worldId;
      const destWorld = portal.destWorld;

      if (prevWorld !== WORLD_ALIEN && destWorld === WORLD_ALIEN) {
        portal.savedEarthTime = settings.timeOfDay;
      }

      settings.worldId = destWorld;
      settings.timeOfDay = computeDestTimeOfDay(settings.timeOfDay, prevWorld, destWorld);
      portal.destWorld = prevWorld; // Looking back through EITHER side always shows the previous realm!
      portal.hasBeenCrossed = true;
      portal.lastCrossTime = elapsed;
      portal.fade = 1.0;

      updateRealmUI();
      updateTimeUI();
      audio.playPortalWhoosh(destWorld);
      if (renderer) renderer.invalidateHistory();
    }

    portal.prevSignedDist = signedDist;

    // Keep portal active behind you so you can reverse or U-turn back through the back;
    // once you've ridden > 28m onward into the new realm, smoothly dissolve and place the next distant portal (185..235m ahead!)
    if (portal.hasBeenCrossed && totalDist > 26.0) {
      portal.fade = Math.max(0.0, portal.fade - dt * 1.1);
      if (portal.fade <= 0.01 || totalDist > 40.0) {
        const spacing = 185.0 + (portal.encounterCount % 3) * 25.0;
        const dirZ = Math.cos(bike.heading) >= -0.25 ? 1 : -1;
        spawnPortalAtZ(bike.z + dirZ * spacing, null);
        if (dirZ < 0) {
          portal.fwdX = -portal.fwdX;
          portal.fwdZ = -portal.fwdZ;
        }
        const [nx, nz] = getRiderEyeXZ();
        portal.prevSignedDist = (nx - portal.x) * portal.fwdX + (nz - portal.z) * portal.fwdZ;
      }
    } else if (!portal.hasBeenCrossed && totalDist > 240.0) {
      const dirZ = Math.cos(bike.heading) >= -0.25 ? 1 : -1;
      spawnPortalAtZ(bike.z + dirZ * 175.0, null);
    }
  }

  function updateSimulation(dt, celestial) {
    if (settings.dayNightCycle && settings.entered && settings.worldId !== WORLD_ALIEN) {
      settings.timeOfDay = (settings.timeOfDay + dt * 0.042 * settings.cycleSpeed) % 24.0;
    }

    const isAlien = settings.worldId === WORLD_ALIEN;
    const targetLamp = settings.lampManual
      ? 1.0
      : isAlien
        ? 0.65
        : Math.max(0.0, Math.min(1.0, (celestial.duskAmt - 0.30) / 0.55));
    lampPowerCurrent += (targetLamp - lampPowerCurrent) * (1.0 - Math.exp(-3.5 * dt));

    const pedalKey = keys.has('KeyW') || keys.has('ArrowUp') || touchInput.pedal;
    const brakeKey = keys.has('KeyS') || keys.has('ArrowDown') || touchInput.brake;
    const leftKey = keys.has('KeyA') || keys.has('ArrowLeft');
    const rightKey = keys.has('KeyD') || keys.has('ArrowRight');
    const sprintKey = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchInput.sprint;
    const tuckKey = keys.has('KeyC') || keys.has('ControlLeft');

    const keySteer = (rightKey ? 1.0 : 0.0) - (leftKey ? 1.0 : 0.0);
    const manualSteer = Math.abs(touchInput.steer) > 0.01 ? touchInput.steer : keySteer;

    const manualControl = pedalKey || brakeKey || Math.abs(manualSteer) > 0.01;
    if (manualControl && settings.autoRide) {
      toggleAutoRide(false);
    }

    let pedalInput = pedalKey ? (sprintKey ? 1.55 : 1.0) : 0.0;
    let brakeInput = brakeKey ? 1.0 : 0.0;
    let steerInput = manualSteer;

    if (settings.autoRide && settings.entered) {
      const lookAheadZ = bike.z + 3.8;
      const targetX = pathCenterX(lookAheadZ) + Math.sin(elapsed * 0.25) * 0.20;
      const desiredHeading = Math.atan2(targetX - bike.x, lookAheadZ - bike.z);
      let headingErr = desiredHeading - bike.heading;
      while (headingErr > Math.PI) headingErr -= Math.PI * 2;
      while (headingErr < -Math.PI) headingErr += Math.PI * 2;
      steerInput = Math.max(-1.0, Math.min(1.0, headingErr * 2.2));

      const cruiseTarget = 5.4;
      pedalInput = bike.speed < cruiseTarget ? 0.85 : 0.25;
      brakeInput = bike.speed > cruiseTarget + 1.5 ? 0.35 : 0.0;
    }

    const dPath = Math.abs(bike.x - pathCenterX(bike.z));
    const offPath = dPath > 1.15;

    const fwdX = Math.sin(bike.heading);
    const fwdZ = Math.cos(bike.heading);
    const hBehind = terrainH(bike.x - fwdX * 0.55, bike.z - fwdZ * 0.55);
    const hAhead = terrainH(bike.x + fwdX * 0.55, bike.z + fwdZ * 0.55);
    const slope = (hAhead - hBehind) / 1.1;
    bike.pitchSlope += (Math.atan(slope) - bike.pitchSlope) * (1.0 - Math.exp(-8.0 * dt));

    const maxSpeed = sprintKey ? 10.6 : 7.0;
    const driveAccel = pedalInput * (4.2 * Math.max(0.12, 1.0 - bike.speed / (maxSpeed * 1.18)));
    const gravityAccel = -slope * 5.0;
    const rollingDrag = offPath ? 1.48 : 0.40;
    const aeroDrag = 0.022 * bike.speed * Math.abs(bike.speed);

    let accel = driveAccel + gravityAccel - Math.sign(bike.speed) * rollingDrag - aeroDrag;

    if (brakeInput > 0.0) {
      if (bike.speed > 0.15) accel -= 7.8 * brakeInput;
      else if (bike.speed > -1.35) accel = -2.2 * brakeInput;
      else accel = 0.0;
    }

    const prevSpeed = bike.speed;
    bike.speed += accel * dt;
    if (pedalInput === 0 && brakeInput === 0 && Math.abs(slope) < 0.04) {
      if (prevSpeed * bike.speed < 0 || Math.abs(bike.speed) < 0.04) bike.speed = 0.0;
    }
    bike.speed = Math.max(-1.6, Math.min(11.8, bike.speed));

    const absSpd = Math.abs(bike.speed);
    const maxSteer = 0.48 / (1.0 + absSpd * 0.13);
    const targetSteer = steerInput * maxSteer;
    const steerRate = Math.abs(steerInput) > 0.01 ? 7.5 : 9.0;
    bike.steerAngle += (targetSteer - bike.steerAngle) * (1.0 - Math.exp(-steerRate * dt));

    if (absSpd > 0.08) {
      bike.heading += (bike.speed / WHEELBASE) * Math.tan(bike.steerAngle) * 1.15 * dt;
    } else if (Math.abs(steerInput) > 0.01) {
      bike.heading += steerInput * 0.85 * dt;
    }

    bike.x += Math.sin(bike.heading) * bike.speed * dt;
    bike.z += Math.cos(bike.heading) * bike.speed * dt;

    const pushed = resolveStalkPush(bike.x, bike.z);
    bike.x = pushed.x;
    bike.z = pushed.z;

    const targetY = terrainH(bike.x, bike.z);
    bike.y += (targetY - bike.y) * (1.0 - Math.exp(-16.0 * dt));

    const targetPedalEffort = pedalInput > 0 && bike.speed > 0.2 ? Math.min(1.0, pedalInput * 0.85) : 0.0;
    bike.pedalEffort += (targetPedalEffort - bike.pedalEffort) * (1.0 - Math.exp(-6.0 * dt));

    const centrifugalLean = Math.max(-0.24, Math.min(0.24, bike.speed * bike.steerAngle * 0.115));
    const cadenceRock = Math.sin(bike.pedalPhase) * 0.014 * bike.pedalEffort;
    bike.roll += (centrifugalLean + cadenceRock - bike.roll) * (1.0 - Math.exp(-7.5 * dt));

    bike.wheelSpin += (bike.speed * dt) / WHEEL_RADIUS;
    if (pedalInput > 0) bike.pedalPhase += dt * (4.2 + Math.min(absSpd, 10.0) * 0.55);

    const targetBrake = brakeKey && bike.speed > 0.05 ? 1.0 : 0.0;
    bike.brakePull += (targetBrake - bike.brakePull) * (1.0 - Math.exp(-14.0 * dt));
    bike.bellHit = Math.max(0.0, bike.bellHit - dt * 2.4);
    bike.tuck += ((tuckKey ? 1.0 : 0.0) - bike.tuck) * (1.0 - Math.exp(-7.0 * dt));
    bike.trailVib += dt * (12.0 + absSpd * 3.8);

    // Smoothly re-center free-look yaw when riding hands-free
    if (elapsed - rider.lastMouseTime > 1.5 && absSpd > 0.6 && !isDragging && touchInput.lookPointerId === null) {
      rider.lookYaw += (0.0 - rider.lookYaw) * (1.0 - Math.exp(-2.0 * dt));
    }

    // Check Glowing Triangular Portal Crossing!
    updatePortalLifecycle(dt);

    // Rainwater Puddle Tire Splash Detection
    const frontTireX = bike.x + Math.sin(bike.heading) * 0.55;
    const frontTireZ = bike.z + Math.cos(bike.heading) * 0.55;
    const pudAmt = puddleAmount(frontTireX, frontTireZ);
    if (pudAmt > 0.12 && absSpd > 0.7 && elapsed - lastSplashTime > 0.42) {
      splash = [frontTireX, frontTireZ, elapsed, Math.min(1.0, absSpd / 5.5)];
      lastSplashTime = elapsed;
      audio.playPuddleSplash(absSpd);
    }

    const effectiveNight = settings.worldId === WORLD_ALIEN ? 1.0 : celestial.nightAmt;
    audio.update(dt, bike.speed, pedalInput > 0 && bike.speed > 0.2, offPath, effectiveNight);
  }

  // ==========================================================================
  // Main Render Loop
  // ==========================================================================
  let lastTime = performance.now();
  let fpsFrames = 0;
  let fpsLastCheck = performance.now();
  let uiClockAccum = 0;

  function tick(now) {
    requestAnimationFrame(tick);

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    elapsed += dt;

    syncViewportSize();

    if (renderer && !rendererReady) {
      try {
        if (renderer.pollReady()) {
          rendererReady = true;
          enterBtn.disabled = false;
          enterBtn.textContent = 'Start Ride';
          enterAutoBtn.disabled = false;
          updateRealmUI();
          updateTimeUI();
        }
      } catch (err) {
        showError(err);
        renderer = null;
        return;
      }
    }

    const celestial = computeCelestialState(settings.timeOfDay, settings.azimuthOffset);

    if (settings.entered) {
      updateSimulation(dt, celestial);
    } else {
      const targetLamp = settings.lampManual
        ? 1.0
        : settings.worldId === WORLD_ALIEN
          ? 0.65
          : Math.max(0.0, Math.min(1.0, (celestial.duskAmt - 0.30) / 0.55));
      lampPowerCurrent += (targetLamp - lampPowerCurrent) * (1.0 - Math.exp(-5.0 * dt));
      bike.bellHit = Math.max(0.0, bike.bellHit - dt * 2.4);
    }

    if (renderer && rendererReady) {
      const bikeBasis = computeBikeBasis(bike.heading, bike.pitchSlope, bike.roll);
      const bikeOrigin = [
        bike.x + bikeBasis.up[0] * 0.96,
        bike.y + bikeBasis.up[1] * 0.96,
        bike.z + bikeBasis.up[2] * 0.96,
      ];
      const { camPos, camFwd, camRight, camUp } = computeRiderCamera(bikeBasis, bikeOrigin);

      const cs = Math.cos(bike.steerAngle);
      const ss = Math.sin(bike.steerAngle);
      const lampLocal = [0.22 * ss, -0.05, 0.22 * cs];
      const lampPos = [
        bikeOrigin[0] + bikeBasis.right[0] * lampLocal[0] + bikeBasis.up[0] * lampLocal[1] + bikeBasis.fwd[0] * lampLocal[2],
        bikeOrigin[1] + bikeBasis.right[1] * lampLocal[0] + bikeBasis.up[1] * lampLocal[1] + bikeBasis.fwd[1] * lampLocal[2],
        bikeOrigin[2] + bikeBasis.right[2] * lampLocal[0] + bikeBasis.up[2] * lampLocal[1] + bikeBasis.fwd[2] * lampLocal[2],
      ];
      const lampDir = normalize3([
        bikeBasis.fwd[0] * cs + bikeBasis.right[0] * ss - bikeBasis.up[0] * 0.14,
        bikeBasis.fwd[1] * cs + bikeBasis.right[1] * ss - bikeBasis.up[1] * 0.14,
        bikeBasis.fwd[2] * cs + bikeBasis.right[2] * ss - bikeBasis.up[2] * 0.14,
      ]);

      // Destination world celestial vectors (exact opposite time of day for Earth <-> Earth!)
      const destTime = computeDestTimeOfDay(settings.timeOfDay, settings.worldId, portal.destWorld);
      const destCel = computeCelestialState(destTime, settings.azimuthOffset);

      // Balanced portrait FOV on iPhone: frames handlebars & valley cleanly WITHOUT zenith sky fold!
      const cw = canvas.clientWidth || window.innerWidth;
      const ch = canvas.clientHeight || window.innerHeight;
      const aspect = cw / Math.max(ch, 1);
      const fov = aspect < 1.0
        ? Math.min(1.56, Math.max(1.24, 2.0 * Math.atan(0.55 / Math.max(aspect, 0.38))))
        : 1.24;

      renderer.render({
        time: elapsed,
        camPos,
        camFwd,
        camRight,
        camUp,
        fov,
        worldId: settings.worldId,
        sunDir: celestial.sunDir,
        moonDir: celestial.moonDir,
        wind: settings.wind,
        exposure: settings.exposure,
        enableTAA: settings.enableTAA,
        enableBloom: settings.enableBloom,
        bikeOrigin,
        bikeFwd: bikeBasis.fwd,
        bikeRight: bikeBasis.right,
        bikeUp: bikeBasis.up,
        bikeParams: [bike.steerAngle, bike.wheelSpin, bike.brakePull, bike.bellHit],
        splash,
        lampPos,
        lampDir,
        lampPower: lampPowerCurrent,
        portalPos: [portal.x, portal.y, portal.z],
        portalBasis: [portal.fwdX, portal.fwdZ, portal.halfBaseW, portal.triHeight],
        portalInfo: [portal.active ? 1.0 : 0.0, portal.destWorld, portal.fade, elapsed],
        destSunDir: destCel.sunDir,
        destMoonDir: destCel.moonDir,
      });
    }

    uiClockAccum += dt;
    if (uiClockAccum >= 0.20) {
      uiClockAccum = 0;
      const kmh = Math.abs(bike.speed * 3.6);
      speedDisplay.textContent = `${kmh.toFixed(1)} km/h`;
      if (settings.dayNightCycle && settings.entered) {
        updateTimeUI();
      }
      btnMobLamp.classList.toggle('active', lampPowerCurrent > 0.35);
    }

    fpsFrames++;
    if (now - fpsLastCheck >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsLastCheck));
      const splatsK = renderer && renderer.lastVisibleSplats ? ` · ${(renderer.lastVisibleSplats / 1000).toFixed(1)}k` : '';
      fpsDisplay.textContent = `${fps} FPS${splatsK}`;
      fpsFrames = 0;
      fpsLastCheck = now;
    }
  }

  updateRealmUI();
  updateTimeUI();

  global.__sunflowerApp = {
    bike,
    rider,
    settings,
    portal,
    touchInput,
    isMobileDevice,
    setTimeOfDay,
    setWorld,
    summonPortalAhead,
    startRide,
    showTitleScreen,
    resetToFootpath,
    toggleAutoRide,
    toggleLamp,
    ringBicycleBell,
    syncTouchControlsVisibility,
    getRenderer: () => renderer,
    getAudio: () => audio,
    isReady: () => rendererReady,
  };

  requestAnimationFrame(tick);
  setTimeout(startRendererInit, 20);
})(window);

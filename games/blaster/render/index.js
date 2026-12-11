import { clamp } from '../../../src/engine/math.js';
import { PLAYER_HEIGHT } from '../../../src/engine/mover3d.js';
import { groundHeightAt } from '../../../src/engine/world3d.js';
import { getMapNav, getMapWorld, mapById } from '../maps/index.js';
import { CROUCH_HEIGHT } from '../movement.js';
import { buildMap, makeJumpPad, padColorForMap, disposeMapGeometries } from './map.js';
import {
  createAvatarRecord, updateAvatar, setAvatarWeapon, kickAvatarBlaster,
  disposeAvatarRecord, disposeAvatarGeometries,
} from './avatars.js';
import { createViewmodel } from './viewmodel.js';
import { createEffects } from './effects.js';
import { createHudState, drawHud } from './hud.js';
import { drawRespawn } from './respawn.js';
import { handleBlasterEvent, colorOfPlayer, playFootstepAt } from './events.js';
import { disposeBlasterGeometries } from './blaster.js';
import { drawBlasterFinale, placeFinaleCamera } from './finale.js';
import { finaleExpression } from '../../../src/gfx/finale.js';


let rig = null;
let hudState = createHudState();

/**
 * Create the render rig: scene groups for the world, actors and shadows,
 * the effects pools and the camera-attached viewmodel.
 * @param {object} r3d - The 3D renderer kit.
 * @returns {object} The rig.
 */
function createRig(r3d) {
  const { three, scene, camera } = r3d;
  camera.rotation.order = 'YXZ';
  camera.fov = 70;
  camera.updateProjectionMatrix();
  if (camera.parent !== scene) {
    scene.add(camera);
  }
  const worldGroup = new three.Group();
  worldGroup.name = 'blaster-world';
  const actorGroup = new three.Group();
  actorGroup.name = 'blaster-actors';
  const shadowGroup = new three.Group();
  shadowGroup.name = 'blaster-shadows';
  const placedPadGroup = new three.Group();
  placedPadGroup.name = 'blaster-placed-pads';
  scene.add(worldGroup, actorGroup, shadowGroup, placedPadGroup);
  const effects = createEffects(three, scene);
  const viewmodel = createViewmodel(three, camera);
  return {
    r3d,
    three,
    scene,
    camera,
    worldGroup,
    actorGroup,
    shadowGroup,
    placedPadGroup,
    effects,
    viewmodel,
    time: 0,
    shake: 0,
    mapId: null,
    mapRecord: null,
    world: null,
    avatars: new Map(),
    propById: new Map(),
    killcamKey: null,
    placedPads: [],
    placedPadData: null,
    lastPlayers: new Map(),
    footsteps: new Map(),
    lastFootstepAt: -10,
    hasLocalPose: false,
    localX: 0,
    localZ: 0,
    localYaw: 0,
    camX: 0,
    camY: 0,
    camZ: 0,
    muzzleVector: new three.Vector3(),
    hasMuzzle: false,
  };
}

/**
 * Build the 3D scene shell once per match (the map itself is built lazily
 * on the first render, when the snapshot names it).
 * @param {object} r3d - The 3D renderer kit.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function setupBlaster3d(r3d, ctx) {
  void ctx;
  if (!r3d) {
    return;
  }
  if (rig) {
    disposeBlaster3d();
  }
  rig = createRig(r3d);
  hudState = createHudState();
}

/**
 * Tear the rig down: dispose avatars, effects, viewmodel, map and shared
 * geometries. The framework calls this without arguments.
 * @param {object} [r3d] - The 3D renderer kit, when available.
 * @returns {void}
 */
export function disposeBlaster3d(r3d) {
  void r3d;
  if (!rig) {
    return;
  }
  const old = rig;
  rig = null;
  hudState = createHudState();
  for (const record of old.avatars.values()) {
    disposeAvatarRecord(record);
  }
  old.avatars.clear();
  for (const pad of old.placedPads) {
    pad.dispose();
  }
  if (old.mapRecord) {
    old.mapRecord.dispose();
  }
  old.effects.dispose();
  old.viewmodel.dispose();
  old.scene.remove(old.worldGroup, old.actorGroup, old.shadowGroup, old.placedPadGroup);
  disposeAvatarGeometries();
  disposeMapGeometries();
  disposeBlasterGeometries();
}

/**
 * Make sure the meshes for the snapshot's map are built.
 * @returns {void}
 */
function ensureMap(mapId) {
  const map = mapById(mapId);
  if (rig.mapId === map.id) {
    return;
  }
  if (rig.mapRecord) {
    rig.worldGroup.remove(rig.mapRecord.group);
    rig.mapRecord.dispose();
    rig.mapRecord = null;
  }
  for (const pad of rig.placedPads) {
    rig.placedPadGroup.remove(pad.group);
    pad.dispose();
  }
  rig.placedPads = [];
  rig.placedPadData = null;
  rig.mapRecord = buildMap(rig.r3d, map);
  rig.worldGroup.add(rig.mapRecord.group);
  rig.mapId = map.id;
  rig.world = getMapWorld(map);
  // Build the per-map bot nav graph now, while the intro card loads, so
  // the first play tick does not stall on it (it costs a few hundred ms).
  getMapNav(map);
}

/**
 * Compare two placed-pad snapshot arrays element by element.
 * @param {?Array} first - Cached pad data.
 * @param {Array} second - Fresh pad data.
 * @returns {boolean} True when identical.
 */
function padsEqual(first, second) {
  if (!first || first.length !== second.length) {
    return false;
  }
  for (let index = 0; index < first.length; index += 1) {
    const a = first[index];
    const b = second[index];
    if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] || a[3] !== b[3]) {
      return false;
    }
  }
  return true;
}

/**
 * Rebuild placed bounce pads when the snapshot set changes.
 * @param {object} view - The snapshot.
 * @returns {void}
 */
function syncPlacedPads(view) {
  const pads = view.pads || [];
  if (padsEqual(rig.placedPadData, pads)) {
    return;
  }
  for (const pad of rig.placedPads) {
    rig.placedPadGroup.remove(pad.group);
    pad.dispose();
  }
  rig.placedPads = [];
  const color = padColorForMap(rig.mapId);
  for (const pad of pads) {
    const record = makeJumpPad(rig.three, color, pad[0], pad[1], pad[2], pad[3] || 0);
    rig.placedPadGroup.add(record.group);
    rig.placedPads.push(record);
    rig.placedPadData = null;
  }
  rig.placedPadData = pads.map((pad) => pad.slice());
}

/**
 * Create or remove avatar records to match the participant list.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
function syncAvatars(ctx) {
  const known = new Set();
  for (const info of ctx.players || []) {
    known.add(info.id);
    if (!rig.avatars.has(info.id)) {
      const record = createAvatarRecord(
        rig.three, info, ctx.mode || 'ffa', rig.actorGroup, rig.shadowGroup,
      );
      rig.avatars.set(info.id, record);
    }
  }
  for (const [id, record] of [...rig.avatars.entries()]) {
    if (known.has(id)) {
      continue;
    }
    if (record.holder.parent) {
      record.holder.parent.remove(record.holder);
    }
    if (record.shadow.parent) {
      record.shadow.parent.remove(record.shadow);
    }
    disposeAvatarRecord(record);
    rig.avatars.delete(id);
  }
}

/**
 * Copy one view entry into the reusable last-pose store used by events.
 * @param {object} entry - The view player entry.
 * @returns {void}
 */
function rememberPose(entry) {
  let saved = rig.lastPlayers.get(entry.id);
  if (!saved) {
    saved = { id: entry.id, x: 0, y: 0, z: 0, yawAngle: 0, pitch: 0, alive: false };
    rig.lastPlayers.set(entry.id, saved);
  }
  saved.x = entry.x || 0;
  saved.y = entry.y || 0;
  saved.z = entry.z || 0;
  saved.yawAngle = entry.yawAngle || 0;
  saved.pitch = entry.pitch || 0;
  saved.alive = Boolean(entry.alive);
}

/**
 * Pose every avatar and the viewmodel, place the camera (first person when
 * the local player is alive, a slow orbit for spectators and the respawn
 * screen), update effects and remember poses for events.
 * @param {object} view - The snapshot.
 * @param {object} ctx - The render context.
 * @param {object} r - The renderer drawing kit.
 * @param {number} dt - Frame time in seconds.
 * @returns {?object} The local view entry.
 */
function updateScene(view, ctx, r, dt) {
  ensureMap(view.map);
  syncAvatars(ctx);
  syncPlacedPads(view);
  if (rig.mapRecord) {
    rig.mapRecord.update(rig.time, dt, view.props || []);
    rig.propById = new Map(
      (rig.mapRecord.liveProps || []).map((prop) => [prop.id, prop]),
    );
  }
  for (const pad of rig.placedPads) {
    pad.update(rig.time);
  }
  rig.effects.update(dt);

  const players = view.players || [];
  const infos = {};
  for (const info of ctx.players || []) {
    infos[info.id] = info;
  }
  const meInfo = ctx.myId ? infos[ctx.myId] : null;
  const me = ctx.myId ? players.find((player) => player.id === ctx.myId) || null : null;

  // Finale reactions: places from the frozen ranking while revealing.
  const fin = view.finale || null;
  const placeById = new Map();
  if (fin && fin.phase === 'reveal') {
    const groups = (ctx.mode === 'teams' && fin.teamRanking && fin.teamRanking.length > 0
      ? fin.teamRanking
      : (fin.ranking || []));
    let place = 1;
    for (const group of groups) {
      const ids = Array.isArray(group) ? group : [group];
      let memberIds = ids;
      if (ctx.mode === 'teams') {
        const team = (ctx.teams || []).find((entry) => String(entry.id) === String(ids[0]));
        if (team) memberIds = team.members || ids;
      }
      for (const id of memberIds) placeById.set(String(id), place);
      place += ids.length;
    }
  }

  for (const entry of players) {
    // Footsteps for nearby enemies: accumulate ground distance travelled
    // since the last pose and patter every stride or so (distance, pan and
    // the global throttle live in playFootstepAt).
    const prevPose = rig.lastPlayers.get(entry.id);
    if (prevPose && prevPose.alive && entry.alive && entry.id !== ctx.myId) {
      const info = infos[entry.id];
      const isEnemy = !meInfo || !info || ctx.mode !== 'teams'
        || info.team === null || info.team === undefined || meInfo.team !== info.team;
      const track = rig.footsteps.get(entry.id);
      if (isEnemy && entry.grounded) {
        const acc = (track ? track.acc : 0)
          + Math.hypot((entry.x || 0) - prevPose.x, (entry.z || 0) - prevPose.z);
        if (acc >= 2.1) {
          rig.footsteps.set(entry.id, { acc: acc - 2.1 });
          playFootstepAt(rig, entry.x || 0, entry.z || 0);
        } else {
          rig.footsteps.set(entry.id, { acc });
        }
      } else if (track) {
        track.acc = 0;
      }
    }
    rememberPose(entry);
    const record = rig.avatars.get(entry.id);
    if (!record) {
      continue;
    }
    setAvatarWeapon(record, rig.three, entry.weapon || 'zapper');
    const info = infos[entry.id] || record.info;
    const isTeammate = ctx.mode === 'teams' && meInfo
      && info.team !== null && info.team !== undefined && info.team === meInfo.team;
    const groundY = rig.world ? groundHeightAt(rig.world, entry.x || 0, entry.z || 0, (entry.y || 0) + 0.6) : null;
    updateAvatar(record, entry, {
      time: rig.time,
      dt,
      mode: ctx.mode || 'ffa',
      // During the reveal the camera orbits in third person, so the
      // local player is drawn like everyone else (with their reaction).
      isLocal: entry.id === ctx.myId && !(fin && fin.phase === 'reveal'),
      isTeammate,
      expression: placeById.has(String(entry.id))
        ? finaleExpression(placeById.get(String(entry.id)))
        : undefined,
    }, groundY);
  }

  const camera = rig.camera;
  let wantedFov = 55;
  const finaleCam = placeFinaleCamera(rig, view, ctx, players, r) !== null;
  if (finaleCam) {
    // Camera already placed by the finale branch above.
  } else if (me && me.alive) {
    wantedFov = me.zoom ? 35 : 70;
    const eyeHeight = (me.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT) - 0.25;
    let offsetX = 0;
    let offsetY = 0;
    let roll = 0;
    if (rig.shake > 0.001) {
      offsetX = Math.sin(rig.time * 47) * rig.shake * 0.05;
      offsetY = Math.cos(rig.time * 53) * rig.shake * 0.04;
      roll = Math.sin(rig.time * 39) * rig.shake * 0.03;
    }
    camera.position.set(me.x || 0, (me.y || 0) + eyeHeight + offsetY, me.z || 0);
    camera.translateX(offsetX);
    camera.rotation.set(me.pitch || 0, me.yawAngle || 0, roll);
    rig.hasLocalPose = true;
    rig.localX = me.x || 0;
    rig.localZ = me.z || 0;
    rig.localYaw = me.yawAngle || 0;
  } else {
    rig.hasLocalPose = Boolean(me);
    if (me) {
      rig.localX = me.x || 0;
      rig.localZ = me.z || 0;
      rig.localYaw = me.yawAngle || 0;
    }
    const angle = rig.time * 0.07 + 0.85;
    camera.position.set(
      Math.sin(angle) * 27,
      14.5 + Math.sin(rig.time * 0.11) * 2,
      Math.cos(angle) * 27,
    );
    camera.lookAt(0, 1, 0);
  }
  if (Math.abs(camera.fov - wantedFov) > 0.01) {
    camera.fov += (wantedFov - camera.fov) * Math.min(1, dt * 10);
    camera.updateProjectionMatrix();
  }
  rig.camX = camera.position.x;
  rig.camY = camera.position.y;
  rig.camZ = camera.position.z;
  rig.shake *= Math.exp(-dt * 6);

  const localColor = colorOfPlayer(ctx, ctx.myId, r);
  rig.viewmodel.update(!finaleCam && me && me.alive ? me : null, dt, localColor);
  if (me && me.alive && rig.viewmodel.getMuzzleWorld(rig.muzzleVector)) {
    rig.hasMuzzle = true;
  }
  return me;
}

/**
 * Render Blaster Arena: the 3D scene when available, then the 2D HUD or
 * the respawn screen on top.
 * @param {object} r - The renderer drawing kit (with an optional r3d).
 * @param {object} view - The interpolated snapshot.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function renderBlaster(r, view, ctx) {
  if (!view || !ctx) {
    return;
  }
  const dt = clamp(typeof ctx.dt === 'number' && ctx.dt > 0 ? ctx.dt : 1 / 60, 0, 0.05);
  const fin = view.finale || null;
  // The kill cam replays in slow motion: avatar and effect clocks run
  // at a fraction of real time while it plays.
  const timeScale = fin && fin.phase === 'killcam' ? 0.35 : 1;
  let me = null;
  if (r.r3d) {
    if (!rig || rig.scene !== r.r3d.scene) {
      setupBlaster3d(r.r3d, ctx);
    }
    rig.time += dt * timeScale;
    me = updateScene(view, ctx, r, dt * timeScale);
  } else {
    me = ctx.myId
      ? (view.players || []).find((player) => player.id === ctx.myId) || null
      : null;
  }

  if (fin && fin.phase !== 'done') {
    drawBlasterFinale(r, view, ctx, hudState);
  } else if (me && !me.alive) {
    drawRespawn(r, me, colorOfPlayer(ctx, ctx.myId, r), hudState.eliminated);
  } else {
    drawHud(r, view, ctx, hudState, dt);
  }
}


/**
 * React to simulation events (see events.js for the full handling).
 * @param {object} r - The renderer drawing kit.
 * @param {object} event - The event with type and data.
 * @param {object} ctx - The render context.
 * @returns {void}
 */
export function onBlasterEvent(r, event, ctx) {
  handleBlasterEvent(rig, hudState, r, event, ctx);
}

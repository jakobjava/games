import { clamp, wrapAngle } from '../../src/engine/math.js';
import { moveCharacter, PLAYER_RADIUS, PLAYER_HEIGHT } from '../../src/engine/mover3d.js';
import { aabbOverlapsBlock, queryBox } from '../../src/engine/world3d.js';
import { LOOK_PITCH_LIMIT } from '../../src/engine/input-state.js';

export const WALK_SPEED = 6.5;
export const SPRINT_SPEED = 9;
export const CROUCH_SPEED = 3.5;
export const SLIDE_SPEED = 11;
export const SLIDE_TIME = 0.8;
export const SLIDE_COOLDOWN = 1;
export const JUMP_SPEED = 7;
export const GRAVITY = 20;
export const CROUCH_HEIGHT = 1.25;
export const PAD_LAUNCH_SPEED = 14;
export const PAD_FORWARD_SPEED = 6;
const GROUND_ACCEL = 65;
const AIR_ACCEL = GROUND_ACCEL * 0.3;
const MAX_FALL_SPEED = -35;

/**
 * Read a held-button flag from a full or network-style input.
 * @param {object} input - The input object.
 * @param {string} name - The button name.
 * @returns {boolean} True when held.
 */
function downFlag(input, name) {
  if (input && input.down && input.down[name] === true) return true;
  return Boolean(input && input.buttons && input.buttons[name] === true);
}

/**
 * Read a pressed-button flag from a full or network-style input.
 * @param {object} input - The input object.
 * @param {string} name - The button name.
 * @returns {boolean} True when it went down this tick.
 */
function pressedFlag(input, name) {
  return Boolean(input && input.pressed && input.pressed[name] === true);
}

/**
 * Decrease a timer field toward zero.
 * @param {object} player - The player-like object to mutate.
 * @param {string} field - The timer field name.
 * @param {number} dt - Tick length in seconds.
 * @returns {void}
 */
function tickDown(player, field, dt) {
  if (typeof player[field] === 'number' && player[field] > 0) {
    player[field] = Math.max(0, player[field] - dt);
  }
}

/**
 * Forward and right unit vectors for a yaw angle.
 * @param {number} yaw - Heading in radians (0 looks down -Z, positive turns left).
 * @returns {{forward: object, right: object}} Horizontal unit vectors.
 */
export function groundVectors(yaw) {
  return {
    forward: { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    right: { x: Math.cos(yaw), z: -Math.sin(yaw) },
  };
}

/**
 * Whether standing at full height here would put the body inside a solid
 * (for example crouched under a water-tank body on its legs). Players who
 * cannot stand yet stay crouched until they move clear, instead of growing
 * their capsule into the block above them.
 * @param {object} world - The collision world (may be null for empty space).
 * @param {object} pos - Feet centre position.
 * @returns {boolean} True when the full-height body would overlap a block.
 */
function standBlocked(world, pos) {
  if (!world || !pos) {
    return false;
  }
  const aabb = {
    min: { x: pos.x - PLAYER_RADIUS, y: pos.y, z: pos.z - PLAYER_RADIUS },
    max: { x: pos.x + PLAYER_RADIUS, y: pos.y + PLAYER_HEIGHT, z: pos.z + PLAYER_RADIUS },
  };
  return queryBox(world, aabb).some((block) => aabbOverlapsBlock(aabb, block));
}

/**
 * Apply one tick of movement to a player.
 *
 * Shared by the host step and by client predictSelf, so prediction matches
 * the host. The player needs pos, vel and grounded (the mover3d character
 * fields) plus yaw, pitch and crouch; missing numeric fields count as zero.
 * `pads` are jump pads {x, y, z, yaw} (feet height y, facing yaw); launching
 * sets player.padCooldown and is reported in the return value.
 * `platforms` are moving-block snapshots {x, z, w, d, angle, topOld, top,
 * dx, dy, dz} from the props layer: a player who starts the tick on or
 * above a platform top and ends it inside its footprint is carried by
 * the tick delta and set down on its new top.
 * @param {object} player - The player-like object to mutate.
 * @param {object} input - A full or partial input for this tick.
 * @param {object} world - The collision world (may be null for empty space).
 * @param {number} dt - Tick length in seconds.
 * @param {Array<object>} [pads] - Jump pads to check after moving.
 * @param {Array<object>} [platforms] - Moving platforms to stand on.
 * @returns {{launchedPad: ?object}} The pad launched from this tick, if any.
 */
export function applyMovement(player, input, world, dt, pads = [], platforms = []) {
  const result = { launchedPad: null };
  if (!player || !player.pos) {
    return result;
  }
  if (!player.vel) player.vel = { x: 0, y: 0, z: 0 };
  if (typeof player.yaw !== 'number') player.yaw = 0;
  if (typeof player.pitch !== 'number') player.pitch = 0;

  tickDown(player, 'slideCooldown', dt);
  tickDown(player, 'padCooldown', dt);
  tickDown(player, 'slideTime', dt);

  const startX = player.pos.x;
  const startZ = player.pos.z;
  const startY = player.pos.y;

  // Look angles come from the input when present (bots and pointer lock).
  const look = input && input.look ? input.look : null;
  if (look && typeof look.yaw === 'number' && Number.isFinite(look.yaw)) {
    player.yaw = wrapAngle(look.yaw);
  }
  if (look && typeof look.pitch === 'number' && Number.isFinite(look.pitch)) {
    player.pitch = clamp(look.pitch, -LOOK_PITCH_LIMIT, LOOK_PITCH_LIMIT);
  }

  const move = input && input.move ? input.move : { x: 0, y: 0 };
  let moveX = typeof move.x === 'number' && Number.isFinite(move.x) ? move.x : 0;
  let moveY = typeof move.y === 'number' && Number.isFinite(move.y) ? move.y : 0;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen > 1) {
    moveX /= moveLen;
    moveY /= moveLen;
  }
  const forwardInput = -moveY;
  const { forward, right } = groundVectors(player.yaw);

  const wasGrounded = Boolean(player.grounded);
  const crouchDown = downFlag(input, 'crouch');
  const crouchPressed = pressedFlag(input, 'crouch') || (crouchDown && !player.crouch);
  const zooming = downFlag(input, 'secondary') && player.currentWeapon === 'longshot';
  player.zooming = zooming;
  const sprintCandidate = downFlag(input, 'dash') && forwardInput > 0.1 && !zooming;

  // Starting a slide: crouch tapped while sprinting along the ground.
  const speedNow = Math.hypot(player.vel.x, player.vel.z);
  if (crouchPressed && wasGrounded && sprintCandidate && (player.slideCooldown || 0) <= 0
    && (player.slideTime || 0) <= 0) {
    let dirX = player.vel.x;
    let dirZ = player.vel.z;
    if (speedNow < 0.5) {
      dirX = forward.x * forwardInput + right.x * moveX;
      dirZ = forward.z * forwardInput + right.z * moveX;
    }
    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen > 0.001) {
      player.slideDx = dirX / dirLen;
      player.slideDz = dirZ / dirLen;
      player.slideTime = SLIDE_TIME;
      player.slideCooldown = SLIDE_COOLDOWN;
      player.vel.x = player.slideDx * SLIDE_SPEED;
      player.vel.z = player.slideDz * SLIDE_SPEED;
    }
  }

  const sliding = (player.slideTime || 0) > 0 && wasGrounded;
  player.sliding = sliding;
  player.crouch = crouchDown || sliding || standBlocked(world, player.pos);
  player.sprinting = sprintCandidate && !player.crouch;

  // Jumping out of a slide keeps the slide speed: flag it so the air below
  // steers along the current velocity instead of braking toward walk speed.
  const jumping = wasGrounded && downFlag(input, 'jump');
  if (sliding && jumping) {
    player.slideJump = true;
    player.slideTime = 0;
    player.sliding = false;
  }

  let wishDir;
  let speed;
  if (player.slideJump && !wasGrounded) {
    const airSpeed = Math.hypot(player.vel.x, player.vel.z);
    if (airSpeed > 0.001) {
      wishDir = { x: player.vel.x / airSpeed, y: 0, z: player.vel.z / airSpeed };
    } else {
      wishDir = { x: 0, y: 0, z: 0 };
    }
    speed = Math.max(airSpeed, SLIDE_SPEED * 0.8);
  } else if (sliding) {
    const frac = clamp(1 - (player.slideTime || 0) / SLIDE_TIME, 0, 1);
    speed = SLIDE_SPEED + (CROUCH_SPEED - SLIDE_SPEED) * frac;
    let dirX = player.slideDx;
    let dirZ = player.slideDz;
    const dirLen = Math.hypot(dirX || 0, dirZ || 0);
    if (dirLen < 0.001 && speedNow > 0.001) {
      dirX = player.vel.x / speedNow;
      dirZ = player.vel.z / speedNow;
    } else if (dirLen >= 0.001) {
      dirX /= dirLen;
      dirZ /= dirLen;
    } else {
      dirX = forward.x;
      dirZ = forward.z;
    }
    player.slideDx = dirX;
    player.slideDz = dirZ;
    wishDir = { x: dirX, y: 0, z: dirZ };
  } else {
    if (player.crouch) {
      speed = CROUCH_SPEED;
    } else if (player.sprinting) {
      speed = SPRINT_SPEED;
    } else {
      speed = WALK_SPEED;
    }
    if (zooming) {
      speed *= 0.5;
    }
    wishDir = {
      x: forward.x * forwardInput + right.x * moveX,
      y: 0,
      z: forward.z * forwardInput + right.z * moveX,
    };
  }

  const moved = moveCharacter(
    { pos: player.pos, vel: player.vel, grounded: player.grounded },
    wishDir,
    {
      world,
      speed,
      gravity: GRAVITY,
      jumpSpeed: JUMP_SPEED,
      groundAccel: GROUND_ACCEL,
      airAccel: AIR_ACCEL,
      jump: jumping,
      height: player.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT,
      radius: PLAYER_RADIUS,
    },
    dt,
  );
  player.pos = moved.pos;
  player.vel = moved.vel;
  player.grounded = moved.grounded;
  if (player.vel.y < MAX_FALL_SPEED) {
    player.vel.y = MAX_FALL_SPEED;
  }

  if (player.grounded) {
    player.slideJump = false;
  } else if (!player.slideJump) {
    player.slideTime = 0;
    player.sliding = false;
  }

  // Moving platforms: the static world knows nothing of them, so a
  // player who was on (or falling through) the top this tick and ends
  // inside the footprint is carried along and set down on the new top.
  for (const platform of platforms || []) {
    const angle = platform.angle || 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const inside = (px, pz, cx, cz) => {
      const dx = px - cx;
      const dz = pz - cz;
      return Math.abs(dx * cos + dz * sin) <= platform.w / 2 + 0.08
        && Math.abs(-dx * sin + dz * cos) <= platform.d / 2 + 0.08;
    };
    const wasOn = inside(startX, startZ, platform.x, platform.z);
    const isIn = inside(player.pos.x, player.pos.z,
      platform.x + (platform.dx || 0), platform.z + (platform.dz || 0));
    if (!(wasOn || isIn)) continue;
    if (startY < platform.topOld - 0.55) continue;
    if (player.pos.y > platform.top + 0.3 || player.pos.y < platform.top - 1.1) continue;
    if (player.vel.y > 1) continue;
    player.pos.x += platform.dx || 0;
    player.pos.z += platform.dz || 0;
    player.pos.y = platform.top;
    player.vel.y = 0;
    player.grounded = true;
    player.slideJump = false;
    break;
  }

  // Jump pads: launch when standing on one (or dropping onto it), at most
  // once per short cooldown so the rise does not retrigger it.
  if ((player.padCooldown || 0) <= 0 && (player.grounded || player.vel.y <= 0)) {
    for (const pad of pads || []) {
      const dx = player.pos.x - pad.x;
      const dz = player.pos.z - pad.z;
      if (dx * dx + dz * dz > 1.25 * 1.25) continue;
      if (Math.abs(player.pos.y - pad.y) > 0.9) continue;
      const { forward: padForward } = groundVectors(pad.yaw || 0);
      player.vel.x = padForward.x * PAD_FORWARD_SPEED;
      player.vel.z = padForward.z * PAD_FORWARD_SPEED;
      player.vel.y = PAD_LAUNCH_SPEED;
      player.grounded = false;
      player.slideJump = false;
      player.slideTime = 0;
      player.sliding = false;
      player.padCooldown = 0.6;
      result.launchedPad = pad;
      break;
    }
  }

  return result;
}

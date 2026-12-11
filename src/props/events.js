// One-shot prop events: the return value of stepProps, damageProp and
// explodeAt, and (when ctx.emit exists) the events sent to clients through
// the framework. Games turn them into particles and sound in onEvent().

/**
 * Create the environment events are collected in for one call.
 * @param {object} [ctx] - Simulation context (its emit is used when present).
 * @param {object} [opts] - {emit: false} to collect without calling ctx.emit.
 * @returns {{events: Array<object>, ctx: object|null, emit: boolean}} The env.
 */
export function makeEventEnv(ctx, opts = {}) {
  return { events: [], ctx: ctx || null, emit: !opts || opts.emit !== false };
}

/**
 * Record an event and forward it to ctx.emit when available.
 * @param {{events: Array, ctx: object|null, emit: boolean}} env - The env.
 * @param {string} type - Event type (teleport, explode, switch, propHit...).
 * @param {object} [data] - Event payload (propId, bodyId, x, y, ...).
 * @returns {object} The recorded event {type, ...data}.
 */
export function emitEvent(env, type, data = {}) {
  const event = { type, ...data };
  env.events.push(event);
  if (env.emit && env.ctx && typeof env.ctx.emit === 'function') {
    env.ctx.emit(type, data);
  }
  return event;
}

/**
 * The sfx.js sound name for a prop event, or null when it should stay quiet
 * (repeating or minor events). Games play it with sfx.play(name).
 * @param {object} event - An event from the props library.
 * @returns {?string} The sound name, or null.
 */
export function propSoundForEvent(event) {
  if (!event || typeof event.type !== 'string') {
    return null;
  }
  switch (event.type) {
    case 'teleport': return 'propTeleport';
    case 'explode': return 'propBoom';
    case 'break': return 'propCrack';
    case 'switch': return 'propClunk';
    case 'plate': return event.on ? 'propClunk' : null;
    case 'pickupReady': return 'pickup';
    case 'capture': return event.bodyId ? 'pickup' : null;
    case 'spikeHit': return 'hit';
    case 'pitFall': return 'whoosh';
    case 'propHit':
      if (event.kind === 'jump') return 'propLaunch';
      if (event.kind === 'fuse' || event.kind === 'chain') return 'propFuse';
      if (event.kind === 'bumper') return 'propBoing';
      if (event.kind === 'mirror') return 'bounce';
      if (event.kind === 'crate' || event.kind === 'glass') return 'propCrack';
      return null;
    default: return null;
  }
}

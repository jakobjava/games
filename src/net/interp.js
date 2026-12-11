// Pure snapshot interpolation.
//
// Views are plain JSON data. Entity arrays (the names a game declares in
// `game.entities`) are matched between two views by entity `id`; every
// numeric field of a matched entity is interpolated, and every other field
// comes from the newer view. Angle fields (`angle`, `facing`, or any field
// ending in `Angle`) take the shortest way round. Entities that only exist
// in the newer view appear as they are; entities missing there are gone.

import { lerp, lerpAngle, clamp } from '../engine/math.js';

/**
 * Deep-clone plain JSON-compatible data.
 * @param {*} value - The value to clone.
 * @returns {*} A fresh copy of the value.
 */
export function deepClone(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => deepClone(entry));
  }
  if (value !== null && typeof value === 'object') {
    const copy = {};
    for (const key of Object.keys(value)) {
      copy[key] = deepClone(value[key]);
    }
    return copy;
  }
  return value;
}

/**
 * Check whether a field name holds an angle in radians.
 * @param {string} field - The field name.
 * @returns {boolean} True for `angle`, `facing`, and names ending in `Angle`.
 */
export function isAngleField(field) {
  return typeof field === 'string'
    && (field === 'angle' || field === 'facing' || field.endsWith('Angle'));
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function clampFraction(t) {
  return finiteNumber(t) ? clamp(t, 0, 1) : 0;
}

/**
 * Interpolate one entity between an older and a newer version of it.
 * @param {object} older - The entity in the older view, or null.
 * @param {object} newer - The entity in the newer view.
 * @param {number} t - Fraction along the way, clamped to [0, 1].
 * @returns {object} The interpolated entity, as a fresh object.
 */
export function interpolateEntity(older, newer, t) {
  const fraction = clampFraction(t);
  const result = {};
  for (const key of Object.keys(newer)) {
    const nextValue = newer[key];
    const oldValue = older ? older[key] : undefined;
    if (finiteNumber(nextValue) && finiteNumber(oldValue)) {
      result[key] = isAngleField(key)
        ? lerpAngle(oldValue, nextValue, fraction)
        : lerp(oldValue, nextValue, fraction);
    } else {
      result[key] = deepClone(nextValue);
    }
  }
  return result;
}

function interpolateArray(olderList, newerList, t) {
  const olderById = new Map();
  olderList.forEach((entity, index) => {
    if (entity && typeof entity === 'object' && entity.id !== undefined) {
      if (!olderById.has(entity.id)) olderById.set(entity.id, entity);
    } else {
      olderById.set(index, entity);
    }
  });
  return newerList.map((entity, index) => {
    if (!entity || typeof entity !== 'object') {
      return deepClone(entity);
    }
    let older = null;
    if (entity.id !== undefined && olderById.has(entity.id)) {
      older = olderById.get(entity.id);
    } else if (entity.id === undefined && olderById.has(index)) {
      older = olderById.get(index);
    }
    return older ? interpolateEntity(older, entity, t) : deepClone(entity);
  });
}

/**
 * Interpolate between two views.
 * @param {object} olderView - The older snapshot view, or null.
 * @param {object} newerView - The newer snapshot view, or null.
 * @param {number} t - Fraction along the way, clamped to [0, 1].
 * @param {Array<string>} [entityNames] - View fields holding entity arrays.
 * @returns {object|null} A fresh interpolated view, or null if both are null.
 */
export function interpolateViews(olderView, newerView, t, entityNames = []) {
  if (newerView === null || newerView === undefined) {
    return olderView ? deepClone(olderView) : null;
  }
  if (!olderView) {
    return deepClone(newerView);
  }
  const result = deepClone(newerView);
  const names = Array.isArray(entityNames) ? entityNames : [];
  for (const name of names) {
    const olderList = olderView[name];
    const newerList = newerView[name];
    if (!Array.isArray(newerList)) {
      continue;
    }
    if (!Array.isArray(olderList)) {
      continue;
    }
    result[name] = interpolateArray(olderList, newerList, t);
  }
  return result;
}

function snapshotTime(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return NaN;
  if (finiteNumber(snapshot.sentAt)) return snapshot.sentAt;
  if (finiteNumber(snapshot.time)) return snapshot.time;
  if (finiteNumber(snapshot.timestamp)) return snapshot.timestamp;
  return NaN;
}

function snapshotView(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  return snapshot.view !== undefined ? snapshot.view : snapshot;
}

/**
 * Pick the interpolated view for a render time from a snapshot buffer.
 * Snapshots are `{ sentAt, view }` objects (a missing `view` means the
 * snapshot itself is the view). Before the first snapshot time the first
 * view is held, after the last snapshot time the last view is held (never
 * extrapolated), and with fewer than two usable snapshots the latest one
 * is used as it is.
 * @param {Array<object>} snapshots - Buffered snapshots, oldest first.
 * @param {number} renderTime - The time to render, in the snapshots' clock.
 * @param {Array<string>} [entityNames] - View fields holding entity arrays.
 * @returns {object|null} A fresh view, or null when the buffer is empty.
 */
export function interpolateSnapshots(snapshots, renderTime, entityNames = []) {
  if (!Array.isArray(snapshots) || snapshots.length === 0) {
    return null;
  }
  const sorted = snapshots.slice().sort((a, b) => snapshotTime(a) - snapshotTime(b));
  const lastIndex = sorted.length - 1;
  if (sorted.length === 1 || !finiteNumber(snapshotTime(sorted[0]))
    || !finiteNumber(snapshotTime(sorted[lastIndex]))) {
    return deepClone(snapshotView(sorted[lastIndex]));
  }
  if (!finiteNumber(renderTime) || renderTime <= snapshotTime(sorted[0])) {
    return deepClone(snapshotView(sorted[0]));
  }
  if (renderTime >= snapshotTime(sorted[lastIndex])) {
    return deepClone(snapshotView(sorted[lastIndex]));
  }
  for (let index = 0; index < lastIndex; index += 1) {
    const start = snapshotTime(sorted[index]);
    const end = snapshotTime(sorted[index + 1]);
    if (renderTime >= start && renderTime < end) {
      const t = end > start ? (renderTime - start) / (end - start) : 0;
      return interpolateViews(
        snapshotView(sorted[index]),
        snapshotView(sorted[index + 1]),
        t,
        entityNames,
      );
    }
  }
  return deepClone(snapshotView(sorted[lastIndex]));
}

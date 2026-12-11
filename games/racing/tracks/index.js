// Drift Derby track definitions, built into runtime tracks once.
// The simulation state only stores the track id, never this geometry.

import { buildTrack } from '../track.js';
import { backyardRallyTrack } from './backyard-rally.js';
import { constructionSiteTrack } from './construction-site.js';
import { neonCityTrack } from './neon-city.js';
import { glacierPassTrack } from './glacier-pass.js';
import { lavaFoundryTrack } from './lava-foundry.js';
import { pinballParkTrack } from './pinball-park.js';

export const trackDefs = [
  backyardRallyTrack,
  constructionSiteTrack,
  neonCityTrack,
  glacierPassTrack,
  lavaFoundryTrack,
  pinballParkTrack,
];
export const tracks = trackDefs.map((def) => {
  const track = buildTrack(def);
  // Raised sections (bridges, flyovers, crests) become level bands on
  // the built track (see elevatedBands in track.js): the simulation
  // keeps karts on different levels apart, the renderer layers them.
  track.elevated = (def.elevated || []).map((section) => ({ ...section }));
  return track;
});
export const TRACK_IDS = tracks.map((track) => track.id);

const trackById = {};
for (const track of tracks) {
  trackById[track.id] = track;
}

/**
 * Get a runtime track by id, falling back to the first track.
 * @param {string} id - The track id.
 * @returns {object} The runtime track.
 */
export function getTrack(id) {
  return trackById[id] || tracks[0];
}

/**
 * Pick the track for a round from lobby settings.
 * @param {object} settings - Lobby settings, maybe empty.
 * @param {object} rng - The seeded simulation rng.
 * @returns {string} A track id.
 */
export function pickTrackId(settings, rng) {
  const wanted = settings && settings.track;
  if (TRACK_IDS.includes(wanted)) return wanted;
  return rng.pick(TRACK_IDS);
}

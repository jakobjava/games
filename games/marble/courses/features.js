import { tracePath } from './path.js';
import { addBlock, addSlab } from './blocks.js';

// Course features placed on or over the track segments: the half-pipe,
// raised beam shortcuts, boost strips, bumper poles, spinning bars and
// the ferry platform. Moving elements are pure functions of time (see
// ../elements.js for their positions at a given time).

/**
 * Attach the feature methods to a builder.
 * @param {object} builder - The course builder.
 * @returns {void}
 */
export function attachFeatures(builder) {
  /**
   * Half-pipe channel: flat floor, slanted side ramps, outer decks and
   * guard walls. opts: {color, sideColor, wallColor, rise}.
   * @param {number} len - Segment length in meters.
   * @param {object} [opts] - Colours and side rise.
   * @returns {object} Segment record.
   */
  builder.halfPipe = (len, opts = {}) => {
    len *= builder.lengthScale;
    const rise = opts.rise || 1.6;
    const cx = builder.x;
    const zNear = builder.z;
    const zFar = builder.z - len;
    const topY = builder.y;
    // Floor.
    addSlab(builder, cx, cx, zNear, zFar, topY, 4, { color: opts.color });
    // Side ramps (uphill away from the floor) and their outer decks.
    addBlock(
      builder,
      { x: cx - 4.5, y: topY, z: zFar }, { x: cx - 2, y: topY + rise, z: zNear },
      { color: opts.sideColor, ramp: 'west' },
    );
    addBlock(
      builder,
      { x: cx + 2, y: topY, z: zFar }, { x: cx + 4.5, y: topY + rise, z: zNear },
      { color: opts.sideColor, ramp: 'east' },
    );
    addSlab(builder, cx - 5.1, cx - 5.1, zNear, zFar, topY + rise, 1.2, { color: opts.color });
    addSlab(builder, cx + 5.1, cx + 5.1, zNear, zFar, topY + rise, 1.2, { color: opts.color });
    // Guard walls on the outer edges so the channel keeps its marbles.
    addBlock(
      builder,
      { x: cx - 5.85, y: topY + rise, z: zFar }, { x: cx - 5.5, y: topY + rise + 1.1, z: zNear },
      { color: opts.wallColor },
    );
    addBlock(
      builder,
      { x: cx + 5.5, y: topY + rise, z: zFar }, { x: cx + 5.85, y: topY + rise + 1.1, z: zNear },
      { color: opts.wallColor },
    );
    tracePath(builder, { x: cx, y: topY, z: zFar });
    builder.z = zFar;
    return {
      cx, cz: (zNear + zFar) / 2, topY, startX: cx, startZ: zNear, endX: cx, endZ: zFar, width: 11.7,
    };
  };

  /**
   * Raised beam shortcut running beside the next stretch of main track.
   * Adds entry ramp, beam and exit ramp blocks over the next len meters;
   * the caller then lays that many meters of main track. The beam sits
   * over the main platform, so falling off it lands on the main route.
   * opts: {side, offset, up, width, color, rampColor, speed, phase}.
   * @param {number} len - Shortcut length in meters.
   * @param {object} [opts] - Side, lane offset, height and colours.
   * @returns {object} The recorded shortcut.
   */
  builder.shortcutBeam = (len, opts = {}) => {
    len *= builder.lengthScale;
    const side = opts.side || 1;
    const offset = opts.offset || 3;
    const up = opts.up || 0.9;
    const width = opts.width || 1.6;
    const beamX = builder.x + side * offset;
    const zNear = builder.z;
    const zFar = builder.z - len;
    const topY = builder.y;
    const entryLen = Math.min(5, len * 0.25);
    const exitLen = Math.min(5, len * 0.25);
    // Entry ramp up from the main surface.
    addBlock(
      builder,
      { x: beamX - width / 2, y: topY, z: zNear - entryLen },
      { x: beamX + width / 2, y: topY + up, z: zNear },
      { color: opts.rampColor, ramp: 'north' },
    );
    // The beam itself.
    addSlab(builder, beamX, beamX, zNear - entryLen, zFar + exitLen, topY + up, width, {
      color: opts.color, thick: 0.5,
    });
    // Exit ramp down.
    addBlock(
      builder,
      { x: beamX - width / 2, y: topY, z: zFar },
      { x: beamX + width / 2, y: topY + up, z: zFar + exitLen },
      { color: opts.rampColor, ramp: 'south' },
    );
    const points = [
      { x: beamX, y: topY, z: zNear },
      { x: beamX, y: topY + up, z: zNear - entryLen },
      { x: beamX, y: topY + up, z: (zNear + zFar) / 2, risk: 1 },
      { x: beamX, y: topY + up, z: zFar + exitLen },
      { x: beamX, y: topY, z: zFar },
    ];
    const record = {
      points, entry: { x: beamX, y: topY, z: zNear }, exit: { x: beamX, y: topY, z: zFar },
      topY: topY + up, power: opts.power || 0,
    };
    builder.shortcuts.push(record);
    return record;
  };

  /**
   * Flat segment with a boost strip over it. opts are flat opts plus
   * {power, boostWidth}.
   * @param {number} len - Segment length in meters.
   * @param {object} [opts] - Flat options and boost power.
   * @returns {object} The recorded boost strip.
   */
  builder.boostFlat = (len, opts = {}) => {
    const startX = builder.x;
    const startZ = builder.z;
    const seg = builder.flat(len, opts);
    const record = {
      x: seg.cx, z: seg.cz, hw: (opts.boostWidth || 4.4) / 2, hd: Math.abs(seg.endZ - seg.startZ) / 2,
      topY: builder.y, dirX: 0, dirZ: -1, power: opts.power || 8.5,
    };
    void startX;
    void startZ;
    builder.boosts.push(record);
    return record;
  };

  /**
   * Record a boost strip at an explicit rectangle (for beam shortcuts).
   * @param {object} strip - {x, z, hw, hd, topY, power}.
   * @returns {object} The recorded strip.
   */
  builder.boostAt = (strip) => {
    const record = {
      x: strip.x, z: strip.z, hw: strip.hw, hd: strip.hd, topY: strip.topY,
      dirX: strip.dirX || 0, dirZ: strip.dirZ === undefined ? -1 : strip.dirZ,
      power: strip.power || 8.5,
    };
    builder.boosts.push(record);
    return record;
  };

  /**
   * Place a bumper (pole obstacle) at an explicit spot.
   * @param {object} spot - {x, z, topY, r, color}.
   * @returns {object} The recorded bumper.
   */
  builder.bumper = (spot) => {
    const record = {
      x: spot.x, z: spot.z, baseY: spot.topY, r: spot.r || 0.45, h: 1.2,
    };
    builder.bumpers.push(record);
    // A low square base the marble can roll over, topped by the pole the
    // element collision pushes away from.
    addBlock(
      builder,
      { x: spot.x - 0.38, y: spot.topY, z: spot.z - 0.38 },
      { x: spot.x + 0.38, y: spot.topY + 0.22, z: spot.z + 0.38 },
      { color: spot.color },
    );
    return record;
  };

  /**
   * Place a spinning bar over the track at an explicit spot.
   * @param {object} spot - {x, z, topY, halfLen, radius, speed, phase, color}.
   * @returns {object} The recorded spinner.
   */
  builder.spinner = (spot) => {
    const record = {
      x: spot.x, z: spot.z, y: spot.topY + 0.78,
      halfLen: spot.halfLen || 3.4, radius: spot.radius || 0.26,
      speed: spot.speed || 1.1, phase: spot.phase || 0,
    };
    builder.spinners.push(record);
    // Centre pole block.
    addBlock(
      builder,
      { x: spot.x - 0.3, y: spot.topY, z: spot.z - 0.3 },
      { x: spot.x + 0.3, y: spot.topY + 1.05, z: spot.z + 0.3 },
      { color: spot.color },
    );
    return record;
  };

  /**
   * Ferry: a moving platform crossing a gap while the track shifts
   * sideways by travelX. Advances the cursor over the gap.
   * opts: {width, color, speed, phase}.
   * @param {number} gapLen - Gap length along z.
   * @param {number} travelX - Sideways shift over the gap.
   * @param {object} [opts] - Platform size and motion.
   * @returns {object} The recorded mover.
   */
  builder.ferry = (gapLen, travelX, opts = {}) => {
    gapLen *= builder.lengthScale;
    const record = {
      kind: 'ferry',
      id: builder.movers.length,
      x0: builder.x,
      zc: builder.z - gapLen / 2,
      topY: builder.y,
      w: opts.width || 4.4,
      d: gapLen + 2.6,
      travelX,
      speed: opts.speed || 0.5,
      phase: opts.phase || 0,
      nearZ: builder.z,
      farZ: builder.z - gapLen,
      entryX: builder.x,
      exitX: builder.x + travelX,
    };
    builder.movers.push(record);
    tracePath(builder, { x: builder.x + travelX, y: builder.y, z: builder.z - gapLen }, { risk: 1 });
    builder.x += travelX;
    builder.z -= gapLen;
    return record;
  };

}

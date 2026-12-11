import { palette, tint, shade } from '../gfx/palette.js';
import { avatar as draw2dAvatar } from '../gfx/avatar.js';
import { FACE_BOX, FACE_TEXTURE_SCALE, radiusAtHeight } from './avatar3dGeometry.js';

// The 2D avatar is rendered into an offscreen canvas at this scale, then
// the face box is cut out of it. The canvas is only as large as the avatar
// plus a small margin: 66 by 84 units at scale 6, centred on the ground
// point.
const SOURCE_SCALE = FACE_TEXTURE_SCALE;
const SOURCE_WIDTH = 520;
const SOURCE_HEIGHT = 560;
const SOURCE_GROUND_X = 260;
const SOURCE_GROUND_Y = 540;
const FACE_CANVAS_WIDTH = (FACE_BOX.xMax - FACE_BOX.xMin) * SOURCE_SCALE;
const FACE_CANVAS_HEIGHT = (FACE_BOX.heightMax - FACE_BOX.heightMin) * SOURCE_SCALE;

/**
 * Create a transparent 2D canvas with its context.
 * @param {number} width - The canvas width in pixels.
 * @param {number} height - The canvas height in pixels.
 * @returns {{canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D}} The canvas and context.
 */
export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

/**
 * Parse a hex color string into red, green and blue channels.
 * @param {string} hex - The color in rrggbb hex form.
 * @returns {number[]} The [r, g, b] channels, each 0 to 255.
 */
function hexChannels(hex) {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

/**
 * Squared distance from a color to the straight segment between two colors
 * in RGB space. Anti-aliased pixels lie on the segment between the two
 * colors they blend, so this tells which pair of colors a pixel came from.
 * @param {number} red - The pixel red channel.
 * @param {number} green - The pixel green channel.
 * @param {number} blue - The pixel blue channel.
 * @param {number[]} start - The segment start color as [r, g, b].
 * @param {number[]} end - The segment end color as [r, g, b].
 * @returns {number} The squared distance.
 */
function distanceSquaredToSegment(red, green, blue, start, end) {
  const deltaR = end[0] - start[0];
  const deltaG = end[1] - start[1];
  const deltaB = end[2] - start[2];
  const lengthSquared = deltaR * deltaR + deltaG * deltaG + deltaB * deltaB;
  let fraction = 0;
  if (lengthSquared > 0) {
    fraction = ((red - start[0]) * deltaR + (green - start[1]) * deltaG
      + (blue - start[2]) * deltaB) / lengthSquared;
    fraction = Math.min(1, Math.max(0, fraction));
  }
  const closestR = start[0] + deltaR * fraction - red;
  const closestG = start[1] + deltaG * fraction - green;
  const closestB = start[2] + deltaB * fraction - blue;
  return closestR * closestR + closestG * closestG + closestB * closestB;
}

/**
 * Whether the 2D avatar would be blinking at a moment. This mirrors the
 * blink phase in src/gfx/avatar.js so the decal cache knows when the face
 * actually changes; the drawing itself still comes from avatar().
 * @param {number} slot - The player slot.
 * @param {number} time - The animation time in seconds.
 * @param {string} expression - The facial expression.
 * @param {boolean} blinkEnabled - Whether blinking is allowed.
 * @returns {boolean} True when the eyes are closed for a blink.
 */
export function isBlinkingAt(slot, time, expression, blinkEnabled) {
  if (!blinkEnabled || expression === 'ko' || expression === 'happy' || expression === 'hurt') {
    return false;
  }
  const blinkPeriod = 3 + (((slot + 1) * 0.61803398875) % 1) * 2;
  const blinkPhase = (((time + (slot + 1) * 0.83) % blinkPeriod) + blinkPeriod) % blinkPeriod;
  return blinkPhase < 0.12;
}

/**
 * Create a painter for avatar face decals. Each painter owns an offscreen
 * source canvas; painting draws the whole 2D avatar into it with the real
 * avatar() code, then copies the face box out, making every background
 * pixel transparent (the body fill, its highlight tint, the darker shades
 * and blends between them) and leaving only ink and eye-white. That keeps
 * the 3D face identical to the 2D face without duplicating its drawing
 * code. Callers only repaint when the expression, look or blink state
 * changes, then flag their texture as updated.
 * @returns {Function} The painter: paint(faceCtx, {player, mode, expression,
 *   facing, time, blinkEnabled, bodyColor}) draws one face into faceCtx
 *   (a FACE_BOX-sized context at FACE_TEXTURE_SCALE resolution).
 */
export function createFacePainter() {
  const sourceCanvas = makeCanvas(SOURCE_WIDTH, SOURCE_HEIGHT);

  /**
   * Paint one face into a decal canvas context.
   * @param {CanvasRenderingContext2D} faceCtx - The decal canvas context.
   * @param {object} opts - Player, mode, expression, facing (angle or null),
   *   time, blinkEnabled and the effective body color in use.
   * @returns {void}
   */
  function paintFace(faceCtx, opts) {
    const sourceCtx = sourceCanvas.ctx;
    sourceCtx.clearRect(0, 0, SOURCE_WIDTH, SOURCE_HEIGHT);
    draw2dAvatar(sourceCtx, SOURCE_GROUND_X, SOURCE_GROUND_Y, {
      player: opts.player,
      mode: opts.mode,
      facing: opts.facing,
      expression: opts.expression,
      scale: SOURCE_SCALE,
      time: opts.time,
      blink: opts.blinkEnabled,
    });

    const eraseColors = [
      hexChannels(opts.bodyColor),
      hexChannels(tint(opts.bodyColor, 0.35)),
      hexChannels(shade(opts.bodyColor, 0.25)),
      hexChannels(shade(opts.bodyColor, 0.35)),
    ];
    const inkChannels = hexChannels(palette.ink);
    const whiteChannels = hexChannels(palette.text);
    // Anti-aliased pixels sit on the segment between the two colors they
    // blend. Face pixels blend ink or eye-white with something; background
    // pixels (for example along the 2D highlight ellipse edge) blend two
    // background colors with each other. The segments decide which kind a
    // blended pixel is, so no highlight edge line is copied to the decal.
    const faceSegments = [[inkChannels, whiteChannels]];
    for (const background of eraseColors) {
      faceSegments.push([inkChannels, background], [whiteChannels, background]);
    }
    const backgroundSegments = [];
    for (let first = 0; first < eraseColors.length; first += 1) {
      for (let second = first + 1; second < eraseColors.length; second += 1) {
        backgroundSegments.push([eraseColors[first], eraseColors[second]]);
      }
    }
    const sourceData = sourceCtx.getImageData(0, 0, SOURCE_WIDTH, SOURCE_HEIGHT).data;
    const faceImage = faceCtx.createImageData(FACE_CANVAS_WIDTH, FACE_CANVAS_HEIGHT);
    const faceData = faceImage.data;
    const sourceX0 = SOURCE_GROUND_X + FACE_BOX.xMin * SOURCE_SCALE;
    const sourceY0 = SOURCE_GROUND_Y - FACE_BOX.heightMax * SOURCE_SCALE;
    for (let row = 0; row < FACE_CANVAS_HEIGHT; row += 1) {
      const sourceRow = (sourceY0 + row) * SOURCE_WIDTH * 4;
      const faceRow = row * FACE_CANVAS_WIDTH * 4;
      const rowHeight = FACE_BOX.heightMax - (row + 0.5) / SOURCE_SCALE;
      // The 2D body outline (5 units wide, centred on the silhouette) must
      // not be copied: near the top of the box it would land on the decal
      // as stray arcs. The band is measured perpendicular to the silhouette
      // (the slope widens the horizontal margin where the outline runs
      // diagonally at the top). Face features sit inside this band, apart
      // from the outermost tips of the determined brows, which shorten a
      // little.
      const silhouetteSlope = (radiusAtHeight(rowHeight + 1) - radiusAtHeight(rowHeight - 1)) / 2;
      const maskLimit = radiusAtHeight(rowHeight) - 3.4 * Math.hypot(1, silhouetteSlope);
      for (let column = 0; column < FACE_CANVAS_WIDTH; column += 1) {
        const sourceIndex = sourceRow + (sourceX0 + column) * 4;
        if (sourceData[sourceIndex + 3] === 0) {
          continue;
        }
        const xUnits = FACE_BOX.xMin + (column + 0.5) / SOURCE_SCALE;
        if (Math.abs(xUnits) > maskLimit) {
          continue;
        }
        const red = sourceData[sourceIndex];
        const green = sourceData[sourceIndex + 1];
        const blue = sourceData[sourceIndex + 2];
        let erased = false;
        for (const [er, eg, eb] of eraseColors) {
          if (red === er && green === eg && blue === eb) {
            erased = true;
            break;
          }
        }
        if (erased) {
          continue;
        }
        const isInk = red === inkChannels[0] && green === inkChannels[1] && blue === inkChannels[2];
        const isWhite = red === whiteChannels[0] && green === whiteChannels[1] && blue === whiteChannels[2];
        if (!isInk && !isWhite) {
          let faceDistance = Infinity;
          for (const [start, end] of faceSegments) {
            faceDistance = Math.min(faceDistance, distanceSquaredToSegment(red, green, blue, start, end));
          }
          let backgroundDistance = Infinity;
          for (const [start, end] of backgroundSegments) {
            backgroundDistance = Math.min(
              backgroundDistance, distanceSquaredToSegment(red, green, blue, start, end),
            );
          }
          if (backgroundDistance < faceDistance) {
            continue;
          }
        }
        const faceIndex = faceRow + column * 4;
        faceData[faceIndex] = red;
        faceData[faceIndex + 1] = green;
        faceData[faceIndex + 2] = blue;
        faceData[faceIndex + 3] = sourceData[sourceIndex + 3];
      }
    }
    faceCtx.putImageData(faceImage, 0, 0);
  }

  return paintFace;
}

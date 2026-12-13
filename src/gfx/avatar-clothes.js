// Clothing and marks for the shared avatar: slot symbols, the hat and
// accessory a player picks in the lobby, drawn in the same chunky ink
// outlined style as the body. Kept apart from avatar.js so each file
// stays readable; avatar.js composes them over the body and face.

import { palette, shade } from './palette.js';

// The eye line in avatar-local units, matching EYE_Y in avatar.js.
const EYE_Y = -60;

/**
 * Draw a belly symbol centered on a point.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} symbol - The symbol name.
 * @param {string} color - The symbol color.
 * @param {number} cx - The centre x.
 * @param {number} cy - The centre y.
 * @param {number} width - The stroke width for the ring symbol.
 * @returns {void}
 */
export function drawSymbolShape(ctx, symbol, color, cx, cy, width) {
  switch (symbol) {
    case 'triangle':
      ctx.beginPath();
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx + 9, cy + 8);
      ctx.lineTo(cx - 9, cy + 8);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'square':
      ctx.fillStyle = color;
      ctx.fillRect(cx - 8.5, cy - 8.5, 17, 17);
      break;
    case 'diamond':
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'star':
      ctx.beginPath();
      for (let index = 0; index < 10; index += 1) {
        const angle = -Math.PI / 2 + (index * Math.PI) / 5;
        const radius = index % 2 === 0 ? 11 : 4.6;
        const pointX = cx + Math.cos(angle) * radius;
        const pointY = cy + Math.sin(angle) * radius;
        if (index === 0) {
          ctx.moveTo(pointX, pointY);
        } else {
          ctx.lineTo(pointX, pointY);
        }
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'cross':
      ctx.beginPath();
      ctx.moveTo(cx - 3.5, cy - 9.5);
      ctx.lineTo(cx + 3.5, cy - 9.5);
      ctx.lineTo(cx + 3.5, cy - 3.5);
      ctx.lineTo(cx + 9.5, cy - 3.5);
      ctx.lineTo(cx + 9.5, cy + 3.5);
      ctx.lineTo(cx + 3.5, cy + 3.5);
      ctx.lineTo(cx + 3.5, cy + 9.5);
      ctx.lineTo(cx - 3.5, cy + 9.5);
      ctx.lineTo(cx - 3.5, cy + 3.5);
      ctx.lineTo(cx - 9.5, cy + 3.5);
      ctx.lineTo(cx - 9.5, cy - 3.5);
      ctx.lineTo(cx - 3.5, cy - 3.5);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'hexagon':
      ctx.beginPath();
      for (let index = 0; index < 6; index += 1) {
        const angle = -Math.PI / 2 + (index * Math.PI) / 3;
        const pointX = cx + Math.cos(angle) * 10;
        const pointY = cy + Math.sin(angle) * 10;
        if (index === 0) {
          ctx.moveTo(pointX, pointY);
        } else {
          ctx.lineTo(pointX, pointY);
        }
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      break;
    case 'ring':
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      break;
  }
}

/**
 * The highest point (smallest y) a hat reaches in local units, feet at 0.
 * @param {string} hat - The hat id.
 * @returns {number} The top y of the hat artwork.
 */
export function hatTopY(hat) {
  switch (hat) {
    case 'wizard': return -150;
    case 'party': return -134;
    case 'propeller': return -114;
    case 'halo': return -112;
    case 'crown': return -110;
    case 'cap': return -104;
    case 'headphones': return -108;
    case 'flower': return -106;
    default: return -96;
  }
}

/**
 * Fill and stroke the current path with the shared chunky ink outline.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} fill - The fill colour.
 * @param {number} width - The outline width.
 * @returns {void}
 */
export function fillOutlined(ctx, fill, width) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * Draw the chosen hat over the crown of the head (head top is y=-84).
 * Every hat is a chunky silhouette in palette colours with an ink
 * outline, so it stays readable when the avatar is drawn small.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} hat - The hat id.
 * @param {number} width - The outline width.
 * @returns {void}
 */
export function drawHat(ctx, hat, width) {
  switch (hat) {
    case 'wizard': {
      // White pointy wizard hat: wide brim, tall bent cone, star badge.
      ctx.beginPath();
      ctx.moveTo(-27, -82);
      ctx.quadraticCurveTo(-16, -118, 12, -148);
      ctx.quadraticCurveTo(18, -136, 27, -82);
      ctx.closePath();
      fillOutlined(ctx, palette.text, width);
      ctx.beginPath();
      ctx.ellipse(0, -82, 41, 10, 0, 0, Math.PI * 2);
      fillOutlined(ctx, palette.text, width);
      drawSymbolShape(ctx, 'star', palette.accent, -2, -104, width);
      break;
    }
    case 'cap': {
      ctx.beginPath();
      ctx.ellipse(0, -82, 31, 24, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      fillOutlined(ctx, palette.danger, width);
      ctx.beginPath();
      ctx.ellipse(0, -80, 38, 9, 0, 0, Math.PI * 2);
      fillOutlined(ctx, shade(palette.danger, 0.2), width);
      break;
    }
    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(-27, -84);
      ctx.lineTo(-27, -102);
      ctx.lineTo(-14, -90);
      ctx.lineTo(0, -108);
      ctx.lineTo(14, -90);
      ctx.lineTo(27, -102);
      ctx.lineTo(27, -84);
      ctx.closePath();
      fillOutlined(ctx, palette.accent, width);
      ctx.beginPath();
      ctx.arc(-14, -92, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.danger;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -94, 4, 0, Math.PI * 2);
      ctx.fillStyle = palette.water;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(14, -92, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.danger;
      ctx.fill();
      break;
    }
    case 'party': {
      ctx.beginPath();
      ctx.moveTo(-21, -82);
      ctx.lineTo(21, -82);
      ctx.lineTo(3, -130);
      ctx.closePath();
      fillOutlined(ctx, palette.p7, width);
      ctx.beginPath();
      ctx.arc(3, -132, 8, 0, Math.PI * 2);
      fillOutlined(ctx, palette.text, width);
      break;
    }
    case 'flower': {
      const centreX = 22;
      const centreY = -94;
      for (let index = 0; index < 5; index += 1) {
        const angle = (index * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(centreX + Math.cos(angle) * 11, centreY + Math.sin(angle) * 11, 9, 0, Math.PI * 2);
        fillOutlined(ctx, palette.p7, width);
      }
      ctx.beginPath();
      ctx.arc(centreX, centreY, 7, 0, Math.PI * 2);
      fillOutlined(ctx, palette.accent, width);
      break;
    }
    case 'headphones': {
      ctx.beginPath();
      ctx.arc(0, -64, 37, Math.PI * 1.02, Math.PI * 1.98);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = width + 7;
      ctx.lineCap = 'round';
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(side * 37 - 9, -76, 18, 26, 8);
        fillOutlined(ctx, palette.danger, width);
      }
      break;
    }
    case 'propeller': {
      ctx.beginPath();
      ctx.rect(-3.5, -98, 7, 18);
      fillOutlined(ctx, palette.ink, width);
      ctx.beginPath();
      ctx.ellipse(-18, -104, 19, 6.5, 0.16, 0, Math.PI * 2);
      fillOutlined(ctx, palette.accent, width);
      ctx.beginPath();
      ctx.ellipse(18, -104, 19, 6.5, -0.16, 0, Math.PI * 2);
      fillOutlined(ctx, palette.accent, width);
      ctx.beginPath();
      ctx.arc(0, -102, 7, 0, Math.PI * 2);
      fillOutlined(ctx, palette.danger, width);
      break;
    }
    case 'halo': {
      ctx.beginPath();
      ctx.ellipse(0, -102, 27, 9, 0, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = width + 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, -102, 27, 9, 0, 0, Math.PI * 2);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = width;
      ctx.stroke();
      break;
    }
    default:
      break;
  }
}

/**
 * Draw the chosen accessory over the face and body. One accessory at a
 * time, in palette colours with ink outlines where it leaves the body.
 * @param {CanvasRenderingContext2D} ctx - The 2D context to draw with.
 * @param {string} accessory - The accessory id.
 * @param {number} width - The outline width.
 * @returns {void}
 */
export function drawAccessory(ctx, accessory, width) {
  switch (accessory) {
    case 'glasses': {
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * 11, EYE_Y, 13.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(side * 24, EYE_Y - 2);
        ctx.lineTo(side * 31, EYE_Y - 5);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-2.5, EYE_Y - 3);
      ctx.lineTo(2.5, EYE_Y - 3);
      ctx.stroke();
      break;
    }
    case 'blush': {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = palette.danger;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 21, -47, 7.5, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'mustache': {
      ctx.fillStyle = palette.ink;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, -38);
        ctx.quadraticCurveTo(side * 10, -42, side * 16, -36);
        ctx.quadraticCurveTo(side * 8, -31, 0, -34);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'bowtie': {
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(side * 17, -19);
        ctx.lineTo(side * 17, -5);
        ctx.closePath();
        fillOutlined(ctx, palette.accent, width);
      }
      ctx.beginPath();
      ctx.arc(0, -12, 4.5, 0, Math.PI * 2);
      fillOutlined(ctx, shade(palette.accent, 0.25), width);
      break;
    }
    case 'scarf': {
      ctx.beginPath();
      ctx.roundRect(-27, -19, 54, 13, 6);
      fillOutlined(ctx, palette.danger, width);
      ctx.beginPath();
      ctx.roundRect(13, -10, 13, 20, 5);
      fillOutlined(ctx, shade(palette.danger, 0.2), width);
      break;
    }
    default:
      break;
  }
}

import { palette, shade } from '../../../src/gfx/palette.js';
import { toThreeColor } from '../../../src/gfx3d/toon.js';
import { profileHeight } from '../track.js';

// Closed-solid ribbon geometry for one track (see ribbonGeometry). Split
// out of course.js so the course builder stays near its size budget.

/**
 * Ribbon geometry for one track: a closed solid slab extruded along the
 * samples. The cross-section loop runs across the channel top, down the
 * outer wall, across the flat underside and up the other wall, so every
 * face a camera can reach (top, channel walls, outer sides, underside)
 * exists with outward winding. Runs end in triangulated end caps (track
 * start/finish and both sides of every gap), so ramp lips and gap edges
 * are solid too instead of open holes. Winding is outward throughout:
 * top faces up, walls out, underside down, caps along the heading.
 * @param {object} three - The three.js namespace.
 * @param {Array<object>} samples - Track samples.
 * @param {string} trimToken - Edge trim palette token.
 * @returns {?object} The BufferGeometry, or null for a short track.
 */
export function ribbonGeometry(three, samples, trimToken) {
  if (!samples || samples.length < 2) return null;
  const topT = [-1, -0.72, -0.4, -0.14, 0.14, 0.4, 0.72, 1];
  // Loop offsets: across the top, right wall base, underside, left wall base.
  const loopT = [...topT, 1.06, 0.5, -0.5, -1.06];
  const loopLen = loopT.length;
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const trimColor = toThreeColor(trimToken);
  const rows = samples.map((sample) => {
    const band = Math.floor((sample.s || 0) / 3) % 2 === 0 ? 1 : 0.9;
    const tokenHex = palette[sample.token] || palette.stone;
    const surfaceColor = toThreeColor(shade(tokenHex, 1 - band));
    const skirtColor = toThreeColor(shade(tokenHex, 0.42));
    const bottomColor = toThreeColor(shade(tokenHex, 0.58));
    let minTop = Infinity;
    for (const t of topT) minTop = Math.min(minTop, profileHeight(sample, t * sample.halfW));
    const bottomY = sample.y + minTop - 1.6;
    const row = [];
    loopT.forEach((t, loopIndex) => {
      const u = t * sample.halfW;
      const isWall = loopIndex >= topT.length;
      const y = isWall ? bottomY : sample.y + profileHeight(sample, u);
      row.push({
        x: sample.x + sample.rx * u,
        y,
        z: sample.z + sample.rz * u,
        u,
        yOff: y - sample.y,
      });
      const c = !isWall && Math.abs(u) > sample.halfW - 0.35 ? trimColor
        : (isWall ? bottomColor : surfaceColor);
      const cc = isWall && (loopIndex === topT.length || loopIndex === loopLen - 1)
        ? skirtColor : c;
      colors.push(cc.r, cc.g, cc.b);
      uvs.push(u / 3, (sample.s || 0) / 3);
    });
    return row;
  });
  rows.forEach((row) => {
    for (const point of row) positions.push(point.x, point.y, point.z);
  });
  const surfAt = (i) => !samples[i].noSurf;
  const segSurf = (i) => surfAt(i) && surfAt(i + 1);
  // Side walls and underside: quads around the closed loop between rows.
  for (let i = 0; i + 1 < rows.length; i += 1) {
    if (!segSurf(i)) continue;
    const row0 = i * loopLen;
    const row1 = (i + 1) * loopLen;
    for (let k = 0; k < loopLen; k += 1) {
      const a = row0 + k;
      const b = row0 + ((k + 1) % loopLen);
      const c = row1 + k;
      const d = row1 + ((k + 1) % loopLen);
      indices.push(a, b, c, b, d, c);
    }
  }
  // End caps at run starts (facing back along the heading) and run ends
  // (facing forward). Triangulated from the 2D loop shape; each triangle
  // is flipped programmatically until its normal points outward.
  const addCap = (sampleIndex, forwardSign) => {
    const sample = samples[sampleIndex];
    const row = rows[sampleIndex];
    const contour = row.map((point) => new three.Vector2(point.u, point.yOff));
    const faces = three.ShapeUtils.triangulateShape(contour, []);
    const base = sampleIndex * loopLen;
    for (const face of faces) {
      let [ia, ib, ic] = face;
      const pa = row[ia];
      const pb = row[ib];
      const pc = row[ic];
      const ux = pb.x - pa.x;
      const uy = pb.y - pa.y;
      const uz = pb.z - pa.z;
      const vx = pc.x - pa.x;
      const vy = pc.y - pa.y;
      const vz = pc.z - pa.z;
      const nx = uy * vz - uz * vy;
      const nz = ux * vy - uy * vx;
      const along = nx * sample.hx + nz * sample.hz;
      if (along * forwardSign < 0) {
        const tmp = ib;
        ib = ic;
        ic = tmp;
      }
      indices.push(base + ia, base + ib, base + ic);
    }
  };
  for (let i = 0; i < rows.length; i += 1) {
    if (!surfAt(i)) continue;
    if (i === 0 || !segSurf(i - 1)) addCap(i, -1);
    if (i === rows.length - 1 || !segSurf(i)) addCap(i, 1);
  }
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new three.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new three.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

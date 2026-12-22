// The ground of the town as one mesh of colored polygons: sea, beach,
// roads with markings, sidewalks and a paved or planted inside per block.
import { createRng } from '../../../src/engine/rng.js';
import {
  mix, palette, shade, tint,
} from '../../../src/gfx/palette.js';
import { toThreeColor } from '../../../src/gfx3d/index.js';
import { BLOCKS } from '../blocks.js';
import { BLOCK, ROAD } from '../town.js';
import { cutMaterial } from './cut.js';

const ASPHALT = mix(palette.stone, palette.surface2, 0.58);
const KERB = tint(palette.stone, 0.62);
const WALK = tint(palette.stone, 0.4);
const LINE = mix(ASPHALT, palette.text, 0.72);

/** The two main colors of each kind of block, also used by the minimap. */
export const GROUND_COLORS = {
  tiles: [mix(palette.sand, palette.stone, 0.42), mix(palette.sand, palette.stone, 0.27)],
  lawn: [palette.grass, shade(palette.grass, 0.08)],
  garden: [tint(palette.grass, 0.12), palette.grass],
  field: [mix(palette.wood, palette.sand, 0.32), mix(palette.wood, palette.sand, 0.12)],
  gravel: [mix(palette.sand, palette.wood, 0.36), mix(palette.sand, palette.wood, 0.5)],
  checker: [mix(palette.p7, palette.text, 0.6), mix(palette.text, palette.sand, 0.4)],
};

/**
 * Collects flat polygons with colors for one geometry.
 * @returns {object} rect, poly and build.
 */
function createPainter() {
  const positions = [];
  const colors = [];
  const cache = new Map();
  const push = (points, height, color) => {
    if (!cache.has(color)) cache.set(color, toThreeColor(color).toArray());
    const rgb = cache.get(color);
    for (let i = 1; i < points.length - 1; i += 1) {
      for (const point of [points[0], points[i], points[i + 1]]) {
        positions.push(point[0], height, point[1]);
        colors.push(...rgb);
      }
    }
  };
  return {
    poly: push,
    rect(x0, y0, x1, y1, height, color) {
      push([[x0, y0], [x0, y1], [x1, y1], [x1, y0]], height, color);
    },
    rounded(half, radius, height, color) {
      const points = [];
      for (let corner = 0; corner < 4; corner += 1) {
        const [sx, sy] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][corner];
        for (let step = 0; step <= 6; step += 1) {
          const angle = Math.PI / 2 - ((corner + step / 6) * Math.PI) / 2;
          points.push([
            sx * (half - radius) + Math.cos(angle) * radius,
            sy * (half - radius) + Math.sin(angle) * radius,
          ]);
        }
      }
      push(points, height, color);
    },
    build(three) {
      const geometry = new three.BufferGeometry();
      geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new three.Float32BufferAttribute(colors, 3));
      return geometry;
    },
  };
}

/**
 * Paint the inside of a block.
 * @param {object} p - The painter.
 * @param {string} ground - Ground kind.
 * @param {number} cx - Block centre x.
 * @param {number} cy - Block centre y.
 * @param {object} rng - Seeded random source.
 * @returns {void}
 */
function paintInside(p, ground, cx, cy, rng) {
  const inner = BLOCK / 2 - 2;
  const [a, b] = GROUND_COLORS[ground];
  p.rect(cx - inner, cy - inner, cx + inner, cy + inner, 0.036, a);
  const cells = (count, height, pick) => {
    const step = (inner * 2) / count;
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j < count; j += 1) {
        const color = pick(i, j);
        if (color) {
          p.rect(cx - inner + i * step, cy - inner + j * step,
            cx - inner + (i + 1) * step, cy - inner + (j + 1) * step, height, color);
        }
      }
    }
  };
  if (ground === 'tiles') {
    cells(10, 0.042, (i, j) => ((i + j) % 2 ? b : null));
    p.rect(cx - inner, cy - 0.12, cx + inner, cy + 0.12, 0.048, shade(b, 0.1));
    p.rect(cx - 0.12, cy - inner, cx + 0.12, cy + inner, 0.048, shade(b, 0.1));
  } else if (ground === 'checker') {
    cells(8, 0.042, (i, j) => ((i + j) % 2 ? b : null));
  } else if (ground === 'lawn' || ground === 'garden') {
    const stripes = 10;
    const step = (inner * 2) / stripes;
    for (let i = 0; i < stripes; i += 2) {
      p.rect(cx - inner + i * step, cy - inner, cx - inner + (i + 1) * step, cy + inner, 0.042, b);
    }
    const path = mix(palette.sand, palette.stone, 0.2);
    if (ground === 'garden') {
      p.rect(cx - 1.5, cy - inner, cx + 1.5, cy + inner, 0.048, path);
      p.rect(cx - inner, cy - 1.3, cx + inner, cy + 0.6, 0.048, path);
    } else {
      p.rect(cx - 0.9, cy - inner, cx + 0.9, cy + inner, 0.048, path);
      p.rect(cx - inner, cy - 0.9, cx + inner, cy + 0.9, 0.048, path);
      p.poly(circle(cx, cy, 4.6), 0.053, path);
      p.poly(circle(cx, cy, 3.4), 0.058, palette.water);
      p.poly(circle(cx, cy, 2.5), 0.062, tint(palette.water, 0.2));
    }
  } else if (ground === 'field') {
    p.rect(cx - inner, cy - inner, cx + inner, cy + 1, 0.042, tint(palette.grass, 0.05));
    for (let i = 0; i < 6; i += 1) {
      p.rect(cx - inner, cy + 1.6 + i * 1.5, cx + inner, cy + 2.3 + i * 1.5, 0.042, b);
    }
    p.poly(circle(cx + 5.4, cy + 4.6, 3.9), 0.048, palette.grass);
  }
  // Loose specks keep large surfaces alive.
  const speck = ground === 'gravel' ? 70 : 26;
  for (let i = 0; i < speck; i += 1) {
    const [x, y] = [cx + rng.range(-inner + 0.6, inner - 0.6), cy + rng.range(-inner + 0.6, inner - 0.6)];
    const size = rng.range(0.1, ground === 'gravel' ? 0.55 : 0.24);
    p.poly(circle(x, y, size, 6), 0.066, rng.next() < 0.5 ? tint(b, 0.16) : shade(b, 0.1));
  }
}

function circle(x, y, radius, segments = 24) {
  return Array.from({ length: segments }, (_, i) => {
    const angle = -(i / segments) * Math.PI * 2;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
}

/**
 * Build the ground mesh.
 * @param {object} three - three.js.
 * @param {object} town - From buildTown().
 * @param {object} uniforms - Hole uniforms.
 * @returns {object} The mesh. The caller disposes geometry and material.
 */
export function buildGround(three, town, uniforms) {
  const p = createPainter();
  const rng = createRng(`ground-${town.size}-${town.items.length}`);
  const { half, edge, roads } = town;
  p.rect(-edge - 260, -edge - 260, edge + 260, edge + 260, -0.12, palette.water);
  p.rounded(edge + 5.5, 15, -0.09, tint(palette.water, 0.16));
  p.rounded(edge + 2.6, 13, -0.06, tint(palette.water, 0.42));
  p.rounded(edge + 1.6, 12, -0.03, mix(palette.sand, palette.wood, 0.22));
  p.rounded(edge + 0.7, 11, 0, palette.sand);
  for (let i = 0; i < town.size * 60; i += 1) {
    const along = rng.range(-edge, edge);
    const off = rng.range(half + 0.6, edge - 0.6);
    const [x, y] = [[along, off], [along, -off], [off, along], [-off, along]][i % 4];
    p.poly(circle(x, y, rng.range(0.1, 0.4), 6), 0.006, i % 3 ? shade(palette.sand, 0.07) : tint(palette.sand, 0.3));
  }
  p.rect(-half - 0.35, -half - 0.35, half + 0.35, half + 0.35, 0.008, KERB);
  p.rect(-half, -half, half, half, 0.014, ASPHALT);

  // Markings: a dashed middle line per road piece and zebra crossings.

  for (const road of roads) {
    for (let i = 0; i < town.size; i += 1) {
      const start = roads[i] + ROAD / 2;
      for (let k = 0; k < 6; k += 1) {
        const at = start + 3.4 + k * 3;
        p.rect(at, road - 0.09, at + 1.6, road + 0.09, 0.024, LINE);
        p.rect(road - 0.09, at, road + 0.09, at + 1.6, 0.024, LINE);
      }
      for (const near of [start + 0.5, start + BLOCK - 1.9]) {
        for (let k = 0; k < 6; k += 1) {
          const across = road - ROAD / 2 + 0.75 + k * 1.2;
          p.rect(near, across, near + 1.4, across + 0.58, 0.024, LINE);
          p.rect(across, near, across + 0.58, near + 1.4, 0.024, LINE);
        }
      }
    }
  }
  for (const cell of town.cells) {
    const outer = BLOCK / 2;
    p.rect(cell.x - outer, cell.y - outer, cell.x + outer, cell.y + outer, 0.02, KERB);
    p.rect(cell.x - outer + 0.28, cell.y - outer + 0.28, cell.x + outer - 0.28, cell.y + outer - 0.28, 0.028, WALK);
    for (let k = 1; k < 12; k += 1) {
      const at = -outer + k * 2;
      p.rect(cell.x + at - 0.04, cell.y - outer + 0.28, cell.x + at + 0.04, cell.y + outer - 0.28, 0.032, shade(WALK, 0.08));
      p.rect(cell.x - outer + 0.28, cell.y + at - 0.04, cell.x + outer - 0.28, cell.y + at + 0.04, 0.032, shade(WALK, 0.08));
    }
    paintInside(p, BLOCKS[cell.kind].ground, cell.x, cell.y, rng);
  }
  const material = cutMaterial(new three.MeshBasicMaterial({ vertexColors: true }), uniforms, 'ground');
  const mesh = new three.Mesh(p.build(three), material);
  mesh.name = 'bottomless-ground';
  mesh.frustumCulled = false;
  return mesh;
}

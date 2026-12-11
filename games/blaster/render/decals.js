import { createCanvasTexture } from '../../../src/gfx3d/helpers.js';
import { paletteHex } from '../../../src/gfx3d/toon.js';
import { groundHeightAt } from '../../../src/engine/world3d.js';
import { getMapWorld } from '../maps/index.js';

// Short wall-sign jokes per map theme, in rotation order around the arena.
const SIGNS = {
  rooftops: [
    'Mind the gap',
    'Skybridge this way',
    'Roof rules apply',
    'No camping. Seriously.',
  ],
  'toy-factory': [
    'Mind the press',
    'Parts this way',
    'Toys are not fragile',
    'Presses press. You duck.',
  ],
  'frost-yard': [
    'Mind the ice',
    'Ice is slippery, who knew',
    'Warm socks by the fountain',
    'Snowball fights are fine',
  ],
  'pocket-yard': [
    'Small yard, big feelings',
    'Centre deck this way',
    'Mind the ferry',
    'No camping. Seriously.',
  ],
};

/**
 * Build one painted decal texture (arrow, ring or sign board).
 * @param {string} kind - 'arrow', 'ring' or 'sign'.
 * @param {string} token - Palette token for the paint color.
 * @param {string} [text] - Sign text for kind 'sign'.
 * @param {string} [borderToken] - Palette token for the sign border.
 * @returns {object} The canvas texture.
 */
function decalTexture(kind, token, text = '', borderToken = 'accent') {
  const width = kind === 'sign' ? 512 : 256;
  const height = kind === 'sign' ? 144 : 256;
  return createCanvasTexture(width, height, (ctx) => {
    if (kind === 'sign') {
      ctx.fillStyle = paletteHex('surface');
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = paletteHex(borderToken);
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, width - 16, height - 16);
      let fontSize = 54;
      ctx.font = `700 ${fontSize}px Fredoka, Nunito, sans-serif`;
      while (ctx.measureText(text).width > width - 56 && fontSize > 24) {
        fontSize -= 4;
        ctx.font = `700 ${fontSize}px Fredoka, Nunito, sans-serif`;
      }
      ctx.fillStyle = paletteHex('text');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, width / 2, height / 2 + 2);
      return;
    }
    if (kind === 'ring') {
      ctx.strokeStyle = paletteHex(token);
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = paletteHex(token);
      ctx.fillRect(width / 2 - 14, height / 2 - 46, 28, 92);
      ctx.fillRect(width / 2 - 46, height / 2 - 14, 92, 28);
      return;
    }
    // Painted arrow, tip toward the top of the texture.
    ctx.beginPath();
    ctx.moveTo(128, 16);
    ctx.lineTo(210, 118);
    ctx.lineTo(162, 118);
    ctx.lineTo(162, 240);
    ctx.lineTo(94, 240);
    ctx.lineTo(94, 118);
    ctx.lineTo(46, 118);
    ctx.closePath();
    ctx.fillStyle = paletteHex(token);
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = paletteHex('ink');
    ctx.lineWidth = 8;
    ctx.stroke();
  });
}

/**
 * Add painted decals to a map group: launch arrows on the floor at every
 * jump pad, rings under the health packs, and a funny sign board on each
 * outer wall facing the centre. All decals are flat planes just off their
 * surface, sharing a handful of small canvas textures.
 * @param {object} three - The three.js namespace.
 * @param {object} map - The map definition.
 * @param {object} theme - The map theme colors.
 * @param {Array} disposables - Collects owned geometries, materials, textures.
 * @returns {object} The decal group.
 */
export function addMapDecals(three, map, theme, disposables) {
  const group = new three.Group();
  group.name = 'map-decals';
  const world = getMapWorld(map);

  function floorDecal(kind, token, x, z, refY, size, yaw) {
    const ground = groundHeightAt(world, x, z, refY + 1);
    if (ground === null) {
      return;
    }
    const holder = new three.Group();
    holder.position.set(x, ground + 0.055, z);
    holder.rotation.y = yaw || 0;
    const geometry = new three.PlaneGeometry(size, size);
    const texture = decalTexture(kind, token);
    const material = makeDecalMaterial(three, texture);
    disposables.push(geometry, material, texture);
    const mesh = new three.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.name = `decal-${kind}`;
    mesh.renderOrder = 2;
    mesh.raycast = () => undefined;
    holder.add(mesh);
    group.add(holder);
  }

  for (const def of map.propDefs || []) {
    if (def.type === 'jumpPad') {
      const angle = def.angle || 0;
      const yaw = Math.atan2(-Math.cos(angle), -Math.sin(angle));
      floorDecal('arrow', theme.pad, def.x, def.z || 0, def.y, 3.6, yaw);
    } else if (def.type === 'pedestal') {
      const token = def.item === 'overcharge' ? 'accent' : 'success';
      floorDecal('ring', token, def.x, def.z || 0, def.y, 2.8, 0);
    }
  }

  const lines = SIGNS[map.id] || SIGNS.rooftops;
  let signIndex = 0;
  for (const block of map.blocks) {
    const sizeX = block.max.x - block.min.x;
    const sizeZ = block.max.z - block.min.z;
    const height = block.max.y - block.min.y;
    if (block.min.y !== 0 || height < 4) {
      continue;
    }
    let place = null;
    if (sizeZ <= 1.01 && block.min.z <= -29) {
      place = {
        x: (block.min.x + block.max.x) / 2, z: block.max.z + 0.07, rotY: 0, len: sizeX,
      };
    } else if (sizeZ <= 1.01 && block.max.z >= 29) {
      place = {
        x: (block.min.x + block.max.x) / 2, z: block.min.z - 0.07, rotY: Math.PI, len: sizeX,
      };
    } else if (sizeX <= 1.01 && block.min.x <= -29) {
      place = {
        x: block.max.x + 0.07, z: (block.min.z + block.max.z) / 2, rotY: Math.PI / 2, len: sizeZ,
      };
    } else if (sizeX <= 1.01 && block.max.x >= 29) {
      place = {
        x: block.min.x - 0.07, z: (block.min.z + block.max.z) / 2, rotY: -Math.PI / 2, len: sizeZ,
      };
    }
    if (!place) {
      continue;
    }
    const width = Math.min(11, place.len * 0.45);
    const geometry = new three.PlaneGeometry(width, width * (144 / 512));
    const texture = decalTexture('sign', theme.trim, lines[signIndex % lines.length], theme.trim);
    signIndex += 1;
    const material = makeDecalMaterial(three, texture);
    disposables.push(geometry, material, texture);
    const mesh = new three.Mesh(geometry, material);
    mesh.position.set(place.x, 2.7, place.z);
    mesh.rotation.y = place.rotY;
    mesh.name = 'wall-sign';
    mesh.renderOrder = 2;
    mesh.raycast = () => undefined;
    group.add(mesh);
  }

  return group;
}

/**
 * Make the flat material every decal shares: the painted texture, transparent
 * where nothing was painted, never writing depth (offsets prevent fights).
 * @param {object} three - The three.js namespace.
 * @param {object} texture - The decal texture.
 * @returns {object} A basic material with the map.
 */
function makeDecalMaterial(three, texture) {
  return new three.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: three.DoubleSide,
  });
}

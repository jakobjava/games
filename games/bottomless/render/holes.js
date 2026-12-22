// The players: a deep, banded shaft in the player's color with a rim, and
// their bean peeking over the far edge, reacting to dinner.
import { clamp, ease } from '../../../src/engine/math.js';
import {
  colorFor, mix, palette, shade, tint,
} from '../../../src/gfx/palette.js';
import { createAvatar3d, toThreeColor } from '../../../src/gfx3d/index.js';
import { OUT_SECONDS, SHIELD_SECONDS } from '../rules.js';

const BANDS = 6;

/**
 * The inside of a hole: a unit shaft (radius 1, depth 1) whose color steps
 * down into the dark, plus its floor.
 * @param {object} three - three.js.
 * @param {string} color - The player's color.
 * @returns {object} The geometry.
 */
function shaftGeometry(three, color) {
  const positions = [];
  const colors = [];
  const segments = 48;
  const push = (points, rgb) => {
    for (const [x, y, z] of points) {
      positions.push(x, y, z);
      colors.push(...rgb);
    }
  };
  for (let band = 0; band < BANDS; band += 1) {
    const depth = [0, 0.1, 0.24, 0.42, 0.62, 0.82, 1];
    const tone = toThreeColor(mix(shade(color, 0.22), palette.void, Math.min(1, band / (BANDS - 1.4)))).toArray();
    const [y0, y1] = [-depth[band], -depth[band + 1]];
    for (let i = 0; i < segments; i += 1) {
      const [a, b] = [(i / segments) * Math.PI * 2, ((i + 1) / segments) * Math.PI * 2];
      const [ax, az, bx, bz] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
      push([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y0, az], [bx, y1, bz], [ax, y1, az]], tone);
    }
  }
  const dark = toThreeColor('void').toArray();
  for (let i = 0; i < segments; i += 1) {
    const [a, b] = [(i / segments) * Math.PI * 2, ((i + 1) / segments) * Math.PI * 2];
    push([[0, -1, 0], [Math.cos(b), -1, Math.sin(b)], [Math.cos(a), -1, Math.sin(a)]], dark);
  }
  const geometry = new three.BufferGeometry();
  geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new three.Float32BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Create the hole renderer.
 * @param {object} three - three.js.
 * @param {object} scene - The scene.
 * @param {object} ctx - Render context (players, mode, myId).
 * @returns {object} update(view, info), bite(id, size), anchor(id), dispose().
 */
export function createHoles(three, scene, ctx) {
  const group = new three.Group();
  group.name = 'bottomless-holes';
  scene.add(group);
  const shaftMaterial = new three.MeshBasicMaterial({ vertexColors: true, side: three.DoubleSide });
  const ring = (inner, outer) => new three.RingGeometry(inner, outer, 56).rotateX(-Math.PI / 2);
  const shapes = { rim: ring(0.985, 1), ink: ring(0.97, 1), me: ring(0.93, 1) };
  // Rim rings have a unit outer radius; their width in meters is set by
  // morphing the inner edge, so rims stay slim on giant holes.
  const flat = (color, opacity = 1) => new three.MeshBasicMaterial({
    color: toThreeColor(color), transparent: opacity < 1, opacity,
  });
  const inkMaterial = flat('ink');
  const accentMaterial = flat('accent');
  const records = new Map();

  /**
   * A flat ring whose width can be set in meters.
   * @param {object} material - The material.
   * @param {number} height - Height over the ground.
   * @returns {object} mesh and set(inner, outer).
   */
  function band(material, height) {
    const geometry = shapes.rim.clone();
    const base = geometry.attributes.position.array.slice();
    const mesh = new three.Mesh(geometry, material);
    mesh.position.y = height;
    mesh.frustumCulled = false;
    group.add(mesh);
    let last = '';
    return {
      mesh,
      set(inner, outer) {
        const key = `${inner.toFixed(3)}:${outer.toFixed(3)}`;
        if (key === last) return;
        last = key;
        const array = geometry.attributes.position.array;
        for (let i = 0; i < array.length; i += 3) {
          const length = Math.hypot(base[i], base[i + 2]);
          const radius = length < 0.9925 ? inner : outer;
          array[i] = (base[i] / length) * radius;
          array[i + 2] = (base[i + 2] / length) * radius;
        }
        geometry.attributes.position.needsUpdate = true;
      },
    };
  }

  for (const player of ctx.players || []) {
    const color = colorFor(player, ctx.mode || 'ffa');
    const shaft = new three.Mesh(shaftGeometry(three, color), shaftMaterial);
    shaft.frustumCulled = false;
    const avatar = createAvatar3d({ player, mode: ctx.mode || 'ffa' });
    group.add(shaft, avatar.object);
    const rimMaterial = flat(tint(color, 0.12));
    records.set(player.id, {
      player,
      shaft,
      avatar,
      rimMaterial,
      ink: band(inkMaterial, 0.085),
      rim: band(rimMaterial, 0.095),
      me: player.id === ctx.myId ? band(accentMaterial, 0.09) : null,
      gulp: 0,
      happy: 0,
      seenOut: false,
      x: 0,
      y: 0,
      r: 0,
      top: 0,
    });
  }

  return {
    records,

    /**
     * Make a bean enjoy a bite.
     * @param {string} id - Player id.
     * @param {number} size - Size class of the item.
     * @returns {void}
     */
    bite(id, size) {
      const record = records.get(id);
      if (!record) return;
      record.gulp = Math.min(1, record.gulp + 0.25 + size * 0.08);
      record.happy = Math.max(record.happy, size >= 5 ? 0.9 : 0.35);
    },

    /**
     * Pose every hole and bean, and fill the hole uniforms.
     * @param {object} view - The snapshot.
     * @param {object} info - time, dt, uniforms, winner (finale) or null.
     * @returns {void}
     */
    update(view, info) {
      const slots = info.uniforms.uHoles.value;
      slots.forEach((slot) => slot.set(0, 0, 0));
      view.holes.forEach((hole, index) => {
        const record = records.get(hole.id);
        if (!record) return;
        let grow = 1;
        if (hole.out > 0) {
          grow = 1 - ease.outCubic(clamp((OUT_SECONDS - hole.out) / 0.4, 0, 1));
          record.seenOut = true;
        } else if (record.seenOut && hole.shield > 0) {
          grow = ease.outBack(clamp((SHIELD_SECONDS - hole.shield) / 0.4, 0.02, 1));
        } else {
          record.seenOut = false;
        }
        record.gulp = Math.max(0, record.gulp - info.dt * 4.5);
        record.happy = Math.max(0, record.happy - info.dt);
        // The rim gives a little with every gulp.
        const radius = hole.r * grow * (1 + Math.sin(record.gulp * Math.PI) * 0.035);
        const visible = radius > 0.03;
        record.x = hole.x;
        record.y = hole.y;
        record.r = radius;
        for (const part of [record.shaft, record.ink.mesh, record.rim.mesh, record.avatar.object]) part.visible = visible;
        if (record.me) record.me.mesh.visible = visible;
        if (!visible) return;
        if (slots[index]) slots[index].set(hole.x, hole.y, radius);
        record.shaft.position.set(hole.x, 0.08, hole.y);
        record.shaft.scale.set(radius, hole.r * 1.7, radius);
        const width = 0.07 + hole.r * 0.045;
        const blink = hole.shield > 0 && Math.sin(info.time * 14) > 0.2 ? 1.9 : 1;
        for (const part of [record.ink, record.rim, record.me]) {
          if (part) {
            part.mesh.position.x = hole.x;
            part.mesh.position.z = hole.y;
          }
        }
        record.rim.set(radius, radius + width * blink);
        record.ink.set(Math.max(0.01, radius - width * 0.3), radius + width * (blink + 0.45));
        if (record.me) {
          const pulse = 1 + Math.sin(info.time * 3.2) * 0.12;
          record.me.set(radius + width * (blink + 0.45), radius + width * (blink + 1.5 * pulse + 0.2));
        }

        const speed = Math.hypot(hole.vx, hole.vy);
        const size = (0.62 + hole.r * 0.24) * Math.min(1, grow);
        const bob = Math.sin(info.time * 3 + index) * 0.03;
        const { object } = record.avatar;
        object.scale.setScalar(size);
        object.position.set(hole.x + clamp(hole.vx * 0.012, -0.2, 0.2) * hole.r,
          size * (-0.52 + bob - record.gulp * 0.14), hole.y - radius * 0.74);
        object.rotation.y = clamp(hole.vx * 0.045, -0.6, 0.6);
        record.top = object.position.y + size * 1.7;
        const danger = view.holes.some((other) => other !== hole && !(other.out > 0) && other.z > hole.z
          && !(record.player.team && record.player.team === other.team)
          && Math.hypot(other.x - hole.x, other.y - hole.y) < other.r + hole.r + 3.5);
        let expression = 'normal';
        if (hole.sick > 0) expression = 'dizzy';
        else if (info.winner) expression = info.winner === hole.id ? 'happy' : 'sad';
        else if (record.happy > 0 || hole.combo >= 7) expression = 'happy';
        else if (danger) expression = 'hurt';
        else if (hole.lunge > 0) expression = 'determined';
        record.avatar.update({
          expression,
          look: speed > 0.6 ? { x: hole.vx, y: -hole.vy } : { x: 0, y: 0 },
          squash: Math.sin(record.gulp * Math.PI) * 0.45,
          tilt: hole.sick > 0 ? Math.sin(info.time * 9) * 0.16 : clamp(-hole.vx * 0.014, -0.18, 0.18),
          time: info.time,
          blink: true,
        });
      });
    },

    /**
     * Free everything this renderer owns.
     * @returns {void}
     */
    dispose() {
      scene.remove(group);
      for (const record of records.values()) {
        record.shaft.geometry.dispose();
        record.avatar.dispose();
        record.rimMaterial.dispose();
        for (const part of [record.ink, record.rim, record.me]) if (part) part.mesh.geometry.dispose();
      }
      for (const shape of Object.values(shapes)) shape.dispose();
      shaftMaterial.dispose();
      inkMaterial.dispose();
      accentMaterial.dispose();
    },
  };
}

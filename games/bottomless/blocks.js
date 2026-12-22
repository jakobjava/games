// Block layouts. Each kind places its items in block coordinates: x right,
// y toward the camera, both -12 to 12, with the sidewalk ring outside 10.
// Items are placed large to small; put() refuses overlaps.
// `ground` tells the renderer how to pave the inside.

/**
 * Scatter small items over a rectangle.
 * @param {object} kit - rng and put.
 * @param {Array<string>} types - Models to pick from.
 * @param {number} count - How many tries.
 * @param {number} [w] - Half width.
 * @param {number} [h] - Half height.
 * @param {number} [x] - Centre x.
 * @param {number} [y] - Centre y.
 * @returns {void}
 */
function scatter({ rng, put }, types, count, w = 9.4, h = 9.4, x = 0, y = 0) {
  for (let i = 0; i < count; i += 1) {
    put(rng.pick(types), x + rng.range(-w, w), y + rng.range(-h, h), { a: rng.range(-0.7, 0.7) });
  }
}

/**
 * A straight row of one item.
 * @param {object} kit - rng and put.
 * @param {string} type - Model name.
 * @param {number} count - How many.
 * @param {number} x - Start x.
 * @param {number} y - Start y.
 * @param {number} dx - Step x.
 * @param {number} dy - Step y.
 * @param {number} [a] - Facing.
 * @returns {void}
 */
function row({ put }, type, count, x, y, dx, dy, a = 0) {
  for (let i = 0; i < count; i += 1) put(type, x + dx * i, y + dy * i, { a });
}

export const BLOCKS = {
  plaza: {
    ground: 'tiles',
    place(kit) {
      const { put } = kit;
      put('clockTower', 0, -2.4);
      put('fountain', -7.2, 6.4);
      put('fountain', 7.2, 6.4);
      put('statue', 0, 7);
      for (const s of [-1, 1]) {
        put('snackCart', s * 8, 0, { a: -s * Math.PI / 2 });
        row(kit, 'tree', 3, s * 8.6, -9, 0, 3.1);
        row(kit, 'bench', 2, s * 3.4, 8.8, s * 2.2, 0, Math.PI);
      }
      row(kit, 'tulips', 9, -4, 4.6, 1, 0);
      scatter(kit, ['duck', 'duck', 'flower', 'parcels', 'gnome'], 16);
    },
  },
  park: {
    ground: 'lawn',
    place(kit) {
      const { rng, put } = kit;
      put('fountain', 0, 0);
      put('statue', rng.pick([-6, 6]), -6);
      for (let i = 0; i < 5; i += 1) {
        put('duck', 0, 0, { path: { w: 3.5, h: 3.5, round: true, speed: 1.1, phase: i * 0.045, dir: 1 } });
      }
      scatter(kit, ['tree', 'tree', 'pine'], 11);
      row(kit, 'bench', 2, -3, 5.4, 6, 0);
      scatter(kit, ['bush', 'picnic', 'bush'], 7);
      scatter(kit, ['flower', 'flower', 'mushroom', 'mushroom', 'tulips', 'duck'], 30);
    },
  },
  suburb: {
    ground: 'garden',
    place(kit) {
      const { rng, put } = kit;
      for (const [x, y] of [[-5.2, -5.4], [5.2, -5.4], [-5.2, 4.6], [5.2, 4.6]]) {
        put('house', x, y);
        put('mailbox', x + 1.6, y + 4.4);
      }
      put('car', 0, -4.6);
      put('car', 0, 5, { a: Math.PI });
      scatter(kit, ['tree', 'slide'], 5);
      row(kit, 'bush', 5, -9.4, 9.4, 1.55, 0);
      row(kit, 'bush', 5, 3.2, 9.4, 1.55, 0);
      scatter(kit, ['gnome', 'gnome', 'flower', 'flower', 'tulips', 'mushroom', 'bin'], 28);
      void rng;
    },
  },
  downtown: {
    ground: 'tiles',
    place(kit) {
      const { rng, put } = kit;
      if (rng.next() < 0.5) {
        put('tower', -5, -4.4);
        put('shop', 5.4, -5.2);
      } else {
        put('tower', 5, -4.4);
        put('shop', -5.4, -5.2);
      }
      put('kiosk', 0, 6.4);
      put('taxi', -7, 4.4, { a: Math.PI / 2 });
      put('taxi', 7, 4.4, { a: -Math.PI / 2 });
      row(kit, 'phoneBooth', 2, -9, 8.6, 2, 0);
      row(kit, 'phoneBooth', 2, 7, 8.6, 2, 0);
      scatter(kit, ['parcels', 'bin', 'mailbox', 'bench'], 10);
      scatter(kit, ['cone', 'hydrant', 'tulips', 'flower'], 14);
    },
  },
  farm: {
    ground: 'field',
    place(kit) {
      const { rng, put } = kit;
      put('barn', -4.8, -4.8);
      put('windmill', 5.8, -5.6);
      put('tractor', 1, 2, { a: Math.PI / 2 });
      for (let i = 0; i < 4; i += 1) {
        put('sheep', 0, 0, { path: { x: 5.4, y: 4.6, w: 2.8, h: 2.8, round: true, speed: 0.8, phase: i / 4, dir: -1 } });
      }
      row(kit, 'hay', 4, -9, 3, 2, 0);
      for (let line = 0; line < 3; line += 1) row(kit, 'pumpkin', 8, -9.2, 5.6 + line * 1.5, 1.15, 0);
      scatter(kit, ['hay', 'bush', 'tree'], 5);
      scatter(kit, ['mushroom', 'pumpkin', 'flower'], 10);
      void rng;
    },
  },
  market: {
    ground: 'tiles',
    place(kit) {
      const { put } = kit;
      put('kiosk', 0, 0);
      put('iceCreamVan', -7, -7, { a: Math.PI / 2 });
      put('greenhouse', 6.4, -6.6);
      for (const s of [-1, 1]) {
        row(kit, 'snackCart', 2, s * 6.4, 1.4, 0, 4.6, 0);
        row(kit, 'parasol', 3, s * 3, 4.4, 0, 2.6);
      }
      put('parasol', 0, 8.4);
      put('barrel', -2, -5);
      scatter(kit, ['parcels', 'parcels', 'picnic', 'bin'], 14);
      scatter(kit, ['pumpkin', 'pumpkin', 'mushroom', 'tulips', 'flower'], 28);
    },
  },
  works: {
    ground: 'gravel',
    place(kit) {
      const { put } = kit;
      put('crane', -4.4, -4.4);
      put('waterTower', 6.2, -6);
      put('digger', 4, 3.4, { a: -0.9 });
      put('digger', -6, 5.6, { a: 1.3 });
      put('barrel', 0.6, -1);
      put('barrel', 8.6, 7.6);
      put('barrel', -9, -9);
      row(kit, 'cone', 9, -4, 9.2, 1.05, 0);
      row(kit, 'cone', 7, 9.3, -1.4, 0, 1.05);
      row(kit, 'cone', 7, -9.4, -1, 0, 1.05);
      scatter(kit, ['parcels', 'parcels', 'parcels', 'bin', 'lamp'], 16);
      scatter(kit, ['cone', 'cone', 'hydrant'], 12);
    },
  },
  fair: {
    ground: 'checker',
    place(kit) {
      const { put } = kit;
      put('ferrisWheel', 0, -5);
      put('kiosk', -7, 3.4);
      put('iceCreamVan', 7, 3.6);
      row(kit, 'slide', 2, -2, 4.4, 4, 0);
      row(kit, 'snackCart', 2, -8, -7.6, 16, 0);
      scatter(kit, ['parasol', 'parasol', 'picnic', 'bench'], 9);
      scatter(kit, ['parcels', 'bin'], 6);
      scatter(kit, ['duck', 'duck', 'gnome', 'tulips', 'flower'], 24);
    },
  },
};

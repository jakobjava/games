import * as THREE from '../../assets/vendor/three/three.module.js';
import { toThreeColor } from './toon.js';

const outlineMaterials = new Map();
let viewportWidth = 1920;
let viewportHeight = 1080;

// The hull is pushed along each vertex normal in clip space, by a fixed
// number of device pixels, so the rim thickness stays constant on screen
// whatever the distance or zoom. Only back faces are drawn, which leaves
// a rim of ink around the silhouette of the original mesh.
const vertexShader = `
uniform float uThickness;
uniform vec2 uViewportSize;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 viewNormal = normalize(normalMatrix * normal);
  vec4 clipPosition = projectionMatrix * mvPosition;
  vec2 clipNormal = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
  float clipLength = length(clipNormal);
  vec2 direction = clipLength > 0.0001 ? clipNormal / clipLength : vec2(0.0);
  clipPosition.xy += direction * uThickness * 2.0 / uViewportSize * clipPosition.w;
  gl_Position = clipPosition;
}
`;

const fragmentShader = `
uniform vec3 uColor;
void main() {
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}
`;

/**
 * Record the drawing buffer size so outline thickness stays constant in
 * screen pixels. Called by the 3D renderer on creation and resize.
 * @param {number} width - The drawing buffer width in device pixels.
 * @param {number} height - The drawing buffer height in device pixels.
 * @returns {void}
 */
export function setOutlineViewport(width, height) {
  viewportWidth = Math.max(1, width);
  viewportHeight = Math.max(1, height);
  for (const material of outlineMaterials.values()) {
    material.uniforms.uViewportSize.value.set(viewportWidth, viewportHeight);
  }
}

/**
 * Get (or create) the shared outline material for a thickness.
 * @param {number} width - The rim thickness in drawing buffer pixels.
 * @returns {THREE.ShaderMaterial} The outline material.
 */
function outlineMaterial(width) {
  if (outlineMaterials.has(width)) {
    return outlineMaterials.get(width);
  }
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: width },
      uViewportSize: { value: new THREE.Vector2(viewportWidth, viewportHeight) },
      uColor: { value: toThreeColor('ink') },
    },
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
  });
  material.addEventListener('dispose', () => {
    outlineMaterials.delete(width);
  });
  outlineMaterials.set(width, material);
  return material;
}

/**
 * Add an ink outline to a mesh: a back-face copy of its geometry, drawn
 * in the ink color and expanded along the normals in the vertex shader.
 * The outline mesh becomes a child of the mesh, so it follows every
 * transform and animation of the original.
 * @param {THREE.Mesh} mesh - The mesh to outline.
 * @param {number} [width] - Rim thickness in drawing buffer pixels (default 5).
 * @returns {THREE.Mesh|null} The outline mesh, or null for a zero width.
 */
export function outline(mesh, width = 5) {
  const thickness = Math.max(0, width);
  if (!mesh || !mesh.geometry || thickness === 0) {
    return null;
  }
  const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  outlineMesh.name = `${mesh.name || 'mesh'}-outline`;
  outlineMesh.frustumCulled = false;
  outlineMesh.raycast = () => undefined;
  mesh.add(outlineMesh);
  return outlineMesh;
}

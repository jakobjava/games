// Real holes in the ground: materials patched so that ground pixels inside
// any hole are not drawn, and a see-through pattern for tall buildings that
// stand between the camera and the local hole.

const MAX_HOLES = 8;

/**
 * Create the uniforms shared by every patched material of a match.
 * @param {object} three - three.js.
 * @returns {object} uHoles (x, z, radius), uFocus (x, y, z, radius).
 */
export function createCutUniforms(three) {
  return {
    uHoles: { value: Array.from({ length: MAX_HOLES }, () => new three.Vector3(0, 0, 0)) },
    uFocus: { value: new three.Vector4(0, 0, 0, 0) },
  };
}

const VERTEX = `
#include <project_vertex>
vec4 cutWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  cutWorld = instanceMatrix * cutWorld;
#endif
vCutWorld = (modelMatrix * cutWorld).xyz;
`;

const GROUND = `
for (int i = 0; i < ${MAX_HOLES}; i++) {
  if (distance(vCutWorld.xz, uHoles[i].xy) < uHoles[i].z) discard;
}
`;

// A checker of dropped pixels where the building covers the own hole.
const SEE_THROUGH = `
if (uFocus.w > 0.0 && vCutWorld.y > 0.15) {
  vec3 ray = uFocus.xyz - cameraPosition;
  float along = dot(vCutWorld - cameraPosition, ray) / dot(ray, ray);
  float off = length(vCutWorld - cameraPosition - ray * along);
  if (along < 0.985 && off < uFocus.w) {
    vec2 cell = floor(gl_FragCoord.xy / 2.0);
    if (off < uFocus.w * 0.82 ? mod(cell.x, 2.0) + mod(cell.y, 2.0) > 0.0 : mod(cell.x + cell.y, 2.0) > 0.0) discard;
  }
}
`;

/**
 * Patch a built-in three.js material.
 * @param {object} material - The material (mutated).
 * @param {object} uniforms - From createCutUniforms().
 * @param {string} kind - 'ground' or 'building'.
 * @returns {object} The same material.
 */
export function cutMaterial(material, uniforms, kind) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vCutWorld;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', VERTEX);
    shader.fragmentShader = `varying vec3 vCutWorld;\nuniform vec3 uHoles[${MAX_HOLES}];\nuniform vec4 uFocus;\n${shader.fragmentShader}`
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${kind === 'ground' ? GROUND : SEE_THROUGH}`);
  };
  material.customProgramCacheKey = () => `bottomless-${kind}`;
  return material;
}

/**
 * An instanced version of the shared ink outline: back faces pushed out by
 * a fixed number of pixels.
 * @param {object} three - three.js.
 * @param {object} uniforms - From createCutUniforms().
 * @param {object} color - The ink color (THREE.Color).
 * @param {number} width - Pixels.
 * @param {boolean} seeThrough - Whether the see-through pattern applies.
 * @returns {object} The material. Set uViewport every frame.
 */
export function outlineCutMaterial(three, uniforms, color, width, seeThrough) {
  return new three.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uWidth: { value: width },
      uViewport: { value: new three.Vector2(1920, 1080) },
      uColor: { value: color },
    },
    vertexShader: `
      uniform float uWidth;
      uniform vec2 uViewport;
      varying vec3 vCutWorld;
      void main() {
        vec4 local = vec4(position, 1.0);
        vec3 turned = normal;
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
          turned = mat3(instanceMatrix) * turned;
        #endif
        vCutWorld = (modelMatrix * local).xyz;
        vec4 clip = projectionMatrix * modelViewMatrix * local;
        vec2 push = (projectionMatrix * vec4(normalMatrix * turned, 0.0)).xy;
        float len = length(push);
        clip.xy += (len > 0.0001 ? push / len : vec2(0.0)) * uWidth * 2.0 / uViewport * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec4 uFocus;
      varying vec3 vCutWorld;
      void main() {
        ${seeThrough ? SEE_THROUGH : ''}
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }`,
    side: three.BackSide,
  });
}

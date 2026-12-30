import * as THREE from 'three';

const steps = new THREE.DataTexture(new Uint8Array([135, 180, 232, 255]), 4, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter;
steps.needsUpdate = true;

// A soft light round the edges lifts shapes off the background.
const rim = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
    outgoingLight += (diffuseColor.rgb * 0.7 + 0.12) * smoothstep(0.6, 0.95, edge) * 0.45;
    #include <opaque_fragment>`,
  );
};

export const toon = (color: THREE.ColorRepresentation, extra: THREE.MeshToonMaterialParameters = {}) => {
  const material = new THREE.MeshToonMaterial({ color, gradientMap: steps, ...extra });
  material.onBeforeCompile = rim;
  return material;
};

const ink = new THREE.MeshBasicMaterial({ color: 0x2b2140, side: THREE.BackSide });
ink.onBeforeCompile = (shader) => {
  // Push the back faces outwards so they show as a cartoon outline.
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\ntransformed += normalize(normal) * 0.011;',
  );
};

/** A toon mesh that casts a shadow, with an ink outline unless told otherwise. */
export function part(geometry: THREE.BufferGeometry, material: THREE.Material, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  if (outline) mesh.add(new THREE.Mesh(geometry, ink));
  return mesh;
}

export function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

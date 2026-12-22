import * as THREE from 'three';

const steps = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter;
steps.needsUpdate = true;

export const toon = (color: THREE.ColorRepresentation, extra: THREE.MeshToonMaterialParameters = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: steps, ...extra });

const ink = new THREE.MeshBasicMaterial({ color: 0x2b2140, side: THREE.BackSide });
ink.onBeforeCompile = (shader) => {
  // Push the back faces outwards so they show as a cartoon outline.
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\ntransformed += normalize(normal) * 0.014;',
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

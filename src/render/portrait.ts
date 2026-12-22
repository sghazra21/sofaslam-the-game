import * as THREE from 'three';
import { Character, type Look } from './character.ts';

/** Head and shoulders pictures for the character picker. */
export function portraits(looks: Look[]): string[] {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(192, 192);
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight(0xfff0d0, 2.4);
  light.position.set(-2, 3, -4);
  scene.add(light, new THREE.HemisphereLight(0xdff1ff, 0x86b36a, 1.7));
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  camera.position.set(-0.5, 1.02, -2.1);
  camera.lookAt(0, 0.88, 0);
  const pictures = looks.map((look) => {
    const { root } = new Character(look);
    scene.add(root);
    renderer.render(scene, camera);
    scene.remove(root);
    return renderer.domElement.toDataURL();
  });
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}

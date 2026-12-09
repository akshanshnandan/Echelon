// Sky dome for the 3D battlefield: a gradient sky with a warm late-afternoon sun glow, plus the
// recommended light and fog colours for the core renderer. Original shader code, no textures.
import * as THREE from "three";
import type { QualitySettings } from "../types";

export const skyPalette = {
  zenith: "#5f84b0",
  upper: "#9db6cc",
  horizon: "#d6cbad",
  /** Fog and background colour; equals the sky horizon so the landscape fades into the sky. */
  fog: "#d6cbad",
  warm: "#f2c98e",
  sun: "#ffdcaa",
  ambientSky: "#c6d3e3",
  ambientGround: "#5e5638",
};

const vertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const fragment = /* glsl */ `
  uniform vec3 uZenith, uUpper, uHorizon, uWarm, uSun, uSunDir;
  varying vec3 vDirection;
  void main() {
    vec3 dir = normalize(vDirection);
    float h = dir.y;
    vec3 colour = mix(uHorizon, uUpper, smoothstep(0.0, .28, h));
    colour = mix(colour, uZenith, smoothstep(.22, .95, h));
    float sun = max(dot(dir, uSunDir), 0.0);
    vec2 flat2 = normalize(dir.xz + 1e-5), sunFlat = normalize(uSunDir.xz + 1e-5);
    float side = max(dot(flat2, sunFlat), 0.0);
    // Warm band low on the sun's side of the sky, glow and a soft disc.
    colour = mix(colour, uWarm, (1.0 - smoothstep(-.02, .32, h)) * side * side * .55 * step(-.05, h));
    colour += uSun * (pow(sun, 6.0) * .18 + pow(sun, 48.0) * .45);
    colour = mix(colour, vec3(1.0, .96, .86) * 1.6, smoothstep(.9993, .9997, sun));
    // Below the horizon blend fully into the fog colour.
    colour = mix(uHorizon, colour, smoothstep(-.06, .01, h));
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }`;

export type Sky = {
  object: THREE.Object3D;
  sunDirection: THREE.Vector3;
  sunColor: THREE.ColorRepresentation;
  ambientSky: THREE.ColorRepresentation;
  ambientGround: THREE.ColorRepresentation;
  fogColor: THREE.ColorRepresentation;
  fogDensity: number;
  update(camera: THREE.Camera): void;
  dispose(): void;
};

/**
 * Sky dome centred on the camera every frame (radius below the camera far plane). Sun direction
 * points from the scene towards the sun: low in the south-west for long late-afternoon shadows.
 * Recommended lights: DirectionalLight(sunColor, ~2.4) along sunDirection; HemisphereLight(
 * ambientSky, ambientGround, ~1.1). fogDensity is a FogExp2 suggestion for a 25v25 field; with
 * linear fog simply use fogColor.
 */
export const defaultSunDirection = () => new THREE.Vector3(-.6, .43, .55).normalize();

export function createSky(settings: QualitySettings): Sky {
  const sunDirection = defaultSunDirection();
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    uniforms: {
      uZenith: { value: new THREE.Color(skyPalette.zenith) }, uUpper: { value: new THREE.Color(skyPalette.upper) },
      uHorizon: { value: new THREE.Color(skyPalette.horizon) }, uWarm: { value: new THREE.Color(skyPalette.warm) },
      uSun: { value: new THREE.Color(skyPalette.sun) }, uSunDir: { value: sunDirection },
    },
  });
  const segments = settings.quality === "low" ? 16 : 32;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3000, segments, segments / 2), material);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    object: mesh, sunDirection, sunColor: skyPalette.sun, ambientSky: skyPalette.ambientSky, ambientGround: skyPalette.ambientGround,
    fogColor: skyPalette.fog, fogDensity: .0024,
    update(camera) { mesh.position.copy(camera.position); },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}

// Sky dome for the 3D battlefield: a gradient sky with a warm late-afternoon sun glow, plus the
// recommended light and fog colours for the core renderer. Original shader code, no textures.
import * as THREE from "three";
import type { QualitySettings } from "../types";

/** Lighting moods. "golden" (default) is a low late-afternoon sun; "day" is the earlier, flatter light. */
export type LightMood = "golden" | "day";

export type SkyPalette = {
  zenith: string; upper: string; horizon: string;
  /** Fog and background colour; equals the sky horizon so the landscape fades into the sky. */
  fog: string;
  warm: string; sun: string; ambientSky: string; ambientGround: string;
  /** Recommended DirectionalLight and HemisphereLight intensities. */
  sunIntensity: number; ambientIntensity: number;
  /** Direction from the scene towards the sun. */
  sunDirection: [number, number, number];
};

export const skyPalettes: Record<LightMood, SkyPalette> = {
  golden: {
    zenith: "#4d6f9c", upper: "#a3b2bf", horizon: "#e2c597", fog: "#dcc196", warm: "#f4ae66", sun: "#ffd6a0",
    ambientSky: "#b7c2d2", ambientGround: "#5f4d33", sunIntensity: 3.2, ambientIntensity: .98,
    // Low in the south-west (~22 degrees): long, raking shadows that model the ground and the ranks
    // while flat ground still catches enough sun to read as a lit summer field.
    sunDirection: [-.64, .38, .67],
  },
  day: {
    zenith: "#5f84b0", upper: "#9db6cc", horizon: "#d6cbad", fog: "#d6cbad", warm: "#f2c98e", sun: "#ffdcaa",
    ambientSky: "#c6d3e3", ambientGround: "#5e5638", sunIntensity: 2.4, ambientIntensity: 1.15,
    sunDirection: [-.6, .43, .55],
  },
};

/** Default palette (golden hour). */
export const skyPalette = skyPalettes.golden;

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
  mood: LightMood;
  sunDirection: THREE.Vector3;
  sunColor: THREE.ColorRepresentation;
  sunIntensity: number;
  ambientIntensity: number;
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
 * Recommended lights: DirectionalLight(sunColor, sunIntensity) along sunDirection; HemisphereLight(
 * ambientSky, ambientGround, ambientIntensity). fogDensity is a FogExp2 suggestion for a 25v25
 * field; with linear fog simply use fogColor.
 */
export const defaultSunDirection = (mood: LightMood = "golden") => new THREE.Vector3(...skyPalettes[mood].sunDirection).normalize();

export function createSky(settings: QualitySettings, mood: LightMood = "golden"): Sky {
  const skyPalette = skyPalettes[mood];
  const sunDirection = defaultSunDirection(mood);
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
    object: mesh, mood, sunDirection, sunColor: skyPalette.sun, sunIntensity: skyPalette.sunIntensity,
    ambientIntensity: skyPalette.ambientIntensity, ambientSky: skyPalette.ambientSky, ambientGround: skyPalette.ambientGround,
    fogColor: skyPalette.fog, fogDensity: .0024,
    update(camera) { mesh.position.copy(camera.position); },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}

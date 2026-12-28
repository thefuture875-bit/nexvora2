/**
 * Photoreal layer for the NEXVORA floor.
 * ----------------------------------------------------------------------------
 * The room itself is built in office-scene.js out of primitives and canvas
 * textures. This module is the part that makes those primitives look
 * photographed rather than drawn:
 *
 *   - a real CC0 HDRI environment (Poly Haven, CC0) used for image-based
 *     lighting and for what glass, chrome and polished stone reflect;
 *   - real CC0 PBR surface maps (diffuse / normal / roughness) for walnut,
 *     stone, plaster, metal and fabric;
 *   - an ACES tone-mapped render pipeline with screen-space ambient occlusion,
 *     bloom on the emissive strips, a shallow depth of field and SMAA.
 *
 * Everything here is progressive: the procedural materials the room ships with
 * are the fallback, and each piece upgrades itself when its file arrives. If a
 * file never arrives (slow network, a blocked CDN, a low-end device) the room
 * still draws, it just stays stylised. That is the lower-quality fallback.
 */

import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js';

const ASSET_ROOT = '/scene';

/* ------------------------------------------------------------------ image */
/* One texture set: what a surface needs to stop looking like a colour. */
function loadMap(loader, url, srgb) {
  return new Promise(function (resolve) {
    loader.load(
      url,
      function (texture) {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        if (srgb) texture.encoding = THREE.sRGBEncoding;
        resolve(texture);
      },
      undefined,
      function () { resolve(null); },
    );
  });
}

function setRepeat(texture, x, y) {
  if (!texture) return;
  texture.repeat.set(x, y);
  texture.needsUpdate = true;
}

/**
 * Load one surface: { map, normalMap, roughnessMap }, or null when the files
 * are not there. `repeat` is the tiling in metres-ish, per surface.
 */
export function loadSurface(role, repeat) {
  const loader = new THREE.TextureLoader();
  const base = ASSET_ROOT + '/tex/' + role;
  return Promise.all([
    loadMap(loader, base + '_diff.jpg', true),
    loadMap(loader, base + '_nor.jpg', false),
    loadMap(loader, base + '_rough.jpg', false),
  ]).then(function (set) {
    if (!set[0]) return null;
    set.forEach(function (t) { setRepeat(t, repeat[0], repeat[1]); });
    return { map: set[0], normalMap: set[1], roughnessMap: set[2] };
  });
}

/**
 * Point the room's existing materials at real maps.
 *
 * The colour of each material is left alone on purpose: the procedural build
 * tuned the palette, and a PBR map multiplies with it. What changes is that the
 * surface now has grain, a normal to catch the light, and a roughness that
 * varies across the board instead of being one number.
 */
export function applySurfaces(MAT, surfaces, renderer) {
  const maxAniso = renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 1;
  function aniso(set) {
    if (!set) return;
    [set.map, set.normalMap, set.roughnessMap].forEach(function (t) {
      if (t) t.anisotropy = maxAniso;
    });
  }
  ['wood', 'floor', 'plaster', 'metal', 'fabric'].forEach(function (k) { aniso(surfaces[k]); });

  if (surfaces.wood) {
    const s = surfaces.wood;
    [MAT.wood, MAT.woodDark].forEach(function (m) {
      if (!m) return;
      m.map = s.map;
      m.normalMap = s.normalMap;
      m.normalScale = new THREE.Vector2(0.6, 0.6);
      m.roughnessMap = s.roughnessMap;
      m.roughness = 1.0;
      m.needsUpdate = true;
    });
  }

  if (surfaces.floor) {
    const s = surfaces.floor;
    if (MAT.floor) {
      MAT.floor.map = s.map;
      MAT.floor.normalMap = s.normalMap;
      MAT.floor.normalScale = new THREE.Vector2(0.35, 0.35);
      MAT.floor.roughnessMap = s.roughnessMap;
      MAT.floor.roughness = 0.52;
      MAT.floor.color = new THREE.Color(0x7e7a75);
      MAT.floor.clearcoat = 0.55;
      MAT.floor.metalness = 0.12;
      MAT.floor.clearcoat = 0.55;
      MAT.floor.clearcoatRoughness = 0.22;
      MAT.floor.envMapIntensity = 0.7;
      MAT.floor.needsUpdate = true;
    }
  }

  if (surfaces.plaster && MAT.stone) {
    const s = surfaces.plaster;
    /* the plaster tiles are mottled: at a big repeat the patches read as
       stains on the wall, so tile it fine and lift the base colour until it
       is texture rather than grime */
    if (s.map) s.map.repeat.set(9, 6);
    if (s.normalMap) s.normalMap.repeat.set(9, 6);
    if (s.roughnessMap) s.roughnessMap.repeat.set(9, 6);
    MAT.stone.map = s.map;
    MAT.stone.normalMap = s.normalMap;
    MAT.stone.normalScale = new THREE.Vector2(0.35, 0.35);
    MAT.stone.roughnessMap = s.roughnessMap;
    MAT.stone.color = new THREE.Color(0xcdc9c1);
    MAT.stone.roughness = 0.95;
    MAT.stone.metalness = 0.02;
    MAT.stone.needsUpdate = true;
  }

  if (surfaces.metal) {
    const s = surfaces.metal;
    [MAT.blackMetal, MAT.steel, MAT.chrome].forEach(function (m) {
      if (!m) return;
      m.roughnessMap = s.roughnessMap;
      m.normalMap = s.normalMap;
      m.normalScale = new THREE.Vector2(0.25, 0.25);
      m.roughness = m === MAT.blackMetal ? 0.42 : 0.26;
      m.needsUpdate = true;
    });
  }

  if (surfaces.fabric) {
    const s = surfaces.fabric;
    [MAT.fabric, MAT.leather].forEach(function (m) {
      if (!m) return;
      m.map = s.map;
      m.normalMap = s.normalMap;
      m.normalScale = new THREE.Vector2(0.7, 0.7);
      m.roughnessMap = s.roughnessMap;
      m.roughness = 1.0;
      m.needsUpdate = true;
    });
  }
}

/**
 * Load every surface the room uses. Resolves with whatever arrived.
 */
export function loadSurfaces(renderer) {
  return Promise.all([
    loadSurface('wood', [1.6, 1.6]),
    loadSurface('floor', [6, 5]),
    loadSurface('plaster', [3, 2]),
    loadSurface('metal', [2, 2]),
    loadSurface('fabric', [2, 2]),
  ]).then(function (sets) {
    return {
      wood: sets[0],
      floor: sets[1],
      plaster: sets[2],
      metal: sets[3],
      fabric: sets[4],
    };
  });
}

/* ------------------------------------------------------------ environment */
/**
 * Swap the hand-built environment for a real photograph of a place.
 *
 * Poly Haven's `potsdamer_platz` (CC0) is a night city square: warm shop
 * lights low down, cold sky above. Baked into a PMREM it gives every surface in
 * the room the same light the window gives it, which is the thing a hand-built
 * cube map cannot fake.
 */
export function loadEnvironment(renderer, scene, options) {
  const opts = options || {};
  const url = opts.url || ASSET_ROOT + '/env_night.hdr';
  return new Promise(function (resolve) {
    new RGBELoader().load(
      url,
      function (texture) {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const env = pmrem.fromEquirectangular(texture).texture;
        pmrem.dispose();
        scene.environment = env;
        if (opts.background) {
          /* The city, seen through the glass: the real photograph, not a
             painted skyline. */
          /* the panorama is a dusk photograph: its sky is far brighter than
             the room and showed as a pale band above the skyline through the
             glass. Dimmed, it reads as night, and the city geometry carries
             the skyline anyway. */
          scene.background = texture;
          scene.backgroundIntensity = 0.22;
        }
        resolve(env);
      },
      undefined,
      function () { resolve(null); },
    );
  });
}

/* ---------------------------------------------------------- post pipeline */
/**
 * The render pipeline: one scene render, then the passes that turn a 3D frame
 * into a photograph.
 *
 *   render   the scene, tone-mapped by ACES into a half-float buffer
 *   ssao     contact shadows in the corners and under the furniture
 *   bloom    the emissive strips and the city bleeding into the glass
 *   bokeh    a shallow depth of field, focused on whatever the camera looks at
 *   smaa     clean edges after all of that
 *   gamma    linear to sRGB, last
 *
 * `quality` starts at 'high' and drops to 'low' if the frame rate cannot hold,
 * which keeps the room usable on a laptop that is not a workstation.
 */
export function createPost(renderer, scene, camera, options) {
  const opts = options || {};
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    encoding: THREE.LinearEncoding,
    stencilBuffer: false,
  });

  const composer = new EffectComposer(renderer, target);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const ssao = new SSAOPass(scene, camera, size.x, size.y);
  ssao.kernelRadius = 0.55;
  ssao.minDistance = 0.0012;
  ssao.maxDistance = 0.11;
  ssao.output = SSAOPass.OUTPUT.Default;
  composer.addPass(ssao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.28, 0.48, 0.96);
  composer.addPass(bloom);

  const bokeh = new BokehPass(scene, camera, {
    focus: opts.focus || 11,
    aperture: 0.00016,
    maxblur: 0.0075,
  });
  composer.addPass(bokeh);

  const smaa = new SMAAPass(size.x, size.y);
  composer.addPass(smaa);

  const gamma = new ShaderPass(GammaCorrectionShader);
  composer.addPass(gamma);

  /* The last thing a camera does: a little contrast, a little vignette, so the
     frame has a centre of attention instead of being evenly lit to the corners. */
  const gradePass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      contrast: { value: 1.1 },
      lift: { value: -0.01 },
      vignette: { value: 0.42 },
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D tDiffuse;',
      'uniform float contrast;',
      'uniform float lift;',
      'uniform float vignette;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec4 c = texture2D(tDiffuse, vUv);',
      '  vec3 rgb = (c.rgb - 0.5) * contrast + 0.5 + lift;',
      '  float d = distance(vUv, vec2(0.5));',
      '  float v = smoothstep(0.92, 0.28, d);',
      '  rgb *= mix(1.0, v, vignette);',
      '  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), c.a);',
      '}',
    ].join('\n'),
  });
  composer.addPass(gradePass);

  let quality = 'high';

  function setQuality(next) {
    if (next === quality) return;
    quality = next;
    ssao.enabled = next === 'high';
    bokeh.enabled = next === 'high';
    bloom.enabled = true;
    smaa.enabled = next === 'high';
  }

  function setFocus(distance) {
    if (bokeh.uniforms && bokeh.uniforms.focus) bokeh.uniforms.focus.value = distance;
  }

  function setSize(w, h) {
    composer.setSize(w, h);
    if (ssao.setSize) ssao.setSize(w, h);
    if (bloom.setSize) bloom.setSize(w, h);
  }

  return {
    render: function () { composer.render(); },
    setSize: setSize,
    setQuality: setQuality,
    setFocus: setFocus,
    getQuality: function () { return quality; },
    passes: { ssao: ssao, bloom: bloom, bokeh: bokeh, smaa: smaa, grade: gradePass, gamma: gamma },
    dispose: function () {
      composer.passes.forEach(function (pass) {
        if (pass.dispose) pass.dispose();
      });
      target.dispose();
    },
  };
}

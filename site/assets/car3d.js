// Renders PolyTrack 0.6.3's authentic car.glb model with its real livery patterns, rims, exhausts, and lighting.
import * as THREE from './three.module.min.js?v=ASSET_VERSION';
import { GLTFLoader } from './GLTFLoader.js?v=ASSET_VERSION';
import { DRACOLoader } from './DRACOLoader.js?v=ASSET_VERSION';

// PolyTrack multiplies paint by its sky and sun and shows the result with no color management.
// That's why #ff8e00 looks yellow in the game, not orange. Keep this off so every car keeps its real color.
THREE.ColorManagement.enabled = false;
const SKY = '#3b618d', GROUND = '#b2c0c3', STRENGTH = 4.7;
const SUN_HEIGHT = 0.615;
export const DAYLIGHT = new THREE.Color(SKY).addScalar(SUN_HEIGHT).multiplyScalar(STRENGTH / Math.PI);

// Authentic car dimensions and suspension/wheel coordinates from PolyTrack 0.6.3.
export const CAR_LENGTH = 3.6;
export const CAR_WIDTH = 1.8;
export const CAR_WHEEL_RADIUS = 0.331;
const MASS_OFFSET = 0.6;
const WHEEL_ANCHORS = [
    { x: 0.627909, y: 0.27, z: 1.3478, side: 1, front: true, rest: 0.07809501004219055 },
    { x: -0.627909, y: 0.27, z: 1.3478, side: -1, front: true, rest: 0.07809501004219055 },
    { x: 0.720832, y: 0.27, z: -1.52686, side: 1, front: false, rest: 0.0781289680480957 },
    { x: -0.720832, y: 0.27, z: -1.52686, side: -1, front: false, rest: 0.0781289680480957 },
];
// Distance from car root origin down to the bottom of the tires at rest suspension length.
export const CAR_GROUND_OFFSET = CAR_WHEEL_RADIUS - (0.27 - 0.0781);

// Pattern SVG list matching PolyTrack 0.6.3 byte[1] order.
const PATTERN_FILES = [
    'pattern_stripe.svg',
    'pattern_stripe2.svg',
    'pattern_stripe3.svg',
    'pattern_double_stripe.svg',
    'pattern_edge.svg',
    'pattern_half.svg',
    'pattern_arrow.svg',
    'pattern_circle.svg',
    'pattern_horseshoe.svg',
    'pattern_needle.svg',
    'pattern_triangle.svg',
    'pattern_diamonds.svg',
    'pattern_zigzag.svg',
    'pattern_circles.svg',
    'pattern_gradient.svg',
    'pattern_outline.svg',
];

let sharedLoader = null;
export function getAssetLoader() {
    if (sharedLoader) return sharedLoader;
    const draco = new DRACOLoader();
    draco.setDecoderPath('./assets/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    return sharedLoader = loader;
}

let carModelsPromise = null;
let carModels = null;
const patternImages = [];
const patternTextures = new Map();

function loadImage(url) {
    return new Promise(resolve => {
        const img = new Image();
        img.addEventListener('load', () => resolve(img));
        img.addEventListener('error', () => resolve(null));
        img.src = url;
    });
}

function getPatternTexture(index, size) {
    const safeIndex = Number.isInteger(index) && index >= 0 && index < PATTERN_FILES.length ? index : 0;
    const dim = size >= 512 ? 1024 : 256;
    const key = `${safeIndex}:${dim}`;
    if (patternTextures.has(key)) return patternTextures.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = dim;
    const pen = canvas.getContext('2d', { alpha: false });
    if (pen) {
        pen.fillStyle = '#ff0000';
        pen.fillRect(0, 0, dim, dim);
        const img = patternImages[safeIndex];
        if (img) pen.drawImage(img, 0, 0, dim, dim);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    patternTextures.set(key, texture);
    return texture;
}

function setDoubleSided(obj) {
    obj.traverse(part => {
        if (!part.isMesh) return;
        const mats = Array.isArray(part.material) ? part.material : [part.material];
        for (const mat of mats) {
            mat.side = THREE.DoubleSide;
            mat.shadowSide = THREE.DoubleSide;
        }
    });
    return obj;
}

function requireNode(scene, name) {
    const node = scene.getObjectByName(name);
    if (!node) throw new Error(`Missing "${name}" in car.glb`);
    return setDoubleSided(node);
}

// Loads car.glb and all 16 official livery patterns once.
export function loadCarAssets() {
    if (carModelsPromise) return carModelsPromise;
    carModelsPromise = Promise.all([
        getAssetLoader().loadAsync('./assets/models/car.glb?v=ASSET_VERSION'),
        Promise.all(PATTERN_FILES.map(file => loadImage(`./assets/patterns/${file}?v=ASSET_VERSION`))),
    ]).then(([gltf, images]) => {
        gltf.scene.updateMatrixWorld(true);
        images.forEach((img, index) => { patternImages[index] = img; });
        const rims = new Map();
        for (let i = 0; i < 12; i++) rims.set(i, requireNode(gltf.scene, `Wheel${i}`));
        const exhausts = new Map();
        for (let i = 0; i < 8; i++) exhausts.set(i, requireNode(gltf.scene, `Exhaust${i}`));
        carModels = {
            chassis: requireNode(gltf.scene, 'Body'),
            suspension: requireNode(gltf.scene, 'Suspension'),
            rims,
            exhausts,
        };
        return carModels;
    }).catch(error => {
        carModelsPromise = null;
        throw error;
    });
    return carModelsPromise;
}

// Opens a 3D canvas on a real graphics card. Without one it would crawl, so this throws and the flat drawings show instead.
let refused = null;
export function openGraphics() {
    if (refused) throw refused;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    const info = context?.getExtension('WEBGL_debug_renderer_info');
    const card = context ? `${context.getParameter(context.RENDERER)} ${info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''}` : 'none';
    if (!context || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card)) {
        context?.getExtension('WEBGL_lose_context')?.loseContext();
        throw refused = new Error(`graphics card: ${card}`);
    }
    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    return renderer;
}

function applyCarMaterials(root, style, patternUniform, secondaryUniform, ownedMaterials) {
    const primary = new THREE.Color(style.body || '#555555');
    const frame = new THREE.Color(style.frame || '#555555');
    const rim = new THREE.Color(style.rims || '#555555');
    root.traverse(part => {
        if (!part.isMesh) return;
        const cloneOne = mat => {
            const copy = mat.clone();
            copy.side = THREE.DoubleSide;
            copy.shadowSide = THREE.DoubleSide;
            ownedMaterials.push(copy);
            if (copy.name === 'Main') {
                copy.color.copy(primary);
                copy.customProgramCacheKey = () => 'polytrack-car-main';
                copy.onBeforeCompile = shader => {
                    shader.fragmentShader = 'uniform sampler2D carColorPattern;\nuniform vec3 carColorSecondary;\n' + shader.fragmentShader;
                    shader.fragmentShader = shader.fragmentShader.replace(
                        'vec4 diffuseColor = vec4( diffuse, opacity );',
                        'float colorSource = texture2D(carColorPattern, vUv).g;\nvec4 diffuseColor = vec4( carColorSecondary * colorSource + diffuse * (1.0 - colorSource), opacity );'
                    );
                    shader.uniforms.carColorPattern = patternUniform;
                    shader.uniforms.carColorSecondary = secondaryUniform;
                    shader.defines ??= {};
                    shader.defines.USE_UV = '';
                };
                copy.needsUpdate = true;
            } else if (copy.name === 'Metal') {
                copy.color.copy(frame);
                copy.needsUpdate = true;
            } else if (copy.name === 'Rim') {
                copy.color.copy(rim);
                copy.needsUpdate = true;
            }
            return copy;
        };
        part.material = Array.isArray(part.material) ? part.material.map(cloneOne) : cloneOne(part.material);
        part.castShadow = true;
        part.receiveShadow = true;
    });
}

// Builds one authentic PolyTrack car from the cached car.glb. Call loadCarAssets() first.
export function makeCar(style, sheet = 256) {
    if (!carModels) throw new Error('Car models are not loaded yet');
    const car = new THREE.Group();
    const ownedMaterials = [];
    const patternTexture = getPatternTexture(style.pattern, sheet);
    const patternUniform = { value: patternTexture };
    const secondary = new THREE.Color(style.stripe || '#555555');
    const secondaryUniform = { value: new THREE.Vector3(secondary.r, secondary.g, secondary.b) };

    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, MASS_OFFSET, 0);

    const chassis = carModels.chassis.clone(true);
    const suspension = carModels.suspension.clone(true);
    const exhaustIndex = Number.isInteger(style.exhaust) && style.exhaust >= 0 && style.exhaust < 8 ? style.exhaust : 0;
    const exhaust = carModels.exhausts.get(exhaustIndex).clone(true);
    bodyGroup.add(chassis, suspension, exhaust);
    car.add(bodyGroup);

    // Match PolyTrack suspension morph target influences at rest.
    suspension.traverse(part => {
        if (!part.isMesh || !part.morphTargetInfluences) return;
        for (let i = 0; i < Math.min(4, part.morphTargetInfluences.length); i++) {
            part.morphTargetInfluences[i] = 2 * WHEEL_ANCHORS[i].rest + 0.06;
        }
    });

    const wheelIndex = Number.isInteger(style.wheel) && style.wheel >= 0 && style.wheel < 12 ? style.wheel : 0;
    const wheelTemplate = carModels.rims.get(wheelIndex);
    const wheels = WHEEL_ANCHORS.map(anchor => {
        const steer = new THREE.Group();
        steer.position.set(anchor.x, anchor.y - anchor.rest, anchor.z);
        const spin = wheelTemplate.clone(true);
        // Reset Blender layout translation so the wheel sits centered on its axle.
        spin.position.set(0, 0, 0);
        spin.scale.set(anchor.side, 1, 1);
        steer.add(spin);
        car.add(steer);
        return { steer, spin, front: anchor.front };
    });

    applyCarMaterials(car, style, patternUniform, secondaryUniform, ownedMaterials);

    car.userData.roll = (distance, angle = 0) => {
        for (const wheel of wheels) {
            wheel.spin.rotation.x = distance / CAR_WHEEL_RADIUS;
            if (wheel.front) wheel.steer.rotation.y = angle;
        }
    };
    car.userData.dispose = () => {
        for (const mat of ownedMaterials) mat.dispose();
        ownedMaterials.length = 0;
    };
    return car;
}

// PolyTrack's sky and sun lighting. Higher suns are scaled down so level ground always gets the game's light level.
export function addSunlight(scene, from, shadowSize) {
    const sun = new THREE.DirectionalLight('#ffffff', STRENGTH * SUN_HEIGHT * from.length() / from.y);
    sun.position.copy(from);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(shadowSize);
    sun.shadow.intensity = 0.6;
    sun.shadow.normalBias = 0.03;
    scene.add(new THREE.HemisphereLight(SKY, GROUND, STRENGTH), sun, sun.target);
    return sun;
}

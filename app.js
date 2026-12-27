import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const STORAGE_KEY = "komnata-interior-project-v1";
const defaults = {
  width: 4.2,
  depth: 5.2,
  height: 2.8,
  wallColor: "#e9e2d7",
  ceilingColor: "#f7f5f0",
  floorColor: "#b9906e",
  furnitureColor: "#a47e6b",
  showCeiling: true,
  furniture: ["sofa", "table", "plant", "lamp", "armchair", "rug", "tv"],
  positions: {},
  preset: "living",
};

const presetFurniture = {
  living: ["sofa", "table", "plant", "lamp", "armchair", "rug", "tv"],
  bedroom: ["bed", "nightstand", "wardrobe", "dresser", "lamp", "rug", "plant"],
  kitchen: ["kitchen", "table", "chair", "lamp", "plant"],
};

const furnitureItems = ["sofa", "bed", "table", "kitchen", "plant", "lamp", "armchair", "chair", "desk", "bookshelf", "wardrobe", "dresser", "nightstand", "rug", "tv"];

let state = readSavedState();
const sceneHost = document.querySelector("#scene");
const scene = new THREE.Scene();
scene.background = new THREE.Color("#f0eee9");

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute("role", "img");
renderer.domElement.setAttribute("aria-label", "Интерактивная трёхмерная модель комнаты");
sceneHost.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 3.2;
controls.maxDistance = 18;
controls.target.set(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xfff8ed, 0x898171, 2.15));
const keyLight = new THREE.DirectionalLight(0xfff4e3, 2.4);
keyLight.position.set(-5, 9, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -9;
keyLight.shadow.camera.right = 9;
keyLight.shadow.camera.top = 9;
keyLight.shadow.camera.bottom = -9;
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);

let roomRoot = new THREE.Group();
scene.add(roomRoot);
let toastTimer;
let saveTimer;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let activeDrag = null;

function readSavedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved ? normalizeState(saved) : { ...defaults, furniture: [...defaults.furniture], positions: {} };
  } catch {
    return { ...defaults, furniture: [...defaults.furniture], positions: {} };
  }
}

function normalizeState(candidate) {
  const next = { ...defaults, ...candidate };
  next.width = clampNumber(next.width, 2, 10, defaults.width);
  next.depth = clampNumber(next.depth, 2, 10, defaults.depth);
  next.height = clampNumber(next.height, 2, 5, defaults.height);
  next.furniture = Array.isArray(next.furniture) ? [...new Set(next.furniture.filter((item) => furnitureItems.includes(item)))] : [...defaults.furniture];
  const hasSavedPositions = typeof candidate.positions === "object" && candidate.positions !== null && !Array.isArray(candidate.positions);
  const isPreviousLivingDefault = !hasSavedPositions && candidate.preset === "living" && ["sofa", "table", "plant", "lamp"].every((item) => next.furniture.includes(item)) && next.furniture.length === 4;
  if (isPreviousLivingDefault) next.furniture.push("armchair", "rug", "tv");
  next.positions = typeof next.positions === "object" && next.positions !== null && !Array.isArray(next.positions) ? next.positions : {};
  for (const item of furnitureItems) {
    const position = next.positions[item];
    next.positions[item] = {
      x: clampNumber(position?.x, -next.width / 2, next.width / 2, 0),
      z: clampNumber(position?.z, -next.depth / 2, next.depth / 2, 0),
    };
  }
  next.preset = ["living", "bedroom", "kitchen"].includes(next.preset) ? next.preset : "living";
  next.showCeiling = Boolean(next.showCeiling);
  for (const key of ["wallColor", "ceilingColor", "floorColor", "furnitureColor"]) {
    if (!/^#[0-9a-f]{6}$/i.test(next[key])) next[key] = defaults[key];
  }
  return next;
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function colorShade(color, amount) {
  return new THREE.Color(color).multiplyScalar(amount).getStyle(THREE.SRGBColorSpace);
}

function material(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02, ...extra });
}

function addBox(parent, position, size, color, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(color, options.material || {}));
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, position, radiusTop, radiusBottom, height, color, segments = 24, options = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material(color, options.material || {}));
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cleanGroup(group) {
  group.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((item) => item.dispose());
    }
  });
}

function addRoom() {
  const width = state.width;
  const depth = state.depth;
  const height = state.height;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, depth), material(state.floorColor, { roughness: 0.9 }));
  floor.position.y = -0.06;
  floor.receiveShadow = true;
  floor.castShadow = false;
  roomRoot.add(floor);

  const wallThickness = 0.13;
  const backWall = addBox(roomRoot, [0, height / 2, -depth / 2], [width, height, wallThickness], state.wallColor, { material: { roughness: 0.93 } });
  const sideWall = addBox(roomRoot, [-width / 2, height / 2, 0], [wallThickness, height, depth], state.wallColor, { material: { roughness: 0.93 } });
  backWall.receiveShadow = true;
  sideWall.receiveShadow = true;

  const trimColor = colorShade(state.wallColor, 0.83);
  addBox(roomRoot, [0, 0.065, -depth / 2 + 0.08], [width - 0.06, 0.12, 0.1], trimColor, { castShadow: false });
  addBox(roomRoot, [-width / 2 + 0.08, 0.065, 0], [0.1, 0.12, depth - 0.06], trimColor, { castShadow: false });

  const seamColor = colorShade(state.floorColor, 0.86);
  for (let z = -depth / 2 + 0.62; z < depth / 2; z += 0.62) {
    const seam = addBox(roomRoot, [0, 0.003, z], [width - 0.03, 0.006, 0.008], seamColor, { castShadow: false, receiveShadow: false });
    seam.material.roughness = 1;
  }

  if (state.showCeiling) {
    const ceilingMaterial = material(state.ceilingColor, { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, roughness: 1 });
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, depth), ceilingMaterial);
    ceiling.position.y = height + 0.015;
    ceiling.renderOrder = 2;
    ceiling.receiveShadow = true;
    roomRoot.add(ceiling);
  }
}

function furnitureScale() {
  return Math.min(1, state.width / 3.3, state.depth / 3.8);
}

function createFurnitureGroup(item) {
  const margin = 0.42;
  const xLimit = Math.max(0.1, state.width / 2 - margin);
  const zLimit = Math.max(0.1, state.depth / 2 - margin);
  const saved = state.positions?.[item] || {};
  const group = new THREE.Group();
  group.name = `Мебель: ${item}`;
  group.userData.furnitureId = item;
  group.position.set(clampNumber(saved.x, -xLimit, xLimit, 0), 0, clampNumber(saved.z, -zLimit, zLimit, 0));
  state.positions[item] = { x: group.position.x, z: group.position.z };
  roomRoot.add(group);
  return group;
}

function constrainFurnitureGroup(group) {
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  const minOffsetX = bounds.min.x - group.position.x;
  const maxOffsetX = bounds.max.x - group.position.x;
  const minOffsetZ = bounds.min.z - group.position.z;
  const maxOffsetZ = bounds.max.z - group.position.z;
  const edge = 0.08;
  const minX = -state.width / 2 + edge - minOffsetX;
  const maxX = state.width / 2 - edge - maxOffsetX;
  const minZ = -state.depth / 2 + edge - minOffsetZ;
  const maxZ = state.depth / 2 - edge - maxOffsetZ;
  group.position.x = minX <= maxX ? Math.min(maxX, Math.max(minX, group.position.x)) : -(minOffsetX + maxOffsetX) / 2;
  group.position.z = minZ <= maxZ ? Math.min(maxZ, Math.max(minZ, group.position.z)) : -(minOffsetZ + maxOffsetZ) / 2;
  state.positions[group.userData.furnitureId] = { x: group.position.x, z: group.position.z };
  group.updateMatrixWorld(true);
}

function addSofa() {
  const parent = createFurnitureGroup("sofa");
  const s = furnitureScale();
  const x = 0;
  const z = -state.depth / 2 + 0.72 * s;
  const fabric = state.furnitureColor;
  const darkFabric = colorShade(fabric, 0.82);
  const wood = "#765e4f";
  addBox(parent, [x, 0.31 * s, z], [2.05 * s, 0.3 * s, 0.78 * s], fabric);
  addBox(parent, [x, 0.68 * s, z - 0.3 * s], [2.05 * s, 0.65 * s, 0.18 * s], darkFabric);
  addBox(parent, [x - 0.94 * s, 0.48 * s, z], [0.18 * s, 0.48 * s, 0.8 * s], fabric);
  addBox(parent, [x + 0.94 * s, 0.48 * s, z], [0.18 * s, 0.48 * s, 0.8 * s], fabric);
  for (let i = 0; i < 3; i += 1) {
    addBox(parent, [x + (i - 1) * 0.61 * s, 0.48 * s, z + 0.08 * s], [0.59 * s, 0.12 * s, 0.54 * s], colorShade(fabric, i === 1 ? 1.08 : 0.94));
  }
  for (const dx of [-0.78, 0.78]) for (const dz of [-0.27, 0.27]) {
    addBox(parent, [x + dx * s, 0.1 * s, z + dz * s], [0.07 * s, 0.2 * s, 0.07 * s], wood);
  }
}

function addBed() {
  const parent = createFurnitureGroup("bed");
  const s = furnitureScale();
  const x = 0;
  const z = -state.depth / 2 + 1.63 * s;
  const fabric = state.furnitureColor;
  addBox(parent, [x, 0.27 * s, z], [1.85 * s, 0.38 * s, 2.1 * s], colorShade(fabric, 0.72));
  addBox(parent, [x, 0.5 * s, z + 0.04 * s], [1.8 * s, 0.2 * s, 2.02 * s], "#f4eee6");
  addBox(parent, [x, 0.75 * s, z - 1.02 * s], [1.9 * s, 0.8 * s, 0.13 * s], fabric);
  for (const dx of [-0.47, 0.47]) addBox(parent, [x + dx * s, 0.64 * s, z - 0.68 * s], [0.68 * s, 0.14 * s, 0.38 * s], "#fffaf3");
  for (const dx of [-0.8, 0.8]) for (const dz of [-0.9, 0.9]) addBox(parent, [x + dx * s, 0.09 * s, z + dz * s], [0.08 * s, 0.18 * s, 0.08 * s], "#765e4f");
}

function addTable() {
  const parent = createFurnitureGroup("table");
  const s = furnitureScale();
  const z = Math.min(state.depth / 2 - 0.72 * s, -state.depth / 2 + 2.2 * s);
  const tabletop = addCylinder(parent, [0, 0.56 * s, z], 0.64 * s, 0.64 * s, 0.12 * s, "#d2b798", 40);
  tabletop.rotation.y = Math.PI / 8;
  addCylinder(parent, [0, 0.31 * s, z], 0.13 * s, 0.2 * s, 0.42 * s, "#92775e", 24);
  addCylinder(parent, [0, 0.09 * s, z], 0.42 * s, 0.42 * s, 0.06 * s, "#92775e", 30);
  addCylinder(parent, [0, 0.628 * s, z], 0.16 * s, 0.16 * s, 0.012 * s, "#eee4d8", 24, { castShadow: false });
}

function addKitchen() {
  const parent = createFurnitureGroup("kitchen");
  const s = furnitureScale();
  const x = state.width / 2 - 0.48 * s;
  const z = -0.1 * s;
  addBox(parent, [x, 0.42 * s, z], [0.78 * s, 0.82 * s, 2.15 * s], "#ded8cd");
  addBox(parent, [x - 0.02 * s, 0.86 * s, z], [0.92 * s, 0.11 * s, 2.3 * s], "#eee8df");
  addBox(parent, [x - 0.13 * s, 1.43 * s, z - 0.37 * s], [0.55 * s, 1.0 * s, 0.7 * s], "#ddd7ce");
  addBox(parent, [x - 0.42 * s, 1.43 * s, z - 0.37 * s], [0.025 * s, 0.84 * s, 0.52 * s], "#c5bdb1", { castShadow: false });
  for (const dz of [-0.68, 0, 0.68]) addBox(parent, [x - 0.402 * s, 0.43 * s, z + dz * s], [0.025 * s, 0.62 * s, 0.62 * s], "#c9c1b6", { castShadow: false });
  addBox(parent, [x - 0.46 * s, 0.93 * s, z + 0.45 * s], [0.23 * s, 0.025 * s, 0.36 * s], "#a6aaa2", { castShadow: false });
}

function addPlant() {
  const parent = createFurnitureGroup("plant");
  const s = furnitureScale();
  const x = -state.width / 2 + 0.57 * s;
  const z = Math.min(state.depth / 2 - 0.52 * s, 1.25 * s);
  addCylinder(parent, [x, 0.24 * s, z], 0.22 * s, 0.17 * s, 0.45 * s, "#b96f54", 20);
  addCylinder(parent, [x, 0.47 * s, z], 0.22 * s, 0.22 * s, 0.05 * s, "#55483b", 20);
  const leafMaterial = material("#71866b", { roughness: 0.9 });
  for (let i = 0; i < 7; i += 1) {
    const angle = i * (Math.PI * 2 / 7);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.17 * s, 16, 12), leafMaterial.clone());
    leaf.scale.set(0.58, 1.65, 0.68);
    leaf.position.set(x + Math.cos(angle) * 0.14 * s, (0.72 + (i % 3) * 0.12) * s, z + Math.sin(angle) * 0.14 * s);
    leaf.rotation.z = Math.cos(angle) * 0.42;
    leaf.castShadow = true;
    parent.add(leaf);
  }
  addCylinder(parent, [x, 0.65 * s, z], 0.035 * s, 0.035 * s, 0.45 * s, "#65795c", 12, { castShadow: false });
}

function addLamp() {
  const parent = createFurnitureGroup("lamp");
  const count = state.width < 3.4 ? 1 : 2;
  for (let i = 0; i < count; i += 1) {
    const x = count === 1 ? 0 : (i === 0 ? -0.72 : 0.72) * furnitureScale();
    const y = state.height - 0.14;
    const light = new THREE.PointLight(0xffe6bd, 18, 5.2, 2);
    light.position.set(x, y - 0.08, 0);
    parent.add(light);
    addCylinder(parent, [x, y + 0.015, 0], 0.16, 0.16, 0.045, "#7b7165", 28, { castShadow: false });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), material("#fff0cf", { emissive: "#ffd889", emissiveIntensity: 1.25, roughness: 0.25 }));
    bulb.position.set(x, y - 0.08, 0);
    parent.add(bulb);
    addCylinder(parent, [x, y - 0.23, 0], 0.3, 0.17, 0.2, "#eee8de", 28, { castShadow: false });
  }
}

function addArmchair() {
  const parent = createFurnitureGroup("armchair");
  const s = furnitureScale();
  const x = state.width / 2 - 1.1 * s;
  const z = 0.2 * s;
  const color = state.furnitureColor;
  addBox(parent, [x, 0.32 * s, z], [0.95 * s, 0.3 * s, 0.88 * s], color);
  addBox(parent, [x, 0.68 * s, z - 0.32 * s], [0.95 * s, 0.65 * s, 0.18 * s], colorShade(color, 0.82));
  addBox(parent, [x - 0.43 * s, 0.5 * s, z], [0.16 * s, 0.5 * s, 0.82 * s], color);
  addBox(parent, [x + 0.43 * s, 0.5 * s, z], [0.16 * s, 0.5 * s, 0.82 * s], color);
  for (const dx of [-0.34, 0.34]) for (const dz of [-0.3, 0.3]) addBox(parent, [x + dx * s, 0.1 * s, z + dz * s], [0.055 * s, 0.2 * s, 0.055 * s], "#785d48");
}

function addChair() {
  const parent = createFurnitureGroup("chair");
  const s = furnitureScale();
  const x = 0;
  const z = state.depth / 2 - 1.05 * s;
  addBox(parent, [x, 0.47 * s, z], [0.58 * s, 0.14 * s, 0.58 * s], "#c6a980");
  addBox(parent, [x, 0.85 * s, z - 0.24 * s], [0.58 * s, 0.7 * s, 0.12 * s], "#97775b");
  for (const dx of [-0.22, 0.22]) for (const dz of [-0.2, 0.2]) addBox(parent, [x + dx * s, 0.23 * s, z + dz * s], [0.055 * s, 0.46 * s, 0.055 * s], "#785d48");
}

function addDesk() {
  const parent = createFurnitureGroup("desk");
  const s = furnitureScale();
  const x = -state.width / 2 + 1.2 * s;
  const z = state.depth / 2 - 0.88 * s;
  addBox(parent, [x, 0.82 * s, z], [1.55 * s, 0.12 * s, 0.72 * s], "#c6a982");
  addBox(parent, [x, 0.56 * s, z - 0.23 * s], [0.9 * s, 0.4 * s, 0.12 * s], "#ae9170");
  for (const dx of [-0.68, 0.68]) for (const dz of [-0.26, 0.26]) addBox(parent, [x + dx * s, 0.4 * s, z + dz * s], [0.07 * s, 0.8 * s, 0.07 * s], "#796550");
  addBox(parent, [x + 0.22 * s, 0.94 * s, z - 0.06 * s], [0.48 * s, 0.035 * s, 0.34 * s], "#f6f1e8", { castShadow: false });
}

function addBookshelf() {
  const parent = createFurnitureGroup("bookshelf");
  const s = furnitureScale();
  const x = -state.width / 2 + 0.58 * s;
  const z = -state.depth / 2 + 1.35 * s;
  const wood = "#97785f";
  addBox(parent, [x, 1.0 * s, z], [0.96 * s, 1.95 * s, 0.38 * s], wood);
  addBox(parent, [x, 1.0 * s, z + 0.21 * s], [0.82 * s, 1.76 * s, 0.04 * s], "#f1e9de", { castShadow: false });
  for (const y of [0.48, 0.96, 1.44]) addBox(parent, [x, y * s, z + 0.01 * s], [0.9 * s, 0.055 * s, 0.4 * s], "#755c49");
  const bookColors = ["#bb7960", "#8d9c8b", "#d5bb8f", "#818da0", "#c99377"];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const bookHeight = (0.28 + (col % 2) * 0.09) * s;
      addBox(parent, [x - 0.31 * s + col * 0.2 * s, (0.64 + row * 0.48) * s + bookHeight / 2, z - 0.03 * s], [0.12 * s, bookHeight, 0.25 * s], bookColors[(row + col) % bookColors.length], { castShadow: false });
    }
  }
}

function addWardrobe() {
  const parent = createFurnitureGroup("wardrobe");
  const s = furnitureScale();
  const x = state.width / 2 - 0.62 * s;
  const z = -state.depth / 2 + 1.35 * s;
  addBox(parent, [x, 1.05 * s, z], [1.08 * s, 2.05 * s, 0.62 * s], "#d7c8b6");
  addBox(parent, [x - 0.27 * s, 1.08 * s, z + 0.32 * s], [0.51 * s, 1.9 * s, 0.035 * s], "#e5d9c9", { castShadow: false });
  addBox(parent, [x + 0.27 * s, 1.08 * s, z + 0.32 * s], [0.51 * s, 1.9 * s, 0.035 * s], "#e5d9c9", { castShadow: false });
  for (const dx of [-0.08, 0.08]) addCylinder(parent, [x + dx * s, 1.1 * s, z + 0.36 * s], 0.026 * s, 0.026 * s, 0.1 * s, "#8c775f", 12, { castShadow: false });
}

function addDresser() {
  const parent = createFurnitureGroup("dresser");
  const s = furnitureScale();
  const x = -state.width / 2 + 0.72 * s;
  const z = 0.15 * s;
  addBox(parent, [x, 0.53 * s, z], [0.58 * s, 1.05 * s, 1.18 * s], "#cbb69d");
  addBox(parent, [x + 0.31 * s, 1.08 * s, z], [0.045 * s, 0.12 * s, 1.26 * s], "#e4d7c7");
  for (const y of [0.28, 0.58, 0.88]) {
    for (const dz of [-0.38, 0, 0.38]) {
      addBox(parent, [x + 0.31 * s, y * s, z + dz * s], [0.035 * s, 0.22 * s, 0.34 * s], "#d9c8b5", { castShadow: false });
      addCylinder(parent, [x + 0.34 * s, y * s, z + dz * s], 0.025 * s, 0.025 * s, 0.055 * s, "#92765d", 12, { castShadow: false });
    }
  }
}

function addNightstand() {
  const parent = createFurnitureGroup("nightstand");
  const s = furnitureScale();
  const x = -1.28 * s;
  const z = -state.depth / 2 + 1.95 * s;
  addBox(parent, [x, 0.42 * s, z], [0.52 * s, 0.78 * s, 0.54 * s], "#c6ad90");
  addBox(parent, [x, 0.84 * s, z], [0.58 * s, 0.1 * s, 0.6 * s], "#dfd0bd");
  addBox(parent, [x, 0.58 * s, z + 0.29 * s], [0.43 * s, 0.28 * s, 0.035 * s], "#d7c3ac");
  addCylinder(parent, [x, 0.59 * s, z + 0.32 * s], 0.025 * s, 0.025 * s, 0.06 * s, "#8b7159", 12, { castShadow: false });
  for (const dx of [-0.18, 0.18]) addBox(parent, [x + dx * s, 0.09 * s, z + 0.2 * s], [0.05 * s, 0.18 * s, 0.05 * s], "#765e4f");
}

function addRug() {
  const parent = createFurnitureGroup("rug");
  const s = furnitureScale();
  addBox(parent, [0, 0.012, 0], [2.35 * s, 0.02, 1.7 * s], "#c69078", { castShadow: false, receiveShadow: true });
  addBox(parent, [0, 0.024, 0], [2.1 * s, 0.006, 1.46 * s], "#e3c8b0", { castShadow: false, receiveShadow: false });
  addBox(parent, [0, 0.029, 0], [1.78 * s, 0.004, 1.14 * s], "#bf8d73", { castShadow: false, receiveShadow: false });
  for (const z of [-0.47, 0.47]) addBox(parent, [0, 0.032, z * s], [1.6 * s, 0.004, 0.025 * s], "#ead7c4", { castShadow: false, receiveShadow: false });
}

function addTv() {
  const parent = createFurnitureGroup("tv");
  const s = furnitureScale();
  const x = state.width / 2 - 0.82 * s;
  const z = -state.depth / 2 + 0.32 * s;
  addBox(parent, [x, 0.34 * s, z], [1.34 * s, 0.56 * s, 0.42 * s], "#a88e75");
  addBox(parent, [x, 0.37 * s, z + 0.23 * s], [1.24 * s, 0.38 * s, 0.035 * s], "#cbb79f", { castShadow: false });
  addBox(parent, [x, 1.08 * s, z + 0.02 * s], [1.18 * s, 0.78 * s, 0.1 * s], "#31393a");
  addBox(parent, [x, 1.08 * s, z + 0.078 * s], [1.06 * s, 0.66 * s, 0.014 * s], "#60777c", { castShadow: false, material: { metalness: 0.18, roughness: 0.3 } });
  addBox(parent, [x, 0.65 * s, z + 0.12 * s], [0.42 * s, 0.08 * s, 0.25 * s], "#31393a");
}

function renderRoom() {
  activeDrag = null;
  controls.enabled = true;
  renderer.domElement.classList.remove("is-dragging");
  scene.remove(roomRoot);
  cleanGroup(roomRoot);
  roomRoot = new THREE.Group();
  scene.add(roomRoot);

  addRoom();
  const builders = {
    sofa: addSofa,
    bed: addBed,
    table: addTable,
    kitchen: addKitchen,
    plant: addPlant,
    lamp: addLamp,
    armchair: addArmchair,
    chair: addChair,
    desk: addDesk,
    bookshelf: addBookshelf,
    wardrobe: addWardrobe,
    dresser: addDresser,
    nightstand: addNightstand,
    rug: addRug,
    tv: addTv,
  };
  for (const item of state.furniture) {
    const childIndex = roomRoot.children.length;
    builders[item]?.();
    const group = roomRoot.children[childIndex];
    if (group?.userData.furnitureId) constrainFurnitureGroup(group);
  }
  updateSummary();
  updateFurnitureCount();
  scheduleSave();
}

function formatMeters(value) {
  return Number(value).toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function updateSummary() {
  const area = state.width * state.depth;
  document.querySelector("#area-value").textContent = `${formatMeters(area)} м²`;
  document.querySelector("#summary-size").textContent = `${formatMeters(state.width)} × ${formatMeters(state.depth)} × ${formatMeters(state.height)} м`;
  const presetNames = { living: "Гостиная", bedroom: "Спальня", kitchen: "Кухня" };
  document.querySelector("#summary-caption").textContent = `${presetNames[state.preset]} · ${formatMeters(area)} м²`;
  document.querySelector("#tag-width").textContent = `${formatMeters(state.width)} м`;
  document.querySelector("#tag-depth").textContent = `${formatMeters(state.depth)} м`;
}

function updateFurnitureCount() {
  const count = state.furniture.length;
  const ending = count % 10 === 1 && count % 100 !== 11 ? "предмет выбран" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? "предмета выбрано" : "предметов выбрано";
  document.querySelector("#selected-count").textContent = `${count} ${ending}`;
}

function syncControls() {
  document.querySelector("#width").value = state.width;
  document.querySelector("#depth").value = state.depth;
  document.querySelector("#height").value = state.height;
  document.querySelector("#wall-color").value = state.wallColor;
  document.querySelector("#ceiling-color").value = state.ceilingColor;
  document.querySelector("#floor-color").value = state.floorColor;
  document.querySelector("#furniture-color").value = state.furnitureColor;
  document.querySelector("#show-ceiling").checked = state.showCeiling;
  for (const [id, key] of [["wall-hex", "wallColor"], ["ceiling-hex", "ceilingColor"], ["floor-hex", "floorColor"], ["furniture-hex", "furnitureColor"]]) {
    document.getElementById(id).textContent = state[key].toUpperCase();
  }
  document.querySelectorAll(".preset-card").forEach((button) => button.classList.toggle("active", button.dataset.preset === state.preset));
  document.querySelectorAll(".furniture-card").forEach((button) => {
    const selected = state.furniture.includes(button.dataset.item);
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* Storage can be disabled in private browsing. */ }
  }, 250);
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function setCameraHome() {
  const width = state.width;
  const depth = state.depth;
  const height = state.height;
  const span = Math.max(width, depth);
  camera.position.set(span * 1.02, height * 1.45 + span * 0.28, depth * 1.2);
  controls.target.set(0, height * 0.4, 0);
  controls.update();
}

function resizeRenderer() {
  const bounds = sceneHost.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  renderer.setSize(bounds.width, bounds.height, false);
  camera.aspect = bounds.width / bounds.height;
  camera.updateProjectionMatrix();
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

function furnitureAtEvent(event) {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObjects(roomRoot.children, true);
  for (const intersection of intersections) {
    let node = intersection.object;
    while (node && node !== roomRoot) {
      if (node.userData.furnitureId) return node;
      node = node.parent;
    }
  }
  return null;
}

function floorPointAtEvent(event) {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray.intersectPlane(floorPlane, new THREE.Vector3());
}

function onScenePointerDown(event) {
  if (event.button !== undefined && event.button !== 0) return;
  const group = furnitureAtEvent(event);
  if (!group) return;
  const point = floorPointAtEvent(event);
  if (!point) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  controls.enabled = false;
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  const minOffsetX = bounds.min.x - group.position.x;
  const maxOffsetX = bounds.max.x - group.position.x;
  const minOffsetZ = bounds.min.z - group.position.z;
  const maxOffsetZ = bounds.max.z - group.position.z;
  const edge = 0.08;
  activeDrag = {
    group,
    pointerId: event.pointerId,
    offsetX: group.position.x - point.x,
    offsetZ: group.position.z - point.z,
    minX: -state.width / 2 + edge - minOffsetX,
    maxX: state.width / 2 - edge - maxOffsetX,
    minZ: -state.depth / 2 + edge - minOffsetZ,
    maxZ: state.depth / 2 - edge - maxOffsetZ,
  };
  renderer.domElement.classList.add("is-dragging");
  renderer.domElement.setPointerCapture?.(event.pointerId);
}

function onScenePointerMove(event) {
  if (!activeDrag) {
    renderer.domElement.style.cursor = furnitureAtEvent(event) ? "grab" : "";
    return;
  }
  if (event.pointerId !== activeDrag.pointerId) return;
  const point = floorPointAtEvent(event);
  if (!point) return;
  const x = point.x + activeDrag.offsetX;
  const z = point.z + activeDrag.offsetZ;
  activeDrag.group.position.x = activeDrag.minX <= activeDrag.maxX ? Math.min(activeDrag.maxX, Math.max(activeDrag.minX, x)) : activeDrag.group.position.x;
  activeDrag.group.position.z = activeDrag.minZ <= activeDrag.maxZ ? Math.min(activeDrag.maxZ, Math.max(activeDrag.minZ, z)) : activeDrag.group.position.z;
}

function finishFurnitureDrag(event) {
  if (!activeDrag || (event.pointerId !== undefined && event.pointerId !== activeDrag.pointerId)) return;
  const { group, pointerId } = activeDrag;
  state.positions[group.userData.furnitureId] = { x: group.position.x, z: group.position.z };
  activeDrag = null;
  controls.enabled = true;
  renderer.domElement.classList.remove("is-dragging");
  renderer.domElement.style.cursor = "";
  if (renderer.domElement.hasPointerCapture?.(pointerId)) renderer.domElement.releasePointerCapture(pointerId);
  scheduleSave();
}

renderer.domElement.addEventListener("pointerdown", onScenePointerDown, { capture: true });
renderer.domElement.addEventListener("pointermove", onScenePointerMove);
renderer.domElement.addEventListener("pointerup", finishFurnitureDrag);
renderer.domElement.addEventListener("pointercancel", finishFurnitureDrag);

function handleDimensionInput(event) {
  const key = event.currentTarget.id;
  const value = Number(event.currentTarget.value);
  const limits = { width: [2, 10], depth: [2, 10], height: [2, 5] }[key];
  if (!Number.isFinite(value) || value < limits[0] || value > limits[1]) return;
  state[key] = Math.round(value * 10) / 10;
  renderRoom();
}

for (const id of ["width", "depth", "height"]) {
  const input = document.getElementById(id);
  input.addEventListener("input", handleDimensionInput);
  input.addEventListener("change", () => {
    const [min, max] = id === "height" ? [2, 5] : [2, 10];
    state[id] = clampNumber(input.value, min, max, defaults[id]);
    input.value = state[id];
    renderRoom();
  });
}

for (const [inputId, stateKey, labelId] of [
  ["wall-color", "wallColor", "wall-hex"],
  ["ceiling-color", "ceilingColor", "ceiling-hex"],
  ["floor-color", "floorColor", "floor-hex"],
  ["furniture-color", "furnitureColor", "furniture-hex"],
]) {
  document.getElementById(inputId).addEventListener("input", (event) => {
    state[stateKey] = event.currentTarget.value;
    document.getElementById(labelId).textContent = state[stateKey].toUpperCase();
    renderRoom();
  });
}

document.querySelector("#show-ceiling").addEventListener("change", (event) => {
  state.showCeiling = event.currentTarget.checked;
  renderRoom();
});

document.querySelectorAll(".preset-card").forEach((button) => button.addEventListener("click", () => {
  state.preset = button.dataset.preset;
  state.furniture = [...presetFurniture[state.preset]];
  if (state.preset === "bedroom") state.furnitureColor = "#918a9c";
  if (state.preset === "living") state.furnitureColor = "#a47e6b";
  if (state.preset === "kitchen") state.furnitureColor = "#82918a";
  syncControls();
  renderRoom();
}));

document.querySelectorAll(".furniture-card").forEach((button) => button.addEventListener("click", () => {
  const item = button.dataset.item;
  state.furniture = state.furniture.includes(item) ? state.furniture.filter((value) => value !== item) : [...state.furniture, item];
  syncControls();
  renderRoom();
}));

document.querySelector("#save-project").addEventListener("click", () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    showToast("Проект сохранён в этом браузере");
  } catch {
    showToast("Браузер не разрешил сохранить проект");
  }
});

document.querySelector("#reset-project").addEventListener("click", () => {
  state = { ...defaults, furniture: [...defaults.furniture], positions: {} };
  syncControls();
  renderRoom();
  setCameraHome();
  showToast("Начали новый проект");
});

document.querySelector("#reset-camera").addEventListener("click", () => {
  setCameraHome();
  showToast("Исходный ракурс восстановлен");
});

document.querySelector("#download-image").addEventListener("click", () => {
  renderer.render(scene, camera);
  const link = document.createElement("a");
  link.download = "komnata-3d.png";
  link.href = renderer.domElement.toDataURL("image/png");
  link.click();
  showToast("Изображение 3D сохранено");
});

syncControls();
renderRoom();
setCameraHome();
resizeRenderer();
animate();
new ResizeObserver(resizeRenderer).observe(sceneHost);
window.addEventListener("resize", resizeRenderer);

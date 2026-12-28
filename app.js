import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const STORAGE_KEY = "komnata-interior-project-v1";
const defaults = {
  width: 4.2,
  depth: 5.2,
  height: 2.8,
  wallColor: "#e9e2d7",
  wallColors: {},
  ceilingColor: "#f7f5f0",
  floorColor: "#b9906e",
  furnitureColor: "#a47e6b",
  showCeiling: true,
  ceilingMode: "transparent",
  furniture: ["sofa", "table", "plant", "lamp", "armchair", "rug", "tv"],
  positions: {},
  rotations: {},
  itemColors: {},
  itemTextures: {},
  walls: ["back", "left"],
  windows: [],
  surfaceTextures: { walls: "", floor: "", ceiling: "" },
  preset: "living",
};

const presetFurniture = {
  living: ["sofa", "table", "plant", "lamp", "armchair", "rug", "tv"],
  bedroom: ["bed", "nightstand", "wardrobe", "dresser", "lamp", "rug", "plant"],
  kitchen: ["kitchen", "table", "chair", "lamp", "plant"],
};

const furnitureItems = ["sofa", "bed", "table", "kitchen", "plant", "lamp", "armchair", "chair", "desk", "bookshelf", "wardrobe", "dresser", "nightstand", "rug", "tv", "sageSofa", "crystalPendant"];
const furnitureNames = { sofa: "Диван", bed: "Кровать", table: "Столик", kitchen: "Кухня", plant: "Растение", lamp: "Светильник", armchair: "Кресло", chair: "Стул", desk: "Рабочий стол", bookshelf: "Стеллаж", wardrobe: "Шкаф", dresser: "Комод", nightstand: "Тумба", rug: "Ковёр", tv: "ТВ-тумба" };
Object.assign(furnitureNames, { sageSofa: "Диван Салфей", crystalPendant: "Подвес Кристалл" });
const wallNames = { back: "Дальняя стена", front: "Ближняя стена", left: "Левая стена", right: "Правая стена" };
const validWalls = Object.keys(wallNames);
const roomSettingKeys = ["width", "depth", "height", "wallColor", "wallColors", "ceilingColor", "floorColor", "furnitureColor", "showCeiling", "ceilingMode", "furniture", "positions", "rotations", "itemColors", "itemTextures", "walls", "windows", "surfaceTextures", "preset"];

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
controls.enableDamping = false;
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
let renderQueued = false;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let activeDrag = null;
let activePlanDrag = null;
let activeWindowId = state.windows[0]?.id || null;

function readSavedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved ? normalizeState(saved) : normalizeState({ ...defaults });
  } catch {
    return normalizeState({ ...defaults });
  }
}

function normalizeState(candidate) {
  const next = normalizeRoomSettings(candidate);
  const rawRooms = Array.isArray(candidate.apartmentRooms) ? candidate.apartmentRooms : null;
  next.apartmentRooms = rawRooms?.length ? rawRooms.slice(0, 20).map((room, index) => {
    const id = typeof room.id === "string" && /^[\w-]{1,48}$/.test(room.id) ? room.id : `room-${index + 1}`;
    const settings = normalizeRoomSettings(room.settings || room);
    return { id, name: String(room.name || `Комната ${index + 1}`).slice(0, 32), x: clampNumber(room.x, -100, 100, index * 0.4), z: clampNumber(room.z, -100, 100, 0), settings };
  }) : [{ id: "room-1", name: "Комната 1", x: 0, z: 0, settings: Object.fromEntries(roomSettingKeys.map((key) => [key, next[key]])) }];
  next.activeRoomId = next.apartmentRooms.some((room) => room.id === candidate.activeRoomId) ? candidate.activeRoomId : next.apartmentRooms[0].id;
  next.mode = candidate.mode === "apartment" ? "apartment" : "room";
  next.activeFurniture = furnitureItems.includes(candidate.activeFurniture) ? candidate.activeFurniture : next.furniture[0] || furnitureItems[0];
  return next;
}

function normalizeRoomSettings(candidate = {}) {
  const next = { ...defaults, ...candidate };
  next.width = clampNumber(next.width, 2, 10, defaults.width);
  next.depth = clampNumber(next.depth, 2, 10, defaults.depth);
  next.height = clampNumber(next.height, 2, 5, defaults.height);
  next.furniture = Array.isArray(next.furniture) ? [...new Set(next.furniture.filter((item) => furnitureItems.includes(item)))] : [...defaults.furniture];
  const hasSavedPositions = typeof candidate.positions === "object" && candidate.positions !== null && !Array.isArray(candidate.positions);
  const isPreviousLivingDefault = !hasSavedPositions && candidate.preset === "living" && ["sofa", "table", "plant", "lamp"].every((item) => next.furniture.includes(item)) && next.furniture.length === 4;
  if (isPreviousLivingDefault) next.furniture.push("armchair", "rug", "tv");
  next.positions = typeof next.positions === "object" && next.positions !== null && !Array.isArray(next.positions) ? next.positions : {};
  next.rotations = typeof next.rotations === "object" && next.rotations !== null && !Array.isArray(next.rotations) ? next.rotations : {};
  next.itemColors = typeof next.itemColors === "object" && next.itemColors !== null && !Array.isArray(next.itemColors) ? next.itemColors : {};
  next.itemTextures = typeof next.itemTextures === "object" && next.itemTextures !== null && !Array.isArray(next.itemTextures) ? next.itemTextures : {};
  for (const item of furnitureItems) {
    const position = next.positions[item];
    next.positions[item] = {
      x: clampNumber(position?.x, -next.width / 2, next.width / 2, 0),
      z: clampNumber(position?.z, -next.depth / 2, next.depth / 2, 0),
    };
    next.rotations[item] = clampNumber(next.rotations[item], 0, 359, 0) % 360;
    if (!/^#[0-9a-f]{6}$/i.test(next.itemColors[item] || "")) delete next.itemColors[item];
    if (typeof next.itemTextures[item] !== "string" || !next.itemTextures[item].startsWith("data:image/") || next.itemTextures[item].length > 5_000_000) delete next.itemTextures[item];
  }
  next.walls = Array.isArray(next.walls) ? [...new Set(next.walls.filter((side) => validWalls.includes(side)))] : [...defaults.walls];
  next.wallColors = typeof next.wallColors === "object" && next.wallColors !== null && !Array.isArray(next.wallColors) ? Object.fromEntries(validWalls.filter((side) => /^#[0-9a-f]{6}$/i.test(next.wallColors[side] || "")).map((side) => [side, next.wallColors[side]])) : {};
  next.windows = Array.isArray(next.windows) ? next.windows.slice(0, 12).map((window, index) => {
    const side = validWalls.includes(window.wall) ? window.wall : "back";
    const length = side === "back" || side === "front" ? next.width : next.depth;
    const fitted = fitWindowToWall({
      id: typeof window.id === "string" ? window.id : `window-${index + 1}`,
      wall: side,
      offset: clampNumber(window.offset, -5, 5, 0),
      width: clampNumber(window.width, 0.6, 3.5, 1.2),
      height: clampNumber(window.height, 0.5, 2.2, 1.05),
      bottom: clampNumber(window.bottom, 0.25, 2.5, 0.9),
    }, length, next.height);
    return { ...fitted, curtain: normalizeCurtain(window.curtain, fitted, length, next.height) };
  }) : [];
  next.windows = next.windows.filter((window) => next.walls.includes(window.wall));
  next.surfaceTextures = typeof next.surfaceTextures === "object" && next.surfaceTextures !== null ? {
    walls: typeof next.surfaceTextures.walls === "string" && next.surfaceTextures.walls.startsWith("data:image/") ? next.surfaceTextures.walls : "",
    floor: typeof next.surfaceTextures.floor === "string" && next.surfaceTextures.floor.startsWith("data:image/") ? next.surfaceTextures.floor : "",
    ceiling: typeof next.surfaceTextures.ceiling === "string" && next.surfaceTextures.ceiling.startsWith("data:image/") ? next.surfaceTextures.ceiling : "",
  } : { walls: "", floor: "", ceiling: "" };
  next.preset = ["living", "bedroom", "kitchen"].includes(next.preset) ? next.preset : "living";
  next.showCeiling = Boolean(next.showCeiling);
  next.ceilingMode = next.ceilingMode === "opaque" ? "opaque" : "transparent";
  for (const key of ["wallColor", "ceilingColor", "floorColor", "furnitureColor"]) {
    if (!/^#[0-9a-f]{6}$/i.test(next[key])) next[key] = defaults[key];
  }
  return next;
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function fitWindowToWall(window, length, roomHeight) {
  const width = clampNumber(window.width, 0.6, Math.max(0.6, length - 0.3), 1.2);
  const bottom = clampNumber(window.bottom, 0.25, Math.max(0.25, roomHeight - 0.7), 0.9);
  const height = clampNumber(window.height, 0.5, Math.max(0.5, roomHeight - bottom - 0.2), 1.05);
  const minOffset = -length / 2 + width / 2 + 0.08;
  const maxOffset = length / 2 - width / 2 - 0.08;
  const offset = clampNumber(window.offset, Math.min(minOffset, maxOffset), Math.max(minOffset, maxOffset), 0);
  return { ...window, width, height, bottom, offset };
}

function normalizeCurtain(curtain = {}, window, wallLength, roomHeight) {
  const maxWidth = Math.max(0.4, wallLength - 2 * Math.abs(window.offset) - 0.12);
  const top = window.bottom + window.height;
  const maxHeight = Math.max(0.3, top - 0.12);
  const type = ["classic", "roman", "roller"].includes(curtain?.type) ? curtain.type : "classic";
  const color = /^#[0-9a-f]{6}$/i.test(curtain?.color || "") ? curtain.color : "#c8a9b5";
  return {
    enabled: Boolean(curtain?.enabled),
    type,
    color,
    width: clampNumber(curtain?.width, 0.4, maxWidth, Math.min(maxWidth, window.width + 0.4)),
    height: clampNumber(curtain?.height, 0.3, Math.min(roomHeight, maxHeight), Math.min(maxHeight, window.height + 0.25)),
  };
}

function colorShade(color, amount) {
  return new THREE.Color(color).multiplyScalar(amount).getStyle(THREE.SRGBColorSpace);
}

function material(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02, ...extra });
}

function surfaceMaterial(color, image, repeatX, repeatY, extra = {}) {
  if (!image) return material(color, extra);
  const map = new THREE.TextureLoader().load(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(Math.max(0.01, repeatX), Math.max(0.01, repeatY));
  return material(color, { ...extra, map, roughness: 0.92 });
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
      materials.forEach((item) => {
        item.map?.dispose();
        item.dispose();
      });
    }
  });
}

function addRoom() {
  const width = state.width;
  const depth = state.depth;
  const height = state.height;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, depth), surfaceMaterial(state.floorColor, state.surfaceTextures.floor, width / 2.4, depth / 2.4));
  floor.position.y = -0.06;
  floor.receiveShadow = true;
  floor.castShadow = false;
  roomRoot.add(floor);

  for (const side of state.walls) addWall(side);

  const seamColor = colorShade(state.floorColor, 0.86);
  for (let z = -depth / 2 + 0.62; z < depth / 2; z += 0.62) {
    const seam = addBox(roomRoot, [0, 0.003, z], [width - 0.03, 0.006, 0.008], seamColor, { castShadow: false, receiveShadow: false });
    seam.material.roughness = 1;
  }

  if (state.showCeiling) {
    const ceilingTransparent = state.ceilingMode !== "opaque";
    const ceilingMaterial = surfaceMaterial(state.ceilingColor, state.surfaceTextures.ceiling, width / 2.4, depth / 2.4, { transparent: ceilingTransparent, opacity: ceilingTransparent ? 0.68 : 1, side: THREE.DoubleSide, depthWrite: !ceilingTransparent, roughness: 1 });
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, depth), ceilingMaterial);
    ceiling.position.y = height + 0.015;
    ceiling.renderOrder = 2;
    ceiling.receiveShadow = true;
    roomRoot.add(ceiling);
  }
}

function addWall(side) {
  const horizontal = side === "back" || side === "front";
  const length = horizontal ? state.width : state.depth;
  const position = side === "back" ? [0, 0, -state.depth / 2 + 0.035] : side === "front" ? [0, 0, state.depth / 2 - 0.035] : side === "left" ? [-state.width / 2 + 0.035, 0, 0] : [state.width / 2 - 0.035, 0, 0];
  const rotation = side === "front" ? Math.PI : side === "left" ? Math.PI / 2 : side === "right" ? -Math.PI / 2 : 0;
  const wallColor = state.wallColors[side] || state.wallColor;
  const wall = new THREE.Group();
  wall.position.set(...position);
  wall.rotation.y = rotation;
  const shape = new THREE.Shape();
  shape.moveTo(-length / 2, 0);
  shape.lineTo(length / 2, 0);
  shape.lineTo(length / 2, state.height);
  shape.lineTo(-length / 2, state.height);
  shape.closePath();
  const windows = state.windows.filter((window) => window.wall === side).map((window) => fitWindowToWall(window, length, state.height));
  for (const window of windows) {
    const openingWidth = window.width;
    const center = window.offset;
    const bottom = window.bottom;
    const openingHeight = window.height;
    const hole = new THREE.Path();
    hole.moveTo(center - openingWidth / 2, bottom);
    hole.lineTo(center - openingWidth / 2, bottom + openingHeight);
    hole.lineTo(center + openingWidth / 2, bottom + openingHeight);
    hole.lineTo(center + openingWidth / 2, bottom);
    hole.closePath();
    shape.holes.push(hole);
  }
  const wallMesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), surfaceMaterial(wallColor, state.surfaceTextures.walls, 1 / 2.7, 1 / 2.5, { side: THREE.DoubleSide, roughness: 0.95 }));
  wallMesh.receiveShadow = true;
  wall.add(wallMesh);
  addBox(wall, [0, 0.065, 0.018], [length, 0.12, 0.045], colorShade(wallColor, 0.83), { castShadow: false });
  for (const window of windows) {
    const openingWidth = window.width;
    const center = window.offset;
    const bottom = window.bottom;
    const openingHeight = window.height;
    const frame = "#f2eee7";
    const glass = new THREE.Mesh(new THREE.BoxGeometry(openingWidth - 0.07, openingHeight - 0.07, 0.025), new THREE.MeshStandardMaterial({ color: "#acd5df", emissive: "#4e8993", emissiveIntensity: 0.18, transparent: true, opacity: 0.68, roughness: 0.25, metalness: 0.08 }));
    glass.position.set(center, bottom + openingHeight / 2, 0.035);
    wall.add(glass);
    addBox(wall, [center, bottom - 0.025, 0.045], [openingWidth + 0.06, 0.07, 0.09], frame, { castShadow: false });
    addBox(wall, [center, bottom + openingHeight + 0.025, 0.045], [openingWidth + 0.06, 0.07, 0.09], frame, { castShadow: false });
    for (const dx of [-openingWidth / 2, openingWidth / 2]) addBox(wall, [center + dx, bottom + openingHeight / 2, 0.045], [0.07, openingHeight, 0.09], frame, { castShadow: false });
    addBox(wall, [center, bottom + openingHeight / 2, 0.052], [openingWidth - 0.05, 0.045, 0.1], frame, { castShadow: false });
    addCurtains(wall, window, length);
  }
  roomRoot.add(wall);
}

function addCurtainPanel(parent, xStart, xEnd, yTop, yBottom, z, color, folds = 0) {
  const columns = 32;
  const rows = 8;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let row = 0; row <= rows; row += 1) {
    const vertical = row / rows;
    for (let column = 0; column <= columns; column += 1) {
      const horizontal = column / columns;
      const fold = folds ? Math.cos(horizontal * Math.PI * 2 * folds) * 0.025 : 0;
      positions.push(xStart + (xEnd - xStart) * horizontal, yTop + (yBottom - yTop) * vertical, z + 0.04 + fold);
      uvs.push(horizontal, 1 - vertical);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const panel = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.96, side: THREE.DoubleSide }));
  panel.castShadow = true;
  panel.receiveShadow = true;
  parent.add(panel);
}

function addCurtains(parent, window, wallLength) {
  if (!window.curtain?.enabled) return;
  const curtain = normalizeCurtain(window.curtain, window, wallLength, state.height);
  const center = window.offset;
  const left = center - curtain.width / 2;
  const right = center + curtain.width / 2;
  const yTop = window.bottom + window.height + 0.06;
  const yBottom = Math.max(0.12, yTop - curtain.height);
  const rodY = yTop + 0.055;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, curtain.width + 0.12, 16), material("#8e7d72", { roughness: 0.48, metalness: 0.22 }));
  rod.rotation.z = Math.PI / 2;
  rod.position.set(center, rodY, 0.13);
  rod.castShadow = true;
  parent.add(rod);

  if (curtain.type === "classic") {
    const gap = Math.min(window.width * 0.62, curtain.width * 0.5);
    addCurtainPanel(parent, left, center - gap / 2, yTop, yBottom, 0.13, curtain.color, 4);
    addCurtainPanel(parent, center + gap / 2, right, yTop, yBottom, 0.13, curtain.color, 4);
    return;
  }

  addCurtainPanel(parent, left, right, yTop, yBottom, 0.13, curtain.color);
  if (curtain.type === "roman") {
    const stripeCount = Math.max(2, Math.floor(curtain.height / 0.28));
    for (let stripe = 1; stripe < stripeCount; stripe += 1) {
      const y = yTop + (yBottom - yTop) * stripe / stripeCount;
      addBox(parent, [center, y, 0.18], [curtain.width, 0.018, 0.025], colorShade(curtain.color, 0.83), { castShadow: false, receiveShadow: false });
    }
  } else {
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, curtain.width + 0.08, 16), material("#d4c9bd", { roughness: 0.65 }));
    roller.rotation.z = Math.PI / 2;
    roller.position.set(center, rodY - 0.025, 0.17);
    parent.add(roller);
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
  group.userData.rotationDegrees = state.rotations[item] || 0;
  group.position.set(clampNumber(saved.x, -xLimit, xLimit, 0), 0, clampNumber(saved.z, -zLimit, zLimit, 0));
  state.positions[item] = { x: group.position.x, z: group.position.z };
  roomRoot.add(group);
  return group;
}

function furnitureIsSolid(group) {
  return group?.userData.furnitureId && !["rug", "lamp", "crystalPendant"].includes(group.userData.furnitureId);
}

function furnitureBounds(group) {
  group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(group);
}

function boundsOverlap(first, second, gap = 0.06) {
  return first.max.x + gap > second.min.x && first.min.x - gap < second.max.x
    && first.max.z + gap > second.min.z && first.min.z - gap < second.max.z;
}

function furniturePositionIsValid(group) {
  const bounds = furnitureBounds(group);
  const edge = 0.07;
  if (bounds.min.x < -state.width / 2 + edge || bounds.max.x > state.width / 2 - edge
    || bounds.min.z < -state.depth / 2 + edge || bounds.max.z > state.depth / 2 - edge) return false;
  if (!furnitureIsSolid(group)) return true;
  return !roomRoot.children.some((other) => {
    if (other === group || !furnitureIsSolid(other)) return false;
    return boundsOverlap(bounds, furnitureBounds(other));
  });
}

function findFreeFurniturePosition(group) {
  const original = { x: group.position.x, z: group.position.z };
  if (furniturePositionIsValid(group)) return true;

  const candidates = [];
  const step = 0.28;
  for (let x = -state.width / 2 + 0.25; x <= state.width / 2 - 0.25; x += step) {
    for (let z = -state.depth / 2 + 0.25; z <= state.depth / 2 - 0.25; z += step) {
      candidates.push({ x, z, distance: (x - original.x) ** 2 + (z - original.z) ** 2 });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  for (const candidate of candidates) {
    group.position.set(candidate.x, 0, candidate.z);
    if (furniturePositionIsValid(group)) {
      state.positions[group.userData.furnitureId] = { x: group.position.x, z: group.position.z };
      return true;
    }
  }
  group.position.set(original.x, 0, original.z);
  group.updateMatrixWorld(true);
  return false;
}

function constrainFurnitureGroup(group) {
  group.updateMatrixWorld(true);
  const bounds = furnitureBounds(group);
  const minOffsetX = bounds.min.x - group.position.x;
  const maxOffsetX = bounds.max.x - group.position.x;
  const minOffsetZ = bounds.min.z - group.position.z;
  const maxOffsetZ = bounds.max.z - group.position.z;
  const edge = 0.07;
  const minX = -state.width / 2 + edge - minOffsetX;
  const maxX = state.width / 2 - edge - maxOffsetX;
  const minZ = -state.depth / 2 + edge - minOffsetZ;
  const maxZ = state.depth / 2 - edge - maxOffsetZ;
  group.position.x = minX <= maxX ? Math.min(maxX, Math.max(minX, group.position.x)) : -(minOffsetX + maxOffsetX) / 2;
  group.position.z = minZ <= maxZ ? Math.min(maxZ, Math.max(minZ, group.position.z)) : -(minOffsetZ + maxOffsetZ) / 2;
  const placed = findFreeFurniturePosition(group);
  state.positions[group.userData.furnitureId] = { x: group.position.x, z: group.position.z };
  group.updateMatrixWorld(true);
  return placed;
}

function addSofa() {
  const parent = createFurnitureGroup("sofa");
  const s = furnitureScale();
  const x = 0;
  const z = -state.depth / 2 + 0.72 * s;
  const fabric = state.furnitureColor;
  const darkFabric = colorShade(fabric, 0.82);
  const wood = "#765e4f";
  markPhotoSurface(addBox(parent, [x, 0.31 * s, z], [2.05 * s, 0.3 * s, 0.78 * s], fabric));
  markPhotoSurface(addBox(parent, [x, 0.68 * s, z - 0.3 * s], [2.05 * s, 0.65 * s, 0.18 * s], darkFabric));
  markPhotoSurface(addBox(parent, [x - 0.94 * s, 0.48 * s, z], [0.18 * s, 0.48 * s, 0.8 * s], fabric));
  markPhotoSurface(addBox(parent, [x + 0.94 * s, 0.48 * s, z], [0.18 * s, 0.48 * s, 0.8 * s], fabric));
  for (let i = 0; i < 3; i += 1) {
    markPhotoSurface(addBox(parent, [x + (i - 1) * 0.61 * s, 0.48 * s, z + 0.08 * s], [0.59 * s, 0.12 * s, 0.54 * s], colorShade(fabric, i === 1 ? 1.08 : 0.94)));
  }
  for (const dx of [-0.78, 0.78]) for (const dz of [-0.27, 0.27]) {
    addBox(parent, [x + dx * s, 0.1 * s, z + dz * s], [0.07 * s, 0.2 * s, 0.07 * s], wood);
  }
}

function addSoftBox(parent, position, size, radius, color) {
  const mesh = new THREE.Mesh(
    new RoundedBoxGeometry(...size, 5, Math.min(radius, ...size.map((value) => value / 2))),
    material(color, { roughness: 0.94 })
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSeatPiping(parent, width, depth, radius, y, color) {
  const points = [];
  const corners = [
    [width / 2 - radius, depth / 2 - radius, 0],
    [-width / 2 + radius, depth / 2 - radius, Math.PI / 2],
    [-width / 2 + radius, -depth / 2 + radius, Math.PI],
    [width / 2 - radius, -depth / 2 + radius, Math.PI * 1.5],
  ];
  for (const [x, z, start] of corners) {
    for (let step = 0; step <= 6; step += 1) {
      const angle = start + step / 6 * Math.PI / 2;
      points.push(new THREE.Vector3(x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius));
    }
  }
  const curve = new THREE.CatmullRomCurve3(points, true);
  const seam = new THREE.Mesh(new THREE.TubeGeometry(curve, 100, 0.0025, 6, true), material(color));
  parent.add(seam);
}

function addSageSofa() {
  const parent = createFurnitureGroup("sageSofa");
  const model = new THREE.Group();
  model.scale.setScalar(furnitureScale());
  parent.add(model);
  const fabric = "#9bb6a0";
  const edge = "#839d89";
  addSoftBox(model, [0, 0.19, 0], [2.12, 0.30, 0.88], 0.06, edge);
  addSoftBox(model, [0, 0.59, -0.36], [1.94, 0.70, 0.18], 0.07, edge);
  for (const side of [-1, 1]) {
    markPhotoSurface(addSoftBox(model, [side * 0.985, 0.38, 0.015], [0.19, 0.64, 0.91], 0.09, fabric));
    const back = new THREE.Group();
    back.position.set(side * 0.465, 0.70, -0.29);
    back.rotation.x = -0.10;
    model.add(back);
    markPhotoSurface(addSoftBox(back, [0, -0.105, 0], [0.92, 0.31, 0.20], 0.075, fabric));
    markPhotoSurface(addSoftBox(back, [0, 0.155, 0], [0.92, 0.25, 0.20], 0.075, fabric));
    const seat = new THREE.Group();
    seat.position.set(side * 0.445, 0, 0.13);
    model.add(seat);
    markPhotoSurface(addSoftBox(seat, [0, 0.395, 0], [0.89, 0.19, 0.69], 0.075, fabric));
    addSeatPiping(seat, 0.875, 0.675, 0.07, 0.39, edge);
    const pillow = markPhotoSurface(addSoftBox(model, [side * 0.77, 0.64, 0.08],
      [0.37, 0.37, 0.13], 0.06, side < 0 ? "#8f8070" : "#dedad4"));
    pillow.rotation.set(-0.22, side * -0.28, side * -0.43);
  }
}

function addCrystalPendant() {
  const parent = createFurnitureGroup("crystalPendant");
  const ceiling = state.height - 0.035;
  addCylinder(parent, [0, ceiling - 0.025, 0], 0.18, 0.18, 0.05, "#222326", 40);
  addCylinder(parent, [0, ceiling - 0.053, 0], 0.16, 0.16, 0.012, "#141518", 40);
  for (const side of [-1, 1]) {
    const x = side * 0.12;
    const cableLength = Math.min(state.height * 0.38, side < 0 ? 0.88 : 0.62);
    const capTop = ceiling - 0.06 - cableLength;
    addCylinder(parent, [x, capTop + cableLength / 2, 0], 0.003, 0.003, cableLength, "#696a69", 10);
    addCylinder(parent, [x, capTop - 0.105, 0], 0.043, 0.043, 0.21, "#202124", 28,
      { material: { metalness: 0.65, roughness: 0.28 } });
    const crystalTop = capTop - 0.21;
    const length = Math.min(0.52, state.height * 0.25);
    const crystalY = crystalTop - length / 2;
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, length, 32),
      material("#e4f3fa", { transparent: true, opacity: 0.31, roughness: 0.12, metalness: 0.12, depthWrite: false }));
    shell.position.set(x, crystalY, 0);
    parent.add(shell);
    addCylinder(parent, [x, crystalY, 0], 0.009, 0.009, length * 0.96, "#fff1d2", 16,
      { castShadow: false, material: { emissive: "#ffda99", emissiveIntensity: 1.4 } });
    addCylinder(parent, [x, crystalTop - length, 0], 0.042, 0.042, 0.009, "#e1e9e9", 28,
      { castShadow: false, material: { metalness: 0.25, roughness: 0.2 } });
    const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
      material("#f6f7ee", { emissive: "#ffe2ac", emissiveIntensity: 0.55, roughness: 0.25 }), 65);
    const transform = new THREE.Object3D();
    for (let i = 0; i < 65; i += 1) {
      const angle = i * 2.39996;
      const radius = 0.016 + ((i * 17) % 19) / 1000;
      transform.position.set(x + Math.cos(angle) * radius, crystalTop - 0.012 - i / 65 * (length - 0.024), Math.sin(angle) * radius);
      transform.scale.setScalar(0.0015 + ((i * 7) % 9) * 0.00055);
      transform.updateMatrix();
      bubbles.setMatrixAt(i, transform.matrix);
    }
    parent.add(bubbles);
    const light = new THREE.PointLight(0xffdfaa, 6, 3, 2);
    light.position.set(x, crystalY, 0);
    parent.add(light);
  }
}

function addBed() {
  const parent = createFurnitureGroup("bed");
  const s = furnitureScale();
  const x = 0;
  const z = -state.depth / 2 + 1.63 * s;
  const fabric = state.furnitureColor;
  markPhotoSurface(addBox(parent, [x, 0.27 * s, z], [1.85 * s, 0.38 * s, 2.1 * s], colorShade(fabric, 0.72)));
  markPhotoSurface(addBox(parent, [x, 0.5 * s, z + 0.04 * s], [1.8 * s, 0.2 * s, 2.02 * s], "#f4eee6"));
  markPhotoSurface(addBox(parent, [x, 0.75 * s, z - 1.02 * s], [1.9 * s, 0.8 * s, 0.13 * s], fabric));
  for (const dx of [-0.47, 0.47]) markPhotoSurface(addBox(parent, [x + dx * s, 0.64 * s, z - 0.68 * s], [0.68 * s, 0.14 * s, 0.38 * s], "#fffaf3"));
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
  markPhotoSurface(addBox(parent, [x, 0.32 * s, z], [0.95 * s, 0.3 * s, 0.88 * s], color));
  markPhotoSurface(addBox(parent, [x, 0.68 * s, z - 0.32 * s], [0.95 * s, 0.65 * s, 0.18 * s], colorShade(color, 0.82)));
  markPhotoSurface(addBox(parent, [x - 0.43 * s, 0.5 * s, z], [0.16 * s, 0.5 * s, 0.82 * s], color));
  markPhotoSurface(addBox(parent, [x + 0.43 * s, 0.5 * s, z], [0.16 * s, 0.5 * s, 0.82 * s], color));
  for (const dx of [-0.34, 0.34]) for (const dz of [-0.3, 0.3]) addBox(parent, [x + dx * s, 0.1 * s, z + dz * s], [0.055 * s, 0.2 * s, 0.055 * s], "#785d48");
}

function addChair() {
  const parent = createFurnitureGroup("chair");
  const s = furnitureScale();
  const x = 0;
  const z = state.depth / 2 - 1.05 * s;
  markPhotoSurface(addBox(parent, [x, 0.47 * s, z], [0.58 * s, 0.14 * s, 0.58 * s], "#c6a980"));
  markPhotoSurface(addBox(parent, [x, 0.85 * s, z - 0.24 * s], [0.58 * s, 0.7 * s, 0.12 * s], "#97775b"));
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

function paintFurniture(group, color) {
  const paint = new THREE.Color(color);
  group.traverse((object) => {
    if (!object.isMesh || !object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const item of materials) {
      if (!item.color || item.map || item.emissive && item.emissiveIntensity > 0.5) continue;
      item.userData.furnitureBaseColor ||= item.color.clone();
      item.color.copy(item.userData.furnitureBaseColor).lerp(paint, 0.72);
    }
  });
}

function markPhotoSurface(mesh) {
  mesh.userData.photoSurface = true;
  return mesh;
}

function applyFurniturePhoto(group, image) {
  if (!group || !image) return;
  const surfaces = [];
  group.traverse((object) => {
    if (object.isMesh && object.userData.photoSurface) surfaces.push(object);
  });
  const targets = surfaces.length ? surfaces : [];
  if (!targets.length) group.traverse((object) => { if (object.isMesh) targets.push(object); });

  const ownerRoot = roomRoot;
  const generation = (group.userData.photoGeneration || 0) + 1;
  group.userData.photoGeneration = generation;
  new THREE.TextureLoader().load(image, (texture) => {
    if (roomRoot !== ownerRoot || group.parent !== ownerRoot || group.userData.photoGeneration !== generation) {
      texture.dispose();
      return;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    for (const mesh of targets) {
      const current = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const replacement = current.map((source) => {
        const nextMaterial = source.clone();
        nextMaterial.color?.set("#ffffff");
        nextMaterial.map = texture.clone();
        nextMaterial.map.colorSpace = THREE.SRGBColorSpace;
        nextMaterial.needsUpdate = true;
        return nextMaterial;
      });
      current.forEach((source) => {
        source.map?.dispose();
        source.dispose();
      });
      mesh.material = Array.isArray(mesh.material) ? replacement : replacement[0];
    }
    texture.dispose();
    requestSceneRender();
  }, undefined, () => showToast("Не удалось загрузить фото предмета"));
}

function installFurniturePivot(group) {
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  const center = bounds.getCenter(new THREE.Vector3()).sub(group.position);
  const pivot = new THREE.Group();
  pivot.userData.furniturePivot = true;
  pivot.position.set(center.x, 0, center.z);
  const children = [...group.children];
  for (const child of children) {
    group.remove(child);
    child.position.x -= center.x;
    child.position.z -= center.z;
    pivot.add(child);
  }
  pivot.rotation.y = THREE.MathUtils.degToRad(group.userData.rotationDegrees || 0);
  group.add(pivot);
}

function renderRoom() {
  syncActiveRoom();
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
    sageSofa: addSageSofa,
    bed: addBed,
    table: addTable,
    kitchen: addKitchen,
    plant: addPlant,
    lamp: addLamp,
    crystalPendant: addCrystalPendant,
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
  const skippedItems = [];
  for (const item of state.furniture) {
    const childIndex = roomRoot.children.length;
    builders[item]?.();
    const group = roomRoot.children[childIndex];
    if (group?.userData.furnitureId) {
      installFurniturePivot(group);
      if (state.itemColors[item]) paintFurniture(group, state.itemColors[item]);
      if (state.itemTextures[item]) applyFurniturePhoto(group, state.itemTextures[item]);
      if (!constrainFurnitureGroup(group)) {
        roomRoot.remove(group);
        cleanGroup(group);
        skippedItems.push(item);
      }
    }
  }
  if (skippedItems.length) {
    state.furniture = state.furniture.filter((item) => !skippedItems.includes(item));
    if (!state.furniture.includes(state.activeFurniture)) state.activeFurniture = state.furniture[0] || furnitureItems[0];
    syncControls();
    showToast(`Не хватило места: ${skippedItems.map((item) => furnitureNames[item]).join(", ")}`);
  }
  updateSummary();
  updateFurnitureCount();
  updateRoomsUI();
  renderApartmentPlan();
  updateSurfaceTextureStatus();
  syncWallControls();
  updateViewMode();
  scheduleSave();
  requestSceneRender();
}

function formatMeters(value) {
  return Number(value).toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function roomSettingsFrom(source = state) {
  return Object.fromEntries(roomSettingKeys.map((key) => [key, source[key]]));
}

function activeRoomRecord() {
  return state.apartmentRooms.find((room) => room.id === state.activeRoomId) || state.apartmentRooms[0];
}

function syncActiveRoom() {
  const room = activeRoomRecord();
  if (room) room.settings = roomSettingsFrom();
}

function switchRoom(roomId, returnToRoomView = true) {
  syncActiveRoom();
  const room = state.apartmentRooms.find((item) => item.id === roomId);
  if (!room) return;
  state = { ...normalizeRoomSettings(room.settings), apartmentRooms: state.apartmentRooms, activeRoomId: room.id, mode: returnToRoomView ? "room" : state.mode, activeFurniture: state.activeFurniture };
  if (!state.furniture.includes(state.activeFurniture)) state.activeFurniture = state.furniture[0] || furnitureItems[0];
  activeWindowId = state.windows[0]?.id || null;
  syncControls();
  renderRoom();
  setCameraHome();
}

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[character]);
}

function renderApartmentPlan() {
  const host = document.querySelector("#apartment-plan");
  if (!host || !state.apartmentRooms?.length) return;
  const scale = 66;
  const padding = 66;
  const minX = Math.min(...state.apartmentRooms.map((room) => room.x));
  const minZ = Math.min(...state.apartmentRooms.map((room) => room.z));
  const maxX = Math.max(...state.apartmentRooms.map((room) => room.x + room.settings.width));
  const maxZ = Math.max(...state.apartmentRooms.map((room) => room.z + room.settings.depth));
  const viewWidth = Math.max(420, (maxX - minX) * scale + padding * 2);
  const viewHeight = Math.max(320, (maxZ - minZ) * scale + padding * 2);
  const blocks = state.apartmentRooms.map((room) => {
    const settings = room.settings;
    const x = padding + (room.x - minX) * scale;
    const y = padding + (room.z - minZ) * scale;
    const width = settings.width * scale;
    const depth = settings.depth * scale;
    const roomWindows = settings.windows || [];
    const walls = settings.walls || [];
    const lines = walls.map((side) => {
      const start = side === "back" ? [x, y, x + width, y] : side === "front" ? [x, y + depth, x + width, y + depth] : side === "left" ? [x, y, x, y + depth] : [x + width, y, x + width, y + depth];
      const wallColor = settings.wallColors?.[side] || settings.wallColor || defaults.wallColor;
      const normal = `<line class="wall-line" style="stroke:${wallColor}" x1="${start[0]}" y1="${start[1]}" x2="${start[2]}" y2="${start[3]}" />`;
      const alongX = side === "back" || side === "front";
      const markers = roomWindows.filter((window) => window.wall === side).map((source) => {
        const window = fitWindowToWall(source, alongX ? settings.width : settings.depth, settings.height);
        const center = side === "back" ? x + (settings.width / 2 + window.offset) * scale : side === "front" ? x + (settings.width / 2 - window.offset) * scale : side === "left" ? y + (settings.depth / 2 - window.offset) * scale : y + (settings.depth / 2 + window.offset) * scale;
        const halfWindow = window.width * scale / 2;
        const selected = room.id === state.activeRoomId && window.id === activeWindowId ? " selected" : "";
        return alongX ? `<line class="window-line${selected}" x1="${center - halfWindow}" y1="${start[1]}" x2="${center + halfWindow}" y2="${start[1]}" />` : `<line class="window-line${selected}" x1="${start[0]}" y1="${center - halfWindow}" x2="${start[0]}" y2="${center + halfWindow}" />`;
      }).join("");
      return normal + markers;
    }).join("");
    const safeName = escapeXml(room.name);
    return `<g class="plan-room ${room.id === state.activeRoomId ? "active" : ""}" data-room-id="${escapeXml(room.id)}" tabindex="0" role="button" aria-label="Выбрать ${safeName}"><rect class="room-fill" x="${x}" y="${y}" width="${width}" height="${depth}" rx="4"/><g>${lines}</g><text class="room-label" x="${x + width / 2}" y="${y + depth / 2 - 4}">${safeName}</text><text class="room-size" x="${x + width / 2}" y="${y + depth / 2 + 14}">${formatMeters(settings.width)} × ${formatMeters(settings.depth)} м</text></g>`;
  }).join("");
  host.innerHTML = `<div class="plan-caption">План сверху · перетаскивайте прямоугольники</div><svg viewBox="0 0 ${viewWidth} ${viewHeight}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Комнаты квартиры">${blocks}</svg>`;
}

function updateRoomsUI() {
  const room = activeRoomRecord();
  if (!room) return;
  const nameInput = document.querySelector("#room-name");
  if (nameInput && document.activeElement !== nameInput) nameInput.value = room.name;
  const list = document.querySelector("#room-list");
  if (list) list.innerHTML = state.apartmentRooms.map((item, index) => `<button type="button" class="room-list-button ${item.id === state.activeRoomId ? "active" : ""}" data-room-id="${escapeXml(item.id)}"><i class="room-dot"></i><span>${escapeXml(item.name)}</span><small>${formatMeters(item.settings.width * item.settings.depth)} м²</small>${state.apartmentRooms.length > 1 ? `<b class="remove-room" data-remove-room="${escapeXml(item.id)}" aria-label="Удалить комнату">×</b>` : ""}</button>`).join("");
  const addButton = document.querySelector("#add-room");
  addButton.disabled = state.apartmentRooms.length >= 20;
  addButton.textContent = addButton.disabled ? "Добавлено максимум 20 комнат" : "＋ Добавить комнату";
}

function updateViewMode() {
  const apartmentMode = state.mode === "apartment";
  document.querySelector("#scene").hidden = apartmentMode;
  document.querySelector("#apartment-plan").hidden = !apartmentMode;
  document.querySelector("#scene-wrap").classList.toggle("apartment-mode", apartmentMode);
  document.querySelector("#view-room").classList.toggle("active", !apartmentMode);
  document.querySelector("#view-apartment").classList.toggle("active", apartmentMode);
  document.querySelector("#view-heading").textContent = apartmentMode ? "План квартиры" : "Предпросмотр";
  document.querySelector("#view-caption").textContent = apartmentMode ? "Расположение и размеры комнат" : "3D-модель: " + (activeRoomRecord()?.name || "комната");
  document.querySelector(".workspace-footer").classList.toggle("apartment-view", apartmentMode);
  document.querySelector("#add-room").hidden = !apartmentMode;
  document.querySelector("#apartment-tip").textContent = apartmentMode ? "Перетаскивайте комнаты на плане, чтобы менять их положение." : "Чтобы добавить комнату, переключите просмотр на «План квартиры».";
}

function syncWallControls() {
  const activeWindow = state.windows.find((window) => window.id === activeWindowId);
  if (activeWindow) document.querySelector("#wall-side").value = activeWindow.wall;
  const side = document.querySelector("#wall-side").value;
  const hasWall = state.walls.includes(side);
  const wallColor = state.wallColors[side] || state.wallColor;
  document.querySelector("#selected-wall-color").value = wallColor;
  document.querySelector("#selected-wall-hex").textContent = wallColor.toUpperCase();
  document.querySelector("#toggle-wall").textContent = hasWall ? "− Убрать стену" : "＋ Добавить стену";
  document.querySelector("#wall-status").textContent = `${state.walls.length} стен · выбрана: ${wallNames[side]}`;
  const windows = state.windows.filter((window) => window.wall === side);
  if (!windows.some((window) => window.id === activeWindowId)) activeWindowId = null;
  document.querySelector("#window-list").innerHTML = windows.map((window, index) => `<span class="window-chip ${window.id === activeWindowId ? "active" : ""}"><button type="button" data-window-select="${escapeXml(window.id)}">Окно ${index + 1} · ${formatMeters(window.width)} × ${formatMeters(window.height)} м</button><button type="button" data-window-remove="${escapeXml(window.id)}" aria-label="Удалить окно">×</button></span>`).join("");
  const editor = document.querySelector("#window-editor");
  editor.hidden = !activeWindowId;
  if (!activeWindowId) return;
  const window = state.windows.find((item) => item.id === activeWindowId);
  const length = window.wall === "back" || window.wall === "front" ? state.width : state.depth;
  const fitted = fitWindowToWall(window, length, state.height);
  document.querySelector("#window-editor-title").textContent = `Окно · ${wallNames[window.wall].toLowerCase()}`;
  document.querySelector("#window-width").value = fitted.width;
  document.querySelector("#window-width").max = Math.max(0.6, length - 0.3);
  document.querySelector("#window-height").value = fitted.height;
  document.querySelector("#window-height").max = Math.max(0.5, state.height - fitted.bottom - 0.2);
  document.querySelector("#window-offset").value = fitted.offset;
  document.querySelector("#window-offset").min = -length / 2 + fitted.width / 2 + 0.08;
  document.querySelector("#window-offset").max = length / 2 - fitted.width / 2 - 0.08;
  document.querySelector("#window-bottom").value = fitted.bottom;
  document.querySelector("#window-bottom").max = Math.max(0.25, state.height - fitted.height - 0.2);
  const curtain = normalizeCurtain(window.curtain, fitted, length, state.height);
  document.querySelector("#curtain-enabled").checked = curtain.enabled;
  document.querySelector("#curtain-options").hidden = !curtain.enabled;
  document.querySelector("#curtain-type").value = curtain.type;
  document.querySelector("#curtain-color").value = curtain.color;
  document.querySelector("#curtain-hex").textContent = curtain.color.toUpperCase();
  document.querySelector("#curtain-width").value = curtain.width;
  document.querySelector("#curtain-width").max = Math.max(0.4, length - 2 * Math.abs(fitted.offset) - 0.12);
  document.querySelector("#curtain-height").value = curtain.height;
  document.querySelector("#curtain-height").max = Math.max(0.3, Math.min(state.height, fitted.bottom + fitted.height - 0.12));
}

function updateSurfaceTextureStatus() {
  const surface = document.querySelector("#texture-surface").value;
  const image = state.surfaceTextures[surface];
  const names = { walls: "стенах", floor: "полу", ceiling: "потолке" };
  document.querySelector("#texture-status").textContent = image ? `Изображение нанесено на ${names[surface]}.` : `На ${names[surface]} пока нет изображения.`;
  document.querySelector("#clear-texture").disabled = !image;
}

function setProjectMode(mode) {
  if (mode === "apartment") document.querySelector(".apartment-section").open = true;
  state.mode = mode;
  updateViewMode();
  if (mode === "apartment") renderApartmentPlan();
  scheduleSave();
}

function updateSummary() {
  const area = state.width * state.depth;
  const room = activeRoomRecord();
  document.querySelector("#area-value").textContent = `${formatMeters(area)} м²`;
  document.querySelector("#summary-size").textContent = `${formatMeters(state.width)} × ${formatMeters(state.depth)} × ${formatMeters(state.height)} м`;
  document.querySelector("#summary-caption").textContent = `${room?.name || "Комната"} · ${formatMeters(area)} м²`;
  document.querySelector("#tag-width").textContent = `${formatMeters(state.width)} м`;
  document.querySelector("#tag-depth").textContent = `${formatMeters(state.depth)} м`;
}

function updateFurnitureCount() {
  const count = state.furniture.length;
  const ending = count % 10 === 1 && count % 100 !== 11 ? "предмет выбран" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? "предмета выбрано" : "предметов выбрано";
  document.querySelector("#selected-count").textContent = `${count} ${ending}`;
}

function syncFurniturePhotoControls() {
  const image = state.itemTextures?.[state.activeFurniture] || "";
  const preview = document.querySelector("#furniture-photo-preview");
  preview.hidden = !image;
  if (image) preview.src = image;
  else preview.removeAttribute("src");
  document.querySelector("#furniture-photo-placeholder").hidden = Boolean(image);
  document.querySelector("#furniture-photo-status").textContent = image ? "Фото добавлено" : "Фото не загружено";
  document.querySelector("#clear-furniture-photo").disabled = !image;
}

function syncControls() {
  document.querySelector("#width").value = state.width;
  document.querySelector("#depth").value = state.depth;
  document.querySelector("#height").value = state.height;
  document.querySelector("#wall-color").value = state.wallColor;
  document.querySelector("#ceiling-color").value = state.ceilingColor;
  document.querySelector("#floor-color").value = state.floorColor;
  document.querySelector("#furniture-color").value = state.furnitureColor;
  document.querySelector("#active-furniture").innerHTML = furnitureItems.map((item) => `<option value="${item}">${furnitureNames[item]}${state.furniture.includes(item) ? "" : " · не добавлен"}</option>`).join("");
  document.querySelector("#active-furniture").value = state.activeFurniture;
  const activeColor = state.itemColors[state.activeFurniture] || state.furnitureColor;
  document.querySelector("#selected-furniture-color").value = activeColor;
  document.querySelector("#selected-furniture-hex").textContent = activeColor.toUpperCase();
  syncFurniturePhotoControls();
  document.querySelector("#show-ceiling").checked = state.showCeiling;
  syncCeilingControls();
  for (const [id, key] of [["wall-hex", "wallColor"], ["ceiling-hex", "ceilingColor"], ["floor-hex", "floorColor"], ["furniture-hex", "furnitureColor"]]) {
    document.getElementById(id).textContent = state[key].toUpperCase();
  }
  document.querySelectorAll(".preset-card").forEach((button) => button.classList.toggle("active", button.dataset.preset === state.preset));
  document.querySelectorAll(".furniture-card").forEach((button) => {
    const selected = state.furniture.includes(button.dataset.item);
    button.classList.toggle("selected", selected);
    button.classList.toggle("active-item", button.dataset.item === state.activeFurniture);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function syncCeilingControls() {
  document.querySelector("#ceiling-mode-control").hidden = !state.showCeiling;
  document.querySelector("#ceiling-mode").value = state.ceilingMode;
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { syncActiveRoom(); localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* Storage can be disabled in private browsing. */ }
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
  requestSceneRender();
}

function requestSceneRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderer.render(scene, camera);
  });
}

controls.addEventListener("change", requestSceneRender);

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
  state.activeFurniture = group.userData.furnitureId;
  syncControls();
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
  const group = activeDrag.group;
  const targetX = activeDrag.minX <= activeDrag.maxX ? Math.min(activeDrag.maxX, Math.max(activeDrag.minX, x)) : group.position.x;
  const targetZ = activeDrag.minZ <= activeDrag.maxZ ? Math.min(activeDrag.maxZ, Math.max(activeDrag.minZ, z)) : group.position.z;
  const tryPosition = (nextX, nextZ) => {
    const previousX = group.position.x;
    const previousZ = group.position.z;
    group.position.x = nextX;
    group.position.z = nextZ;
    if (furniturePositionIsValid(group)) {
      state.positions[group.userData.furnitureId] = { x: nextX, z: nextZ };
      return true;
    }
    group.position.x = previousX;
    group.position.z = previousZ;
    group.updateMatrixWorld(true);
    return false;
  };
  const previousX = group.position.x;
  const previousZ = group.position.z;
  if (!tryPosition(targetX, targetZ)) {
    if (targetX !== previousX) tryPosition(targetX, previousZ);
    if (targetZ !== previousZ) tryPosition(group.position.x, targetZ);
  }
  requestSceneRender();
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

let wheelRotationRemainder = 0;
renderer.domElement.addEventListener("wheel", (event) => {
  if (state.mode !== "room") return;
  const group = furnitureAtEvent(event);
  if (!group) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  state.activeFurniture = group.userData.furnitureId;
  syncControls();
  wheelRotationRemainder += event.deltaY;
  const steps = Math.trunc(wheelRotationRemainder / 45);
  if (!steps) return;
  wheelRotationRemainder -= steps * 45;
  setFurnitureRotation((state.rotations[state.activeFurniture] || 0) + Math.sign(steps) * 15);
}, { passive: false, capture: true });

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
]) {
  document.getElementById(inputId).addEventListener("input", (event) => {
    state[stateKey] = event.currentTarget.value;
    if (stateKey === "wallColor") state.wallColors = {};
    document.getElementById(labelId).textContent = state[stateKey].toUpperCase();
    renderRoom();
  });
}

document.querySelector("#show-ceiling").addEventListener("change", (event) => {
  state.showCeiling = event.currentTarget.checked;
  syncCeilingControls();
  renderRoom();
});

document.querySelector("#ceiling-mode").addEventListener("change", (event) => {
  state.ceilingMode = event.currentTarget.value === "opaque" ? "opaque" : "transparent";
  renderRoom();
});

document.querySelectorAll(".preset-card").forEach((button) => button.addEventListener("click", () => {
  state.preset = button.dataset.preset;
  state.furniture = [...presetFurniture[state.preset]];
  state.itemColors = {};
  if (state.preset === "bedroom") state.furnitureColor = "#918a9c";
  if (state.preset === "living") state.furnitureColor = "#a47e6b";
  if (state.preset === "kitchen") state.furnitureColor = "#82918a";
  syncControls();
  renderRoom();
}));

document.querySelectorAll(".furniture-card").forEach((button) => button.addEventListener("click", () => {
  const item = button.dataset.item;
  if (item === "sageSofa" && !state.furniture.includes(item)) {
    const old = state.positions.sofa || { x: 0, z: 0 };
    const replacing = state.furniture.includes("sofa");
    state.positions.sageSofa = { x: replacing ? old.x : 0, z: -state.depth / 2 + 0.72 * furnitureScale() + (replacing ? old.z : 0) };
    if (replacing) state.furniture = state.furniture.filter((value) => value !== "sofa");
  }
  if (item === "sofa" && !state.furniture.includes(item) && state.furniture.includes("sageSofa")) {
    const old = state.positions.sageSofa || { x: 0, z: 0 };
    state.positions.sofa = { x: old.x, z: old.z + state.depth / 2 - 0.72 * furnitureScale() };
    state.furniture = state.furniture.filter((value) => value !== "sageSofa");
  }
  state.furniture = state.furniture.includes(item) ? state.furniture.filter((value) => value !== item) : [...state.furniture, item];
  if (state.furniture.includes(item)) state.activeFurniture = item;
  else if (state.activeFurniture === item) state.activeFurniture = state.furniture[0] || furnitureItems[0];
  syncControls();
  renderRoom();
}));

document.querySelector("#active-furniture").addEventListener("change", (event) => {
  state.activeFurniture = event.currentTarget.value;
  syncControls();
});

document.querySelector("#upload-furniture-photo").addEventListener("click", () => document.querySelector("#furniture-photo-file").click());
document.querySelector("#furniture-photo-file").addEventListener("change", async (event) => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("Выберите файл изображения");
    event.currentTarget.value = "";
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    showToast("Выберите изображение размером до 12 МБ");
    event.currentTarget.value = "";
    return;
  }
  const item = state.activeFurniture;
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const image = canvas.toDataURL("image/jpeg", 0.8);
    state.itemTextures[item] = image;
    const group = roomRoot.children.find((child) => child.userData.furnitureId === item);
    if (group) applyFurniturePhoto(group, image);
    if (state.activeFurniture === item) syncFurniturePhotoControls();
    scheduleSave();
    showToast(`Фото применено к предмету «${furnitureNames[item]}»`);
  } catch {
    showToast("Не удалось обработать это фото");
  }
  event.currentTarget.value = "";
});

document.querySelector("#clear-furniture-photo").addEventListener("click", () => {
  const item = state.activeFurniture;
  if (!state.itemTextures[item]) return;
  delete state.itemTextures[item];
  syncFurniturePhotoControls();
  renderRoom();
  showToast("Фото предмета убрано");
});

document.querySelector("#selected-furniture-color").addEventListener("input", (event) => {
  const color = event.currentTarget.value;
  state.itemColors[state.activeFurniture] = color;
  document.querySelector("#selected-furniture-hex").textContent = color.toUpperCase();
  const group = roomRoot.children.find((child) => child.userData.furnitureId === state.activeFurniture);
  if (group) paintFurniture(group, color);
  requestSceneRender();
  scheduleSave();
});

document.querySelector("#furniture-color").addEventListener("input", (event) => {
  state.furnitureColor = event.currentTarget.value;
  for (const item of furnitureItems) state.itemColors[item] = state.furnitureColor;
  document.querySelector("#furniture-hex").textContent = state.furnitureColor.toUpperCase();
  syncControls();
  for (const group of roomRoot.children) {
    if (group.userData.furnitureId) paintFurniture(group, state.furnitureColor);
  }
  requestSceneRender();
  scheduleSave();
});

function setFurnitureRotation(value) {
  const item = state.activeFurniture;
  const rotation = ((Math.round(value / 15) * 15) % 360 + 360) % 360;
  const previous = state.rotations[item] || 0;
  const group = roomRoot.children.find((child) => child.userData.furnitureId === item);
  const pivot = group?.children.find((child) => child.userData.furniturePivot);
  state.rotations[item] = rotation;
  if (group && pivot) {
    const previousPosition = { x: group.position.x, z: group.position.z };
    pivot.rotation.y = THREE.MathUtils.degToRad(rotation);
    group.userData.rotationDegrees = rotation;
    if (!constrainFurnitureGroup(group)) {
      pivot.rotation.y = THREE.MathUtils.degToRad(previous);
      group.userData.rotationDegrees = previous;
      group.position.set(previousPosition.x, 0, previousPosition.z);
      state.rotations[item] = previous;
      state.positions[item] = previousPosition;
      showToast("Оставьте немного места вокруг мебели");
    }
  }
  syncControls();
  requestSceneRender();
  scheduleSave();
}

document.querySelector("#wall-side").addEventListener("change", (event) => {
  activeWindowId = state.windows.find((window) => window.wall === event.currentTarget.value)?.id || null;
  syncWallControls();
});
document.querySelector("#selected-wall-color").addEventListener("input", (event) => {
  const side = document.querySelector("#wall-side").value;
  state.wallColors[side] = event.currentTarget.value;
  document.querySelector("#selected-wall-hex").textContent = event.currentTarget.value.toUpperCase();
  renderRoom();
});
document.querySelector("#toggle-wall").addEventListener("click", () => {
  const side = document.querySelector("#wall-side").value;
  if (state.walls.includes(side)) {
    state.walls = state.walls.filter((wall) => wall !== side);
    state.windows = state.windows.filter((window) => window.wall !== side);
    if (state.windows.every((window) => window.id !== activeWindowId)) activeWindowId = null;
  } else state.walls.push(side);
  renderRoom();
});

document.querySelector("#add-window").addEventListener("click", () => {
  const side = document.querySelector("#wall-side").value;
  const length = side === "back" || side === "front" ? state.width : state.depth;
  if (!state.walls.includes(side)) state.walls.push(side);
  const sameWallCount = state.windows.filter((window) => window.wall === side).length;
  if (sameWallCount >= 3) {
    showToast("На одной стене можно разместить до трёх окон");
    return;
  }
  const offset = sameWallCount === 0 ? 0 : (sameWallCount === 1 ? -1 : 1) * Math.min(0.65, length / 4);
  const window = fitWindowToWall({ id: `window-${Date.now()}`, wall: side, offset, width: Math.min(1.2, length - 0.4), height: Math.min(1.05, state.height - 1.15), bottom: 0.9 }, length, state.height);
  window.curtain = normalizeCurtain({}, window, length, state.height);
  state.windows.push(window);
  activeWindowId = window.id;
  renderRoom();
  showToast("Окно добавлено на стену");
});

document.querySelector("#window-list").addEventListener("click", (event) => {
  const remove = event.target.closest("[data-window-remove]");
  if (remove) {
    const removing = state.windows.find((window) => window.id === remove.dataset.windowRemove);
    state.windows = state.windows.filter((window) => window.id !== remove.dataset.windowRemove);
    if (activeWindowId === remove.dataset.windowRemove) activeWindowId = state.windows.find((window) => window.wall === removing?.wall)?.id || null;
    renderRoom();
    return;
  }
  const select = event.target.closest("[data-window-select]");
  if (!select) return;
  activeWindowId = select.dataset.windowSelect;
  syncWallControls();
  renderApartmentPlan();
});

function updateSelectedWindow(field, rawValue) {
  const window = state.windows.find((item) => item.id === activeWindowId);
  if (!window) return;
  const length = window.wall === "back" || window.wall === "front" ? state.width : state.depth;
  const fitted = fitWindowToWall(window, length, state.height);
  const value = Number(rawValue);
  if (!Number.isFinite(value)) return;
  if (field === "width") fitted.width = value;
  if (field === "height") fitted.height = value;
  if (field === "offset") fitted.offset = value;
  if (field === "bottom") fitted.bottom = value;
  Object.assign(window, fitWindowToWall(fitted, length, state.height));
  window.curtain = normalizeCurtain(window.curtain, window, length, state.height);
  renderRoom();
}

for (const field of ["width", "height", "offset", "bottom"]) {
  document.querySelector(`#window-${field}`).addEventListener("change", (event) => updateSelectedWindow(field, event.currentTarget.value));
}

function updateSelectedCurtain(field, value) {
  const window = state.windows.find((item) => item.id === activeWindowId);
  if (!window) return;
  const length = window.wall === "back" || window.wall === "front" ? state.width : state.depth;
  const fitted = fitWindowToWall(window, length, state.height);
  const curtain = normalizeCurtain(window.curtain, fitted, length, state.height);
  if (field === "enabled") curtain.enabled = Boolean(value);
  if (field === "type" && ["classic", "roman", "roller"].includes(value)) curtain.type = value;
  if (field === "color" && /^#[0-9a-f]{6}$/i.test(value)) curtain.color = value;
  if (field === "width" || field === "height") curtain[field] = Number(value);
  window.curtain = normalizeCurtain(curtain, fitted, length, state.height);
  renderRoom();
}

document.querySelector("#curtain-enabled").addEventListener("change", (event) => updateSelectedCurtain("enabled", event.currentTarget.checked));
document.querySelector("#curtain-type").addEventListener("change", (event) => updateSelectedCurtain("type", event.currentTarget.value));
document.querySelector("#curtain-color").addEventListener("input", (event) => updateSelectedCurtain("color", event.currentTarget.value));
for (const field of ["width", "height"]) {
  document.querySelector(`#curtain-${field}`).addEventListener("change", (event) => updateSelectedCurtain(field, event.currentTarget.value));
}

document.querySelector("#room-name").addEventListener("input", (event) => {
  const room = activeRoomRecord();
  if (!room) return;
  room.name = event.currentTarget.value.trim().slice(0, 32) || "Комната";
  updateRoomsUI();
  updateSummary();
  updateViewMode();
  renderApartmentPlan();
  scheduleSave();
});

document.querySelector("#room-list").addEventListener("click", (event) => {
  const remove = event.target.closest("[data-remove-room]");
  if (remove) {
    event.stopPropagation();
    if (state.apartmentRooms.length < 2) return;
    const id = remove.dataset.removeRoom;
    const removingActive = state.activeRoomId === id;
    if (removingActive) syncActiveRoom();
    const nextRoom = state.apartmentRooms.find((room) => room.id !== id);
    state.apartmentRooms = state.apartmentRooms.filter((room) => room.id !== id);
    if (removingActive) {
      state = { ...normalizeRoomSettings(nextRoom.settings), apartmentRooms: state.apartmentRooms, activeRoomId: nextRoom.id, mode: "room", activeFurniture: state.activeFurniture };
      if (!state.furniture.includes(state.activeFurniture)) state.activeFurniture = state.furniture[0] || furnitureItems[0];
      activeWindowId = state.windows[0]?.id || null;
      syncControls();
      renderRoom();
      setCameraHome();
    }
    else { updateRoomsUI(); renderApartmentPlan(); scheduleSave(); }
    return;
  }
  const button = event.target.closest("[data-room-id]");
  if (button) switchRoom(button.dataset.roomId, true);
});

document.querySelector("#add-room").addEventListener("click", () => {
  if (state.mode !== "apartment") {
    showToast("Сначала включите режим «План квартиры»");
    return;
  }
  if (state.apartmentRooms.length >= 20) { showToast("В одном проекте может быть до 20 комнат"); return; }
  syncActiveRoom();
  const copied = roomSettingsFrom();
  const width = Math.min(5, Math.max(2.6, copied.width));
  const depth = Math.min(5, Math.max(2.6, copied.depth));
  const settings = normalizeRoomSettings({ ...copied, width, depth, furniture: [], positions: {}, rotations: {}, itemColors: {}, itemTextures: {}, walls: ["back", "left"], windows: [], surfaceTextures: { walls: "", floor: "", ceiling: "" }, preset: "living" });
  const nextIndex = state.apartmentRooms.length;
  const rowStart = Math.floor(nextIndex / 3) * 3;
  const rowRooms = state.apartmentRooms.slice(rowStart);
  const roomX = nextIndex % 3 === 0 ? Math.min(...state.apartmentRooms.map((room) => room.x)) : Math.max(...rowRooms.map((room) => room.x + room.settings.width)) + 0.35;
  const roomZ = nextIndex % 3 === 0 ? Math.max(...state.apartmentRooms.map((room) => room.z + room.settings.depth)) + 0.35 : rowRooms[0].z;
  const room = { id: `room-${Date.now()}`, name: `Комната ${state.apartmentRooms.length + 1}`, x: roomX, z: roomZ, settings };
  state.apartmentRooms.push(room);
  state = { ...settings, apartmentRooms: state.apartmentRooms, activeRoomId: room.id, mode: "room", activeFurniture: furnitureItems[0] };
  activeWindowId = null;
  syncControls();
  renderRoom();
  setCameraHome();
  showToast("Комната добавлена в план квартиры");
});

document.querySelector("#view-room").addEventListener("click", () => setProjectMode("room"));
document.querySelector("#view-apartment").addEventListener("click", () => setProjectMode("apartment"));

const apartmentPlan = document.querySelector("#apartment-plan");
apartmentPlan.addEventListener("pointerdown", (event) => {
  const group = event.target.closest("[data-room-id]");
  const svg = apartmentPlan.querySelector("svg");
  if (!group || !svg) return;
  const room = state.apartmentRooms.find((item) => item.id === group.dataset.roomId);
  if (!room) return;
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const planPoint = point.matrixTransform(svg.getScreenCTM().inverse());
  group.setAttribute("transform", "translate(0,0)");
  activePlanDrag = { roomId: room.id, svg, lastX: planPoint.x, lastY: planPoint.y, moved: false };
  svg.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});

apartmentPlan.addEventListener("pointermove", (event) => {
  if (!activePlanDrag) return;
  const point = activePlanDrag.svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const planPoint = point.matrixTransform(activePlanDrag.svg.getScreenCTM().inverse());
  const room = state.apartmentRooms.find((item) => item.id === activePlanDrag.roomId);
  if (!room) return;
  const dx = (planPoint.x - activePlanDrag.lastX) / 66;
  const dz = (planPoint.y - activePlanDrag.lastY) / 66;
  if (Math.abs(dx) + Math.abs(dz) > 0) activePlanDrag.moved = true;
  room.x += dx;
  room.z += dz;
  activePlanDrag.lastX = planPoint.x;
  activePlanDrag.lastY = planPoint.y;
  const group = apartmentPlan.querySelector(`[data-room-id="${CSS.escape(room.id)}"]`);
  if (group) {
    const transform = group.getAttribute("transform");
    const match = transform?.match(/translate\(([-\d.]+),([-\d.]+)\)/);
    if (match) group.setAttribute("transform", `translate(${Number(match[1]) + dx * 66},${Number(match[2]) + dz * 66})`);
  }
});

function finishApartmentPlanDrag() {
  if (!activePlanDrag) return;
  const { roomId, moved } = activePlanDrag;
  activePlanDrag = null;
  if (moved) {
    renderApartmentPlan();
    updateRoomsUI();
    scheduleSave();
  } else switchRoom(roomId, false);
}

apartmentPlan.addEventListener("pointerup", finishApartmentPlanDrag);
apartmentPlan.addEventListener("pointercancel", finishApartmentPlanDrag);

document.querySelector("#texture-surface").addEventListener("change", updateSurfaceTextureStatus);
document.querySelector("#upload-texture").addEventListener("click", () => document.querySelector("#texture-file").click());
document.querySelector("#texture-file").addEventListener("change", async (event) => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { showToast("Выберите файл изображения"); return; }
  if (file.size > 12 * 1024 * 1024) { showToast("Выберите изображение размером до 12 МБ"); return; }
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    state.surfaceTextures[document.querySelector("#texture-surface").value] = canvas.toDataURL("image/jpeg", 0.78);
    renderRoom();
    showToast("Изображение нанесено на поверхность");
  } catch {
    showToast("Не удалось обработать это изображение");
  }
  event.currentTarget.value = "";
});
document.querySelector("#clear-texture").addEventListener("click", () => {
  const surface = document.querySelector("#texture-surface").value;
  state.surfaceTextures[surface] = "";
  renderRoom();
  showToast("Текстура убрана");
});

document.querySelector("#save-project").addEventListener("click", () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    showToast("Проект сохранён в этом браузере");
  } catch {
    showToast("Браузер не разрешил сохранить проект");
  }
});

document.querySelector("#reset-project").addEventListener("click", () => {
  state = normalizeState({ ...defaults, furniture: [...defaults.furniture], positions: {}, apartmentRooms: undefined, activeRoomId: undefined, mode: "room" });
  activeWindowId = null;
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

const PANEL_STORAGE_KEY = "komnata-open-panels-v1";
let openPanelPreferences = {};
try {
  openPanelPreferences = JSON.parse(localStorage.getItem(PANEL_STORAGE_KEY) || "{}") || {};
} catch { /* Panel state is optional when browser storage is unavailable. */ }
document.querySelectorAll("details.step-section[data-panel]").forEach((panel) => {
  const savedOpen = openPanelPreferences[panel.dataset.panel];
  if (typeof savedOpen === "boolean") panel.open = savedOpen;
  panel.addEventListener("toggle", () => {
    openPanelPreferences[panel.dataset.panel] = panel.open;
    try { localStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify(openPanelPreferences)); } catch { /* Panel state is optional when browser storage is unavailable. */ }
  });
});

syncControls();
renderRoom();
setCameraHome();
resizeRenderer();
new ResizeObserver(resizeRenderer).observe(sceneHost);
window.addEventListener("resize", resizeRenderer);

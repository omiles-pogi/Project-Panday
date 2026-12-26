import { DOOR_WIDTH, OUTER_WALL, PARTITION, STOREY, type HouseLayout, type Rect, type Room } from "./houseLayout";
import { furnishRoom, planter, vehicle } from "./houseFurniture";
import { HouseMesh, PATTERN, type Surface } from "./houseMesh";

const CREME = ["e5e0d4"] as const;
const COOL_WALL = ["dedfdb"] as const;
const TRIM = ["7d634e", PATTERN.wood] as const;
const BASEBOARD = ["c0b8a9"] as const;
const CONCRETE = ["adaeaa", PATTERN.stone] as const;
const TILE = ["c8c1b3", PATTERN.tile] as const;
const TIMBER = ["b9a78d", PATTERN.wood] as const;
const GRASS = ["8b917a", PATTERN.stone] as const;
const GLASS = ["a6c6cb", PATTERN.glass] as const;
const SHADOW = ["3d4037", PATTERN.shadow] as const;
const CUT_HEIGHT = 1.68;
type Layer = "base" | "walls" | "furniture" | "roof" | "roofWalls" | "siteShade" | "wallsShade" | "furnitureShade" | "glass";
type Meshes = Record<Layer, HouseMesh>;
interface Opening { start: number; w: number; kind: "door" | "window"; opensPositive?: boolean }

export interface HouseScene {
  layers: { name: Layer; vertices: Float32Array }[];
  extent: Rect;
  omitted: number;
}

function wall(mesh: Meshes, axis: "x" | "z", fixed: number, from: number, to: number,
  thickness: number, material: Surface, openings: Opening[]) {
  const vertical = axis === "z";
  const block = (start: number, length: number, bottom: number, top: number, surface: Surface, trim = thickness, target = mesh.walls) => {
    if (vertical) target.box(fixed - trim / 2, bottom, start, trim, top - bottom, length, surface);
    else target.box(start, bottom, fixed - trim / 2, length, top - bottom, trim, surface);
  };
  const solid = (a: number, b: number) => {
    if (b <= a) return;
    block(a, b - a, 0, CUT_HEIGHT, material);
    block(a, b - a, 0, 0.075, BASEBOARD, thickness + 0.027);
    const width = thickness + 0.41;
    const rect = vertical ? { x: fixed - width / 2, z: a - 0.06, w: width, d: b - a + 0.12 }
      : { x: a - 0.06, z: fixed - width / 2, w: b - a + 0.12, d: width };
    mesh.wallsShade.plane(rect, 0.005, SHADOW);
  };
  let point = from;
  for (const opening of openings.sort((a, b) => a.start - b.start)) {
    const { start, w, kind, opensPositive } = opening;
    if (start < point || start + w > to) continue;
    solid(point, start);
    const jamb = 0.038;
    const sill = kind === "door" ? 0 : 0.65;
    const head = kind === "door" ? CUT_HEIGHT : 1.47;
    if (sill) block(start, w, 0, sill, material);
    if (head < CUT_HEIGHT) block(start, w, head, CUT_HEIGHT, material);
    block(start, jamb, sill, head, TRIM, thickness + 0.017);
    block(start + w - jamb, jamb, sill, head, TRIM, thickness + 0.017);
    if (kind === "window") {
      block(start, w, sill, sill + 0.047, TRIM, thickness + 0.047);
      block(start, w, head - jamb, head, TRIM, thickness);
      block(start + (w - jamb) / 2, jamb, sill, head, TRIM, 0.076);
      block(start + jamb, w - 2 * jamb, sill + 0.04, head - jamb, GLASS, 0.018, mesh.glass);
    } else if (vertical) {
      const leaf = w - 0.095;
      const x = opensPositive ? fixed + thickness / 2 : fixed - thickness / 2 - leaf;
      const z = start + 0.042;
      mesh.walls.box(x, 0.031, z, leaf, 1.47, 0.038, TRIM, 0.01);
      mesh.walls.box(x + 0.075, 0.20, z - 0.006, leaf - 0.15, 1.06, 0.011, ["9f866a", PATTERN.wood]);
      mesh.walls.box(opensPositive ? x + leaf - 0.09 : x + 0.026, 0.84, z - 0.045, 0.057, 0.027, 0.113, ["a9a398"], 0.009);
    } else {
      const end = fixed + thickness / 2;
      mesh.walls.box(start + 0.047, 0.03, end, 0.041, 1.52, w - 0.095, TRIM, 0.012);
      mesh.walls.box(start + 0.018, 0.84, end + w - 0.19, 0.097, 0.025, 0.058, ["a9a398"], 0.009);
    }
    point = start + w;
  }
  solid(point, to);
}

function makeWindows(from: number, length: number): Opening {
  const w = Math.min(2.13, length * 0.52);
  return { start: from + (length - w) / 2, w, kind: "window" };
}

function stairOpening(room: Room): Rect {
  const w = Math.min(2.15, room.w - 0.035);
  return { x: room.x + (room.w - w) / 2, z: room.z + 1.18, w, d: room.d - 1.22 };
}

function stairs(mesh: HouseMesh, room: Room, next: boolean, first: boolean) {
  const hole = stairOpening(room);
  const half = (hole.w - 0.09) / 2;
  const rear = hole.z + hole.d - 0.86;
  const tread = (rear - hole.z) / 8;
  const riser = STOREY / 16;
  const secondX = hole.x + half + 0.09;
  const flight = (base: number) => {
    for (let i = 0; i < 8; i++) {
      mesh.box(hole.x, base + i * riser, hole.z + i * tread, half, riser, tread, TIMBER);
      mesh.box(secondX, base + STOREY / 2 + i * riser, rear - (i + 1) * tread, half, riser, tread, TIMBER);
    }
    mesh.box(hole.x, base + STOREY / 2 - 0.15, rear, hole.w, 0.15, 0.86, TIMBER);
  };
  if (next) flight(0);
  if (!first) {
    for (let i = 2; i < 8; i++) {
      mesh.box(secondX, -STOREY / 2 + i * riser, rear - (i + 1) * tread, half, riser, tread, TIMBER);
    }
    for (const x of [hole.x - 0.027, hole.x + hole.w - 0.012]) {
      for (const z of [hole.z + 0.017, rear, hole.z + hole.d - 0.02]) mesh.box(x, 0, z, 0.04, 0.92, 0.04, TRIM);
      mesh.box(x, 0.87, hole.z, 0.04, 0.05, hole.d, TRIM);
    }
    mesh.box(hole.x, 0.87, hole.z + hole.d - 0.025, hole.w, 0.05, 0.04, TRIM);
    if (!next) {
      mesh.box(hole.x + half - 0.005, 0, hole.z - 0.047, 0.044, 0.92, 0.044, TRIM);
      mesh.box(hole.x, 0.87, hole.z - 0.05, half + 0.032, 0.05, 0.05, TRIM);
    }
  }
}

function floorSurface(mesh: HouseMesh, rect: Rect, finish: Surface, opening?: Rect) {
  if (!opening) {
    mesh.plane(rect, 0.001, finish);
    return;
  }
  const z = opening.z;
  mesh.plane({ ...rect, d: z }, 0.001, finish);
  mesh.plane({ ...rect, z: opening.z + opening.d, d: rect.d - opening.z - opening.d }, 0.001, finish);
  mesh.plane({ x: 0, z, w: opening.x, d: opening.z + opening.d - z }, 0.001, finish);
  mesh.plane({ x: opening.x + opening.w, z, w: rect.w - opening.x - opening.w, d: opening.z + opening.d - z }, 0.001, finish);
}

function site(mesh: Meshes, layout: HouseLayout, hall: Rect, bounds: Rect) {
  const { lot, garage, porch, parking, width, depth } = layout;
  const yard = { x: Math.max(lot.x, bounds.x - 1.55), z: Math.max(lot.z, bounds.z - 1.55), w: 0, d: 0 };
  yard.w = Math.min(lot.x + lot.w, bounds.x + bounds.w + 1.55) - yard.x;
  yard.d = Math.min(lot.z + lot.d, bounds.z + bounds.d + 1.55) - yard.z;
  mesh.base.box(yard.x, -0.24, yard.z, yard.w, 0.19, yard.d, ["a2a8a2", PATTERN.stone]);
  const border = Math.min(0.8, -yard.x);
  if (border >= 0.46) {
    mesh.base.box(-border, -0.051, 0, border, 0.049, depth, GRASS);
    for (const offset of [0.59, depth - 0.75]) planter(mesh.furniture, -border / 2, offset);
  }
  const walk = Math.min(1.35, -yard.z);
  if (walk > 0.10) mesh.base.box(hall.x - 0.13, -0.05, -walk, hall.w + 0.26, 0.048, walk, TILE);
  if (porch) mesh.base.box(porch.x, -0.06, porch.z, porch.w, 0.06, porch.d, TILE, 0.025);
  if (garage) {
    mesh.base.box(garage.x, -0.065, garage.z, garage.w, 0.065, garage.d, CONCRETE);
    for (const x of [garage.x + 0.09, garage.x + garage.w - 0.22]) {
      for (const z of [garage.z + 0.10, garage.z + garage.d - 0.24]) {
        supportPost(mesh.walls, x, z);
      }
    }
    mesh.roof.box(garage.x, 2.51, garage.z, garage.w, 0.16, garage.d, ["828783", PATTERN.stone], 0.022);
    for (let i = 0; i < parking; i++) {
      const start = garage.x + 0.24 + i * 2.9;
      mesh.base.box(start, 0, garage.z + 0.22, 0.045, 0.003, garage.d - 0.44, ["e1d9be"]);
      vehicle(mesh.furniture, start + 0.52, garage.z + 0.79, i);
      mesh.furnitureShade.plane({ x: start + 0.31, z: garage.z + 0.58, w: 2.3, d: 4.3 }, 0.009, SHADOW);
    }
  }
  mesh.siteShade.plane({ x: -0.47, z: -0.47, w: width + 0.94, d: depth + 0.94 }, -0.049, SHADOW);
}

function supportPost(mesh: HouseMesh, x: number, z: number) {
  mesh.box(x - 0.027, 0, z - 0.027, 0.185, 0.17, 0.185, CONCRETE, 0.012);
  mesh.box(x, 0.17, z, 0.13, 2.34, 0.13, TRIM, 0.012);
}

function artwork(mesh: HouseMesh, room: Room, wallX: number) {
  const side = room.side === "left" ? -1 : 1;
  const z = room.z + room.d - 0.93;
  const wallFace = wallX + side * PARTITION / 2;
  const x = wallFace + side * 0.019;
  mesh.box(Math.min(wallFace, x), 1.11, z, 0.022, 0.41, 0.64, TRIM);
  const surface = x + side * 0.006;
  mesh.quad([surface, 1.139, z + 0.031], [surface, 1.49, z + 0.031], [surface, 1.49, z + 0.613],
    [surface, 1.139, z + 0.613], ["ccdbdc"], [side, 0, 0]);
  mesh.triangle([surface + side * 0.002, 1.14, z + 0.033], [surface + side * 0.002, 1.37, z + 0.219],
    [surface + side * 0.002, 1.14, z + 0.531], ["7f938e"], [side, 0, 0]);
  mesh.triangle([surface + side * 0.004, 1.14, z + 0.26], [surface + side * 0.004, 1.313, z + 0.478],
    [surface + side * 0.004, 1.14, z + 0.612], ["a69b7e"], [side, 0, 0]);
}

export function buildHouseScene(layout: HouseLayout, floorIndex: number): HouseScene {
  const { width, depth, floors } = layout;
  const floor = floors[floorIndex];
  const meshes: Meshes = { base: new HouseMesh(), walls: new HouseMesh(), furniture: new HouseMesh(), roof: new HouseMesh(), roofWalls: new HouseMesh(),
    siteShade: new HouseMesh(), wallsShade: new HouseMesh(), furnitureShade: new HouseMesh(), glass: new HouseMesh() };
  const project = { x: 0, z: 0, w: width, d: depth };
  const stairRoom = floor.rooms.find(room => room.kind === "stairs");
  const finish = layout.finish === "tile" ? TILE : layout.finish === "concrete" ? CONCRETE : TIMBER;
  const plaster = layout.palette === "cool" ? COOL_WALL : CREME;
  const garage = floorIndex === 0 ? layout.garage : undefined;
  const porch = floorIndex === 0 ? layout.porch : undefined;
  const opening = floorIndex > 0 && stairRoom ? stairOpening(stairRoom) : undefined;
  const z = Math.min(garage?.z ?? 0, porch?.z ?? 0, 0);
  const extent = { x: 0, z, w: Math.max(width, garage ? garage.x + garage.w : 0), d: Math.max(depth, garage ? garage.z + garage.d : 0) - z };
  if (!floorIndex) site(meshes, layout, floor.hall, extent);
  if (opening) {
    const hole = opening;
    for (const rect of [
      { x: 0, z: 0, w: width, d: hole.z },
      { x: 0, z: hole.z + hole.d, w: width, d: depth - hole.z - hole.d },
      { x: 0, z: hole.z, w: hole.x, d: hole.d },
      { x: hole.x + hole.w, z: hole.z, w: width - hole.x - hole.w, d: hole.d },
    ]) meshes.base.box(rect.x, -0.18, rect.z, rect.w, 0.18, rect.d, CONCRETE);
  } else {
    meshes.base.box(0, -0.18, 0, width, 0.18, depth, CONCRETE, 0.025);
  }
  floorSurface(meshes.base, project, finish, opening);

  const left = floor.rooms.filter(room => room.side === "left");
  const right = floor.rooms.filter(room => room.side === "right");
  for (const [rooms, wallX] of [[left, OUTER_WALL / 2], [right, width - OUTER_WALL / 2]] as const) {
    const windows = rooms.filter(room => room.kind !== "stairs" && room.kind !== "storage").map(room => makeWindows(room.z, room.d));
    wall(meshes, "z", wallX, OUTER_WALL, depth - OUTER_WALL, OUTER_WALL, plaster, windows);
  }
  const edgeWindows = [makeWindows(OUTER_WALL, floor.hall.x - OUTER_WALL - PARTITION),
    makeWindows(floor.hall.x + floor.hall.w + PARTITION, width - floor.hall.x - floor.hall.w - PARTITION - OUTER_WALL)];
  wall(meshes, "x", OUTER_WALL / 2, 0, width, OUTER_WALL, plaster,
    [...edgeWindows, { start: floor.hall.x + 0.09, w: 0.98, kind: floorIndex === 0 ? "door" : "window" }]);
  wall(meshes, "x", depth - OUTER_WALL / 2, 0, width, OUTER_WALL, plaster, edgeWindows);

  let omitted = 0;
  for (const rooms of [left, right]) {
    if (!rooms.length) continue;
    const rightLane = rooms[0].side === "right";
    const hallWall = rightLane ? floor.hall.x + floor.hall.w + PARTITION / 2 : floor.hall.x - PARTITION / 2;
    wall(meshes, "z", hallWall, OUTER_WALL, depth - OUTER_WALL, PARTITION, plaster,
      rooms.map(room => ({ start: room.doorZ, w: DOOR_WIDTH, kind: "door", opensPositive: rightLane })));
    rooms.forEach((room, i) => {
      if (i > 0 && !room.openToPrevious) wall(meshes, "x", room.z - PARTITION / 2, room.x, room.x + room.w, PARTITION, plaster, []);
      if (room.kind === "stairs") {
        stairs(meshes.base, room, floorIndex < floors.length - 1, floorIndex === 0);
        return;
      }
      if (room.kind === "bedroom" || room.kind === "living") artwork(meshes.walls, room, hallWall);
      const wet = ["kitchen", "bathroom", "laundry", "utility"].includes(room.kind);
      if (wet) meshes.base.plane(room, 0.003, TILE);
      const { placed, missing } = furnishRoom(room, layout);
      omitted += missing.length;
      for (const { rect, draw } of placed) {
        draw(meshes.furniture, rect);
        meshes.furnitureShade.plane({ x: rect.x - 0.095, z: rect.z - 0.095, w: rect.w + 0.19, d: rect.d + 0.19 }, 0.009, SHADOW);
      }
    });
  }

  const finishRoof = ["767b7a", PATTERN.stone] as const;
  const upperWall = STOREY - CUT_HEIGHT;
  meshes.roofWalls.box(0, CUT_HEIGHT, 0, width, upperWall, OUTER_WALL, plaster);
  meshes.roofWalls.box(0, CUT_HEIGHT, depth - OUTER_WALL, width, upperWall, OUTER_WALL, plaster);
  for (const x of [0, width - OUTER_WALL]) meshes.roofWalls.box(x, CUT_HEIGHT, OUTER_WALL,
    OUTER_WALL, upperWall, depth - 2 * OUTER_WALL, plaster);
  if (layout.pitched) {
    const peak = STOREY + Math.min(1.8, depth * 0.2);
    const middle = depth / 2;
    meshes.roof.quad([-0.18, STOREY, -0.17], [-0.18, peak, middle], [width + 0.18, peak, middle],
      [width + 0.18, STOREY, -0.17], finishRoof);
    meshes.roof.quad([-0.18, peak, middle], [-0.18, STOREY, depth + 0.17], [width + 0.18, STOREY, depth + 0.17],
      [width + 0.18, peak, middle], finishRoof);
    meshes.roof.box(0, STOREY - 0.09, 0, width, 0.09, depth, TRIM);
    meshes.roofWalls.triangle([0, STOREY, 0], [0, peak, middle], [0, STOREY, depth], plaster);
    meshes.roofWalls.triangle([width, STOREY, 0], [width, STOREY, depth], [width, peak, middle], plaster);
  } else meshes.roof.box(-0.14, STOREY - 0.16, -0.14, width + 0.28, 0.16, depth + 0.28, finishRoof, 0.025);

  return { layers: (Object.entries(meshes) as [Layer, HouseMesh][]).map(([name, mesh]) => ({ name, vertices: mesh.finish() })), extent, omitted };
}

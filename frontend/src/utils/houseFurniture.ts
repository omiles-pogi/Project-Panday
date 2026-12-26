import { contains, overlaps, type HouseLayout, type Rect, type Room } from "./houseLayout";
import { HouseMesh, PATTERN, type Surface } from "./houseMesh";

const OAK = ["a98a66", PATTERN.wood] as const;
const WALNUT = ["624b39", PATTERN.wood] as const;
const FRAME = ["533f31", PATTERN.wood] as const;
const WHITE = ["eeeae0"] as const;
const CERAMIC = ["f5f3ea"] as const;
const STONE = ["ccc5b8", PATTERN.stone] as const;
const METAL = ["a8afb0", PATTERN.glass] as const;
const DARK = ["292c2d"] as const;
const GLASS = ["8aaaab", PATTERN.glass] as const;
const OLIVE = ["6e795d", PATTERN.fabric] as const;
const LINEN = ["d6c8af", PATTERN.fabric] as const;
const BASIN: [number, number][] = [[0.14, 0], [0.2, 0.04], [0.23, 0.115], [0.205, 0.115], [0.162, 0.044], [0, 0.033]];
const SOFA_COLORS: Record<HouseLayout["palette"], string> = {
  warm: "778079", cool: "747d83", tropical: "a29b79", classic: "8c6e60",
};
type Draw = (mesh: HouseMesh, rect: Rect) => void;
type Anchor = "outer" | "middle" | "inner";
type Depth = "front" | "middle" | "back";

function legs(mesh: HouseMesh, { x, z, w, d }: Rect, h: number, material: Surface, y = 0) {
  for (const dx of [0.075, w - 0.115]) {
    for (const dz of [0.075, d - 0.115]) mesh.box(x + dx, y, z + dz, 0.04, h, 0.04, material);
  }
}

function lamp(mesh: HouseMesh, x: number, y: number, z: number) {
  mesh.turned(x, y, z, [[0.1, 0], [0.1, 0.03], [0, 0.03]], METAL);
  mesh.turned(x, y, z, [[0.017, 0], [0.017, 0.29]], METAL, 1, 1, 8);
  mesh.turned(x, y, z, [[0.135, 0.19], [0.095, 0.39], [0, 0.39]], ["f6dfac", PATTERN.fabric]);
}

function bed(mesh: HouseMesh, { x, z, w, d }: Rect, throwColor: Surface) {
  const inset = 0.075;
  legs(mesh, { x, z, w, d }, 0.17, FRAME);
  mesh.box(x, 0.13, z, w, 0.24, d, OAK, 0.035);
  mesh.box(x, 0.16, z + d - 0.10, w, 0.88, 0.095, WALNUT, 0.028);
  mesh.box(x + inset, 0.37, z + 0.035, w - 2 * inset, 0.21, d - 0.15, WHITE, 0.065);
  mesh.box(x + 0.045, 0.53, z + 0.045, w - 0.09, 0.14, d - 0.58, LINEN, 0.065);
  mesh.box(x + 0.04, 0.605, z + 0.29, w - 0.08, 0.075, 0.35, throwColor, 0.025);
  for (const offset of [0.08, w / 2 + 0.035]) {
    mesh.box(x + offset, 0.565, z + d - 0.51, w / 2 - 0.12, 0.14, 0.36, ["f5e8d7", PATTERN.fabric], 0.066);
  }
}

function nightstand(mesh: HouseMesh, rect: Rect) {
  const { x, z, w, d } = rect;
  legs(mesh, rect, 0.15, WALNUT);
  mesh.box(x, 0.13, z, w, 0.42, d, OAK, 0.018);
  for (const y of [0.19, 0.37]) {
    mesh.box(x + 0.026, y, z, w - 0.052, 0.14, 0.024, WALNUT, 0.01);
    mesh.box(x + w / 2 - 0.047, y + 0.055, z - 0.023, 0.094, 0.019, 0.024, METAL, 0.008);
  }
  lamp(mesh, x + w / 2, 0.55, z + d / 2);
}

function cabinet(mesh: HouseMesh, { x, z, w, d }: Rect, height: number, doors: number, modest: boolean) {
  mesh.box(x + 0.025, 0, z + 0.055, w - 0.05, 0.095, d - 0.055, FRAME);
  mesh.box(x, 0.095, z + 0.015, w, height - 0.095, d - 0.015, modest ? OAK : WALNUT, 0.018);
  for (let i = 0; i < doors; i++) {
    const panel = w / doors;
    mesh.box(x + i * panel + 0.018, 0.125, z, panel - 0.036, height - 0.17, 0.023, modest ? WHITE : OAK, 0.008);
    mesh.box(x + (i + 1) * panel - 0.09, height * 0.58, z - 0.024, 0.036, 0.11, 0.03, METAL, 0.008);
  }
}

function sofa(mesh: HouseMesh, rect: Rect, color: Surface) {
  const { x, z, w, d } = rect;
  legs(mesh, rect, 0.16, FRAME);
  mesh.box(x, 0.14, z + 0.025, w, 0.31, d - 0.025, color, 0.055);
  mesh.box(x + 0.07, 0.32, z + d - 0.20, w - 0.14, 0.56, 0.20, color, 0.078);
  for (const at of [x, x + w - 0.19]) mesh.box(at, 0.31, z + 0.045, 0.19, 0.31, d - 0.15, color, 0.06);
  const cushion = (w - 0.40) / 3;
  for (let i = 0; i < 3; i++) {
    const at = x + 0.20 + i * cushion;
    mesh.box(at, 0.40, z + 0.035, cushion - 0.016, 0.135, d - 0.22, color, 0.057);
    mesh.box(at + 0.012, 0.53, z + d - 0.29, cushion - 0.035, 0.285, 0.14, color, 0.052);
  }
  mesh.box(x + 0.24, 0.53, z + d - 0.42, 0.275, 0.28, 0.14, LINEN, 0.055);
  mesh.box(x + w - 0.515, 0.53, z + d - 0.41, 0.275, 0.26, 0.15, OLIVE, 0.055);
}

function table(mesh: HouseMesh, rect: Rect, height: number, material: Surface) {
  legs(mesh, rect, height - 0.06, FRAME);
  mesh.box(rect.x, height - 0.075, rect.z, rect.w, 0.075, rect.d, material, 0.028);
}

function dining(mesh: HouseMesh, { x, z, w, d }: Rect) {
  const top = { x, z: z + 0.46, w, d: d - 0.92 };
  table(mesh, top, 0.76, WALNUT);
  for (const dx of [0.10, w - 0.55]) {
    for (const front of [true, false]) {
      const dz = front ? z : z + d - 0.405;
      const seat = { x: x + dx, z: dz, w: 0.44, d: 0.405 };
      legs(mesh, seat, 0.44, FRAME);
      mesh.box(seat.x, 0.41, dz, seat.w, 0.08, seat.d, LINEN, 0.027);
      const back = front ? dz : dz + 0.36;
      for (const at of [seat.x + 0.025, seat.x + seat.w - 0.06]) mesh.box(at, 0.44, back, 0.035, 0.43, 0.035, FRAME);
      mesh.box(seat.x, 0.67, back, seat.w, 0.20, 0.045, OAK, 0.017);
      mesh.turned(seat.x + 0.22, 0.76, front ? top.z + 0.16 : top.z + top.d - 0.16,
        [[0.075, 0], [0.099, 0.018], [0, 0.018]], CERAMIC);
    }
  }
}

function sink(mesh: HouseMesh, x: number, y: number, z: number, material: Surface = CERAMIC, width = 1.05) {
  mesh.turned(x, y - 0.043, z, BASIN, material, width, 0.75);
  mesh.turned(x, y + 0.011, z, [[0.028, 0], [0, 0.001]], METAL, 1, 1, 8);
  mesh.turned(x, y + 0.001, z + 0.19, [[0.031, 0], [0.023, 0.23], [0, 0.23]], METAL, 1, 1, 8);
  mesh.box(x - 0.02, y + 0.197, z + 0.018, 0.045, 0.037, 0.18, METAL, 0.012);
}

function kitchen(mesh: HouseMesh, rect: Rect, modest: boolean) {
  const { x, z, w, d } = rect;
  const fridge = 0.58;
  const counter = w - fridge - 0.06;
  const stove = 0.58;
  mesh.box(x + w - fridge, 0, z, fridge, 1.74, d, METAL, 0.045);
  for (const [y, height] of [[0.075, 1.07], [1.17, 0.51]]) {
    mesh.box(x + w - fridge + 0.012, y, z - 0.024, fridge - 0.024, height, 0.037, ["bec2c0"], 0.016);
    mesh.box(x + w - fridge + 0.078, y + height - 0.29, z - 0.061, 0.026, 0.19, 0.042, DARK, 0.012);
  }
  const counterWidth = counter - stove;
  const sinkX = x + counterWidth * 0.49;
  const sinkZ = z + d * 0.47;
  const rim = { x: sinkX - 0.169, z: sinkZ - 0.147, w: 0.338, d: 0.294 };
  cabinet(mesh, { x, z, w: counterWidth - 0.013, d }, 0.86, 2, modest);
  for (const slab of [
    { x, z, w: rim.x - x, d: d + 0.02 },
    { x: rim.x + rim.w, z, w: x + counterWidth - rim.x - rim.w, d: d + 0.02 },
    { x: rim.x, z, w: rim.w, d: rim.z - z },
    { x: rim.x, z: rim.z + rim.d, w: rim.w, d: z + d + 0.02 - rim.z - rim.d },
  ]) mesh.box(slab.x, 0.86, slab.z, slab.w, 0.044, slab.d, STONE);
  mesh.box(x, 0.905, z + d - 0.045, counter, 0.26, 0.045, ["e0dacc", PATTERN.tile]);
  sink(mesh, sinkX, 0.906, sinkZ, METAL, 0.84);
  const rangeX = x + counter - stove;
  mesh.box(rangeX, 0, z, stove, 0.92, d, METAL, 0.022);
  mesh.box(rangeX + 0.038, 0.24, z - 0.021, stove - 0.076, 0.48, 0.033, DARK, 0.022);
  mesh.box(rangeX + 0.071, 0.62, z - 0.043, stove - 0.142, 0.026, 0.045, METAL, 0.008);
  for (const dx of [0.15, 0.42]) {
    for (const dz of [0.18, 0.43]) mesh.turned(rangeX + dx, 0.92, z + dz, [[0.092, 0], [0.082, 0.021], [0, 0.021]], DARK);
  }
}

function toilet(mesh: HouseMesh, { x, z, w, d }: Rect) {
  mesh.box(x + 0.03, 0.36, z + d - 0.21, w - 0.06, 0.45, 0.20, CERAMIC, 0.042);
  mesh.turned(x + w / 2, 0, z + 0.28,
    [[0.14, 0], [0.12, 0.19], [0.21, 0.33], [0.22, 0.414], [0.185, 0.424], [0.136, 0.31], [0, 0.31]], CERAMIC, 0.9, 1.2);
  mesh.turned(x + w / 2, 0.81, z + d - 0.12, [[0.029, 0], [0, 0.014]], METAL, 1, 1, 8);
}

function shower(mesh: HouseMesh, { x, z, w, d }: Rect) {
  mesh.box(x, 0, z, w, 0.085, d, CERAMIC, 0.015);
  mesh.box(x + 0.03, 0.07, z + 0.03, w - 0.06, 0.02, d - 0.06, ["b6c2bb", PATTERN.tile]);
  mesh.box(x, 0.087, z, 0.023, 1.17, d, GLASS);
  mesh.box(x, 1.257, z, 0.026, 0.03, d, METAL);
  mesh.box(x, 0.087, z + d - 0.028, w, 1.17, 0.023, GLASS);
  mesh.box(x, 1.257, z + d - 0.029, w, 0.03, 0.029, METAL);
  mesh.box(x + w - 0.17, 0.53, z + d - 0.06, 0.028, 0.74, 0.04, METAL, 0.01);
  mesh.turned(x + w - 0.15, 1.25, z + d - 0.18, [[0.097, 0], [0.071, 0.027], [0, 0.027]], METAL);
  mesh.turned(x + w * 0.55, 0.09, z + d * 0.55, [[0.042, 0], [0, 0.006]], METAL);
}

interface Furnishing { name: string; rect: Rect; draw: Draw }

/** Pack whole assets and reserve the entrance swing before emitting any geometry. */
export function furnishRoom(room: Room, layout: HouseLayout) {
  const placed: Furnishing[] = [];
  const missing: string[] = [];
  function place(name: string, w: number, d: number, xAnchor: Anchor, zAnchor: Depth, draw: Draw) {
    const margin = 0.085;
    const xTravel = room.w - w - margin * 2;
    const zTravel = room.d - d - margin * 2;
    const outer = room.side === "left" ? 0 : 1;
    const fx = xAnchor === "middle" ? 0.5 : xAnchor === "outer" ? outer : 1 - outer;
    const fz = zAnchor === "middle" ? 0.5 : zAnchor === "back" ? 1 : 0;
    const fractions = (span: number, preferred: number) => {
      const steps = Math.max(1, Math.min(12, Math.ceil(span / 0.16)));
      return [...new Set([preferred, ...Array.from({ length: steps + 1 }, (_, i) => i / steps)])];
    };
    const xs = fractions(xTravel, fx);
    const zs = fractions(zTravel, fz);
    const slots = xs.flatMap(xx => zs.map(zz => ({ xx, zz })))
      .sort((a, b) => Math.hypot(a.xx - fx, a.zz - fz) - Math.hypot(b.xx - fx, b.zz - fz));
    if (xTravel >= 0 && zTravel >= 0) {
      for (const { xx, zz } of slots) {
        const rect = { x: room.x + margin + xx * xTravel, z: room.z + margin + zz * zTravel, w, d };
        const padded = { x: rect.x - 0.065, z: rect.z - 0.065, w: w + 0.13, d: d + 0.13 };
        if (!contains(room, padded) || overlaps(room.clearance, padded) || placed.some(item => overlaps(item.rect, padded))) continue;
        if (room.openToPrevious && zz * zTravel < 0.28 && Math.abs(xx - 0.5) < 0.34) continue;
        placed.push({ name, rect, draw });
        return;
      }
    }
    missing.push(name);
  }
  const wardrobe: Draw = (mesh, rect) => cabinet(mesh, rect, 1.62, 2, layout.modest);
  const compact = room.w < 3.1 || room.d < 3.05;

  switch (room.kind) {
    case "bedroom":
      place("bed", compact ? 1.27 : 1.65, 1.98, "middle", "back", (mesh, rect) => {
        const colors = ["6e795d", "9a7768", "72868e"];
        const index = Number(room.id.slice(-1)) || 0;
        bed(mesh, rect, [colors[index % colors.length], PATTERN.fabric]);
      });
      place("wardrobe", compact ? 0.82 : 1.14, 0.45, "outer", "front", wardrobe);
      place("bedside table and lamp", 0.36, 0.34, "outer", "back", nightstand);
      place("second bedside table and lamp", 0.36, 0.34, "inner", "back", nightstand);
      break;
    case "living":
      place("sofa", compact ? 1.77 : 2.22, 0.83, "middle", "back", (mesh, rect) =>
        sofa(mesh, rect, [SOFA_COLORS[layout.palette], PATTERN.fabric]));
      place("entertainment cabinet and TV", 1.39, 0.34, "outer", "front", (mesh, rect) => {
        cabinet(mesh, rect, 0.45, 3, layout.modest);
        const x = rect.x + 0.12;
        mesh.box(x, 0.45, rect.z + 0.11, rect.w - 0.24, 0.037, 0.14, DARK);
        mesh.box(x, 0.48, rect.z + 0.18, rect.w - 0.24, 0.68, 0.06, DARK, 0.017);
        mesh.box(x + 0.026, 0.51, rect.z + 0.238, rect.w - 0.292, 0.618, 0.008, ["53666d", PATTERN.glass]);
      });
      place("coffee table", 0.84, 0.49, "middle", "middle", (mesh, rect) => table(mesh, rect, 0.43, STONE));
      break;
    case "kitchen":
      place("kitchen cabinets, counter, sink, stove and refrigerator", Math.min(3.50, room.w - 0.25), 0.64, "middle", "back",
        (mesh, rect) => kitchen(mesh, rect, layout.modest));
      break;
    case "dining":
      place("dining table and four chairs", compact ? 1.21 : 1.49, 1.75, "middle", "middle", dining);
      break;
    case "bathroom":
      place("walk-in shower", 0.76, 0.76, "outer", "back", shower);
      place("toilet", 0.44, 0.63, "inner", "back", toilet);
      place("sink and bathroom vanity", 0.54, 0.44, "outer", "front", (mesh, rect) => {
        cabinet(mesh, rect, 0.76, 1, layout.modest);
        sink(mesh, rect.x + rect.w / 2, 0.808, rect.z + 0.16, CERAMIC, 0.9);
      });
      break;
    case "study":
      place("desk and stool", 1.07, 0.96, "middle", "back", (mesh, rect) => {
        table(mesh, { ...rect, z: rect.z + 0.44, d: 0.52 }, 0.76, OAK);
        lamp(mesh, rect.x + 0.86, 0.76, rect.z + 0.73);
        const seat = { x: rect.x + 0.32, z: rect.z, w: 0.43, d: 0.38 };
        legs(mesh, seat, 0.43, FRAME);
        mesh.box(seat.x, 0.40, seat.z, seat.w, 0.084, seat.d, OLIVE, 0.042);
      });
      break;
    case "laundry":
      place("washing machine", 0.63, 0.64, "outer", "back", (mesh, { x, z, w, d }) => {
        mesh.box(x, 0, z + 0.035, w, 0.86, d - 0.035, WHITE, 0.03);
        const center = x + w * 0.5;
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8;
          const b = (i + 1) * Math.PI / 8;
          mesh.triangle([center, 0.43, z], [center + 0.218 * Math.cos(b), 0.43 + 0.218 * Math.sin(b), z],
            [center + 0.218 * Math.cos(a), 0.43 + 0.218 * Math.sin(a), z], GLASS, [0, 0, -1]);
        }
        mesh.box(x + 0.065, 0.73, z + 0.026, 0.23, 0.053, 0.03, DARK, 0.011);
      });
      break;
    case "storage":
    case "utility":
      place("storage cabinet", 0.82, 0.43, "outer", "back", wardrobe);
      break;
  }
  return { placed, missing };
}

export function vehicle(mesh: HouseMesh, x: number, z: number, index: number) {
  const paint: Surface = [index % 2 === 0 ? "778c90" : "938c81"];
  for (const side of [x, x + 1.64]) {
    for (const axle of [z + 0.75, z + 3.15]) {
      mesh.turned(side, 0.32, axle, [[0, 0], [0.29, 0], [0.32, 0.04], [0.32, 0.19], [0.29, 0.23], [0, 0.23]],
        DARK, 1, 1, 14, "x");
      mesh.turned(side + (side === x ? -0.008 : 0.237), 0.32, axle, [[0.157, 0], [0, 0.001]], METAL, 1, 1, 12, "x");
    }
  }
  mesh.box(x + 0.06, 0.28, z, 1.75, 0.48, 3.89, paint, 0.22);
  mesh.box(x + 0.13, 0.63, z + 0.09, 1.61, 0.26, 1.12, paint, 0.10);
  mesh.box(x + 0.14, 0.64, z + 2.79, 1.59, 0.27, 1.02, paint, 0.11);
  mesh.box(x + 0.155, 0.72, z + 1.12, 1.58, 0.58, 1.86, ["40555f", PATTERN.glass], 0.24);
  mesh.box(x + 0.24, 1.22, z + 1.42, 1.41, 0.13, 1.23, paint, 0.06);
  for (const frontX of [x + 0.20, x + 1.34]) {
    mesh.box(frontX, 0.60, z, 0.31, 0.11, 0.10, WHITE, 0.046);
    mesh.box(frontX, 0.62, z + 3.80, 0.31, 0.11, 0.095, ["96483d"], 0.038);
  }
  mesh.box(x + 0.51, 0.48, z - 0.007, 0.84, 0.105, 0.055, DARK, 0.025);
}

export function planter(mesh: HouseMesh, x: number, z: number) {
  mesh.turned(x, 0, z, [[0.18, 0], [0.24, 0.32], [0.255, 0.35], [0.202, 0.35], [0.18, 0.28], [0, 0.28]], STONE);
  const colors = ["54684b", "6e8355", "899264"] as const;
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996;
    const r = 0.11 + (i % 5) * 0.042;
    const tip: [number, number, number] = [x + Math.cos(a) * r, 0.54 + (i % 4) * 0.095, z + Math.sin(a) * r];
    const base: [number, number, number] = [x, 0.3, z];
    const mid: [number, number, number] = [(x + tip[0]) / 2, tip[1] - 0.015, (z + tip[2]) / 2];
    for (const side of [-1, 1]) {
      const edge: [number, number, number] = [mid[0] + side * Math.sin(a) * 0.087, mid[1] - 0.03, mid[2] - side * Math.cos(a) * 0.087];
      mesh.triangle(base, mid, edge, [colors[i % 3]], [0, 1, 0]);
      mesh.triangle(mid, tip, edge, [colors[(i + 1) % 3]], [0, 1, 0]);
    }
  }
}

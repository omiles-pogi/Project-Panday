import type { HouseModelPlan } from "@/types/plan";

export interface Rect { x: number; z: number; w: number; d: number }
export const OUTER_WALL = 0.18;
export const PARTITION = 0.13;
export const STOREY = 3;
export const DOOR_WIDTH = 0.86;
const HALL = 1.16;
const STAIR_DEPTH = 3.94;
const NEAR = 0.001;

export const ROOM_NAMES = {
  living: "Living room", kitchen: "Kitchen", dining: "Dining area", bedroom: "Bedroom", bathroom: "Bathroom",
  study: "Study", laundry: "Laundry", storage: "Storage", utility: "Utility room", stairs: "Stairs", flex: "Flexible space",
} as const;
export type RoomKind = keyof typeof ROOM_NAMES;
export interface Room extends Rect {
  id: string;
  kind: RoomKind;
  side: "left" | "right";
  doorZ: number;
  clearance: Rect;
  openToPrevious: boolean;
}
export interface HouseFloor { rooms: Room[]; hall: Rect }
export interface HouseLayout {
  width: number;
  depth: number;
  floors: HouseFloor[];
  lot: Rect;
  garage?: Rect;
  porch?: Rect;
  parking: number;
  measuredLot: boolean;
  finish: "wood" | "tile" | "concrete";
  palette: "warm" | "cool" | "tropical" | "classic";
  modest: boolean;
  pitched: boolean;
}

const MINIMUM: Record<RoomKind, [width: number, depth: number]> = {
  living: [2.8, 2.95], kitchen: [2.15, 2.28], dining: [2.35, 2.35], bedroom: [2.5, 2.68], bathroom: [1.66, 2.08],
  study: [1.85, 2.0], laundry: [1.52, 1.7], storage: [1.35, 1.5], utility: [1.45, 1.65], stairs: [1.85, STAIR_DEPTH], flex: [2, 2.05],
};

export const overlaps = (a: Rect, b: Rect) => a.x + a.w > b.x + NEAR && b.x + b.w > a.x + NEAR
  && a.z + a.d > b.z + NEAR && b.z + b.d > a.z + NEAR;
export const contains = (outer: Rect, inner: Rect) => inner.w > 0 && inner.d > 0 && inner.x >= outer.x - NEAR
  && inner.z >= outer.z - NEAR && inner.x + inner.w <= outer.x + outer.w + NEAR && inner.z + inner.d <= outer.z + outer.d + NEAR;

function program(plan: HouseModelPlan, preferUpper: boolean) {
  const levels = Array.from({ length: plan.floors }, (): RoomKind[] => []);
  levels[0].push("living", "dining", "kitchen");
  for (let i = 0; i < plan.bedrooms; i++) {
    const level = levels.length === 1 ? 0 : preferUpper ? 1 + i % (levels.length - 1) : (i + 1) % levels.length;
    levels[level].push("bedroom");
  }
  for (let i = 0; i < plan.bathrooms; i++) levels[i % levels.length].push("bathroom");
  const extras = plan.layoutBrief?.extraSpaces;
  for (const space of new Set(Array.isArray(extras) ? extras : [])) {
    if (space === "study") levels[Math.min(1, levels.length - 1)].push(space);
    if (space === "laundry" || space === "storage" || space === "utility") levels[0].push(space);
  }
  return levels.map(rooms => rooms.length ? rooms : ["flex" as const]);
}

function allocate(rooms: RoomKind[], capacities: [number, number], laneWidths: [number, number], stairs: boolean, open: boolean) {
  const lanes: [RoomKind[], RoomKind[]] = [[], stairs ? ["stairs"] : []];
  const remaining = [...capacities];
  if (stairs) {
    if (laneWidths[1] < MINIMUM.stairs[0]) return null;
    remaining[1] -= STAIR_DEPTH + PARTITION;
  }
  const groups: RoomKind[][] = rooms.filter(kind => !open || (kind !== "living" && kind !== "dining")).map(kind => [kind]);
  if (open && rooms.includes("living")) groups.unshift(["living", "dining"]);
  const length = (group: RoomKind[]) => group.reduce((sum, kind) => sum + MINIMUM[kind][1] + PARTITION, 0);
  groups.sort((a, b) => length(b) - length(a));
  if (groups.reduce((sum, group) => sum + length(group), 0) > remaining[0] + remaining[1] + NEAR) return null;
  const failed = new Set<string>();

  // Try the room program against both corridor sides with remaining space and required clear widths.
  function fit(index: number): boolean {
    if (index === groups.length) return true;
    const key = `${index}:${Math.round(remaining[0] * 10000)}`;
    if (failed.has(key)) return false;
    const group = groups[index];
    const required = length(group);
    const order = remaining[0] >= remaining[1] ? [0, 1] as const : [1, 0] as const;
    for (const side of order) {
      if (remaining[side] + NEAR < required || group.some(kind => MINIMUM[kind][0] > laneWidths[side])) continue;
      remaining[side] -= required;
      lanes[side].push(...group);
      if (fit(index + 1)) return true;
      lanes[side].splice(-group.length);
      remaining[side] += required;
    }
    failed.add(key);
    return false;
  }
  return fit(0) ? lanes : null;
}

function makeFloor(width: number, depth: number, ratio: number, rooms: RoomKind[], floor: number, stairs: boolean, open: boolean): HouseFloor | null {
  const spaceDepth = depth - 2 * OUTER_WALL;
  const available = width - 2 * OUTER_WALL - HALL - 2 * PARTITION;
  const laneWidths: [number, number] = [available * ratio, available * (1 - ratio)];
  const hallX = OUTER_WALL + laneWidths[0] + PARTITION;
  const hall = { x: hallX, z: 0, w: HALL, d: depth };
  const lanes = allocate(rooms, [spaceDepth + PARTITION, spaceDepth + PARTITION], laneWidths, stairs, open);
  if (!lanes) return null;

  const placements: Room[] = [];
  lanes.forEach((lane, index) => {
    if (!lane.length) return;
    const side = index === 0 ? "left" : "right";
    const x = index === 0 ? OUTER_WALL : hall.x + hall.w + PARTITION;
    const w = laneWidths[index];
    const minimum = lane.reduce((sum, kind) => sum + MINIMUM[kind][1], 0) + (lane.length - 1) * PARTITION;
    const spare = Math.max(0, spaceDepth - minimum);
    const weight = (kind: RoomKind) => kind === "stairs" ? 0 : ["bathroom", "laundry", "utility", "storage"].includes(kind) ? 0.48 : 1;
    const stretch = lane.reduce((sum, kind) => sum + weight(kind), 0);
    let z = OUTER_WALL;
    lane.forEach((kind, i) => {
      const d = MINIMUM[kind][1] + (stretch ? spare * weight(kind) / stretch : 0);
      const doorZ = z + 0.23;
      placements.push({
        id: `f${floor}-${side}-${i}`, kind, side, x, z, w, d, doorZ,
        openToPrevious: open && kind === "dining" && lane[i - 1] === "living",
        clearance: { x: side === "left" ? x + w - 0.98 : x, z: doorZ - 0.04, w: 0.98, d: DOOR_WIDTH + 0.14 },
      });
      z += d + PARTITION;
    });
  });

  // If an entire side is free, keep an open flexible room on that floor.
  const used = new Set(placements.map(room => room.side));
  if (used.size < 2) {
    const index = used.has("left") ? 1 : 0;
    const x = index === 0 ? OUTER_WALL : hall.x + hall.w + PARTITION;
    const w = laneWidths[index];
    placements.push({ id: `f${floor}-flex`, kind: "flex", side: index ? "right" : "left", x, z: OUTER_WALL, w, d: spaceDepth, doorZ: OUTER_WALL + 0.23, openToPrevious: false,
      clearance: { x: index ? x : x + w - 0.98, z: OUTER_WALL + 0.19, w: 0.98, d: DOOR_WIDTH + 0.14 } });
  }
  return { rooms: placements, hall };
}

export function validateHouseLayout(layout: HouseLayout): boolean {
  const house = { x: 0, z: 0, w: layout.width, d: layout.depth };
  if (!contains(layout.lot, house) || (layout.garage && (!contains(layout.lot, layout.garage) || overlaps(house, layout.garage)))
    || (layout.porch && (!contains(layout.lot, layout.porch) || overlaps(house, layout.porch) || (layout.garage && overlaps(layout.garage, layout.porch))))) return false;
  const stair = layout.floors[0]?.rooms.find(room => room.kind === "stairs");
  if (layout.floors.length > 1 && (!stair || !layout.floors.every(floor =>
    floor.rooms.some(room => room.kind === "stairs" && room.x === stair.x && room.z === stair.z && room.w === stair.w && room.d === stair.d)))) return false;
  return layout.floors.length > 0 && layout.floors.every(({ rooms, hall }) => contains(house, hall) && rooms.every((room, index) => {
    const atHall = room.side === "left" ? hall.x - room.x - room.w : room.x - hall.x - hall.w;
    return contains(house, room) && contains(room, room.clearance) && Math.abs(atHall - PARTITION) < NEAR
      && room.w + NEAR >= MINIMUM[room.kind][0] && room.d + NEAR >= MINIMUM[room.kind][1]
      && room.doorZ >= room.z && room.doorZ + DOOR_WIDTH <= room.z + room.d
      && !rooms.slice(index + 1).some(other => overlaps(room, other));
  }));
}

export function buildHouseLayout(plan: HouseModelPlan): HouseLayout | null {
  const { areaSqm, floors, budget = 0 } = plan;
  const parking = plan.garageCars ?? 0;
  if (!Number.isFinite(areaSqm) || areaSqm <= 0 || !Number.isInteger(floors) || floors < 1 || floors > 8
    || ![plan.bedrooms, plan.bathrooms, parking].every(count => Number.isInteger(count) && count >= 0 && count <= 12)) return null;
  const brief = plan.layoutBrief;
  const lotWidth = Number(brief?.lotWidthM) || 0;
  const lotDepth = Number(brief?.lotDepthM) || 0;
  const openPlan = brief?.openPlan ?? /\bopen[- ]plan\b/i.test(plan.interiorConcept ?? "");
  const style = `${plan.designStyle ?? ""} ${plan.interiorConcept ?? ""}`;
  const palette = /industrial|monochrome|cool/i.test(style) ? "cool"
    : /tropical|coastal|breezy/i.test(style) ? "tropical"
    : /traditional|classic|colonial/i.test(style) ? "classic" : "warm";
  const floorArea = areaSqm / floors;
  const parkingWidth = parking ? parking * 2.9 + 0.5 : 0;
  const garageDepth = 5.7;
  const porchDepth = Array.isArray(brief?.extraSpaces) && brief.extraSpaces.includes("porch") ? 1.35 : 0;
  const programs = floors > 1 ? [program(plan, true), program(plan, false)] : [program(plan, false)];
  const rooms = programs[0].flat().length;
  if (rooms > 36) return null;

  const preference = lotWidth && lotDepth ? Math.min(1.65, Math.max(0.64, lotWidth / lotDepth)) : 1.26;
  const widths = Array.from(new Set([Math.sqrt(floorArea * preference), lotWidth || 0, lotWidth - parkingWidth,
    lotDepth > porchDepth ? floorArea / (lotDepth - porchDepth) : 0, ...Array.from({ length: 55 }, (_, i) => Math.sqrt(floorArea * (0.28 + i * 0.065)))]))
    .filter(w => w > 0).sort((a, b) => Math.abs(Math.log(a * a / floorArea / preference)) - Math.abs(Math.log(b * b / floorArea / preference)));

  for (const width of widths) {
    const depth = floorArea / width;
    if ((lotWidth && width > lotWidth + NEAR) || (lotDepth && depth + porchDepth > lotDepth + NEAR)) continue;

    for (const ratio of [0.5, 0.46, 0.54, 0.41, 0.59, 0.37, 0.63]) {
      const floorPlans = programs.map(levels => levels.map((level, index) =>
        makeFloor(width, depth, ratio, level, index, floors > 1, openPlan)))
        .find((arrangements): arrangements is HouseFloor[] => arrangements.every(floor => floor !== null));
      if (!floorPlans) continue;
      const hall = floorPlans[0].hall;
      const garageOptions = parking ? [
        { x: width, z: 0, w: parkingWidth, d: garageDepth },
        { x: 0, z: -garageDepth, w: parkingWidth, d: garageDepth },
      ] : [undefined];
      const porch = porchDepth ? { x: hall.x - 0.20, z: -porchDepth, w: hall.w + 0.40, d: porchDepth } : undefined;

      for (const garage of garageOptions) {
        if (garage && garage.z < 0 && garage.x + garage.w > hall.x - 0.25) continue;
        const maxX = Math.max(width, garage ? garage.x + garage.w : 0);
        const front = Math.min(-porchDepth, garage?.z ?? 0);
        const far = Math.max(depth, garage ? garage.z + garage.d : 0);
        const totalDepth = far - front;
        if ((lotWidth && maxX > lotWidth + NEAR) || (lotDepth && totalDepth > lotDepth + NEAR)) continue;
        const lot = {
          x: -(lotWidth ? Math.max(0, (lotWidth - maxX) / 2) : 1.25),
          z: front - (lotDepth ? Math.min(2, Math.max(0, (lotDepth - totalDepth) / 2)) : 1.65),
          w: lotWidth || maxX + 2.5, d: lotDepth || totalDepth + 2.8,
        };
        const preferenceText = `${plan.interiorConcept ?? ""} ${plan.materials?.map(line => line.material).join(" ") ?? ""}`;
        const finish = brief?.floorFinish === "wood" || brief?.floorFinish === "tile" || brief?.floorFinish === "concrete"
          ? brief.floorFinish : /\b(tiles?|porcelain|ceramic)\b/i.test(preferenceText) ? "tile" : /polished concrete/i.test(preferenceText) ? "concrete" : "wood";
        const layout: HouseLayout = { width, depth, floors: floorPlans, lot, garage, porch, parking, measuredLot: lotWidth > 0 && lotDepth > 0,
          finish, palette,
          modest: budget > 0 && budget / areaSqm < 19000,
          pitched: /pitched|gable|sloped|hipped/i.test(plan.exteriorConcept ?? "") && !/flat roof|roof deck/i.test(plan.exteriorConcept ?? ""),
        };
        if (validateHouseLayout(layout)) return layout;
      }
    }
  }
  return null;
}

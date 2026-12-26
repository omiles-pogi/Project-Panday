import type { HouseModelPlan } from "@/types/plan";

type Point = [x: number, y: number, z: number];
type Polygon = { points: Point[]; color: string };
type Face = Polygon & { id: string; normal: Point; details?: Polygon[] };
type ModelPlan = Pick<HouseModelPlan, "areaSqm" | "floors" | "garageCars" | "designStyle" | "exteriorConcept">;

export interface HouseModel {
  faces: Face[];
  center: Point;
  span: number;
  height: number;
}

export interface HouseCamera {
  azimuth: number;
  elevation: number;
  zoom: number;
}

export const HOUSE_CAMERA: HouseCamera = { azimuth: 0.62, elevation: 0.44, zoom: 1 };
export const HOUSE_VIEWPORT = { width: 560, height: 380 };

const STOREY_HEIGHT = 3;
const WALLS = { front: "#f4ede1", right: "#cfc5b7", back: "#dcd3c6", left: "#e7dfd3" };
const GLASS = "#546f76";
const TRIM = "#72675b";

function panel(at: (u: number, v: number) => Point, x: number, y: number, w: number, h: number, color: string): Polygon {
  return { points: [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)], color };
}

function windowPanels(at: (u: number, v: number) => Point, u: number, y: number, w: number, h: number): Polygon[] {
  return [
    panel(at, u, y, w, h, TRIM),
    panel(at, u + 0.08, y + 0.08, w - 0.16, h - 0.16, GLASS),
    panel(at, u + 0.12, y + h * 0.7, w - 0.24, h * 0.22, "#91a8a7"),
    panel(at, u + w / 2 - 0.025, y + 0.05, 0.05, h - 0.1, TRIM),
  ];
}

function box(id: string, x: number, y: number, z: number, width: number, height: number, depth: number, color: string): Face[] {
  const right = x + width;
  const top = y + height;
  const front = z + depth;
  return [
    { id: `${id}-front`, normal: [0, 0, 1], points: [[x, y, front], [right, y, front], [right, top, front], [x, top, front]], color },
    { id: `${id}-right`, normal: [1, 0, 0], points: [[right, y, front], [right, y, z], [right, top, z], [right, top, front]], color },
    { id: `${id}-back`, normal: [0, 0, -1], points: [[right, y, z], [x, y, z], [x, top, z], [right, top, z]], color },
    { id: `${id}-left`, normal: [-1, 0, 0], points: [[x, y, z], [x, y, front], [x, top, front], [x, top, z]], color },
    { id: `${id}-top`, normal: [0, 1, 0], points: [[x, top, front], [right, top, front], [right, top, z], [x, top, z]], color },
  ];
}

export function buildHouseModel(plan: ModelPlan): HouseModel {
  const floors = Math.max(1, Math.round(plan.floors));
  // Floor area is the total for the house. Use a rectangular footprint and an attached garage concept.
  const footprint = Math.max(12, plan.areaSqm / floors);
  const width = Math.sqrt(footprint * 1.18);
  const depth = footprint / width;
  const height = floors * STOREY_HEIGHT;
  const left = -width / 2;
  const right = width / 2;
  const front = depth / 2;
  const back = -front;
  const cars = Math.min(10, Math.max(0, Math.round(plan.garageCars ?? 0)));
  const garageWidth = cars ? 2.85 * cars + 0.55 : 0;
  const [frontWall, rightWall, backWall, leftWall] = box("house", left, 0, back, width, height, depth, WALLS.front);

  const walls = [
    { face: frontWall, color: WALLS.front, at: (u: number, y: number): Point => [left + u, y, front], span: width, bays: 3 },
    { face: rightWall, color: WALLS.right, at: (u: number, y: number): Point => [right, y, front - u], span: depth, bays: 2 },
    { face: backWall, color: WALLS.back, at: (u: number, y: number): Point => [right - u, y, back], span: width, bays: 3 },
    { face: leftWall, color: WALLS.left, at: (u: number, y: number): Point => [left, y, back + u], span: depth, bays: 2 },
  ];

  for (const { face, color, at, span, bays } of walls) {
    face.color = color;
    const details: Polygon[] = [];
    const bayWidth = span / bays;
    const glassWidth = Math.min(2.25, bayWidth * 0.7);
    // Keep very tall concepts inexpensive to render on a phone.
    const step = Math.max(1, Math.ceil(floors / 16));
    for (let level = 0; level < floors; level += step) {
      for (let bay = 0; bay < bays; bay++) {
        const start = (bay + 0.5) * bayWidth - glassWidth / 2;
        if (level === 0 && bay === 1 && (face === frontWall || face === backWall)) {
          const doorWidth = Math.min(1.2, glassWidth);
          details.push(panel(at, (bay + 0.5) * bayWidth - doorWidth / 2, 0.03, doorWidth, 2.28, "#986b47"));
        } else {
          details.push(...windowPanels(at, start, level * STOREY_HEIGHT + 0.91, glassWidth, 1.43));
        }
      }
      if (level > 0) details.push(panel(at, 0, level * STOREY_HEIGHT - 0.06, span, 0.08, "#b7ab99"));
    }
    face.details = details;
  }

  const overhang = 0.23;
  const exterior = plan.exteriorConcept ?? "";
  const pitched = !/\b(flat roof|roof deck|parapet)\b/i.test(exterior)
    && (/\b(gable|pitched|hipped|sloped)\b/i.test(exterior) || !/modern|contemporary|minimalist/i.test(plan.designStyle ?? ""));
  const roofHeight = pitched ? Math.min(2.3, width * 0.24) : 0.28;
  const roof = box("roof", left - overhang, height, back - overhang, width + 2 * overhang, 0.28, depth + 2 * overhang, "#625b51");
  if (pitched) {
    roof.pop();
    const ridge = height + roofHeight;
    roof.push(
      { id: "gable-front", normal: [0, 0, 1], color: WALLS.front, points: [[left - overhang, height + 0.28, front + overhang], [right + overhang, height + 0.28, front + overhang], [0, ridge, front + overhang]] },
      { id: "gable-back", normal: [0, 0, -1], color: WALLS.back, points: [[right + overhang, height + 0.28, back - overhang], [left - overhang, height + 0.28, back - overhang], [0, ridge, back - overhang]] },
      { id: "roof-left-slope", normal: [-0.45, 1, 0], color: "#777467", points: [[left - overhang, height + 0.28, back - overhang], [left - overhang, height + 0.28, front + overhang], [0, ridge, front + overhang], [0, ridge, back - overhang]] },
      { id: "roof-right-slope", normal: [0.45, 1, 0], color: "#57574f", points: [[0, ridge, back - overhang], [0, ridge, front + overhang], [right + overhang, height + 0.28, front + overhang], [right + overhang, height + 0.28, back - overhang]] },
    );
  }

  const faces = [frontWall, rightWall, backWall, leftWall, ...roof];
  if (garageWidth) {
    const garage = box("garage", right, 0, front - 5.6, garageWidth, 2.78, 5.6, "#d8ccbb");
    const at = (u: number, y: number): Point => [right + u, y, front];
    garage[0].details = [panel(at, 0.25, 0.02, garageWidth - 0.5, 2.16, "#625b51")];
    for (let row = 1; row <= 6; row++) garage[0].details.push(panel(at, 0.26, row * 0.3, garageWidth - 0.52, 0.026, "#9c9182"));
    faces.push(...garage, ...box("garage-roof", right, 2.78, front - 5.76, garageWidth + 0.16, 0.17, 5.92, "#716b5c"));
  }

  const groundBack = Math.min(back, garageWidth ? front - 5.6 : back) - 1.1;
  const groundFront = front + 1.9;
  const groundWidth = width + garageWidth + 2.4;
  const groundDepth = groundFront - groundBack;
  const ground = box("lot", left - 1.2, -0.24, groundBack, groundWidth, 0.24, groundDepth, "#afbaa4");
  ground[4].color = "#cbd5bf";
  ground[4].details = [panel((x, z) => [x, 0, z], -0.75, front, 1.5, groundFront - front, "#dcd5c9")];
  if (garageWidth) ground[4].details.push(panel((x, z) => [x, 0, z], right + 0.25, front, garageWidth - 0.5, groundFront - front, "#dcd5c9"));

  return { faces: [...ground, ...faces], center: [garageWidth / 2, (height + roofHeight) * 0.46, 0], span: Math.hypot(groundWidth, groundDepth), height: height + roofHeight };
}

export function projectHouseModel(model: HouseModel, camera: HouseCamera) {
  const { width, height } = HOUSE_VIEWPORT;
  const sin = Math.sin(camera.azimuth);
  const cos = Math.cos(camera.azimuth);
  const up = Math.sin(camera.elevation);
  const horizontal = Math.cos(camera.elevation);
  const direction: Point = [sin * horizontal, up, cos * horizontal];
  const dot = ([x, y, z]: Point) => x * direction[0] + y * direction[1] + z * direction[2];
  const scale = camera.zoom * Math.min((width - 44) / model.span, (height - 42) / (model.height + model.span * 0.64));

  const project = ([x, y, z]: Point) => {
    const dx = x - model.center[0];
    const dy = y - model.center[1];
    const dz = z - model.center[2];
    const across = dx * cos - dz * sin;
    const vertical = dy * horizontal - (dx * sin + dz * cos) * up;
    return `${(width / 2 + across * scale).toFixed(2)},${(height / 2 - vertical * scale).toFixed(2)}`;
  };

  const projectPolygon = ({ points, color }: Polygon) => ({ points: points.map(project).join(" "), color });
  return model.faces
    .filter(face => dot(face.normal) > 0.001)
    .map(face => ({ face, depth: face.points.reduce((sum, point) => sum + dot(point), 0) / face.points.length }))
    .sort((a, b) => {
      // Draw the ground before any building face, even when its front edge is closer to the camera.
      const groundOrder = Number(b.face.id.startsWith("lot-")) - Number(a.face.id.startsWith("lot-"));
      return groundOrder || a.depth - b.depth;
    })
    .map(({ face }) => ({ id: face.id, ...projectPolygon(face), details: face.details?.map(projectPolygon) ?? [] }));
}

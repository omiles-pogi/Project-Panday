import type { Rect } from "./houseLayout";

type Point = [number, number, number];
type UV = [number, number];
export type Surface = readonly [color: string, pattern?: number];
export const PATTERN = { plain: 0, wood: 1, tile: 2, fabric: 3, stone: 4, shadow: 5, glass: 6 } as const;
export const STRIDE = 12;
const UVS: UV[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AXES = [0, 1, 2] as const;

function normal(a: Point, b: Point, c: Point): Point {
  const [x, y, z] = b.map((v, i) => v - a[i]);
  const [u, v, w] = c.map((v, i) => v - a[i]);
  const n: Point = [y * w - z * v, z * u - x * w, x * v - y * u];
  const len = Math.hypot(...n) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

/** Small original architectural assets. One interleaved buffer per visibility layer. */
export class HouseMesh {
  private vertices: number[] = [];
  private colors = new Map<string, Point>();

  private vertex(point: Point, direction: Point, [hex, pattern = 0]: Surface, uv: UV) {
    let color = this.colors.get(hex);
    if (!color) {
      color = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255) as Point;
      this.colors.set(hex, color);
    }
    this.vertices.push(...point, ...direction, ...color, ...uv, pattern);
  }

  triangle(a: Point, b: Point, c: Point, material: Surface, direction = normal(a, b, c)) {
    this.vertex(a, direction, material, UVS[0]);
    this.vertex(b, direction, material, UVS[1]);
    this.vertex(c, direction, material, UVS[2]);
  }

  quad(a: Point, b: Point, c: Point, d: Point, material: Surface, direction = normal(a, b, c)) {
    this.triangle(a, b, c, material, direction);
    this.vertex(a, direction, material, UVS[0]);
    this.vertex(c, direction, material, UVS[2]);
    this.vertex(d, direction, material, UVS[3]);
  }

  plane({ x, z, w, d }: Rect, y: number, material: Surface) {
    this.quad([x, y, z], [x, y, z + d], [x + w, y, z + d], [x + w, y, z], material, [0, 1, 0]);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, material: Surface, bevel = 0) {
    if (Math.min(w, h, d) <= 0) return;
    const sizes = [w, h, d];
    const origin = [x, y, z];
    const radius = Math.min(bevel, Math.min(...sizes) * 0.47);
    for (const axis of AXES) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const us = radius ? [0, radius, sizes[u] - radius, sizes[u]] : [0, sizes[u]];
      const vs = radius ? [0, radius, sizes[v] - radius, sizes[v]] : [0, sizes[v]];
      for (const side of [-1, 1]) {
        const point = (a: number, b: number) => {
          const local: Point = [0, 0, 0];
          local[axis] = side < 0 ? 0 : sizes[axis];
          local[u] = a;
          local[v] = b;
          if (!radius) return local.map((n, i) => n + origin[i]) as Point;
          const core = local.map((n, i) => Math.max(radius, Math.min(sizes[i] - radius, n)));
          const offset = local.map((n, i) => n - core[i]);
          const length = Math.hypot(...offset);
          return core.map((n, i) => n + origin[i] + radius * offset[i] / length) as Point;
        };
        for (let a = 1; a < us.length; a++) {
          for (let b = 1; b < vs.length; b++) {
            const p = point(us[a - 1], vs[b - 1]);
            const q = point(us[a], vs[b - 1]);
            const r = point(us[a], vs[b]);
            const s = point(us[a - 1], vs[b]);
            if (side > 0) this.quad(p, q, r, s, material);
            else this.quad(p, s, r, q, material);
          }
        }
      }
    }
  }

  /** Revolved profiles include the inside of bowls and sinks. */
  turned(x: number, y: number, z: number, rings: readonly [radius: number, height: number][], material: Surface,
    stretchX = 1, stretchZ = 1, sides = 12, axis: "y" | "x" = "y") {
    const point = ([radius, height]: [number, number], i: number): Point => {
      const angle = i * 2 * Math.PI / sides;
      const c = radius * Math.cos(angle) * stretchX;
      const s = radius * Math.sin(angle) * stretchZ;
      return axis === "y" ? [x + c, y + height, z + s] : [x + height, y - c, z + s];
    };
    for (let ring = 1; ring < rings.length; ring++) {
      for (let i = 0; i < sides; i++) {
        const a = point(rings[ring - 1], i);
        const b = point(rings[ring], i);
        const c = point(rings[ring], i + 1);
        const d = point(rings[ring - 1], i + 1);
        this.quad(a, b, c, d, material, normal(a, b, rings[ring][0] === 0 ? d : c));
      }
    }
  }

  finish() {
    return new Float32Array(this.vertices);
  }
}

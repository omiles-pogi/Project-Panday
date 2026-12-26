import { STRIDE } from "./houseMesh";
import type { HouseScene } from "./houseScene";

export type HouseGL = WebGLRenderingContext & { endFrameEXP?: () => void };
export interface ModelCamera { azimuth: number; elevation: number; zoom: number; panX: number; panY: number }
export const ISOMETRIC_CAMERA: ModelCamera = { azimuth: 2.52, elevation: 0.855, zoom: 1, panX: 0, panY: 0 };
export interface ModelVisibility { roof: boolean; walls: boolean; furniture: boolean }

const VERTEX = `
  attribute vec3 aPosition, aNormal, aColor;
  attribute vec2 aUV;
  attribute float aPattern;
  uniform vec3 uTarget, uRight, uUp, uDirection, uExtent;
  uniform vec2 uPan;
  varying vec3 vPosition, vNormal, vColor;
  varying vec2 vUV;
  varying float vPattern;
  void main() {
    vec3 p = aPosition - uTarget;
    gl_Position = vec4(
      dot(p, uRight) / uExtent.x + uPan.x, dot(p, uUp) / uExtent.y + uPan.y,
      -dot(p, uDirection) / uExtent.z, 1.0
    );
    vPosition = aPosition;
    vNormal = aNormal;
    vColor = aColor;
    vUV = aUV;
    vPattern = aPattern;
  }
`;

const FRAGMENT = `
  precision mediump float;
  varying vec3 vPosition, vNormal, vColor;
  varying vec2 vUV;
  varying float vPattern;
  uniform float uGlass;
  float grain(vec2 p) {
    return fract(sin(dot(mod(p, 93.7), vec2(12.9898, 78.233))) * 437.43);
  }
  void main() {
    if (vPattern > 4.5 && vPattern < 5.5) {
      vec2 edge = min(vUV, 1.0 - vUV);
      float fade = smoothstep(0.0, 0.32, min(edge.x, edge.y));
      gl_FragColor = vec4(vColor, 0.34 * fade);
      return;
    }
    vec3 n = normalize(vNormal);
    vec3 light = normalize(vec3(-0.62, 0.91, -0.53));
    vec2 surface = abs(n.y) > 0.55 ? vPosition.xz : vec2(vPosition.x + vPosition.z, vPosition.y);
    float variation = 1.0;
    if (vPattern > 0.5 && vPattern < 1.5) {
      float row = floor(surface.y * 6.1);
      vec2 plank = fract(vec2(surface.x * 0.73 + row * 0.57, surface.y * 6.1));
      float seam = smoothstep(0.0, 0.019, min(plank.x, plank.y));
      float color = grain(vec2(floor(surface.x * 0.73 + row * 0.57), row));
      float fibers = sin(surface.y * 115.0 + sin(surface.x * 7.0) * 1.6);
      variation = 0.95 + 0.078 * color + 0.013 * fibers - 0.095 * (1.0 - seam);
    } else if (vPattern > 1.5 && vPattern < 2.5) {
      vec2 tile = fract(surface * 2.45);
      variation = mix(0.86, 1.0, smoothstep(0.0, 0.05, min(tile.x, tile.y)));
    } else if (vPattern > 2.5 && vPattern < 4.5) {
      variation = 0.984 + 0.033 * grain(floor(surface * 45.0));
    } else if (vPattern > 5.5) {
      variation += 0.11 * smoothstep(-0.5, 0.7, sin((surface.x + surface.y) * 5.0));
    }
    float ambient = 0.69 + 0.12 * max(n.y, 0.0);
    float diffuse = max(dot(n, light), 0.0) * 0.29;
    float contact = 0.88 + 0.12 * smoothstep(-0.06, 0.55, vPosition.y);
    gl_FragColor = vec4(vColor * (ambient + diffuse) * contact * variation, uGlass > 0.5 ? 0.38 : 1.0);
  }
`;

function compile(gl: HouseGL, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Could not allocate shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(message || "Could not compile house shader");
  }
  return shader;
}

function createProgram(gl: HouseGL) {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  try {
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    try {
      const program = gl.createProgram();
      if (!program) throw new Error("Could not allocate rendering program");
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(message || "Could not link house shader");
      }
      return program;
    } finally {
      gl.deleteShader(fragment);
    }
  } finally {
    gl.deleteShader(vertex);
  }
}

export function createHouseRenderer(gl: HouseGL, scene: HouseScene) {
  const program = createProgram(gl);
  const attributes = ([
    ["aPosition", 3, 0], ["aNormal", 3, 3], ["aColor", 3, 6], ["aUV", 2, 9], ["aPattern", 1, 11],
  ] as const).map(([name, size, offset]) => ({ location: gl.getAttribLocation(program, name), size, offset }));
  const uniforms = Object.fromEntries(
    ["uTarget", "uRight", "uUp", "uDirection", "uExtent", "uPan", "uGlass"].map(name => [name, gl.getUniformLocation(program, name)]),
  );
  const buffers: { buffer: WebGLBuffer; count: number; name: HouseScene["layers"][number]["name"] }[] = [];
  const dispose = () => {
    for (const { buffer } of buffers) gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
  try {
    for (const { name, vertices } of scene.layers) {
      if (!vertices.length) continue;
      const buffer = gl.createBuffer();
      if (!buffer) throw new Error("Could not allocate house geometry");
      buffers.push({ buffer, name, count: vertices.length / STRIDE });
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    }
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    dispose,
    render(camera: ModelCamera, visibility: ModelVisibility) {
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      if (width < 1 || height < 1) return;
      const { azimuth, elevation, zoom, panX, panY } = camera;
      const { x, z, w, d } = scene.extent;
      const cosA = Math.cos(azimuth), sinA = Math.sin(azimuth), cosE = Math.cos(elevation), sinE = Math.sin(elevation);
      const aspect = width / height;
      const spanX = Math.abs(cosA) * (w + 1.7) + Math.abs(sinA) * (d + 1.7);
      const spanY = sinE * (Math.abs(sinA) * (w + 1.7) + Math.abs(cosA) * (d + 1.7)) + cosE * (visibility.roof ? 4.8 : 2.5);
      const scale = Math.max(spanY, spanX / aspect) * 0.545 / zoom;
      gl.viewport(0, 0, width, height);
      gl.clearColor(0.69, 0.72, 0.74, 1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform3f(uniforms.uTarget, x + w / 2, visibility.roof ? 1.28 : 0.55, z + d / 2);
      gl.uniform3f(uniforms.uRight, cosA, 0, -sinA);
      gl.uniform3f(uniforms.uUp, -sinA * sinE, cosE, -cosA * sinE);
      gl.uniform3f(uniforms.uDirection, sinA * cosE, sinE, cosA * cosE);
      gl.uniform3f(uniforms.uExtent, scale * aspect, scale, Math.hypot(w, d) + 8);
      gl.uniform2f(uniforms.uPan, panX, panY);
      for (const { buffer, count, name } of buffers) {
        if ((!visibility.walls && (name === "walls" || name === "wallsShade" || name === "glass"))
          || (!visibility.furniture && (name === "furniture" || name === "furnitureShade"))
          || (!visibility.roof && name === "roof")
          || ((!visibility.roof || !visibility.walls) && name === "roofWalls")) continue;
        const translucent = name === "glass" || name.endsWith("Shade");
        if (translucent) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        }
        gl.uniform1f(uniforms.uGlass, name === "glass" ? 1 : 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        for (const { location, size, offset } of attributes) {
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
        }
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
      gl.depthMask(true);
      gl.endFrameEXP?.();
    },
  };
}

import { useEffect, useRef } from "react";
import type { HouseGlSurfaceProps } from "./HouseGlSurface";

export default function HouseGlSurface({ onReady, onResize, onFailure }: HouseGlSurfaceProps) {
  const element = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = element.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: false, depth: true, antialias: true });
    if (!gl) {
      onFailure();
      return;
    }
    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 1.6, 1440 / Math.max(width, height, 1));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      onResize();
    };
    resize();
    onReady(gl);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener("webglcontextlost", onFailure);
    return () => {
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onFailure);
    };
  }, [onFailure, onReady, onResize]);

  return <canvas ref={element} role="img" aria-label="Interactive architectural floor plan"
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}

import { GLView } from "expo-gl";
import { StyleSheet } from "react-native";
import type { HouseGL } from "@/utils/houseRenderer";

export interface HouseGlSurfaceProps {
  onReady: (gl: HouseGL) => void;
  onResize: () => void;
  onFailure: () => void;
}

export default function HouseGlSurface({ onReady, onResize }: HouseGlSurfaceProps) {
  return <GLView style={StyleSheet.absoluteFill} onContextCreate={gl => onReady(gl as unknown as HouseGL)}
    onLayout={onResize} msaaSamples={2} pointerEvents="none" />;
}

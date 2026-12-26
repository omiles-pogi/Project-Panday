import { useMemo, useState } from "react";
import { PanResponder, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { G, Polygon } from "react-native-svg";
import type { HouseModelPlan } from "@/types/plan";
import { buildHouseModel, HOUSE_CAMERA, HOUSE_VIEWPORT, projectHouseModel, type HouseCamera } from "@/utils/houseModel";

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.9;
const ROTATE_STEP = Math.PI / 6;
const FULL_TURN = Math.PI * 2;

const controls = [
  { label: "Rotate left", icon: "arrow-back", change: (camera: HouseCamera) => ({ ...camera, azimuth: (camera.azimuth - ROTATE_STEP) % FULL_TURN }) },
  { label: "Rotate right", icon: "arrow-forward", change: (camera: HouseCamera) => ({ ...camera, azimuth: (camera.azimuth + ROTATE_STEP) % FULL_TURN }) },
  { label: "Zoom out", icon: "remove", change: (camera: HouseCamera) => ({ ...camera, zoom: Math.max(MIN_ZOOM, camera.zoom / 1.2) }) },
  { label: "Zoom in", icon: "add", change: (camera: HouseCamera) => ({ ...camera, zoom: Math.min(MAX_ZOOM, camera.zoom * 1.2) }) },
  { label: "Reset 3D view", icon: "refresh", change: () => HOUSE_CAMERA },
] as const;

export default function HouseExteriorFallback({ plan }: { plan: HouseModelPlan }) {
  const [{ camera }, setOrbit] = useState({ camera: HOUSE_CAMERA, dragStart: HOUSE_CAMERA });
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 5 && Math.abs(dx) > Math.abs(dy),
    onPanResponderGrant: () => setOrbit(previous => ({ ...previous, dragStart: previous.camera })),
    onPanResponderMove: (_, { dx, dy }) => {
      setOrbit(previous => ({
        ...previous,
        camera: {
          ...previous.dragStart,
          azimuth: (previous.dragStart.azimuth - dx * 0.014) % FULL_TURN,
          elevation: Math.max(0.19, Math.min(0.94, previous.dragStart.elevation + dy * 0.006)),
        },
      }));
    },
  }), []);

  const model = useMemo(() => buildHouseModel(plan), [plan]);
  const faces = projectHouseModel(model, camera);

  return (
    <>
      <View {...responder.panHandlers} className="self-center overflow-hidden rounded-xl bg-[#edf2ed]"
        style={{ width: "100%", maxWidth: 620, aspectRatio: HOUSE_VIEWPORT.width / HOUSE_VIEWPORT.height }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${HOUSE_VIEWPORT.width} ${HOUSE_VIEWPORT.height}`} accessibilityRole="image" accessibilityLabel="3D exterior concept of the house" pointerEvents="none">
          {faces.map(face => (
            <G key={face.id}>
              <Polygon points={face.points} fill={face.color} stroke="#817e70" strokeWidth={0.65} strokeLinejoin="round" />
              {face.details.map((detail, index) => <Polygon key={index} points={detail.points} fill={detail.color} />)}
            </G>
          ))}
        </Svg>
      </View>
      <View className="flex-row flex-wrap justify-center gap-1.5">
        {controls.map(control => (
          <Pressable key={control.label} accessibilityRole="button" accessibilityLabel={control.label}
            onPress={() => setOrbit(previous => ({ ...previous, camera: control.change(previous.camera) }))}
            className="items-center justify-center rounded-lg bg-[#f3eee4] active:opacity-70" style={{ minWidth: 44, minHeight: 44 }}>
            <Ionicons name={control.icon} size={19} color="#574630" />
          </Pressable>
        ))}
      </View>
      <Text className="text-xs leading-5 text-muted-foreground">Drag to rotate or use the controls. Roof, windows, and layout are illustrative.</Text>
    </>
  );
}

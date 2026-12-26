import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Modal, PanResponder, Platform, Pressable, Text, View, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import HouseExteriorFallback from "@/components/HouseExteriorFallback";
import HouseGlSurface from "@/components/HouseGlSurface";
import type { HouseModelPlan } from "@/types/plan";
import { buildHouseLayout, type HouseLayout } from "@/utils/houseLayout";
import { buildHouseScene, type HouseScene } from "@/utils/houseScene";
import { createHouseRenderer, ISOMETRIC_CAMERA, type HouseGL, type ModelCamera, type ModelVisibility } from "@/utils/houseRenderer";

const TURN = Math.PI * 2;
const TOP = Math.PI / 2;
const MAX_PAN = 1.6;
const DEFAULT_VISIBILITY = { roof: false, walls: true, furniture: true };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const cutawayDescription = "Conceptual visualization. Have an architect verify room dimensions, access, and site requirements before construction.";
const webDrag = Platform.OS === "web" ? { touchAction: "none" } as ViewStyle : undefined;

function Action({ label, icon, active, caption, onPress }: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  active?: boolean;
  caption?: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress}
      className={active ? "flex-row items-center justify-center gap-1.5 rounded-lg bg-[#e7d5b3] px-2.5"
        : "flex-row items-center justify-center gap-1.5 rounded-lg bg-[#f3eee4] px-2.5 active:opacity-70"}
      style={{ minWidth: 44, minHeight: 44 }}>
      {icon && <Ionicons name={icon} size={17} color="#574630" />}
      {caption && <Text className="text-xs font-semibold text-[#574630]">{caption}</Text>}
    </Pressable>
  );
}

function HouseViewport({ layout, floor, camera, visibility, onFailure }: {
  layout: HouseLayout;
  floor: number;
  camera: ModelCamera;
  visibility: ModelVisibility;
  onFailure: () => void;
}) {
  const [gl, setGL] = useState<HouseGL | null>(null);
  const [model, setModel] = useState<{ layout: HouseLayout; floor: number; scene: HouseScene } | null>(null);
  const [readyScene, setReadyScene] = useState<HouseScene | null>(null);
  const [sizeVersion, setSizeVersion] = useState(0);
  const renderer = useRef<ReturnType<typeof createHouseRenderer> | null>(null);
  const scene = model?.layout === layout && model.floor === floor ? model.scene : null;
  const ready = scene !== null && scene === readyScene;
  const onResize = useCallback(() => setSizeVersion(version => version + 1), []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      try {
        setModel({ layout, floor, scene: buildHouseScene(layout, floor) });
      } catch {
        onFailure();
      }
    }, 32);
    return () => clearTimeout(timeout);
  }, [floor, layout, onFailure]);

  useEffect(() => {
    if (gl) return;
    const timeout = setTimeout(onFailure, 6500);
    return () => clearTimeout(timeout);
  }, [gl, onFailure]);

  useEffect(() => {
    if (!gl || !scene) return;
    let result: ReturnType<typeof createHouseRenderer> | undefined;
    try {
      result = createHouseRenderer(gl, scene);
      renderer.current = result;
    } catch {
      const timeout = setTimeout(onFailure, 0);
      return () => clearTimeout(timeout);
    }
    return () => {
      result?.dispose();
      renderer.current = null;
    };
  }, [gl, scene, onFailure]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!renderer.current || !scene) return;
      try {
        renderer.current.render(camera, visibility);
        setReadyScene(scene);
      } catch {
        onFailure();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [camera, gl, onFailure, scene, sizeVersion, visibility]);

  return (
    <>
      <HouseGlSurface onReady={setGL} onResize={onResize} onFailure={onFailure} />
      {!ready && (
        <View accessibilityLiveRegion="polite" className="absolute inset-0 items-center justify-center gap-2 bg-[#e9e9e4]">
          <ActivityIndicator color="#996122" />
          <Text className="text-sm font-medium text-[#574630]">Preparing the furnished floor plan…</Text>
        </View>
      )}
      {ready && scene.omitted > 0 && (
        <View pointerEvents="none" className="absolute bottom-2 left-2 right-2 items-start">
          <Text className="rounded-md bg-[#f3eee4] px-2 py-1 text-xs text-[#574630]">
            {scene.omitted === 1 ? "One item was omitted" : `${scene.omitted} items were omitted`} to keep room clearances.
          </Text>
        </View>
      )}
    </>
  );
}

export default function HouseModelPreview({ plan, compact = false }: { plan: HouseModelPlan; compact?: boolean }) {
  const layout = useMemo(() => buildHouseLayout(plan), [plan]);
  const [{ camera }, setOrbit] = useState({ camera: ISOMETRIC_CAMERA, dragStart: ISOMETRIC_CAMERA });
  const [floorIndex, setFloorIndex] = useState(0);
  const [visibility, setVisibility] = useState<ModelVisibility>(DEFAULT_VISIBILITY);
  const [pan, setPan] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [failed, setFailed] = useState(false);
  const insets = useSafeAreaInsets();
  const onFailure = useCallback(() => setFailed(true), []);
  const updateCamera = (change: (old: ModelCamera) => ModelCamera) => (
    setOrbit(current => ({ ...current, camera: change(current.camera) }))
  );
  const reset = () => {
    setOrbit({ camera: ISOMETRIC_CAMERA, dragStart: ISOMETRIC_CAMERA });
    setPan(false);
  };
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 5 || Math.abs(dy) > 5,
    onPanResponderGrant: () => setOrbit(current => ({ ...current, dragStart: current.camera })),
    onPanResponderMove: (_, { dx, dy }) => {
      setOrbit(current => {
        const start = current.dragStart;
        return { ...current, camera: pan
          ? { ...start, panX: clamp(start.panX + dx / 160, -MAX_PAN, MAX_PAN), panY: clamp(start.panY - dy / 130, -MAX_PAN, MAX_PAN) }
          : { ...start, azimuth: (start.azimuth - dx * 0.012) % TURN,
            elevation: start.elevation === TOP ? TOP : clamp(start.elevation + dy * 0.006, 0.23, 1.22) },
        };
      });
    },
  }), [pan]);

  if (!layout) return (
    <Text accessibilityLiveRegion="polite" className="rounded-lg bg-muted p-3 text-sm leading-5 text-foreground">
      A conceptual layout could not fit this room program in the stated floor area or lot. Check the floor area, lot dimensions, room counts, or parking in your plan.
    </Text>
  );
  if (failed) return (
    <>
      <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
        The furnished model could not load on this device. This exterior preview is available.
      </Text>
      <HouseExteriorFallback plan={plan} />
      <View className="items-center"><Action label="Retry furnished model" caption="Retry furnished model" icon="refresh" onPress={() => setFailed(false)} /></View>
    </>
  );

  const floor = Math.min(floorIndex, layout.floors.length - 1);
  const showControls = fullscreen || !compact;
  const toggle = (part: keyof ModelVisibility) => setVisibility(current => ({ ...current, [part]: !current[part] }));
  const content = (
    <>
      <View {...(showControls ? responder.panHandlers : {})} className="self-center overflow-hidden rounded-xl bg-[#b0b7bc]"
        style={[showControls && webDrag, fullscreen ? { flex: 1, width: "100%", minHeight: 112 }
          : { width: "100%", maxWidth: compact ? 620 : 720, aspectRatio: compact ? 1.7 : 1.46, minHeight: compact ? 174 : 200 }]}>
        <HouseViewport layout={layout} floor={floor} camera={camera} visibility={visibility} onFailure={onFailure} />
        <View className="absolute right-2 top-2">
          <Action label={fullscreen ? "Exit fullscreen" : "View in fullscreen"}
            caption={showControls ? undefined : "View Fullscreen"}
            icon={fullscreen ? "contract-outline" : "expand-outline"} onPress={() => setFullscreen(!fullscreen)} />
        </View>
      </View>
      {showControls && <>
      {layout.floors.length > 1 && (
        <View accessibilityLabel="Floor selection" className="flex-row flex-wrap justify-center gap-1.5">
          {layout.floors.map((_, index) => (
            <Action key={index} label={`Floor ${index + 1}`} caption={`Floor ${index + 1}`}
              active={index === floor} onPress={() => setFloorIndex(index)} />
          ))}
        </View>
      )}
      <View className="flex-row flex-wrap justify-center gap-1.5">
        <Action label="Rotate left" icon="arrow-back" onPress={() => updateCamera(old => ({ ...old, azimuth: (old.azimuth - Math.PI / 6) % TURN }))} />
        <Action label="Rotate right" icon="arrow-forward" onPress={() => updateCamera(old => ({ ...old, azimuth: (old.azimuth + Math.PI / 6) % TURN }))} />
        <Action label="Zoom out" icon="remove" onPress={() => updateCamera(old => ({ ...old, zoom: clamp(old.zoom / 1.2, 0.55, 2.8) }))} />
        <Action label="Zoom in" icon="add" onPress={() => updateCamera(old => ({ ...old, zoom: clamp(old.zoom * 1.2, 0.55, 2.8) }))} />
        <Action label="Reset 3D view" icon="refresh" onPress={reset} />
        <Action label="Pan model" caption="Pan" icon="move-outline" active={pan} onPress={() => setPan(value => !value)} />
        <Action label="Top-down view" caption="Top" icon="map-outline" active={camera.elevation === TOP}
          onPress={() => updateCamera(old => ({ ...old, azimuth: Math.PI, elevation: TOP }))} />
        <Action label="Isometric view" caption="Isometric" icon="cube-outline" active={camera.elevation !== TOP}
          onPress={() => updateCamera(old => ({ ...old, azimuth: ISOMETRIC_CAMERA.azimuth, elevation: ISOMETRIC_CAMERA.elevation }))} />
      </View>
      <View className="flex-row flex-wrap justify-center gap-1.5">
        <Action label="Show roof" caption="Roof" active={visibility.roof} onPress={() => toggle("roof")} />
        <Action label="Show walls" caption="Walls" active={visibility.walls} onPress={() => toggle("walls")} />
        <Action label="Show furniture" caption="Furniture" active={visibility.furniture} onPress={() => toggle("furniture")} />
      </View>
      </>}
      <Text className="text-xs leading-5 text-muted-foreground">
        Footprint {layout.width.toFixed(1)} × {layout.depth.toFixed(1)} m
        {layout.measuredLot ? ` · Lot ${layout.lot.w} × ${layout.lot.d} m` : ""}.
        {" "}{cutawayDescription}
      </Text>
    </>
  );
  if (!fullscreen) return content;
  return (
    <Modal visible onRequestClose={() => setFullscreen(false)} supportedOrientations={["portrait", "landscape"]}>
      <View className="flex-1 gap-2 bg-card px-3"
        style={{ paddingTop: Math.max(insets.top, 10), paddingBottom: Math.max(insets.bottom, 10) }}>
        {content}
      </View>
    </Modal>
  );
}

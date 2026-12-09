import React, { useEffect, useRef, useState } from "react";
import { Asset } from "expo-asset";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, RotateCcw, ZoomIn, ZoomOut } from "lucide-react-native";
import { ActivityIndicator, Image, PanResponder, Platform, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { dragSurface } from "@naturecare/ui";
import { fingerTrail } from "@naturecare/ui/src/sheetDrag";
import { useReducedMotionSetting } from "../../design/motion";
import { Button, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { IconButton } from "./controls";
import { clamp, sphereRatio } from "./media";
import { panoramaGlide, panoramaPitch, type Glide } from "./zoomMath";

type Camera = { yaw: number; pitch: number; zoom: number };
const initialCamera: Camera = { yaw: 0, pitch: 0, zoom: 1 };
type Source = { pixels: TexImageSource; width: number; height: number };
type Scene = { draw: (camera: Camera) => void; dispose: () => void };

async function loadSource(url: string): Promise<Source | null> {
  if (Platform.OS === "web") {
    const image = new globalThis.Image();
    image.crossOrigin = "anonymous";
    image.src = url;
    await image.decode();
    return { pixels: image, width: image.naturalWidth, height: image.naturalHeight };
  }
  const { width, height } = await Image.getSize(url);
  // EXGL decodes the local file and uploads its pixels in a single texture.
  if (!sphereRatio(width, height)) return null;
  if (width > 4096) throw Error("panorama size");
  const { localUri } = await Asset.fromURI(url).downloadAsync();
  if (!localUri) throw Error("panorama download");
  return { pixels: { localUri } as unknown as TexImageSource, width, height };
}

const vertex = `
  attribute vec2 position;
  varying vec2 screen;
  void main() {
    screen = position;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragment = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D photo;
  uniform vec4 camera;
  void main() {
    vec3 ray = normalize(vec3(screen.x * camera.w, screen.y, camera.z));
    float s = sin(camera.y), c = cos(camera.y);
    ray = vec3(ray.x, ray.y * c + ray.z * s, -ray.y * s + ray.z * c);
    float longitude = atan(ray.x, ray.z) + camera.x;
    float latitude = asin(clamp(ray.y, -1.0, 1.0));
    vec2 uv = vec2(fract(longitude / 6.283185307 + 0.5), 0.5 - latitude / 3.141592654);
    gl_FragColor = texture2D(photo, uv);
  }
`;

function makeScene(gl: ExpoWebGLRenderingContext, source: Source): Scene {
  if (source.width > Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE))) throw Error("panorama texture");
  const compile = (type: number, shaderSource: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw Error("panorama shader");
    gl.shaderSource(shader, shaderSource);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      throw Error("panorama shader");
    }
    return shader;
  };
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!program || !texture || !buffer) throw Error("panorama resources");
  const dispose = () => { gl.deleteTexture(texture); gl.deleteBuffer(buffer); gl.deleteProgram(program); };
  try {
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = compile(type, code);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("panorama program");
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const attr = gl.getAttribLocation(program, "position");
    const camera = gl.getUniformLocation(program, "camera");
    gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(attr);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source.pixels);
    if (gl.getError() !== gl.NO_ERROR) throw Error("panorama texture");
    return {
      dispose,
      draw({ yaw, pitch, zoom }) {
        const aspect = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight);
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.uniform4f(camera, yaw, pitch, zoom, aspect);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.endFrameEXP();
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

type PanoramaProps = { url: string; label: string; onFlat: () => void };
/** «اسحبي لاستكشاف المشهد» shows on her first panorama of the session, until she first drags it. */
let panoramaHinted = false;

class ContextBoundary extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function PanoramaFallback({ onFlat }: { onFlat: () => void }) {
  return (
    <View style={styles.center}>
      <Txt tone="onHero">تعذّر فتح العرض الكروي</Txt>
      <Button title="عرض الصورة المسطّحة" variant="secondary" onPress={onFlat} />
    </View>
  );
}

export function Panorama(props: PanoramaProps) {
  return (
    <ContextBoundary fallback={<View style={styles.fill}><PanoramaFallback onFlat={props.onFlat} /></View>}>
      <Sphere {...props} />
    </ContextBoundary>
  );
}

// The finger turns the sphere (shop-08): from where it was when the drag was claimed (no jump at the grab), up and down
// with the rubber band past ±1.4 rad, and let go, the turn carries on with her speed and slows at iOS's deceleration
// while a pitch past the limit comes back (zoomMath's panoramaGlide). A touch stops the glide where it is. Reduced
// motion: no glide, and the pitch returns at once.
const TURN = 0.007;
const stampOf = (event: GestureResponderEvent) => {
  const t = event.nativeEvent.timestamp;
  return typeof t === "number" && t > 0 ? t : Date.now();
};

function Sphere({ url, label, onFlat }: PanoramaProps) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const scene = useRef<Scene | null>(null);
  const frame = useRef<number | null>(null);
  const glideFrame = useRef<number | null>(null);
  const alive = useRef(true);
  const camera = useRef(initialCamera);
  const start = useRef(initialCamera);
  const grab = useRef({ dx: 0, dy: 0 });
  const still = useRef(reduced);
  useEffect(() => { still.current = reduced; }, [reduced]);
  const [hint, setHint] = useState(!panoramaHinted);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (frame.current != null) cancelAnimationFrame(frame.current);
      if (glideFrame.current != null) cancelAnimationFrame(glideFrame.current);
      try { scene.current?.dispose(); } catch { /* The view may already have released its GL context. */ }
      scene.current = null;
    };
  }, []);

  // `free`: the pitch as given (the drag's rubber band and the glide's way back); the buttons keep it inside its limit.
  function point(next: Camera, free = false) {
    camera.current = { ...next, yaw: next.yaw % (Math.PI * 2), pitch: free ? next.pitch : clamp(next.pitch, -1.4, 1.4), zoom: clamp(next.zoom, 1, 3) };
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      scene.current?.draw(camera.current);
    });
  }
  function stopGlide() {
    if (glideFrame.current != null) cancelAnimationFrame(glideFrame.current);
    glideFrame.current = null;
  }
  // After the release: the yaw carries on at `speed` (radians per ms) and slows; a pitch past its limit comes back.
  function glide(speed: number) {
    stopGlide();
    let state: Glide = { yaw: camera.current.yaw, pitch: camera.current.pitch, speed };
    let last: number | null = null;
    const step = (now: number) => {
      glideFrame.current = null;
      if (!alive.current) return;
      const next = panoramaGlide(state, last == null ? 16 : now - last);
      last = now;
      state = next;
      point({ ...camera.current, yaw: next.yaw, pitch: next.pitch }, true);
      if (!next.done) glideFrame.current = requestAnimationFrame(step);
    };
    glideFrame.current = requestAnimationFrame(step);
  }
  // PanResponder stores these callbacks and invokes them only during a gesture.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() => {
    const trail = fingerTrail();
    const letGo = (speed: number) => {
      if (still.current) { point({ ...camera.current }); return; }
      glide(speed);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 7,
      onPanResponderGrant: (event, g) => {
        stopGlide();
        panoramaHinted = true;
        setHint(false);
        trail.reset();
        trail.note(stampOf(event), event.nativeEvent.pageX, event.nativeEvent.pageY);
        start.current = camera.current;
        grab.current = { dx: g.dx, dy: g.dy };
      },
      // The view keeps the finger: a scroll or a sheet around it never takes the drag over.
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (event, g) => {
        trail.note(stampOf(event), event.nativeEvent.pageX, event.nativeEvent.pageY);
        const origin = start.current;
        const dx = g.dx - grab.current.dx, dy = g.dy - grab.current.dy;
        point({ ...origin, yaw: origin.yaw - dx * TURN / origin.zoom, pitch: panoramaPitch(origin.pitch + dy * TURN / origin.zoom) }, true);
      },
      onPanResponderRelease: (event) => {
        const velocity = trail.velocity(stampOf(event));
        letGo(-velocity.x * TURN / camera.current.zoom);
      },
      onPanResponderTerminate: () => letGo(0),
    });
  });
  const press = (next: Camera) => { stopGlide(); point(next); };
  async function load(gl: ExpoWebGLRenderingContext) {
    try {
      // Web: a host that serves the photo without CORS cannot give WebGL its pixels (crossOrigin "anonymous" fails), but a
      // plain <img> still shows it: the flat, zoomable view opens instead of an error.
      const source = await loadSource(url).catch((error) => { if (Platform.OS === "web") return "flat" as const; throw error; });
      if (source === "flat") { if (alive.current) onFlat(); return; }
      if (!alive.current) return;
      if (!source || !sphereRatio(source.width, source.height)) { onFlat(); return; }
      scene.current?.dispose();
      scene.current = makeScene(gl, source);
      scene.current.draw(camera.current);
      setStatus("ready");
    } catch {
      if (alive.current) setStatus("fallback");
    }
  }
  return (
    <View style={styles.fill}>
      <GLView style={styles.fill} onContextCreate={(gl) => { void load(gl); }} msaaSamples={0} />
      {status === "loading" && <View style={styles.center}><ActivityIndicator color={color.onHero} accessibilityLabel="تحميل البانوراما" /></View>}
      {status === "fallback" && <PanoramaFallback onFlat={onFlat} />}
      {status === "ready" && (
        <>
          <View style={[StyleSheet.absoluteFill, dragSurface]} accessibilityLabel={label} {...drag.panHandlers} testID="viewer-panorama" />
          {hint && <View pointerEvents="none" style={styles.hint}><Txt kind="small" tone="onHero">اسحبي لاستكشاف المشهد</Txt></View>}
          <View style={styles.toolbar}>
            <IconButton dark icon={ChevronRight} label="تحريك يميناً" onPress={() => press({ ...camera.current, yaw: camera.current.yaw + 0.35 })} />
            <IconButton dark icon={ChevronLeft} label="تحريك يساراً" onPress={() => press({ ...camera.current, yaw: camera.current.yaw - 0.35 })} />
            <IconButton dark icon={ChevronUp} label="تحريك للأعلى" onPress={() => press({ ...camera.current, pitch: camera.current.pitch + 0.22 })} />
            <IconButton dark icon={ChevronDown} label="تحريك للأسفل" onPress={() => press({ ...camera.current, pitch: camera.current.pitch - 0.22 })} />
            <IconButton dark icon={ZoomIn} label="تكبير البانوراما" onPress={() => press({ ...camera.current, zoom: camera.current.zoom * 1.3 })} />
            <IconButton dark icon={ZoomOut} label="تصغير البانوراما" onPress={() => press({ ...camera.current, zoom: camera.current.zoom / 1.3 })} />
            <IconButton dark icon={RotateCcw} label="إعادة تمركز البانوراما" onPress={() => press(initialCamera)} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { ...StyleSheet.absoluteFill, gap: space.md, alignItems: "center", justifyContent: "center" },
  hint: { position: "absolute", top: space.md, alignSelf: "center", paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: 999, backgroundColor: "rgba(8,30,18,0.7)" },
  toolbar: { position: "absolute", bottom: space.xs, right: space.xs, left: space.xs, flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "center" },
});

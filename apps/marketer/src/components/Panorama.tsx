import { useAppearance } from "../theme/AppearanceProvider";
import React, { useEffect, useRef, useState } from "react";
import { View, PanResponder, Platform, ActivityIndicator } from "react-native";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { Asset } from "expo-asset";
import { T, Row, Button } from "./ui";
type Draw = { render: () => void; dispose: () => void };
export function Panorama({ source }: { source: number | { uri: string } }) {
  const { colors: C } = useAppearance();

  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const angles = useRef({ yaw: 0, pitch: 0, fov: 1.3 }),
    draw = useRef<Draw | null>(null),
    origin = useRef({ yaw: 0, pitch: 0 }),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      draw.current?.dispose();
    };
  }, []);
  // PanResponder stores these callbacks; gesture refs are read only on input events.
  // eslint-disable-next-line react-hooks/refs
  const pan = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        origin.current = { ...angles.current };
      },
      onPanResponderMove: (_, g) => {
        angles.current.yaw = origin.current.yaw - g.dx * 0.006;
        angles.current.pitch = Math.max(
          -1.2,
          Math.min(1.2, origin.current.pitch + g.dy * 0.006),
        );
        draw.current?.render();
      },
    }),
  )[0];
  async function init(gl: ExpoWebGLRenderingContext) {
    try {
      const shader = (type: number, code: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, code);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error("shader");
        return s;
      };
      const vertex = shader(
        gl.VERTEX_SHADER,
        "attribute vec2 p; varying vec2 uv; void main(){uv=p;gl_Position=vec4(p,0.,1.);}",
      );
      const fragment = shader(
        gl.FRAGMENT_SHADER,
        `precision highp float; varying vec2 uv; uniform sampler2D image; uniform float yaw,pitch,fov,aspect; void main(){vec3 r=normalize(vec3(uv.x*aspect*tan(fov/2.),uv.y*tan(fov/2.),-1.));r=vec3(r.x,r.y*cos(pitch)-r.z*sin(pitch),r.y*sin(pitch)+r.z*cos(pitch));r=vec3(r.x*cos(yaw)+r.z*sin(yaw),r.y,-r.x*sin(yaw)+r.z*cos(yaw));vec2 t=vec2(fract(atan(r.x,-r.z)/6.2831853+.5),.5-asin(clamp(r.y,-1.,1.))/3.1415926);gl_FragColor=texture2D(image,t);}`,
      );
      const program = gl.createProgram()!;
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("link");
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const pos = gl.getAttribLocation(program, "p");
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const asset =
        typeof source === "number"
          ? Asset.fromModule(source)
          : Asset.fromURI(typeof source === "string" ? source : source.uri);
      await asset.downloadAsync();
      if (!alive.current) return;
      if (Platform.OS === "web") {
        const img = new globalThis.Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(Error("image"));
          img.src = asset.localUri || asset.uri;
        });
        if (!alive.current) return;
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          img,
        );
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, {
          localUri: asset.localUri || asset.uri,
        } as unknown as TexImageSource);
      }
      const yaw = gl.getUniformLocation(program, "yaw"),
        pitch = gl.getUniformLocation(program, "pitch"),
        fov = gl.getUniformLocation(program, "fov"),
        aspect = gl.getUniformLocation(program, "aspect");
      draw.current = {
        render: () => {
          if (!alive.current) return;
          gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
          gl.uniform1f(yaw, angles.current.yaw);
          gl.uniform1f(pitch, angles.current.pitch);
          gl.uniform1f(fov, angles.current.fov);
          gl.uniform1f(aspect, gl.drawingBufferWidth / gl.drawingBufferHeight);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          gl.flush();
          gl.endFrameEXP();
        },
        dispose: () => {
          gl.deleteTexture(texture);
          gl.deleteBuffer(buffer);
          gl.deleteProgram(program);
          gl.deleteShader(vertex);
          gl.deleteShader(fragment);
        },
      };
      draw.current.render();
      setLoading(false);
    } catch {
      if (alive.current) {
        setError("تعذر فتح البانوراما على هذا الجهاز");
        setLoading(false);
      }
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: C.mint }}>
      <View {...pan.panHandlers} style={{ flex: 1 }}>
        <GLView
          style={{ flex: 1 }}
          onContextCreate={(gl) => {
            void init(gl);
          }}
        />
        {loading && (
          <ActivityIndicator
            style={{ position: "absolute", top: "45%", left: "48%" }}
            color={C.green}
          />
        )}
      </View>
      <Row style={{ padding: 8, justifyContent: "space-between" }}>
        <T style={{ fontSize: 12 }}>
          {error || "اسحبي لاستكشاف البانوراما 360°"}
        </T>
        <Button
          label="+"
          secondary
          onPress={() => {
            angles.current.fov = Math.max(0.5, angles.current.fov - 0.2);
            draw.current?.render();
          }}
        />
        <Button
          label="−"
          secondary
          onPress={() => {
            angles.current.fov = Math.min(2, angles.current.fov + 0.2);
            draw.current?.render();
          }}
        />
      </Row>
    </View>
  );
}

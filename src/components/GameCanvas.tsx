import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { drawVolumeInverse, makeLight, packRgba, rotZXY, type Stage, type TurntableCache, type Volume } from "ply2d";
import { createTurntableCache } from "ply2d/cache";
import { createScene, type Scene, type SceneEntity } from "ply2d/scene";
import { compositeFxZ, createFxBuffer, splatFxDiscZ } from "ply2d/fx";
import { HOUSE_RADIUS, PIG_PROFILES, STRUCTURES, WORLD_RADIUS } from "../game/config";
import { canPlaceStructure } from "../game/engine";
import type { ClientCommand, GameState, StructureType } from "../game/types";
import { getVoxelCatalog } from "../game/voxels";

interface GameCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  localPeerId: string;
  buildMode: StructureType | null;
  onCancelBuild: () => void;
  onCommand: (cmd: ClientCommand) => void;
  camYawRef: React.MutableRefObject<number>;
}

const ART_W = 360;
const ART_H = 224;
const PAD = 2;

const FX_RAMPS: Record<number, number[]> = {
  1: [packRgba(168, 214, 242), packRgba(212, 238, 255), packRgba(246, 252, 255)], // Wolf Huff Wind
  2: [packRgba(172, 160, 142), packRgba(206, 196, 178), packRgba(236, 230, 218)], // Dust & Chimney Smoke
  3: [packRgba(192, 46, 28), packRgba(242, 102, 34), packRgba(255, 196, 74)], // Cayenne Pepper / Fire
  4: [packRgba(52, 168, 86), packRgba(114, 224, 128), packRgba(198, 255, 186)], // Healing / Soup Steam
  5: [packRgba(216, 152, 28), packRgba(248, 206, 56), packRgba(255, 246, 156)], // Golden Sparkle
};

// Decorative static meadow flowers
const FLOWERS = Array.from({ length: 22 }, (_, i) => {
  const a = i * 2.39996 + 0.4;
  const r = 46 + ((i * 37) % 158);
  return {
    id: `decor_flower_${i}`,
    x: Math.cos(a) * r,
    y: Math.sin(a) * r,
    hue: i % 4,
    yaw: (i * 0.9) % (Math.PI * 2),
  };
});

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function tintGrass(tod: number): {
  grassA: number;
  grassB: number;
  clearing: number;
  path: number;
  edge: number;
  sky: number;
} {
  // tod: 0 = sunny morning, 0.5 = amber sunset, 1.0 = wolf twilight
  const mixRGB = (m: [number, number, number], s: [number, number, number], n: [number, number, number]) => {
    const t = Math.max(0, Math.min(1, tod));
    let r: number, g: number, b: number;
    if (t < 0.5) {
      const u = t * 2;
      r = lerp(m[0], s[0], u);
      g = lerp(m[1], s[1], u);
      b = lerp(m[2], s[2], u);
    } else {
      const u = (t - 0.5) * 2;
      r = lerp(s[0], n[0], u);
      g = lerp(s[1], n[1], u);
      b = lerp(s[2], n[2], u);
    }
    return packRgba(Math.round(r), Math.round(g), Math.round(b));
  };

  return {
    grassA: mixRGB([126, 186, 94], [156, 152, 74], [64, 96, 76]),
    grassB: mixRGB([116, 176, 86], [144, 140, 66], [56, 86, 68]),
    clearing: mixRGB([212, 192, 140], [202, 154, 102], [112, 102, 98]),
    path: mixRGB([194, 168, 118], [182, 136, 88], [94, 88, 86]),
    edge: mixRGB([76, 128, 64], [94, 96, 52], [38, 58, 56]),
    sky: mixRGB([96, 152, 78], [112, 104, 58], [32, 46, 52]),
  };
}

function worldToView(wx: number, wy: number, camYaw: number): [number, number] {
  const c = Math.cos(camYaw);
  const s = Math.sin(camYaw);
  return [wx * c - wy * s, wx * s + wy * c];
}

function viewToWorld(vx: number, vy: number, camYaw: number): [number, number] {
  const c = Math.cos(-camYaw);
  const s = Math.sin(-camYaw);
  return [vx * c - vy * s, vx * s + vy * c];
}

export function GameCanvas({
  stateRef,
  localPeerId,
  buildMode,
  onCancelBuild,
  onCommand,
  camYawRef,
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pixelCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const buildModeRef = useRef<StructureType | null>(buildMode);
  buildModeRef.current = buildMode;

  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const onCancelBuildRef = useRef(onCancelBuild);
  onCancelBuildRef.current = onCancelBuild;

  const hoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const lastMoveSentRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const zoomRef = useRef<number>(1);
  const camTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const pixelCanvas = pixelCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!pixelCanvas || !overlayCanvas) return;

    const catalog = getVoxelCatalog();
    const offW = ART_W + PAD * 2;
    const offH = ART_H + PAD * 2;

    const off = document.createElement("canvas");
    off.width = offW;
    off.height = offH;
    const octx = off.getContext("2d")!;
    const imgData = octx.createImageData(offW, offH);

    const scene = createScene(offW, offH, {
      background: packRgba(116, 176, 86),
      squash: 0.66,
      lift: 1.0,
      outline: true,
      outlineOpts: {
        outlineCol: packRgba(28, 24, 30),
        creaseCol: packRgba(52, 42, 46),
        creaseDepth: 3.0,
      },
      shadows: true,
    });
    sceneRef.current = scene;

    const fx = createFxBuffer(offW, offH);
    const groundBuf = new Uint32Array(offW * offH);
    const activeEntities = new Map<string, SceneEntity>();

    // Lazy turntable caches for static props (flowers & idle resource nodes) for blazing 60 FPS!
    const inkOutlineOpts = {
      outlineCol: packRgba(28, 24, 30),
      creaseCol: packRgba(52, 42, 46),
      creaseDepth: 3.0,
    };
    const makePropCache = (vol: Volume, size: number, steps = 36): TurntableCache =>
      createTurntableCache(
        (cStage, angleRad, ax, ay) => {
          const M = rotZXY(angleRad, 0, 0);
          const [px, py, pz] = vol.pivot;
          drawVolumeInverse(
            cStage,
            vol,
            {
              M,
              bx: -(M[0] * px + M[1] * py + M[2] * pz),
              by: -(M[3] * px + M[4] * py + M[5] * pz),
              bz: -(M[6] * px + M[7] * py + M[8] * pz),
              partId: 1,
            },
            {
              originX: ax,
              originY: ay,
              squash: scene.camera.squash,
              lift: scene.camera.lift,
              light: scene.light,
            },
          );
        },
        { steps, size, outline: true, outlineOpts: inkOutlineOpts },
      );

    const flowerCaches = catalog.flowers.map((vol) => makePropCache(vol, 16, 16));
    let lastTodBucket = -1;

    const syncEntity = (
      id: string,
      volume: SceneEntity["volume"],
      x: number,
      y: number,
      z: number,
      yaw: number,
      radius: number,
      extra?: Partial<
        Pick<
          SceneEntity,
          "pitch" | "roll" | "swayX" | "swayY" | "shadow" | "sliceSpread" | "data" | "cache"
        >
      >,
    ) => {
      let ent = activeEntities.get(id);
      if (!ent) {
        ent = scene.add({
          id,
          volume,
          cache: extra?.cache,
          x,
          y,
          z,
          yaw,
          radius,
          shadow: extra?.shadow ?? true,
        });
        activeEntities.set(id, ent);
      }
      ent.volume = volume;
      ent.cache = extra?.cache;
      ent.x = x;
      ent.y = y;
      ent.z = z;
      ent.yaw = yaw;
      ent.radius = radius;
      ent.visible = true;
      ent.pitch = extra?.pitch ?? 0;
      ent.roll = extra?.roll ?? 0;
      ent.swayX = extra?.swayX ?? 0;
      ent.swayY = extra?.swayY ?? 0;
      ent.sliceSpread = extra?.sliceSpread ?? 1;
      ent.shadow = extra?.shadow ?? true;
      if (extra?.data) ent.data = extra.data;
    };

    const flushMoveInput = () => {
      const keys = keysRef.current;
      const inX =
        (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
        (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      const inY =
        (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
        (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
      let wdx = 0;
      let wdy = 0;
      if (inX !== 0 || inY !== 0) {
        const [rx, ry] = viewToWorld(inX, inY, camYawRef.current);
        const mag = Math.hypot(rx, ry) || 1;
        wdx = Number((rx / mag).toFixed(2));
        wdy = Number((ry / mag).toFixed(2));
      }
      if (
        Math.abs(wdx - lastMoveSentRef.current.dx) > 0.03 ||
        Math.abs(wdy - lastMoveSentRef.current.dy) > 0.03
      ) {
        lastMoveSentRef.current = { dx: wdx, dy: wdy };
        onCommandRef.current({ type: "move_input", dx: wdx, dy: wdy });
      }
    };

    // Instant synchronous keyboard handling (0-frame input dispatch!)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!keysRef.current.has(e.code)) {
        keysRef.current.add(e.code);
        flushMoveInput();
      }
      if (e.code === "Escape" && buildModeRef.current) {
        onCancelBuildRef.current();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (keysRef.current.delete(e.code)) {
        flushMoveInput();
      }
    };
    const onBlur = () => {
      if (keysRef.current.size > 0) {
        keysRef.current.clear();
        flushMoveInput();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    // Resize display canvases cleanly
    let dispW = ART_W * 3;
    let dispH = ART_H * 3;
    let displayScale = 3;

    const handleResize = () => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dispW = Math.max(320, Math.floor(rect.width));
      dispH = Math.max(200, Math.floor(rect.height));
      pixelCanvas.width = dispW;
      pixelCanvas.height = dispH;
      overlayCanvas.width = Math.floor(dispW * dpr);
      overlayCanvas.height = Math.floor(dispH * dpr);
      const ovCtx = overlayCanvas.getContext("2d");
      if (ovCtx) ovCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      displayScale = Math.max(dispW / ART_W, dispH / ART_H) * zoomRef.current;
    };
    handleResize();
    window.addEventListener("resize", handleResize);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current = Math.max(0.85, Math.min(1.65, zoomRef.current - e.deltaY * 0.0008));
      handleResize();
    };
    overlayCanvas.addEventListener("wheel", onWheel, { passive: false });

    let rafId = 0;
    let lastTime = performance.now();

    const drawMeadowGround = (stage: Stage, ox: number, oy: number, camYaw: number, tod: number) => {
      const pal = tintGrass(tod);
      const buf = stage.buf32;
      const squash = scene.camera.squash;
      const invSquash = 1 / squash;
      const cosA = Math.cos(-camYaw);
      const sinA = Math.sin(-camYaw);

      for (let sy = 0; sy < stage.ah; sy++) {
        const vy = (sy - oy) * invSquash;
        const rowOff = sy * stage.aw;
        for (let sx = 0; sx < stage.aw; sx++) {
          const vx = sx - ox;
          const r2 = vx * vx + vy * vy;
          if (r2 > (WORLD_RADIUS + 8) * (WORLD_RADIUS + 8)) {
            buf[rowOff + sx] = pal.sky;
            continue;
          }
          if (r2 > (WORLD_RADIUS - 6) * (WORLD_RADIUS - 6)) {
            buf[rowOff + sx] = pal.edge;
            continue;
          }
          // Rotate into world coordinates for crisp world-locked meadow paths & tile pattern!
          const wx = vx * cosA - vy * sinA;
          const wy = vx * sinA + vy * cosA;
          if (r2 < 46 * 46) {
            // Central dirt & cobblestone yard around Pig House
            buf[rowOff + sx] = pal.clearing;
          } else if (
            (Math.abs(wx) < 8 && wy > 36 && wy < 145) ||
            (Math.abs(wy) < 8 && Math.abs(wx) > 36 && Math.abs(wx) < 145)
          ) {
            buf[rowOff + sx] = pal.path;
          } else {
            const tx = Math.floor(wx / 16);
            const ty = Math.floor(wy / 16);
            buf[rowOff + sx] = ((tx + ty) & 1) === 0 ? pal.grassA : pal.grassB;
          }
        }
      }
      stage.markDirty(0, 0, stage.aw, stage.ah);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const state = stateRef.current;

      // Smooth Q/E camera rotation!
      const keys = keysRef.current;
      const rotDir = (keys.has("KeyE") ? 1 : 0) - (keys.has("KeyQ") ? 1 : 0);
      if (rotDir !== 0) {
        camYawRef.current += rotDir * 1.9 * dt;
        flushMoveInput();
      }
      const camYaw = camYawRef.current;

      // Dynamic Time-of-Day sun angle & vibrant cel-shaded lighting!
      const tod = state.timeOfDay;
      scene.light = makeLight(
        [lerp(-0.52, 0.42, tod), lerp(-0.42, -0.25, tod), lerp(0.78, 0.48, tod)],
        scene.camera.squash,
        {
          ambient: lerp(0.52, 0.32, tod),
          emissiveBoost: lerp(1.05, 1.55, tod),
        },
      );
      const todBucket = Math.round(tod * 5);
      if (todBucket !== lastTodBucket) {
        lastTodBucket = todBucket;
        for (const c of flowerCaches) c.clear();
      }
      scene.background = tintGrass(tod).sky;

      // Follow local player's pig (blended gently toward central house so battlefield stays visible!)
      const myPig = state.pigs.find((p) => p.ownerPeerId === localPeerId) ?? state.pigs[0];
      if (myPig) {
        const [vx, vy] = worldToView(myPig.x * 0.62, myPig.y * 0.62, camYaw);
        camTargetRef.current.x = vx;
        camTargetRef.current.y = vy;
      }
      scene.camera.follow(camTargetRef.current.x, camTargetRef.current.y, dt);

      // Mark all currently synced entities hidden first, then reveal active ones
      const seenIds = new Set<string>();

      // 1. Central Pig House
      const houseShakeX =
        state.house.shakeTimer > 0 ? Math.sin(now * 0.08) * 2.5 * state.house.shakeTimer : 0;
      const houseVol = catalog.houses[Math.max(0, Math.min(4, state.house.tier - 1))];
      syncEntity("house", houseVol, houseShakeX, 0, 0, camYaw, HOUSE_RADIUS, {
        swayX: state.house.shakeTimer > 0 ? Math.sin(now * 0.07) * 0.12 : 0,
        data: { kind: "house" },
      });
      seenIds.add("house");

      // 2. Resource Nodes
      for (const n of state.nodes) {
        if (n.amount <= 0) continue;
        const [rx, ry] = worldToView(n.x, n.y, camYaw);
        const sway =
          n.type === "wood"
            ? Math.sin(now * 0.002 + n.x) * 0.04 + (n.hitFlash > 0 ? Math.sin(now * 0.06) * 0.16 : 0)
            : n.hitFlash > 0
              ? Math.sin(now * 0.06) * 0.14
              : 0;
        syncEntity(n.id, catalog.resources[n.type], rx, ry, n.hitFlash > 0 ? 1.5 : 0, n.yaw + camYaw, 10, {
          swayX: sway,
          data: { kind: "node", nodeId: n.id },
        });
        seenIds.add(n.id);
      }

      // 3. Structures & Traps
      for (const s of state.structures) {
        const [rx, ry] = worldToView(s.x, s.y, camYaw);
        syncEntity(s.id, catalog.structures[s.type], rx, ry, 0, s.yaw + camYaw, STRUCTURES[s.type].radius, {
          shadow: s.type !== "mud_trap",
          data: { kind: "structure", structureId: s.id },
        });
        seenIds.add(s.id);
      }

      // 4. World Items (Crates & Golden Truffles)
      for (const it of state.items) {
        const [rx, ry] = worldToView(it.x, it.y, camYaw);
        const vol = it.type === "golden_truffle" ? catalog.items.golden_truffle : catalog.mysteryCrate;
        const bob = 2.5 + Math.sin(it.bobPhase) * 2.5;
        syncEntity(it.id, vol, rx, ry, bob, now * 0.0022 + camYaw, 8, {
          data: { kind: "item", itemId: it.id },
        });
        seenIds.add(it.id);
      }

      // 5. Pigs!
      for (const p of state.pigs) {
        const [rx, ry] = worldToView(p.x, p.y, camYaw);
        const moving = Math.hypot(p.vx, p.vy) > 5;
        const roll = p.stunTimer > 0 ? 0.35 : moving ? Math.sin(p.wobblePhase) * 0.12 : 0;
        syncEntity(p.id, catalog.pigs[p.pigId], rx, ry, p.z, p.yaw + camYaw, 8, {
          roll,
          data: { kind: "pig", pigId: p.id },
        });
        seenIds.add(p.id);
      }

      // 6. Big Bad Wolf & Wolf Pups!
      for (const w of state.wolves) {
        const [rx, ry] = worldToView(w.x, w.y, camYaw);
        const vol = w.isPup
          ? catalog.wolfPup
          : w.state === "inhaling" || w.state === "huffing"
            ? catalog.wolfInhale
            : catalog.wolfNormal;
        const pitch = w.state === "huffing" ? 0.15 : w.state === "sneezing" ? -0.25 : 0;
        const spread = w.state === "inhaling" ? 1 + Math.sin(now * 0.03) * 0.08 : 1;
        syncEntity(w.id, vol, rx, ry, w.z, w.yaw + camYaw, w.isPup ? 8 : 13, {
          pitch,
          sliceSpread: spread,
          data: { kind: "wolf", wolfId: w.id },
        });
        seenIds.add(w.id);
      }

      // 7. Projectiles
      for (const pr of state.projectiles) {
        const [rx, ry] = worldToView(pr.x, pr.y, camYaw);
        syncEntity(pr.id, catalog.projectiles[pr.kind], rx, ry, Math.max(2, pr.z), now * 0.01, 3, {
          shadow: true,
        });
        seenIds.add(pr.id);
      }

      // 8. Decorative Meadow Flowers (RLE turntable-cached for near-zero CPU cost!)
      for (const fl of FLOWERS) {
        const [rx, ry] = worldToView(fl.x, fl.y, camYaw);
        syncEntity(fl.id, catalog.flowers[fl.hue], rx, ry, 0, fl.yaw + camYaw, 3, {
          shadow: false,
          cache: flowerCaches[fl.hue],
        });
        seenIds.add(fl.id);
      }

      // Remove gone entities cleanly
      for (const id of Array.from(activeEntities.keys())) {
        if (!seenIds.has(id)) {
          scene.remove(id);
          activeEntities.delete(id);
        }
      }

      // Render 2.5D sprite-stacked stage with depth-sorted FX & true tinted ground shadows!
      fx.clear();
      const q = scene.render({
        scale: displayScale,
        onBeforeEntities: (stage, ox, oy) => {
          drawMeadowGround(stage, ox, oy, camYaw, tod);
          groundBuf.set(stage.buf32);
        },
        onAfterOutlines: (stage, ox, oy) => {
          // Replace ply2d's default light-paper shadow tint with true multiplicative ground shadows
          // while preserving crisp 1px ink outlines!
          const { buf32, shBuf, idBuf } = stage;
          const inkCol = packRgba(28, 24, 30);
          const total = buf32.length;
          for (let i = 0; i < total; i++) {
            const sh = shBuf[i];
            if (sh > 0 && idBuf[i] === 0 && buf32[i] !== inkCol) {
              const g = groundBuf[i];
              const mult = sh >= 2 ? 0.68 : 0.8;
              const r = Math.round((g & 255) * mult);
              const gr = Math.round(((g >>> 8) & 255) * mult);
              const b = Math.round(((g >>> 16) & 255) * mult);
              buf32[i] = (0xff000000 | (b << 16) | (gr << 8) | r) >>> 0;
            }
          }
          for (const pf of state.puffs) {
            const [rx, ry] = worldToView(pf.x, pf.y, camYaw);
            const u = pf.age / pf.life;
            const rad = pf.size * (0.65 + u * 0.9) * (1 - u * 0.45);
            const intensity = Math.max(0, (1 - u) * 235);
            splatFxDiscZ(
              fx,
              stage,
              ox + rx,
              oy + ry * scene.camera.squash - pf.z,
              rad,
              intensity,
              pf.kind,
              scene.camera.depthOf(ry, pf.z),
            );
          }
          compositeFxZ(fx, stage, FX_RAMPS, { outlineCol: packRgba(34, 28, 36) });
        },
      });

      // Blit crisp nearest-neighbor pixel buffer onto display canvas
      imgData.data.set(new Uint8ClampedArray(scene.stage.buf32.buffer));
      octx.putImageData(imgData, 0, 0);

      const dctx = pixelCanvas.getContext("2d")!;
      dctx.imageSmoothingEnabled = false;
      const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 3 : 0;
      const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 3 : 0;

      const drawW = offW * displayScale;
      const drawH = offH * displayScale;
      const baseDrawX = Math.round((dispW - ART_W * displayScale) * 0.5 - PAD * displayScale + q.offsetX + shakeX);
      const baseDrawY = Math.round((dispH - ART_H * displayScale) * 0.5 - PAD * displayScale + q.offsetY + shakeY);

      dctx.fillStyle = "#1d2a20";
      dctx.fillRect(0, 0, dispW, dispH);
      dctx.drawImage(off, 0, 0, offW, offH, baseDrawX, baseDrawY, drawW, drawH);

      // Draw crisp vector UI overlay (HP bars, speech bubbles, wind telegraph, RTS build ghost!)
      const ov = overlayCanvas.getContext("2d")!;
      ov.clearRect(0, 0, dispW, dispH);

      const worldToScreen = (wx: number, wy: number, wz = 0): [number, number] => {
        const [rx, ry] = worldToView(wx, wy, camYaw);
        const ax = q.originX + rx;
        const ay = q.originY + ry * scene.camera.squash - wz;
        return [baseDrawX + ax * displayScale, baseDrawY + ay * displayScale];
      };

      // 1. Wolf Inhale Danger Cone Telegraph!
      for (const w of state.wolves) {
        if (w.state === "inhaling" || w.state === "huffing") {
          const [sx, sy] = worldToScreen(w.x, w.y, 2);
          const coneLen = (w.isPup ? 46 : 78);
          const [ex1, ey1] = worldToScreen(
            w.x + Math.cos(w.huffAngle - 0.45) * coneLen,
            w.y + Math.sin(w.huffAngle - 0.45) * coneLen,
            2,
          );
          const [ex2, ey2] = worldToScreen(
            w.x + Math.cos(w.huffAngle + 0.45) * coneLen,
            w.y + Math.sin(w.huffAngle + 0.45) * coneLen,
            2,
          );
          ov.save();
          ov.beginPath();
          ov.moveTo(sx, sy);
          ov.lineTo(ex1, ey1);
          ov.lineTo(ex2, ey2);
          ov.closePath();
          ov.fillStyle =
            w.state === "huffing" ? "rgba(186, 230, 253, 0.34)" : "rgba(239, 68, 68, 0.28)";
          ov.strokeStyle =
            w.state === "huffing" ? "rgba(125, 211, 252, 0.85)" : "rgba(248, 113, 113, 0.9)";
          ov.lineWidth = 2;
          ov.fill();
          ov.stroke();
          ov.restore();
        }
      }

      // 2. Local Pig RTS Waypoint Ring
      if (myPig && myPig.task.kind === "move") {
        const [wx, wy] = worldToScreen(myPig.task.x, myPig.task.y, 0);
        const pulse = 7 + Math.sin(now * 0.01) * 3;
        ov.save();
        ov.strokeStyle = "#fde047";
        ov.lineWidth = 2.5;
        ov.beginPath();
        ov.ellipse(wx, wy, pulse * 1.4, pulse * 0.9, 0, 0, Math.PI * 2);
        ov.stroke();
        ov.restore();
      }

      // 3. RTS Build Placement Ghost & Range Ring!
      if (buildModeRef.current && hoverWorldRef.current) {
        const bType = buildModeRef.current;
        const hw = hoverWorldRef.current;
        const cfg = STRUCTURES[bType];
        const check = canPlaceStructure(state, bType, hw.x, hw.y);
        const [gx, gy] = worldToScreen(hw.x, hw.y, 0);
        ov.save();
        // Range circle
        ov.strokeStyle = check.ok ? "rgba(74, 222, 128, 0.55)" : "rgba(248, 113, 113, 0.55)";
        ov.fillStyle = check.ok ? "rgba(74, 222, 128, 0.14)" : "rgba(248, 113, 113, 0.16)";
        ov.lineWidth = 2;
        ov.setLineDash([6, 4]);
        ov.beginPath();
        ov.ellipse(gx, gy, cfg.range * displayScale, cfg.range * scene.camera.squash * displayScale, 0, 0, Math.PI * 2);
        ov.fill();
        ov.stroke();
        // Footprint circle
        ov.setLineDash([]);
        ov.fillStyle = check.ok ? "rgba(74, 222, 128, 0.45)" : "rgba(239, 68, 68, 0.45)";
        ov.beginPath();
        ov.ellipse(gx, gy, cfg.radius * displayScale, cfg.radius * scene.camera.squash * displayScale, 0, 0, Math.PI * 2);
        ov.fill();
        ov.stroke();
        // Label
        ov.font = "700 12px Nunito, sans-serif";
        ov.textAlign = "center";
        ov.fillStyle = "#ffffff";
        ov.strokeStyle = "#1c1917";
        ov.lineWidth = 3;
        const msg = check.ok ? `Click to build ${cfg.name}` : check.reason ?? "Invalid spot";
        ov.strokeText(msg, gx, gy - 18);
        ov.fillText(msg, gx, gy - 18);
        ov.restore();
      }

      // 4. House HP bar
      {
        const [hx, hy] = worldToScreen(0, 0, state.house.tier >= 5 ? 40 : 32);
        drawBar(ov, hx, hy, 74, 8, state.house.hp / Math.max(1, state.house.maxHp), "#4ade80", "#1c1917");
      }

      // 5. Structure HP bars (when damaged)
      for (const s of state.structures) {
        if (s.hp < s.maxHp) {
          const [sx, sy] = worldToScreen(s.x, s.y, 18);
          drawBar(ov, sx, sy, 36, 5, s.hp / s.maxHp, "#38bdf8", "#1c1917");
        }
      }

      // 6. Wolf HP bars + Speech bubbles
      for (const w of state.wolves) {
        const [wx, wy] = worldToScreen(w.x, w.y, w.isPup ? 18 : 26);
        drawBar(
          ov,
          wx,
          wy,
          w.isPup ? 38 : 66,
          w.isPup ? 5 : 8,
          w.hp / Math.max(1, w.maxHp),
          "#ef4444",
          "#1c1917",
        );
        if (w.speech) {
          drawSpeechBubble(ov, wx, wy - 16, w.speech, "#fef2f2", "#b91c1c");
        }
      }

      // 7. Pig Name Tags + Highlight Ring + Speech Bubbles!
      for (const p of state.pigs) {
        const [px, py] = worldToScreen(p.x, p.y, p.z + 20);
        const [gx, gy] = worldToScreen(p.x, p.y, 0);
        const isMe = p.ownerPeerId === localPeerId;
        const accent = PIG_PROFILES[p.pigId].accentHex;

        // Subtle ring under local player's pig
        if (isMe) {
          ov.save();
          ov.strokeStyle = "#fde047";
          ov.lineWidth = 2;
          ov.beginPath();
          ov.ellipse(gx, gy, 10 * displayScale * 0.55, 6 * displayScale * 0.55, 0, 0, Math.PI * 2);
          ov.stroke();
          ov.restore();
        }

        // Name pill
        ov.save();
        ov.font = isMe ? "800 12px Nunito, sans-serif" : "700 11px Nunito, sans-serif";
        ov.textAlign = "center";
        ov.lineWidth = 3.5;
        ov.strokeStyle = "rgba(24, 20, 26, 0.88)";
        ov.fillStyle = isMe ? "#fef08a" : accent;
        const label = isMe ? `★ ${p.name}` : p.name;
        ov.strokeText(label, px, py);
        ov.fillText(label, px, py);
        ov.restore();

        if (p.speech) {
          drawSpeechBubble(ov, px, py - 14, p.speech, "#fffbeb", "#292524");
        }
      }

      // 8. Floating Resource / Combat Texts
      for (const ft of state.floatingTexts) {
        const [fxScreen, fyScreen] = worldToScreen(ft.x, ft.y, ft.z);
        const alpha = Math.max(0, 1 - ft.age / ft.life);
        ov.save();
        ov.globalAlpha = alpha;
        ov.font = "800 13px Fredoka, Nunito, sans-serif";
        ov.textAlign = "center";
        ov.lineWidth = 3.5;
        ov.strokeStyle = "#1c1917";
        ov.fillStyle = ft.color;
        ov.strokeText(ft.text, fxScreen, fyScreen);
        ov.fillText(ft.text, fxScreen, fyScreen);
        ov.restore();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", handleResize);
      overlayCanvas.removeEventListener("wheel", onWheel);
    };
  }, [localPeerId, stateRef, camYawRef]);

  // Convert pointer event on overlayCanvas into art-pixel coordinates & world (x,y)
  const pointerToCoords = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const canvas = overlayCanvasRef.current;
    const scene = sceneRef.current;
    if (!canvas || !scene) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const displayScale = Math.max(rect.width / ART_W, rect.height / ART_H) * zoomRef.current;
    const q = scene.camera.quantizedOrigin(scene.stage.aw, scene.stage.ah, displayScale);
    const baseDrawX = (rect.width - ART_W * displayScale) * 0.5 - PAD * displayScale + q.offsetX;
    const baseDrawY = (rect.height - ART_H * displayScale) * 0.5 - PAD * displayScale + q.offsetY;
    const artX = (sx - baseDrawX) / displayScale;
    const artY = (sy - baseDrawY) / displayScale;
    const viewX = artX - q.originX;
    const viewY = (artY - q.originY) / scene.camera.squash;
    const [wx, wy] = viewToWorld(viewX, viewY, camYawRef.current);
    return { artX, artY, wx, wy };
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const c = pointerToCoords(e);
    if (c) hoverWorldRef.current = { x: c.wx, y: c.wy };
  };

  const handleMouseDown = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const c = pointerToCoords(e);
    if (!c) return;

    // Right click: cancel build mode or issue RTS move order
    if (e.button === 2) {
      if (buildModeRef.current) {
        onCancelBuildRef.current();
      } else {
        onCommandRef.current({ type: "click_ground", x: c.wx, y: c.wy });
      }
      return;
    }

    // Left click in Build Mode: place structure!
    if (buildModeRef.current) {
      const check = canPlaceStructure(stateRef.current, buildModeRef.current, c.wx, c.wy);
      onCommandRef.current({
        type: "build_structure",
        structureType: buildModeRef.current,
        x: c.wx,
        y: c.wy,
      });
      if (check.ok && !e.shiftKey) {
        onCancelBuildRef.current();
      }
      return;
    }

    // Left click normal: try ply2d pixel-exact picking first!
    const picked = sceneRef.current?.pick(Math.round(c.artX), Math.round(c.artY));
    if (picked?.data?.kind === "node" && typeof picked.data.nodeId === "string") {
      onCommandRef.current({ type: "click_node", nodeId: picked.data.nodeId });
      return;
    }
    if (picked?.data?.kind === "item" && typeof picked.data.itemId === "string") {
      onCommandRef.current({ type: "click_item", itemId: picked.data.itemId });
      return;
    }
    if (picked?.data?.kind === "house") {
      onCommandRef.current({ type: "click_house" });
      return;
    }

    // Generous proximity fallback so clicking near a crate/node/house always feels crisp!
    const st = stateRef.current;
    const nearItem = st.items.find((it) => Math.hypot(it.x - c.wx, it.y - c.wy) < 18);
    if (nearItem) {
      onCommandRef.current({ type: "click_item", itemId: nearItem.id });
      return;
    }
    const nearNode = st.nodes.find((n) => n.amount > 0 && Math.hypot(n.x - c.wx, n.y - c.wy) < 20);
    if (nearNode) {
      onCommandRef.current({ type: "click_node", nodeId: nearNode.id });
      return;
    }
    if (Math.hypot(c.wx, c.wy) < HOUSE_RADIUS + 8) {
      onCommandRef.current({ type: "click_house" });
      return;
    }

    onCommandRef.current({ type: "click_ground", x: c.wx, y: c.wy });
  };

  return (
    <div ref={containerRef} className="game-canvas-wrap">
      <canvas ref={pixelCanvasRef} className="game-canvas-pixel" />
      <canvas
        ref={overlayCanvasRef}
        className={`game-canvas-overlay ${buildMode ? "cursor-crosshair" : "cursor-pointer"}`}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}

function drawBar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  ratio: number,
  fill: string,
  border: string,
): void {
  const r = Math.max(0, Math.min(1, ratio));
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);
  ctx.save();
  ctx.fillStyle = border;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = "rgba(30, 26, 32, 0.85)";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, Math.round(w * r), h);
  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  bg: string,
  fg: string,
): void {
  ctx.save();
  ctx.font = "700 11px Nunito, sans-serif";
  const padX = 8;
  const padY = 4;
  const tw = ctx.measureText(text).width;
  const bw = Math.min(220, tw + padX * 2);
  const bh = 20 + padY;
  const x = Math.round(cx - bw / 2);
  const y = Math.round(cy - bh);

  ctx.fillStyle = bg;
  ctx.strokeStyle = "#1c1917";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, 8);
  ctx.fill();
  ctx.stroke();

  // Little speech pointer triangle
  ctx.beginPath();
  ctx.moveTo(cx - 4, y + bh);
  ctx.lineTo(cx, y + bh + 5);
  ctx.lineTo(cx + 4, y + bh);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, y + bh / 2 + 0.5, bw - padX);
  ctx.restore();
}

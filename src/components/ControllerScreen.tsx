/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  Gamepad2,
  Tv,
  Move,
  Settings,
  Sliders,
  RotateCcw,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Sparkles,
  Zap,
  Check,
  Eye,
  Activity
} from "lucide-react";
import { ControllerButton, JoystickState, SwipeState, ConnectionState, GameSettings } from "../types";
import { SandboxScreen } from "./SandboxScreen";

// Default button layout similar to CoD Mobile "2-thumb" or "3-finger claw" layout
const DEFAULT_BUTTONS: ControllerButton[] = [
  { id: "aim", action: "AIM", label: "ADS", x: 84, y: 35, size: 70, anchor: "right", isActive: false, shape: "circle", visible: true },
  { id: "shoot", action: "SHOOT", label: "FIRE", x: 88, y: 62, size: 85, anchor: "right", isActive: false, shape: "circle", visible: true },
  { id: "jump", action: "JUMP", label: "JUMP", x: 74, y: 76, size: 60, anchor: "right", isActive: false, shape: "circle", visible: true },
  { id: "crouch", action: "CROUCH", label: "CROUCH", x: 84, y: 84, size: 60, anchor: "right", isActive: false, shape: "circle", visible: true },
  { id: "reload", action: "RELOAD", label: "RELOAD", x: 94, y: 84, size: 60, anchor: "right", isActive: false, shape: "circle", visible: true },
  { id: "switch", action: "WEAPON_CYCLE", label: "SWAP", x: 72, y: 15, size: 65, anchor: "right", shape: "rounded", isActive: false, visible: true },
  { id: "grenade", action: "GRENADE", label: "NADE", x: 55, y: 12, size: 50, anchor: "right", shape: "circle", isActive: false, visible: true },
  { id: "treatment", action: "TREATMENT", label: "MEDS", x: 45, y: 12, size: 50, anchor: "right", shape: "circle", isActive: false, visible: true },
  { id: "map", action: "MAP", label: "MAP", x: 12, y: 10, size: 45, anchor: "left", shape: "rounded", isActive: false, visible: true },
  { id: "scoreboard", action: "SCOREBOARD", label: "SCORE", x: 20, y: 10, size: 45, anchor: "left", shape: "rounded", isActive: false, visible: true },
  { id: "melee", action: "MELEE", label: "KNIFE", x: 68, y: 55, size: 55, anchor: "right", shape: "circle", isActive: false, visible: true },
];

export function ControllerScreen() {
  // HUD buttons configuration
  const [buttons, setButtons] = useState<ControllerButton[]>(() => {
    const saved = localStorage.getItem("cod_hud_layout");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { return DEFAULT_BUTTONS; }
    }
    return DEFAULT_BUTTONS;
  });

  // Settings
  const [settings, setSettings] = useState<GameSettings>({
    serverIp: "192.168.1.50:8765",
    sensitivity: 1.5,
    showOnScreenJoysticks: true,
    hapticFeedback: true,
    streamQuality: 75,
    streamResolution: "480p",
    audioEnabled: true
  });

  // Active selection for Drag/HUD Customization mode
  const [isHudEditing, setIsHudEditing] = useState(false);
  const [selectedButtonId, setSelectedButtonId] = useState<string | null>(null);

  // Streaming Mode vs Simulator Sandbox Mode
  const [mode, setMode] = useState<"sandbox" | "streaming">("sandbox");

  // Web socket reference for connection to the laptop running python script
  const wsRef = useRef<WebSocket | null>(null);
  const [connState, setConnState] = useState<ConnectionState>({ status: "disconnected" });

  // Joystick controller state (movement - left)
  const [leftJoy, setLeftJoy] = useState<JoystickState>({
    isActive: false, startX: 0, startY: 0, curX: 0, curY: 0, valX: 0, valY: 0, touchId: null
  });

  // Right-side swipe look tracking state (camera movement - right relative trackpad)
  const rightSwipeRef = useRef<SwipeState>({
    isActive: false, lastX: 0, lastY: 0, deltaX: 0, deltaY: 0, touchId: null
  });

  // Performance parameters
  const [fps, setFps] = useState(0);
  const [latency, setLatency] = useState(0);
  const [packetCount, setPacketCount] = useState(0);
  const lastPacketTimeRef = useRef<number>(Date.now());
  const canvasStreamRef = useRef<HTMLCanvasElement>(null);

  // Simulated FPS player character positions
  const [playerX, setPlayerX] = useState(2.5);
  const [playerY, setPlayerY] = useState(2.5);
  const [playerAngle, setPlayerAngle] = useState(0.4); // looking slightly right
  const [isSandboxFiring, setIsSandboxFiring] = useState(false);
  const [isSandboxCrouched, setIsSandboxCrouched] = useState(false);
  const [jumpY, setJumpY] = useState(0);
  const [bullets, setBullets] = useState<any[]>([]);

  // Jump animation state
  const isJumpingRef = useRef(false);

  // Audio queue context
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Ref window dimensions for responsive mapping
  const containerRef = useRef<HTMLDivElement>(null);

  // Trigger brief haptic buzz when pressing virtual buttons
  const triggerHaptic = (ms = 25) => {
    if (settings.hapticFeedback && "vibrate" in navigator) {
      try { navigator.vibrate(ms); } catch (e) {}
    }
  };

  // Keyboard navigation mappings (WASD and simple inputs) for developer desktop preview testing!
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT") return;

      const code = e.code;
      if (code === "KeyW") setLeftJoy(prev => ({ ...prev, isActive: true, valY: -1 }));
      if (code === "KeyS") setLeftJoy(prev => ({ ...prev, isActive: true, valY: 1 }));
      if (code === "KeyA") setLeftJoy(prev => ({ ...prev, isActive: true, valX: -1 }));
      if (code === "KeyD") setLeftJoy(prev => ({ ...prev, isActive: true, valX: 1 }));

      // Map jump/shoot to spacebar and clicks
      if (code === "Space") handleButtonPress("jump");
      if (code === "KeyC") handleButtonPress("crouch");
      if (code === "KeyR") handleButtonPress("reload");
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT") return;

      const code = e.code;
      if (["KeyW", "KeyS", "KeyA", "KeyD"].includes(code)) {
        setLeftJoy(prev => {
          const next = { ...prev };
          if (code === "KeyW" || code === "KeyS") next.valY = 0;
          if (code === "KeyA" || code === "KeyD") next.valX = 0;
          if (next.valX === 0 && next.valY === 0) next.isActive = false;
          return next;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, []);

  // Sync state loop to compute simulation frame coordinates or transmit controller events to python ws
  useEffect(() => {
    const interval = setInterval(() => {
      // 1. If moving through JoyStick, update position relative to player angle
      if (leftJoy.isActive && (leftJoy.valX !== 0 || leftJoy.valY !== 0)) {
        const speed = isSandboxCrouched ? 0.04 : (leftJoy.valY < -0.85 ? 0.095 : 0.06); // Sprint speed, jog speed, crouch crawl

        // angle calculations
        const moveAngle = playerAngle + Math.atan2(leftJoy.valY, leftJoy.valX);
        const nextX = playerX + Math.cos(moveAngle) * speed;
        const nextY = playerY + Math.sin(moveAngle) * speed;

        // Simple bounding circle collision
        const mapX = Math.floor(nextX);
        const mapY = Math.floor(nextY);
        if (mapX >= 1 && mapX < 11 && mapY >= 1 && mapY < 10) {
          // No walls there
          const MAP = [
            [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
            [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
            [1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1],
            [1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1],
            [1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1],
            [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1],
            [1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1],
            [1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1],
            [1, 0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1],
            [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
            [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
          ];
          if (MAP[mapY][mapX] === 0) {
            setPlayerX(nextX);
            setPlayerY(nextY);
          }
        }
      }

      // 2. Add relative swipe deltas to view rotation
      if (rightSwipeRef.current.isActive) {
        setPlayerAngle((prev) => prev + (rightSwipeRef.current.deltaX * 0.003 * settings.sensitivity));
        // Reset deltas so they don't compound
        rightSwipeRef.current.deltaX = 0;
        rightSwipeRef.current.deltaY = 0;
      }

      // 3. Transmit packets to the Windows Companion PC over local WebSocket
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        const payload = {
          t: "input",
          lsX: leftJoy.valX,
          lsY: leftJoy.valY * -1, // invert vertical for XInput standard axes
          deltaX: rightSwipeRef.current.deltaX * settings.sensitivity,
          deltaY: rightSwipeRef.current.deltaY * settings.sensitivity,
          buttons: buttons.map(b => ({ action: b.action, active: b.isActive }))
        };
        wsRef.current.send(JSON.stringify(payload));
        setPacketCount(p => p + 1);
      }
    }, 16); // ~60hz transmission rate for low latency gameplay controls

    return () => clearInterval(interval);
  }, [leftJoy, playerX, playerY, playerAngle, buttons, isSandboxCrouched, settings, mode]);

  // Connect to Local Python Companion PC WebSockets
  const connectToServer = () => {
    ensureAudioContext();
    if (wsRef.current) {
      wsRef.current.close();
    }

    setConnState({ status: "connecting" });
    const wsUrl = `ws://${settings.serverIp}`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnState({ status: "connected" });
        triggerHaptic(150);
        
        // Send initial resolution configuration packet
        ws.send(JSON.stringify({
          t: "config",
          quality: settings.streamQuality,
          resolution: settings.streamResolution,
          audio: settings.audioEnabled
        }));
      };

      ws.onmessage = async (event) => {
        const now = Date.now();
        setLatency(Math.max(1, now - lastPacketTimeRef.current));
        lastPacketTimeRef.current = now;

        if (typeof event.data === "string") {
          try {
            const data = JSON.parse(event.data);
            if (data.t === "stat") {
              setFps(data.fps || 0);
            }
          } catch (e) {}
        } else {
          // Binary message: screenshare videostream blob or audio stream chunk
          const headerSize = 4;
          const arrayBuffer = await event.data.arrayBuffer();
          if (arrayBuffer.byteLength <= headerSize) return;

          const view = new DataView(arrayBuffer);
          const type = view.getUint32(0); // 0xFFFF0001 for frame, 0xFFFF0002 for Audio PCM

          if (type === 0xFFFF0001) {
            // Screen JPG frames
            const frameBytes = new Uint8Array(arrayBuffer, headerSize);
            const blob = new Blob([frameBytes], { type: "image/jpeg" });
            const url = URL.createObjectURL(blob);

            // Draw to streaming canvas dynamically
            const ctx = canvasStreamRef.current?.getContext("2d");
            if (ctx && canvasStreamRef.current) {
              const image = new Image();
              image.onload = () => {
                ctx.drawImage(image, 0, 0, canvasStreamRef.current!.width, canvasStreamRef.current!.height);
                URL.revokeObjectURL(url);
              };
              image.src = url;
            }
          } else if (type === 0xFFFF0002 && settings.audioEnabled) {
            // Audio PCM raw float32 chunk
            try {
              if (!audioCtxRef.current) {
                audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
              }
              const audioCtx = audioCtxRef.current;
              if (audioCtx.state === "suspended") {
                await audioCtx.resume();
              }

              const audioFloats = new Float32Array(arrayBuffer, headerSize);
              const audioBuffer = audioCtx.createBuffer(1, audioFloats.length, 44100);
              audioBuffer.copyToChannel(audioFloats, 0);

              const source = audioCtx.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(audioCtx.destination);
              source.start();
            } catch (e) {}
          }
        }
      };

      ws.onclose = () => {
        setConnState({ status: "disconnected" });
      };

      ws.onerror = () => {
        setConnState({ status: "error", errorMsg: "Could not connect to PC Companion." });
      };

    } catch (e) {
      setConnState({ status: "error", errorMsg: "Invalid socket URL configuration." });
    }
  };

  const disconnectFromServer = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnState({ status: "disconnected" });
  };

  // Set individual button state functions
  const handleButtonPress = (id: string) => {
    triggerHaptic(30);

    const matchBtn = buttons.find(b => b.id === id);
    if (!matchBtn) return;

    // Local action simulation linkage
    switch (matchBtn.action) {
      case "SHOOT":
        setIsSandboxFiring(true);
        break;
      case "AIM":
        // Toggle ADS zoom
        setButtons(prev => prev.map(b => b.id === id ? { ...b, isActive: !b.isActive } : b));
        break;
      case "CROUCH":
        setIsSandboxCrouched(!isSandboxCrouched);
        setButtons(prev => prev.map(b => b.id === id ? { ...b, isActive: !isSandboxCrouched } : b));
        break;
      case "JUMP":
        if (!isJumpingRef.current) {
          isJumpingRef.current = true;
          // Animate small camera jump curve
          let progress = 0;
          const jumpInterval = setInterval(() => {
            progress += 0.1;
            const y = Math.sin(progress * Math.PI) * 0.6; // height max offset
            setJumpY(y);
            if (progress >= 1.0) {
              clearInterval(jumpInterval);
              setJumpY(0);
              isJumpingRef.current = false;
            }
          }, 35);
        }
        break;
      default:
        // Temp light flare for button indicator feedback
        setButtons(prev => prev.map(b => b.id === id ? { ...b, isActive: true } : b));
        setTimeout(() => {
          setButtons(prev => prev.map(b => b.id === id ? (b.action === "AIM" || b.action === "CROUCH" ? b : { ...b, isActive: false }) : b));
        }, 150);
    }
  };

  const handleButtonRelease = (id: string) => {
    const matchBtn = buttons.find(b => b.id === id);
    if (!matchBtn) return;

    if (matchBtn.action === "AIM" || matchBtn.action === "CROUCH") {
      // Toggle inputs - don't clear automatically
      return;
    }

    setButtons(prev => prev.map(b => b.id === id ? { ...b, isActive: false } : b));
  };

  // Setup standard AudioContext safely with fallback
  const ensureAudioContext = async () => {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      if (audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume();
        console.log("AudioContext resumed on gesture!");
      }
    } catch (e) {
      console.warn("AudioContext unlock failed:", e);
    }
  };

  // Touch handlers for responsive left virtual joystick
  const handleJoyTouchStart = (e: React.TouchEvent) => {
    ensureAudioContext();
    const touch = e.changedTouches[0];
    setLeftJoy({
      isActive: true,
      startX: touch.clientX,
      startY: touch.clientY,
      curX: touch.clientX,
      curY: touch.clientY,
      valX: 0,
      valY: 0,
      touchId: touch.identifier
    });
  };

  const handleJoyTouchMove = (e: React.TouchEvent) => {
    if (!leftJoy.isActive || leftJoy.touchId === null || leftJoy.touchId === undefined) return;
    const touch = [...e.touches].find(t => t.identifier === leftJoy.touchId);
    if (!touch) return;

    const dx = touch.clientX - leftJoy.startX;
    const dy = touch.clientY - leftJoy.startY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const maxRadius = 60; // Max radius for controller constraint

    let joyX = dx;
    let joyY = dy;

    if (distance > maxRadius) {
      joyX = (dx / distance) * maxRadius;
      joyY = (dy / distance) * maxRadius;
    }

    setLeftJoy(prev => ({
      ...prev,
      curX: prev.startX + joyX,
      curY: prev.startY + joyY,
      valX: joyX / maxRadius,
      valY: joyY / maxRadius
    }));
  };

  const handleJoyTouchEnd = (e: React.TouchEvent) => {
    if (leftJoy.touchId === null || leftJoy.touchId === undefined) return;
    const hasEnded = [...e.changedTouches].some(t => t.identifier === leftJoy.touchId);
    if (hasEnded) {
      setLeftJoy({
        isActive: false, startX: 0, startY: 0, curX: 0, curY: 0, valX: 0, valY: 0, touchId: null
      });
    }
  };

  // Touch tracker for camera rotation (Right half swipe board)
  const handleSwipeTouchStart = (e: React.TouchEvent) => {
    ensureAudioContext();
    const touch = e.changedTouches[0];
    rightSwipeRef.current = {
      isActive: true,
      lastX: touch.clientX,
      lastY: touch.clientY,
      deltaX: 0,
      deltaY: 0,
      touchId: touch.identifier
    };
  };

  const handleSwipeTouchMove = (e: React.TouchEvent) => {
    if (!rightSwipeRef.current.isActive || rightSwipeRef.current.touchId === null || rightSwipeRef.current.touchId === undefined) return;
    const touch = [...e.touches].find(t => t.identifier === rightSwipeRef.current.touchId);
    if (!touch) return;

    const dx = touch.clientX - rightSwipeRef.current.lastX;
    const dy = touch.clientY - rightSwipeRef.current.lastY;

    rightSwipeRef.current.deltaX = dx;
    rightSwipeRef.current.deltaY = dy;
    rightSwipeRef.current.lastX = touch.clientX;
    rightSwipeRef.current.lastY = touch.clientY;
  };

  const handleSwipeTouchEnd = (e: React.TouchEvent) => {
    if (rightSwipeRef.current.touchId === null || rightSwipeRef.current.touchId === undefined) return;
    const hasEnded = [...e.changedTouches].some(t => t.identifier === rightSwipeRef.current.touchId);
    if (hasEnded) {
      rightSwipeRef.current.isActive = false;
      rightSwipeRef.current.touchId = null;
    }
  };

  // HUD layout adjustment touch triggers
  const handleHudDragStart = (id: string, e: React.MouseEvent | React.TouchEvent) => {
    if (!isHudEditing) return;
    setSelectedButtonId(id);
    e.stopPropagation();
  };

  const handleHudDragMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isHudEditing || !selectedButtonId || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    let clientX = 0;
    let clientY = 0;

    if ("touches" in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    // Translate coordinates relative to viewport percents
    let percentX = ((clientX - rect.left) / rect.width) * 100;
    let percentY = ((clientY - rect.top) / rect.height) * 100;

    // Clamp coordinates safely
    percentX = Math.max(5, Math.min(95, percentX));
    percentY = Math.max(5, Math.min(95, percentY));

    setButtons(prev => prev.map(b => {
      if (b.id === selectedButtonId) {
        return {
          ...b,
          x: Math.round(percentX),
          y: Math.round(percentY)
        };
      }
      return b;
    }));
  };

  const handleHudDragEnd = () => {
    setSelectedButtonId(null);
  };

  const saveHudLayout = () => {
    localStorage.setItem("cod_hud_layout", JSON.stringify(buttons));
    setIsHudEditing(false);
    triggerHaptic(100);
  };

  const resetHudLayout = () => {
    setButtons(DEFAULT_BUTTONS);
    localStorage.removeItem("cod_hud_layout");
    setIsHudEditing(false);
    triggerHaptic(50);
  };

  // Calculate ADS state to toggle visual zoom overlays
  const isAdsActive = buttons.find(b => b.action === "AIM")?.isActive || false;

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col space-y-4">
      {/* Upper Status/Connection Ribbons */}
      <div className="bg-black/60 border border-white/10 p-4 rounded-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4 backdrop-blur-md">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-[#00ff9c]/10 rounded-lg border border-[#00ff9c]/30 text-[#00ff9c]">
            <Gamepad2 className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="text-xs font-black tracking-wider text-white flex items-center gap-1.5 font-sans uppercase">
              Mobile Game HUD & Controller Hub
              <span className="text-[9px] bg-[#00ff9c]/10 text-[#00ff9c] border border-[#00ff9c]/30 px-1.5 py-0.5 rounded font-mono">LAN // ACTIVE</span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              Configure Windows host socket to stream desktop simulation directly down inside the client view.
            </p>
          </div>
        </div>

        {/* Input connector bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-black border border-white/10 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] font-mono text-[#00ff9c] mr-2">WSS://</span>
            <input
              type="text"
              placeholder="Local IP:Port"
              value={settings.serverIp}
              onChange={(e) => setSettings({ ...settings, serverIp: e.target.value })}
              className="bg-transparent border-none text-white outline-none font-mono text-xs w-36 select-text"
              disabled={connState.status === "connected"}
            />
          </div>

          {connState.status !== "connected" ? (
            <button
              onClick={connectToServer}
              className="flex items-center space-x-1 bg-[#00ff9c] hover:bg-[#00ff9c]/90 text-black text-xs px-3.5 py-2 rounded-lg font-bold uppercase tracking-wider transition cursor-pointer"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>{connState.status === "connecting" ? "Syncing..." : "Connect"}</span>
            </button>
          ) : (
            <button
              onClick={disconnectFromServer}
              className="flex items-center space-x-1 bg-red-650 hover:bg-rose-500 text-white text-xs px-3.5 py-2 rounded-lg font-bold uppercase tracking-wider transition cursor-pointer"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}

          {/* Toggle Screen Source modes */}
          <div className="bg-black p-1 border border-white/10 rounded-lg flex space-x-1">
            <button
              onClick={() => setMode("sandbox")}
              className={`text-[10px] uppercase font-bold tracking-wider px-3 py-1.5 rounded-md transition duration-200 cursor-pointer ${
                mode === "sandbox" ? "bg-white/10 text-[#00ff9c] border border-white/10" : "text-slate-400 hover:text-white"
              }`}
            >
              Sandbox
            </button>
            <button
              onClick={() => {
                setMode("streaming");
                if (connState.status !== "connected") {
                  connectToServer();
                }
              }}
              className={`text-[10px] uppercase font-bold tracking-wider px-3 py-1.5 rounded-md transition duration-200 cursor-pointer flex items-center space-x-1 ${
                mode === "streaming" ? "bg-white/10 text-[#00ff9c] border border-white/10" : "text-slate-400 hover:text-white"
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>PC Stream</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main landscape Controller screen wrapper */}
      <div
        ref={containerRef}
        onMouseMove={selectedButtonId ? (e) => handleHudDragMove(e) : undefined}
        onTouchMove={selectedButtonId ? (e) => handleHudDragMove(e) : undefined}
        onMouseUp={selectedButtonId ? handleHudDragEnd : undefined}
        onTouchEnd={selectedButtonId ? handleHudDragEnd : undefined}
        className="relative w-full aspect-[2/1] border border-white/20 rounded-2xl overflow-hidden bg-[#050505] select-none touch-none shadow-2xl"
        style={{
          background: "radial-gradient(circle at 50% 50%, #1a1b26 0%, #050505 100%)"
        }}
      >
        {/* TOP STATUS HUD BAR OVERLAY (Immersive UI Design Item) */}
        <div className="absolute top-0 inset-x-0 flex justify-between items-center px-8 py-3.5 bg-gradient-to-b from-black/90 to-transparent pointer-events-none z-35 font-mono text-[10px] uppercase tracking-wider">
          <div className="text-[#00ff9c] flex items-center gap-1.5">
            HOST <span className="text-white font-black">{settings.serverIp.split(":")[0] || "DESKTOP-GAMER-PRO"}</span>
          </div>
          <div className="text-[#00ff9c] flex items-center gap-1.5">
            LATENCY <span className="text-white font-black">{mode === "sandbox" ? "1.2ms" : `${latency}ms`}</span>
          </div>
          <div className="text-white/30 font-black tracking-[4px] text-xs">XINPUT // ACTIVE</div>
          <div className="text-[#00ff9c] flex items-center gap-1.5">
            FPS <span className="text-white font-black">{mode === "sandbox" ? "60.0" : (fps || "60.0")}</span>
          </div>
          <div className="text-[#00ff9c] flex items-center gap-1.5">
            BATT <span className="text-white font-black">84%</span>
          </div>
        </div>
        {/* Render Sandbox or Real Streaming Stream underneath */}
        {mode === "sandbox" ? (
          <SandboxScreen
            playerX={playerX}
            playerY={playerY}
            playerAngle={playerAngle}
            isAds={isAdsActive}
            isFiring={isSandboxFiring}
            isCrouched={isSandboxCrouched}
            jumpY={jumpY}
            bullets={bullets}
            onUpdateState={({ x, y, angle }) => {
              setPlayerX(x);
              setPlayerY(y);
              setPlayerAngle(angle);
            }}
            onFireComplete={() => setIsSandboxFiring(false)}
          />
        ) : (
          <div className="relative w-full h-full bg-[#020617] flex items-center justify-center">
            {connState.status !== "connected" ? (
              <div className="flex flex-col items-center justify-center text-center p-6 space-y-3 z-10">
                <div className="relative">
                  <div className="absolute inset-0 bg-slate-800 blur-xl opacity-30 rounded-full"></div>
                  <Tv className="w-14 h-14 text-slate-600 animate-pulse relative" />
                </div>
                <div className="text-slate-300 font-semibold text-sm">No Active Live Feed Stream</div>
                <p className="text-xs text-slate-500 max-w-sm">
                  Run the Python Companion script on your Windows PC and input the IP/Port above. Double check the computer is on the same WiFi network!
                </p>
                <button
                  onClick={connectToServer}
                  className="bg-slate-800 text-slate-300 border border-slate-700 px-4 py-1.5 rounded-lg text-xs font-semibold hover:bg-slate-700 hover:text-slate-100 transition duration-150"
                >
                  Attempt Sync
                </button>
              </div>
            ) : (
              <canvas
                ref={canvasStreamRef}
                className="w-full h-full object-cover"
                width={1280}
                height={720}
              />
            )}
          </div>
        )}

        {/* Tactical HUD aiming zoom vignette overlay overlay when aiming */}
        {isAdsActive && (
          <div className="absolute inset-0 pointer-events-none border-[36px] border-black/55 shadow-[inset_0_0_120px_rgba(0,0,0,0.95)] z-20 transition duration-200" />
        )}

        {/* HUD grid and custom layout overlays when in layout customizer mode */}
        {isHudEditing && (
          <div className="absolute inset-0 pointer-events-none grid grid-cols-12 grid-rows-6 opacity-30 border border-dashed border-[#00ff9c]/20 z-10 bg-[#00ff9c]/5">
            {Array.from({ length: 72 }).map((_, i) => (
              <div key={i} className="border border-slate-900" />
            ))}
            <div className="absolute top-1/2 left-0 w-full h-0.5 bg-[#00ff9c]/30" />
            <div className="absolute top-0 left-1/2 w-0.5 h-full bg-[#00ff9c]/30" />
          </div>
        )}

        {/* LEFT SIDE: On-Screen Touch Joystick area (wasd movement mapping) */}
        {settings.showOnScreenJoysticks && (
          <div
            onTouchStart={handleJoyTouchStart}
            onTouchMove={handleJoyTouchMove}
            onTouchEnd={handleJoyTouchEnd}
            className="absolute bottom-12 left-12 w-44 h-44 flex items-center justify-center rounded-full bg-slate-950/20 backdrop-blur-sm border border-white/10 z-30 touch-none active:scale-105 transition-transform"
          >
            <div className="absolute w-24 h-24 rounded-full border border-white/5 border-dashed flex items-center justify-center pointer-events-none">
              <Move className="w-5 h-5 text-white/10" />
            </div>

            {/* Render moving core joystick cap */}
            {leftJoy.isActive ? (
              <div
                className="absolute w-16 h-16 rounded-full bg-[#00ff9c]/20 border-2 border-[#00ff9c] shadow-[0_0_20px_rgba(0,255,156,0.4)] flex items-center justify-center pointer-events-none transition duration-75"
                style={{
                  left: `calc(50% - 2rem + ${(leftJoy.curX - leftJoy.startX)}px)`,
                  top: `calc(50% - 2rem + ${(leftJoy.curY - leftJoy.startY)}px)`
                }}
              >
                <div className="w-5 h-5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]" />
              </div>
            ) : (
              <div className="absolute w-16 h-16 rounded-full bg-white/5 border-2 border-white/20 shadow flex items-center justify-center pointer-events-none">
                <div className="w-4 h-4 rounded-full bg-white/30" />
              </div>
            )}
          </div>
        )}

        {/* RIGHT SIDE: On-Screen Swipe-to-Look area (camera trackpad mouse mapper) */}
        <div
          onTouchStart={handleSwipeTouchStart}
          onTouchMove={handleSwipeTouchMove}
          onTouchEnd={handleSwipeTouchEnd}
          className="absolute inset-y-0 right-0 w-1/2 cursor-crosshair z-25 touch-none"
        >
          {/* subtle feedback showing trackpad area */}
          <div className="absolute top-4 right-4 pointer-events-none text-[8px] font-mono text-slate-500/40 tracking-wider">
            TRACKPAD / SWIPE TO AIM
          </div>
        </div>

         {/* CORE HUD VIRTUAL CONTROLLER BUTTONS LAYOUT */}
        {buttons.map((btn) => {
          const isShoot = btn.action === "SHOOT";
          const inactiveClass = isShoot
            ? "bg-black/40 border-2 border-[#ff4e00]/70 text-[#ff4e00] shadow-[0_0_25px_rgba(255,78,0,0.15)]"
            : "bg-black/40 border border-white/20 text-white backdrop-blur-md";
          const activeClass = isShoot
            ? "bg-[#ff4e00] border-[#ff4e00] text-white scale-95 shadow-[0_0_35px_rgba(255,78,0,0.8)]"
            : "bg-[#00ff9c] border-[#00ff9c] text-black scale-95 shadow-[0_0_24px_rgba(0,255,156,0.6)]";
          
          return (
            <div
              key={btn.id}
              onMouseDown={isHudEditing ? (e) => handleHudDragStart(btn.id, e) : undefined}
              onTouchStart={isHudEditing ? (e) => handleHudDragStart(btn.id, e) : (e) => { e.preventDefault(); handleButtonPress(btn.id); }}
              onTouchEnd={isHudEditing ? undefined : () => handleButtonRelease(btn.id)}
              className={`absolute flex items-center justify-center font-bold tracking-tight text-[11px] border shadow-2xl transition duration-150 z-30 select-none ${
                !btn.visible && !isHudEditing ? "hidden" : ""
              } ${
                isHudEditing ? "cursor-move ring-2 ring-[#00ff9c] animate-pulse bg-slate-900 border-[#00ff9c] text-[#00ff9c]" : ""
              } ${
                btn.isActive ? activeClass : inactiveClass
              } ${
                btn.shape === "circle" ? "rounded-full" : "rounded-xl"
              }`}
              style={{
                left: btn.anchor === "left" ? `${btn.x}%` : undefined,
                right: btn.anchor === "right" ? `${100 - btn.x}%` : undefined,
                top: `${btn.y}%`,
                width: `${btn.size}px`,
                height: `${btn.size}px`,
                transform: "translate(-50%, -50%)"
              }}
            >
            <div className="flex flex-col items-center select-none pointer-events-none">
              <span className="text-center truncate max-w-full font-sans uppercase font-extrabold text-[9px]">{btn.label}</span>
              {isHudEditing && (
                <span className="text-[7px] text-slate-400/80 font-mono mt-0.5">{btn.x}%,{btn.y}%</span>
              )}
            </div>
          </div>
          );
        })}

        {/* WEAPON HUD (Immersive UI Design Item) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/80 border-t-2 border-[#00ff9c] px-10 py-2.5 text-center backdrop-blur-md pointer-events-none z-30 hidden sm:block">
          <div className="text-[8px] text-white/40 uppercase tracking-[2px] mb-0.5 font-mono">Equipped Primary</div>
          <div className="font-extrabold text-xs text-white uppercase tracking-wider">KILO 141 - MYTHIC</div>
          <div className="font-mono text-[10px] text-[#00ff9c] opacity-90 mt-0.5">30 / 120</div>
        </div>

        {/* CONFIG DRAWER FLANK HANDLE (Immersive UI Design Item) */}
        <div className="absolute left-0 top-1/2 -translate-y-1/2 bg-white/5 border border-white/10 border-l-0 py-6 px-1.5 rounded-r-xl pointer-events-none z-30 hidden md:block">
          <div className="text-[8px] uppercase tracking-[2px] text-white/40 font-black" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
            CONTROLLER CONFIG
          </div>
        </div>

        {/* REMOTE SESSION ID FOOTPRINT (Immersive UI Design Item) */}
        <div className="absolute bottom-4 right-4 text-[9px] font-mono font-bold text-white/30 tracking-wider pointer-events-none z-30 hidden md:block select-none">
          REMOTE SESSION ID: 882-AX-09
        </div>

        {/* HUD Level Layout adjustment floating control bars */}
        <div className="absolute top-12 left-1/2 -translate-x-1/2 flex items-center space-x-2 bg-black/80 backdrop-blur-md border border-white/10 p-2 rounded-xl z-40">
          {!isHudEditing ? (
            <button
              onClick={() => setIsHudEditing(true)}
              className="flex items-center space-x-1 px-3 py-1 bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 rounded-lg cursor-pointer font-medium transition"
            >
              <Sliders className="w-3.5 h-3.5 text-[#00ff9c]" />
              <span className="font-mono uppercase text-[10px]">Customize HUD Layout</span>
            </button>
          ) : (
            <div className="flex items-center space-x-2">
              <button
                onClick={saveHudLayout}
                className="flex items-center space-x-1 px-3 py-1 bg-[#00ff9c] hover:bg-[#00ff9c]/90 text-black text-xs rounded-lg cursor-pointer font-bold uppercase tracking-wider transition"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Layout</span>
              </button>
              <button
                onClick={resetHudLayout}
                className="flex items-center space-x-1 px-3 py-1 bg-rose-950/40 hover:bg-rose-900/40 border border-rose-800 text-xs text-rose-300 rounded-lg cursor-pointer font-mono uppercase tracking-wider transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
              <span className="w-px h-4 bg-white/10" />
              <p className="text-[10px] text-[#00ff9c] font-mono animate-pulse px-1 uppercase tracking-wider">Drag buttons on screen</p>
            </div>
          )}
        </div>

        {/* Top-Right stream telemetry panels (only when streaming/connected) */}
        {connState.status === "connected" && (
          <div className="absolute bottom-4 left-4 bg-black/90 backdrop-blur-md px-3 py-2 rounded-xl border border-white/15 flex items-center space-x-4 font-mono text-[10px] text-slate-400 pointer-events-none z-30">
            <span className="flex items-center text-[#00ff9c] font-black gap-1">
              <Activity className="w-3 h-3 text-[#00ff9c] animate-pulse" /> LIVE STREAM
            </span>
            <span>Latency: <strong className="text-white">{latency}ms</strong></span>
            <span>Codec: <strong className="text-white">MJPEG/RAW</strong></span>
            <span>Packets: <strong className="text-white">{packetCount}</strong></span>
          </div>
        )}
      </div>

      {/* Button scaling / customization controller below widget when customizing */}
      {isHudEditing && (
        <div className="bg-black/40 p-4 border border-[#00ff9c]/35 rounded-xl flex flex-col space-y-3 backdrop-blur-md">
          <div className="text-xs font-black uppercase tracking-wider text-[#00ff9c] flex items-center gap-1.5 font-sans">
            <Sliders className="w-4 h-4" /> Layout Scaling & Button Config Panel
          </div>
          <p className="text-xs text-slate-400 font-mono">
            Select any virtual button on the screen above in customizer mode to edit its dimensions, change target action mapping, or hide it from game view.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 pt-2">
            {buttons.map(btn => (
              <button
                key={btn.id}
                onClick={() => {
                  setSelectedButtonId(btn.id);
                  triggerHaptic(15);
                }}
                className={`py-1.5 px-2.5 rounded-lg border text-xs font-mono flex items-center justify-between transition cursor-pointer ${
                  selectedButtonId === btn.id
                    ? "bg-[#00ff9c]/10 text-[#00ff9c] border-[#00ff9c] ring-1 ring-[#00ff9c]"
                    : "bg-black/60 text-slate-300 border-white/10 hover:border-white/20"
                }`}
              >
                <span>{btn.label}</span>
                <span className="text-[10px] text-slate-500">{btn.size}px</span>
              </button>
            ))}
          </div>

          {selectedButtonId && (
            <div className="bg-black/80 p-4 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4 mt-2 border border-white/10 animate-slideUp">
              <div className="flex items-center space-x-3">
                <span className="text-xs font-black text-[#00ff9c] font-mono">
                  CONFIGURING [{buttons.find(b => b.id === selectedButtonId)?.label}]:
                </span>
                <div className="flex items-center space-x-1 bg-black border border-white/10 rounded px-2 py-0.5">
                  <span className="text-[10px] text-slate-400 mr-1 font-mono uppercase">Anchor:</span>
                  <select
                    value={buttons.find(b => b.id === selectedButtonId)?.anchor || "right"}
                    onChange={(e) => {
                      setButtons(prev => prev.map(b => b.id === selectedButtonId ? { ...b, anchor: e.target.value as "left"|"right" } : b));
                    }}
                    className="bg-transparent border-none text-[10px] text-white outline-none select-none font-sans"
                  >
                    <option value="left" className="bg-black text-white">Left edge</option>
                    <option value="right" className="bg-black text-white">Right edge</option>
                  </select>
                </div>

                {/* Hide / Show Toggle button */}
                <button
                  onClick={() => {
                    setButtons(prev => prev.map(b => b.id === selectedButtonId ? { ...b, visible: !b.visible } : b));
                    triggerHaptic(20);
                  }}
                  className={`flex items-center space-x-1 text-[10px] px-2.5 py-1 rounded transition uppercase tracking-wider font-bold cursor-pointer ${
                    buttons.find(b => b.id === selectedButtonId)?.visible
                      ? "bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10"
                      : "bg-rose-950/40 border border-rose-800/60 text-rose-300"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{buttons.find(b => b.id === selectedButtonId)?.visible ? "Visible" : "Hidden"}</span>
                </button>
              </div>

              <div className="flex items-center space-x-4">
                <div className="flex items-center space-x-2">
                  <span className="text-[10px] text-slate-400 font-sans uppercase font-bold tracking-wider">Diameter Size:</span>
                  <input
                    type="range"
                    min="35"
                    max="110"
                    value={buttons.find(b => b.id === selectedButtonId)?.size || 60}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      setButtons(prev => prev.map(b => b.id === selectedButtonId ? { ...b, size: val } : b));
                    }}
                    className="w-32 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-[#00ff9c]"
                  />
                  <span className="text-[10px] font-mono text-[#00ff9c] w-12 font-black">
                    {buttons.find(b => b.id === selectedButtonId)?.size}px
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

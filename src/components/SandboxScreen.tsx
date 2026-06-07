/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from "react";

interface SandboxProps {
  playerX: number;
  playerY: number;
  playerAngle: number; // in radians
  isAds: boolean; // aim down sights (FOV zoom)
  isFiring: boolean;
  isCrouched: boolean;
  jumpY: number;      // jump height offset
  bullets: Array<{ x: number; y: number; dx: number; dy: number; life: number }>;
  onUpdateState: (pos: { x: number; y: number; angle: number }) => void;
  onFireComplete: () => void;
}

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

const MAP_WIDTH = 12;
const MAP_HEIGHT = 11;

// Enemy / target dummy positions
const TARGETS = [
  { x: 3.5, y: 3.5, color: "#ef4444", hit: false },
  { x: 8.5, y: 7.5, color: "#3b82f6", hit: false },
  { x: 9.5, y: 2.5, color: "#10b981", hit: false },
  { x: 5.5, y: 5.2, color: "#f59e0b", hit: false }
];

export function SandboxScreen({
  playerX,
  playerY,
  playerAngle,
  isAds,
  isFiring,
  isCrouched,
  jumpY,
  bullets,
  onUpdateState,
  onFireComplete
}: SandboxProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameIdRef = useRef<number | null>(null);
  const [targetList, setTargetList] = useState(TARGETS);
  const [score, setScore] = useState(0);

  // Handle firing / bullets and targets collision hitting
  useEffect(() => {
    if (isFiring) {
      // Spawn a bullet relative to screen aim
      const rx = playerX;
      const ry = playerY;
      const dx = Math.cos(playerAngle);
      const dy = Math.sin(playerAngle);

      // Check collision with targets along ray
      let hitIdx = -1;
      let closestDist = 8.0; // max range

      targetList.forEach((t, idx) => {
        if (t.hit) return;
        // Vector from player to target
        const tx = t.x - rx;
        const ty = t.y - ry;
        const tDist = Math.sqrt(tx * tx + ty * ty);
        if (tDist < closestDist) {
          // Projection of target on ray direction
          const dot = tx * dx + ty * dy;
          if (dot > 0) {
            const projX = rx + dx * dot;
            const projY = ry + dy * dot;
            const perpDist = Math.sqrt((t.x - projX) ** 2 + (t.y - projY) ** 2);
            if (perpDist < 0.45) { // Hit diameter
              closestDist = tDist;
              hitIdx = idx;
            }
          }
        }
      });

      if (hitIdx !== -1) {
        const newList = [...targetList];
        newList[hitIdx].hit = true;
        setTargetList(newList);
        setScore((prev) => prev + 100);

        // Respawn this dummy after 3 seconds
        setTimeout(() => {
          setTargetList((prev) => {
            const next = [...prev];
            next[hitIdx].hit = false;
            return next;
          });
        }, 3000);
      }

      onFireComplete();
    }
  }, [isFiring, playerX, playerY, playerAngle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = canvas.width;
    let height = canvas.height;

    const render = () => {
      // Draw sky and floor
      const fov = isAds ? Math.PI / 6 : Math.PI / 3; // narrower FOV when ADS (Aiming down sights)
      const halfHeight = height / 2;

      // Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, halfHeight);
      skyGrad.addColorStop(0, "#0b0f19");
      skyGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, halfHeight);

      // Floor
      const floorGrad = ctx.createLinearGradient(0, halfHeight, 0, height);
      floorGrad.addColorStop(0, "#0f172a");
      floorGrad.addColorStop(1, "#020617");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, halfHeight, width, halfHeight);

      // Camera height offset (Crouch lowers camera, Jump heightens it)
      const crouchOffset = isCrouched ? 15 : 0;
      const verticalOffset = (jumpY * 40) - crouchOffset;

      // Raycaster
      const numRays = width;
      const rayStep = fov / numRays;
      const startAngle = playerAngle - fov / 2;

      for (let x = 0; x < numRays; x++) {
        const rayAngle = startAngle + x * rayStep;
        const cosAngle = Math.cos(rayAngle);
        const sinAngle = Math.sin(rayAngle);

        // Grid march variables
        let distance = 0;
        let hitWall = false;
        let isBoundary = false;
        let wallX = 0;

        // Perform ray casting
        while (!hitWall && distance < 16.0) {
          distance += 0.04;
          const checkX = Math.floor(playerX + cosAngle * distance);
          const checkY = Math.floor(playerY + sinAngle * distance);

          if (checkX < 0 || checkX >= MAP_WIDTH || checkY < 0 || checkY >= MAP_HEIGHT) {
            hitWall = true;
            distance = 16.0;
          } else if (MAP[checkY][checkX] > 0) {
            hitWall = true;
            const tileX = checkX;
            const tileY = checkY;

            // Find wall hit offset
            const hitX = playerX + cosAngle * distance;
            const hitY = playerY + sinAngle * distance;
            wallX = (Math.abs(hitX - tileX) < 0.05 || Math.abs(hitX - (tileX + 1)) < 0.05) ? hitY % 1 : hitX % 1;
          }
        }

        // Correct fish-eye distortion
        const correctedDist = distance * Math.cos(rayAngle - playerAngle);

        // Calculate wall height
        const wallHeight = Math.min(height, (height / (correctedDist || 0.1)) * 1.1);

        // Grid textures / gradients
        const sliceYStart = halfHeight - wallHeight / 2 + verticalOffset;
        const sliceYEnd = halfHeight + wallHeight / 2 + verticalOffset;

        // Depth dimming (fog)
        const depthRatio = Math.max(0, 1 - distance / 12);
        const brightness = Math.floor(depthRatio * 200);

        // Highlight grid outlines/corners of walls
        const isCorner = wallX < 0.03 || wallX > 0.97;
        const wallColor = isCorner
          ? `rgb(${Math.floor(brightness * 1.3)}, ${Math.floor(brightness * 1.5)}, 255)`
          : `rgb(${Math.floor(brightness * 0.4)}, ${Math.floor(brightness * 0.5)}, ${Math.floor(brightness * 0.7)})`;

        ctx.strokeStyle = wallColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, sliceYStart);
        ctx.lineTo(x, sliceYEnd);
        ctx.stroke();
      }

      // Render 3D Targets/Dummies
      const targetRenderList = targetList
        .map((t) => {
          const dx = t.x - playerX;
          const dy = t.y - playerY;
          const dist = Math.sqrt(dx * dx + dy * dy);

          // Angle relative to player view
          let spriteAngle = Math.atan2(dy, dx) - playerAngle;

          // Normalize angle
          while (spriteAngle < -Math.PI) spriteAngle += Math.PI * 2;
          while (spriteAngle > Math.PI) spriteAngle -= Math.PI * 2;

          return { ...t, dist, angle: spriteAngle };
        })
        .filter((t) => !t.hit && t.dist > 0.2 && t.dist < 12.0 && Math.abs(t.angle) < fov / 1.5)
        .sort((a, b) => b.dist - a.dist); // sort back to front (painter's algorithm)

      targetRenderList.forEach((sprite) => {
        // Position on 2D viewport
        const screenX = width / 2 + (sprite.angle / fov) * width;
        const spriteHeight = Math.min(height, (height / (sprite.dist || 0.1)) * 0.85);
        const spriteWidth = spriteHeight * 0.5;

        const screenY = halfHeight - spriteHeight / 5 + verticalOffset;

        // Depth lighting
        const depthRatio = Math.max(0, 1 - sprite.dist / 12);
        ctx.fillStyle = sprite.color;
        ctx.beginPath();
        // Draw standing capsule dummy
        ctx.ellipse(
          screenX,
          screenY,
          spriteWidth / 2,
          spriteHeight / 2,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Eye glow / critical points
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(screenX - spriteWidth / 5, screenY - spriteHeight / 4, 3 * depthRatio, 0, Math.PI * 2);
        ctx.arc(screenX + spriteWidth / 5, screenY - spriteHeight / 4, 3 * depthRatio, 0, Math.PI * 2);
        ctx.fill();

        // Target Board tag
        ctx.font = `${Math.floor(12 * depthRatio)}px monospace`;
        ctx.fillStyle = "#94a3b8";
        ctx.textAlign = "center";
        ctx.fillText(`DUMMY: ${(sprite.dist * 3).toFixed(1)}m`, screenX, screenY - spriteHeight / 2 - 5);
      });

      // Reticle
      ctx.strokeStyle = isAds ? "rgba(255, 78, 0, 0.9)" : "rgba(0, 255, 156, 0.6)";
      ctx.lineWidth = isAds ? 2 : 1.5;
      const size = isAds ? 12 : 8;
      ctx.beginPath();
      // center crosshair
      ctx.moveTo(width / 2 - size, halfHeight);
      ctx.lineTo(width / 2 + size, halfHeight);
      ctx.moveTo(width / 2, halfHeight - size);
      ctx.lineTo(width / 2, halfHeight + size);
      ctx.stroke();

      if (isAds) {
        // Red dot in target reticle
        ctx.fillStyle = "rgba(255, 78, 0, 0.9)";
        ctx.beginPath();
        ctx.arc(width / 2, halfHeight, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw active miniMap on bottom-left corner
      const mapScale = 6;
      const mapOffsetX = 15;
      const mapOffsetY = height - MAP_HEIGHT * mapScale - 15;

      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(mapOffsetX - 3, mapOffsetY - 3, MAP_WIDTH * mapScale + 6, MAP_HEIGHT * mapScale + 6);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#475569";
      ctx.strokeRect(mapOffsetX - 3, mapOffsetY - 3, MAP_WIDTH * mapScale + 6, MAP_HEIGHT * mapScale + 6);

      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          if (MAP[y][x] > 0) {
            ctx.fillStyle = "#334155";
            ctx.fillRect(mapOffsetX + x * mapScale, mapOffsetY + y * mapScale, mapScale, mapScale);
          }
        }
      }

      // Draw targets on minimap
      targetList.forEach((t) => {
        if (t.hit) return;
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.arc(mapOffsetX + t.x * mapScale, mapOffsetY + t.y * mapScale, 2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Player marker
      ctx.fillStyle = "#3b82f6";
      ctx.beginPath();
      ctx.arc(mapOffsetX + playerX * mapScale, mapOffsetY + playerY * mapScale, 3, 0, Math.PI * 2);
      ctx.fill();

      // View cone direction lines
      ctx.strokeStyle = "rgba(59, 130, 246, 0.45)";
      ctx.beginPath();
      ctx.moveTo(mapOffsetX + playerX * mapScale, mapOffsetY + playerY * mapScale);
      ctx.lineTo(
        mapOffsetX + (playerX + Math.cos(playerAngle - fov/2) * 2) * mapScale,
        mapOffsetY + (playerY + Math.sin(playerAngle - fov/2) * 2) * mapScale
      );
      ctx.moveTo(mapOffsetX + playerX * mapScale, mapOffsetY + playerY * mapScale);
      ctx.lineTo(
        mapOffsetX + (playerX + Math.cos(playerAngle + fov/2) * 2) * mapScale,
        mapOffsetY + (playerY + Math.sin(playerAngle + fov/2) * 2) * mapScale
      );
      ctx.stroke();

      // UI Text for current sandbox state
      ctx.font = "bold 11px monospace";
      ctx.fillStyle = "#00ff9c";
      ctx.textAlign = "left";
      ctx.fillText(`SIMULATED VIDEO FEED RENDER: 60.0 FPS`, 15, 25);
      ctx.fillText(`LATENCY: 1.2ms (VIRTUAL MEMORY)`, 15, 40);

      ctx.fillStyle = "#38bdf8";
      ctx.fillText(`COMPANION SCORE: ${score}`, 15, 55);

      if (isCrouched) {
        ctx.fillStyle = "#f59e0b";
        ctx.fillText("STATE: CROUCHED", 15, 70);
      } else if (jumpY > 0) {
        ctx.fillStyle = "#ec4899";
        ctx.fillText("STATE: JUMPING", 15, 70);
      }

      animationFrameIdRef.current = requestAnimationFrame(render);
    };

    // Auto-setup canvas responsive drawing size
    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
        width = canvas.width;
        height = canvas.height;
      }
    };
    resizeCanvas();

    window.addEventListener("resize", resizeCanvas);
    render();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      if (animationFrameIdRef.current) {
        cancelAnimationFrame(animationFrameIdRef.current);
      }
    };
  }, [playerX, playerY, playerAngle, isAds, isCrouched, jumpY, targetList, score]);

  return (
    <div className="relative w-full h-full bg-[#020617] overflow-hidden rounded-xl border border-slate-800">
      <canvas ref={canvasRef} className="block w-full h-full" id="player_sim_canvas" />
      <div className="absolute top-4 right-4 bg-slate-950/80 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-800 text-[10px] font-mono text-slate-400">
        🎮 Sandbox Active
      </div>
      <div className="absolute bottom-4 right-4 flex items-center space-x-2 bg-slate-900/60 backdrop-blur px-2.5 py-1 rounded text-[10px] font-mono text-slate-400 pointer-events-none">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
        <span>Internal FPS Simulator Sandbox Mode</span>
      </div>
    </div>
  );
}

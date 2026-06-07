/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameControlAction =
  | "AIM"             // ADS / Right Trigger (Left trigger / LT emulate code)
  | "SHOOT"           // Right Trigger / RT
  | "JUMP"            // Button A
  | "CROUCH"          // Button B
  | "RELOAD"          // Button X
  | "WEAPON_CYCLE"    // Button Y
  | "SPRINT"          // Left Stick Click (LS)
  | "SLIDE"           // Slide combo / B modifier
  | "GRENADE"         // RB / Right Bumper
  | "TREATMENT"       // LB / Left Bumper
  | "MAP"             // Back / View button
  | "SCOREBOARD"      // Menu / Start button
  | "MELEE"           // Right Stick Click (RS)
  | "EXTRA_A"         // Custom bound action A
  | "EXTRA_B";        // Custom bound action B

export interface ControllerButton {
  id: string;
  action: GameControlAction;
  label: string;
  // Position as % of screen: x (from left or right depending on anchor)
  x: number;
  y: number;
  size: number; // radius or diameter in pixels
  anchor: "left" | "right"; // anchor to snap appropriately on different screen sizes
  isActive: boolean;
  shape: "circle" | "rounded";
  visible: boolean;
}

export interface JoystickState {
  isActive: boolean;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  valX: number; // -1 to 1 value
  valY: number; // -1 to 1 value
  touchId?: number | null;
}

export interface SwipeState {
  isActive: boolean;
  lastX: number;
  lastY: number;
  deltaX: number;
  deltaY: number;
  touchId?: number | null;
}

export interface ConnectionState {
  status: "disconnected" | "connecting" | "connected" | "error";
  errorMsg?: string;
  latency?: number;
  fps?: number;
  bps?: number; // Bytes per second
}

export interface GameSettings {
  serverIp: string;
  sensitivity: number; // Mouse/swipe sensitivity
  showOnScreenJoysticks: boolean;
  hapticFeedback: boolean;
  streamQuality: number; // 0-100 quality
  streamResolution: "360p" | "480p" | "720p" | "1080p";
  audioEnabled: boolean;
}

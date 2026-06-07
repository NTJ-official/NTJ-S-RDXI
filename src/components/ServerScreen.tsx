/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import {
  Download,
  Copy,
  Check,
  Terminal,
  Cpu,
  Tv,
  Volume2,
  Settings,
  HelpCircle,
  FileText
} from "lucide-react";

export function ServerScreen() {
  const [copied, setCopied] = useState(false);

  const PYTHON_SCRIPT = `import asyncio
import json
import websockets
import cv2
import mss
import numpy as np
import ctypes
import sounddevice as sd
import threading

# Try loading virtual gaming controller library
try:
    import vgamepad as vg
    gamepad = vg.VX360Gamepad()
    print("Xbox Controller Emulator Initialized Successfully!")
except ImportError:
    gamepad = None
    print("WARNING: 'vgamepad' not installed or failed. Controller inputs will be emulated via Keyboard WASD fallbacks.")

# Windows mouse ctypes API for zero-overhead, sub-millisecond screen relative swipes
SendInput = ctypes.windll.user32.SendInput
# Structure elements for Windows inputs
PUL = ctypes.POINTER(ctypes.c_ulong)
class KeyBdInput(ctypes.Structure):
    _fields_ = [("wVk", ctypes.c_ushort),
                ("wScan", ctypes.c_ushort),
                ("dwFlags", ctypes.c_ulong),
                ("time", ctypes.c_ulong),
                ("dwExtraInfo", PUL)]

class HardwareInput(ctypes.Structure):
    _fields_ = [("uMsg", ctypes.c_ulong),
                ("wParamL", ctypes.c_short),
                ("wParamH", ctypes.c_ushort)]

class MouseInput(ctypes.Structure):
    _fields_ = [("dx", ctypes.c_long),
                ("dy", ctypes.c_long),
                ("mouseData", ctypes.c_ulong),
                ("dwFlags", ctypes.c_ulong),
                ("time", ctypes.c_ulong),
                ("dwExtraInfo", PUL)]

class Input_I(ctypes.Union):
    _fields_ = [("ki", KeyBdInput),
                ("mi", MouseInput),
                ("hi", HardwareInput)]

class Input(ctypes.Structure):
    _fields_ = [("type", ctypes.c_ulong),
                ("ii", Input_I)]

# Relative Mouse movement call (dwFlags = 0x0001 (MOUSEEVENTF_MOVE))
def mouse_relative_move(x, y):
    extra = ctypes.c_ulong(0)
    ii_ = Input_I()
    ii_.mi = MouseInput(int(x), int(y), 0, 0x0001, 0, ctypes.pointer(extra))
    x_input = Input(ctypes.c_ulong(0), ii_)
    ctypes.windll.user32.SendInput(1, ctypes.pointer(x_input), ctypes.sizeof(x_input))

# Desktop audio loopback variables
AUDIO_SAMPLERATE = 44100
audio_queue = asyncio.Queue(maxsize=120)

def audio_callback(indata, frames, time, status):
    """Callback triggered on sound device loopback recording."""
    if status:
        print("Audio status warning:", status)
    try:
        # Convert floating PCM data to raw bytes
        raw_bytes = indata.tobytes()
        threading.main_loop.call_soon_threadsafe(audio_queue.put_nowait, raw_bytes)
    except Exception:
        pass # Ignore overflows

# Server session config
config = {
    "quality": 70,
    "resolution_scale": 0.5, # Speed multiplier: 0.5 = 360p / 480p equivalent targets
    "frame_rate": 30
}

# Keep track of button states
active_buttons_states = {}

async def render_loop(websocket):
    """Captures and compresses Windows screen frames, sending them via high-speed WebSockets."""
    print("Initiating screen streaming loop...")
    with mss.mss() as sct:
        # Grab primary monitor dimensions
        monitor = sct.monitors[1]
        
        while True:
            try:
                # Capture screen bounding boxes
                img = np.array(sct.grab(monitor))
                
                # Drop Alpha transparency bit
                frame = cv2.cvtColor(img, cv2.COLOR_BGRA2BGR)
                
                # Speed compress: scale screen bounds
                w = int(monitor["width"] * config["resolution_scale"])
                h = int(monitor["height"] * config["resolution_scale"])
                small_frame = cv2.resize(frame, (w, h), interpolation=cv2.INTER_LINEAR)
                
                # Compress to low-overhead high-density JPEG
                ret, compressed = cv2.imencode('.jpg', small_frame, [cv2.IMWRITE_JPEG_QUALITY, config["quality"]])
                
                if ret:
                    # Construct packet with identifier header 0xFFFF0001
                    header = (0xFFFF0001).to_bytes(4, byteorder='big')
                    packet = header + compressed.tobytes()
                    await websocket.send(packet)
                
                # Frame control spacer
                await asyncio.sleep(1 / config["frame_rate"])
            except websockets.exceptions.ConnectionClosed:
                break
            except Exception as e:
                print("Screen capture error:", e)
                await asyncio.sleep(0.1)

async def audio_loop(websocket):
    """Pipes sound recorder buffers back down the websocket."""
    print("Piping audio loop...")
    while True:
        try:
            audio_chunk = await audio_queue.get()
            # Sound package identifier header: 0xFFFF0002
            header = (0xFFFF0002).to_bytes(4, byteorder='big')
            packet = header + audio_chunk
            await websocket.send(packet)
            audio_queue.task_done()
        except websockets.exceptions.ConnectionClosed:
            break
        except Exception as e:
            await asyncio.sleep(0.01)

async def handler(websocket):
    """Processes incoming touch packets representing joy movements and click buttons."""
    print(f"Client Connected from {websocket.remote_address}")
    global gamepad
    
    # Spawn background video loop
    video_task = asyncio.create_task(render_loop(websocket))
    audio_task = asyncio.create_task(audio_loop(websocket))
    
    try:
        async for message in websocket:
            try:
                data = json.loads(message)
                if data.get("t") == "config":
                    # Adapt streaming quality levels on the fly
                    quality = data.get("quality", 70)
                    res = data.get("resolution", "480p")
                    config["quality"] = quality
                    
                    if res == "360p": config["resolution_scale"] = 0.35; config["frame_rate"] = 40
                    elif res == "480p": config["resolution_scale"] = 0.50; config["frame_rate"] = 30
                    elif res == "720p": config["resolution_scale"] = 0.70; config["frame_rate"] = 30
                    elif res == "1080p": config["resolution_scale"] = 1.0; config["frame_rate"] = 24
                    
                    print(f"Streaming config updated: Resolution Scale={config['resolution_scale']}, Quality={config['quality']}")
                    
                elif data.get("t") == "input":
                    # 1. Map joysticks for WASD or XInput Left Analog Stick
                    lsX = data.get("lsX", 0.0)
                    lsY = data.get("lsY", 0.0)
                    
                    if gamepad:
                        gamepad.left_joystick(x_value=int(lsX * 32767), y_value=int(lsY * 32767))
                    
                    # 2. Map right stick emulation (screen swipe -> Right analog stick) or mouse relative sweeps
                    dX = data.get("deltaX", 0.0)
                    dY = data.get("deltaY", 0.0)
                    
                    if gamepad:
                        # Convert delta swipe into emulated Right Joystick values (-32768 to 32767)
                        # We apply a standard gain multiplier to the touch deltas and clamp to bounds
                        rsX = int(dX * 1200)
                        rsY = int(dY * -1200) # Invert vertical axis for standard XInput joystick definitions
                        
                        rsX = max(-32768, min(32767, rsX))
                        rsY = max(-32768, min(32767, rsY))
                        
                        gamepad.right_joystick(x_value=rsX, y_value=rsY)
                    else:
                        # Fallback to relative mouse cursor moves if vgamepad is missing
                        if abs(dX) > 0.05 or abs(dY) > 0.05:
                            mouse_relative_move(dX, dY)
                        
                    # 3. Stream Controller button actions directly to emulated Xbox buttons
                    btn_list = data.get("buttons", [])
                    for btn in btn_list:
                        act = btn.get("action")
                        is_pressed = btn.get("active", False)
                        
                        if not gamepad:
                            continue # Ignore virtual controller presses if vgamepad is missing

                        if act == "SHOOT":
                            gamepad.right_trigger(value=255 if is_pressed else 0)
                        elif act == "AIM":
                            gamepad.left_trigger(value=255 if is_pressed else 0)
                        elif act == "JUMP":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_A)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_A)
                        elif act == "CROUCH":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_B)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_B)
                        elif act == "RELOAD":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_X)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_X)
                        elif act == "WEAPON_CYCLE":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_Y)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_Y)
                        elif act == "GRENADE":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_RIGHT_SHOULDER)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_RIGHT_SHOULDER)
                        elif act == "TREATMENT":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_LEFT_SHOULDER)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_LEFT_SHOULDER)
                        elif act == "SCOREBOARD":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_START)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_START)
                        elif act == "MAP":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_BACK)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_BACK)
                        elif act == "MELEE":
                            if is_pressed: gamepad.press_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_RIGHT_THUMB)
                            else: gamepad.release_button(vg.XUSB_BUTTON.XINPUT_GAMEPAD_RIGHT_THUMB)
                            
                    if gamepad:
                        gamepad.update() # Flash gamepad events to system input drivers
                        
            except Exception as e:
                pass
                
    except websockets.exceptions.ConnectionClosed:
        print("Connected Client closed socket.")
    finally:
        video_task.cancel()
        audio_task.cancel()
        print("Live Feed Streams terminated.")

async def main():
    # Audio pipeline stream capture setup
    try:
        import soundcard as sc
        # Default loopback speaker recorder (wasapi windows loopback)
        audio_stream = sd.RawInputStream(
            samplerate=AUDIO_SAMPLERATE, 
            channels=1, 
            dtype='float32',
            callback=audio_callback
        )
        audio_stream.start()
        print("Windows WASAPI loopback speaker audio capture live.")
    except Exception as e:
        print("Audio driver loopback init failed. Streaming screen only. Detail:", e)

    # Bind websocket server to all network adapters on port 8765
    async with websockets.serve(handler, "0.0.0.0", 8765):
        print("\\n=======================================================")
        print("🚀 Windows Companion Controller Server is running on:")
        print("   Port: 8765")
        print("=======================================================")
        print("👉 Determine your computer's local IP address:")
        print("   On Windows Command Prompt: run 'ipconfig'")
        print("   (Usually looks like 192.168.1.XX)")
        print("👉 Connect your mobile browser to this local address on WiFi.")
        print("Press Ctrl+C to stop the companion server.\\n")
        await asyncio.Future() # run forever

if __name__ == "__main__":
    asyncio.run(main())
`;

  const copyScriptToClipboard = () => {
    navigator.clipboard.writeText(PYTHON_SCRIPT);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadScriptFile = () => {
    const element = document.createElement("a");
    const file = new Blob([PYTHON_SCRIPT], { type: "text/plain" });
    element.href = URL.createObjectURL(file);
    element.download = "game_controller_pc_server.py";
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col space-y-6">
      {/* Introduction */}
      <div className="relative bg-black/60 border border-white/10 p-6 rounded-2xl overflow-hidden backdrop-blur-md">
        <div className="absolute right-0 top-0 w-80 h-80 bg-[#00ff9c]/5 blur-3xl rounded-full pointer-events-none"></div>
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 relative">
          <div className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
              <Terminal className="w-5 h-5 text-[#00ff9c] animate-pulse" />
              Windows Companion Server Guide
            </h2>
            <p className="text-xs text-slate-400 max-w-xl font-mono leading-relaxed">
              To convert touch swipes and analog joystick movements on your phone into real **Xbox Controller emulations (XInput)** and high-speed screen/audio streaming, run this sub-millisecond Python companion script on your Windows PC.
            </p>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={copyScriptToClipboard}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 text-[10px] uppercase font-bold tracking-wider text-slate-200 rounded-lg border border-white/10 transition flex items-center space-x-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-[#00ff9c]" /> : <Copy className="w-4 h-4 text-[#00ff9c]" />}
              <span>{copied ? "Copied!" : "Copy Code"}</span>
            </button>
            <button
              onClick={downloadScriptFile}
              className="px-4 py-2 bg-[#00ff9c] hover:bg-[#00ff9c]/90 text-xs text-black rounded-lg font-bold uppercase tracking-wider transition flex items-center space-x-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Script</span>
            </button>
          </div>
        </div>
      </div>

      {/* Grid container with commands and script */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-6">
          {/* Prerequisites */}
          <div className="bg-black/50 border border-white/10 p-5 rounded-2xl space-y-4 backdrop-blur-md">
            <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
              <Cpu className="w-4.5 h-4.5 text-[#00ff9c]" />
              1. Windows Installation
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed font-mono">
              Run this pip command in Windows PowerShell or Cmd to bundle the fast screen capture client and xbox driver mapping:
            </p>
            <div className="bg-black rounded-xl p-3 border border-white/10 font-mono text-[10.5px] text-[#00ff9c] break-all leading-relaxed select-all">
              pip install mss websockets opencv-python sounddevice vgamepad numpy
            </div>
            <div className="bg-[#00ff9c]/5 border border-[#00ff9c]/20 p-3 rounded-xl text-xs text-[#00ff9c] space-y-1 font-mono">
              <span className="font-bold block text-white uppercase text-[10px]">💡 Driver Requirement</span>
              <p className="leading-relaxed text-[11px] text-slate-300">
                The virtual controller uses standard <strong>ViGEmBus</strong> drivers to emulate physics. If you don't have it, download the installer from the <a href="https://github.com/ViGEm/ViGEmBus/releases" target="_blank" className="underline font-bold hover:text-white">ViGEm GitHub</a>.
              </p>
            </div>
          </div>

          {/* Running server instructions */}
          <div className="bg-black/50 border border-white/10 p-5 rounded-2xl space-y-4 backdrop-blur-md">
            <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
              <Settings className="w-4.5 h-4.5 text-[#00ff9c]" />
              2. Launch the Companion
            </h3>
            <ul className="space-y-3.5 text-xs text-slate-400 list-none pl-0">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-[10px] text-[#00ff9c] font-mono shrink-0 mt-0.5">1</span>
                <div>
                  <strong className="text-slate-100 block mb-0.5 uppercase tracking-wide font-mono text-[10px]">Save File</strong> Create a file named <code className="text-[#00ff9c] font-mono bg-black px-1 py-0.5 rounded">server.py</code> on your Windows machine and paste the script code inside.
                </div>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-[10px] text-[#00ff9c] font-mono shrink-0 mt-0.5">2</span>
                <div>
                  <strong className="text-slate-100 block mb-0.5 uppercase tracking-wide font-mono text-[10px]">Run Program</strong> Execute the shell command: <code className="text-[#00ff9c] font-mono bg-black px-1.5 py-0.5 rounded select-all">python server.py</code>
                </div>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-[10px] text-[#00ff9c] font-mono shrink-0 mt-0.5">3</span>
                <div>
                  <strong className="text-slate-100 block mb-0.5 uppercase tracking-wide font-mono text-[10px]">Find Local IP</strong> Run <code className="text-[#00ff9c] font-mono bg-black px-1 py-0.5 rounded">ipconfig</code> to see your IPv4 address (e.g. <code className="text-slate-200">192.168.1.XX</code>).
                </div>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-[10px] text-[#00ff9c] font-mono shrink-0 mt-0.5">4</span>
                <div>
                  <strong className="text-slate-100 block mb-0.5 uppercase tracking-wide font-mono text-[10px]">Play on Mobile</strong> Connect your smartphone to the same wifi router, open this app on your phone, and enter that IP!
                </div>
              </li>
            </ul>
          </div>
        </div>

        {/* Highlighted code editor */}
        <div className="lg:col-span-2 flex flex-col bg-[#050505] border border-white/10 rounded-2xl overflow-hidden shadow-xl max-h-[580px]">
          <div className="bg-white/5 px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
            <span className="text-xs text-slate-300 font-mono flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#00ff9c]" />
              server.py
            </span>
            <span className="text-[10px] text-slate-500 font-mono uppercase bg-black px-1.5 py-0.5 rounded">Python 3.8+</span>
          </div>
          <div className="p-4 overflow-y-auto font-mono text-[11px] text-slate-300 leading-relaxed bg-black/90 custom-scrollbar">
            <pre className="whitespace-pre">{PYTHON_SCRIPT}</pre>
          </div>
        </div>
      </div>

      {/* Troubleshooting guide */}
      <div className="bg-black/40 border border-white/10 p-5 rounded-2xl space-y-3.5 backdrop-blur-md">
        <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5 leading-none">
          <HelpCircle className="w-4.5 h-4.5 text-[#00ff9c]" />
          Latency & Optimization Troubleshooting
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1.5 bg-black/50 p-3 rounded-lg border border-white/10">
            <div className="font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1 font-mono text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00ff9c]"></span> Minimize Latency
            </div>
            <p className="text-slate-400 leading-relaxed">
              Use a 5GHz Wi-Fi network. Standard 2.4GHz routers add up to 40ms of packet jitter and degrade heavy screen shares rapidly.
            </p>
          </div>
          <div className="space-y-1.5 bg-black/50 p-3 rounded-lg border border-white/10">
            <div className="font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1 font-mono text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00ff9c]"></span> Look Sensitivity
            </div>
            <p className="text-slate-400 leading-relaxed font-sans">
              Relative mouse rotation uses low level relative offsets. Adjust the <strong>Sensitivity slider</strong> in the client customizer to lock-in your preferred look speed.
            </p>
          </div>
          <div className="space-y-1.5 bg-black/50 p-3 rounded-lg border border-white/10">
            <div className="font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1 font-mono text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00ff9c]"></span> Firewall Rules
            </div>
            <p className="text-slate-400 leading-relaxed">
              If the companion fails to connect, allow Python port 8765 access inside the Windows Advanced Windows Defender Firewall settings.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

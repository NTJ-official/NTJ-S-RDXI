/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Gamepad2, Terminal, Wifi, Info, RotateCw, MonitorPlay, Zap, Phone, ShieldCheck } from "lucide-react";
import { ControllerScreen } from "./components/ControllerScreen";
import { ServerScreen } from "./components/ServerScreen";

export default function App() {
  const [activeTab, setActiveTab] = useState<"controller" | "server">("controller");

  return (
    <div 
      className="min-h-screen text-white font-sans selection:bg-[#00ff9c]/20 selection:text-[#00ff9c]"
      style={{
        backgroundColor: "#050505",
        backgroundImage: "radial-gradient(circle at 50% 50%, #1a1b26 0%, #050505 100%)"
      }}
    >
      {/* Dynamic ambient grid background */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:4rem_4rem] pointer-events-none opacity-60"></div>

      <header className="relative border-b border-white/10 bg-black/80 backdrop-blur-md z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="relative">
              <div className="absolute inset-0 bg-[#00ff9c] blur-md opacity-35 rounded-xl animate-pulse"></div>
              <div className="relative p-2.5 bg-black/60 rounded-xl border border-white/20 text-[#00ff9c]">
                <Gamepad2 className="w-6 h-6" />
              </div>
            </div>
            <div>
              <h1 className="text-sm font-black tracking-[4px] text-white flex items-center gap-1.5 font-sans">
                LUMEN LINK
                <span className="text-[9px] bg-[#00ff9c]/10 border border-[#00ff9c]/30 text-[#00ff9c] font-mono px-2 py-0.5 rounded-full font-bold tracking-normal">XINPUT // ACTIVE</span>
              </h1>
              <p className="text-[11px] text-slate-400 font-mono">REMOTE HYPER-FLOW CLIENT ENGINE v1.2</p>
            </div>
          </div>

          {/* Navigation Tab controllers */}
          <div className="flex items-center space-x-1.5 bg-black p-1 border border-white/15 rounded-xl self-start sm:self-center">
            <button
              onClick={() => setActiveTab("controller")}
              className={`flex items-center space-x-1.5 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer transition duration-200 ${
                activeTab === "controller"
                  ? "bg-[#00ff9c] text-black shadow-[0_0_20px_rgba(0,255,156,0.35)]"
                  : "text-slate-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>Controller HUD</span>
            </button>
            <button
              onClick={() => setActiveTab("server")}
              className={`flex items-center space-x-1.5 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer transition duration-200 ${
                activeTab === "server"
                  ? "bg-[#00ff9c] text-black shadow-[0_0_20px_rgba(0,255,156,0.35)]"
                  : "text-slate-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>PC Server Script</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container Views */}
      <main className="relative max-w-5xl mx-auto px-4 py-6 space-y-6 z-10 pb-16">
        {activeTab === "controller" ? <ControllerScreen /> : <ServerScreen />}
      </main>

      {/* Aesthetic pairing helpful guides at footer */}
      <section className="relative border-t border-white/10 bg-black/60 backdrop-blur-md py-10">
        <div className="max-w-5xl mx-auto px-4 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-400">
          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-white font-bold tracking-wider text-xs uppercase">
              <Phone className="w-4 h-4 text-[#00ff9c]" />
              <span>Smartphone HUD Config</span>
            </div>
            <p className="leading-relaxed font-mono text-[11px] text-slate-400">
              Open the Development App URL of this page on your physical smartphone and hold it in landscape. Use the customizable layout manager above to scale, bind, and slide control button actions to mirror your hand posture perfectly.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-white font-bold tracking-wider text-xs uppercase">
              <Zap className="w-4 h-4 text-[#00ff9c]" />
              <span>Zero-Jitter Pipeline</span>
            </div>
            <p className="leading-relaxed font-mono text-[11px] text-slate-400">
              By routing operations on your local router (LAN) over high-yield web sockets, Lumen link completely bypasses internet delays. This produces rapid analog ticks for real-time multiplayer lobbies or emulator triggers.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center space-x-2 text-white font-bold tracking-wider text-xs uppercase">
              <ShieldCheck className="w-4 h-4 text-[#00ff9c]" />
              <span>ViGEm Controller Mapper</span>
            </div>
            <p className="leading-relaxed font-mono text-[11px] text-slate-400">
              Rather than generic keyboard binds, our Windows Python script emulates physical hardware registers on the system. Games like CoD, Apex, or Halo detect a real Xbox 360 game controller natively for aim-assist support!
            </p>
          </div>
        </div>
      </section>

      {/* Compact Copyright Footer */}
      <footer className="max-w-5xl mx-auto px-4 py-6 border-t border-white/10 flex justify-between items-center text-[10px] text-slate-500 font-mono">
        <span>LUMEN LINK ENGINE // INTERACTIVE CODES</span>
        <span>LATENCY OPTIMIZED PROTOCOL</span>
      </footer>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import { useProtocol } from "../lib/protocol-engine";

interface ToolCardProps {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
}

export function ToolCard({ callId, toolName, args, result }: ToolCardProps) {
  // The Protocol Engine handles TOOL_ACK instantly to beat the 2-second timeout.
  const highlightId = useProtocol((s) => s.highlightId);
  const setHighlightId = useProtocol((s) => s.setHighlightId);
  
  const isHighlighted = highlightId === callId;

  return (
    <div 
      onClick={() => setHighlightId(callId)}
      className={`glass-panel my-3 rounded-lg overflow-hidden border transition-all duration-300 cursor-pointer ${
        isHighlighted ? 'border-purple-500 ring-2 ring-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.4)] scale-[1.01]' : 'border-card-border hover:border-white/20'
      }`}
    >
      {/* Header */}
      <div className="bg-white/5 px-4 py-2 flex items-center justify-between border-b border-card-border">
        <div className="flex items-center space-x-2">
          <div className="flex space-x-1">
            {!result ? (
              <span className="flex h-3 w-3 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-blue-500"></span>
              </span>
            ) : (
              <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
            )}
          </div>
          <span className="font-mono text-sm font-semibold text-gray-200">
            {toolName}()
          </span>
        </div>
        <span className="text-xs text-gray-400 font-mono">ID: {callId.slice(-6)}</span>
      </div>
      
      {/* Body: Arguments */}
      <div className="p-4 space-y-3">
        <div>
          <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Arguments</p>
          <pre className="text-xs font-mono text-gray-300 bg-black/30 p-2 rounded overflow-x-auto">
            {JSON.stringify(args, null, 2)}
          </pre>
        </div>

        {/* Body: Result */}
        {result && (
          <div className="animate-in fade-in slide-in-from-top-2 duration-300">
            <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Result</p>
            <pre className="text-xs font-mono text-green-400 bg-black/30 p-2 rounded overflow-x-auto">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

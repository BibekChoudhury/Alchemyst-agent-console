"use client";

import { useEffect, useState, useRef, FormEvent } from "react";
import { useProtocol } from "../lib/protocol-engine";
import { MessageBubble } from "./MessageBubble";
import { TraceTimeline } from "./TraceTimeline";
import { ContextInspector } from "./ContextInspector";
import { ServerMessage } from "../types/protocol";

type Turn = 
  | { type: "user"; id: string; content: string }
  | { type: "ai"; streamId: string };

export function ChatInterface() {
  const status = useProtocol((s) => s.status);
  const connect = useProtocol((s) => s.connect);
  const disconnect = useProtocol((s) => s.disconnect);
  const sendMessage = useProtocol((s) => s.sendMessage);
  const processedMessages = useProtocol((s) => s.processedMessages);
  
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [showTimeline, setShowTimeline] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const knownStreams = useRef<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Connect on mount
  useEffect(() => {
    const wsUrl = `ws://${window.location.hostname}:4747/ws`;
    connect(wsUrl);
    return () => disconnect();
  }, [connect, disconnect]);

  // Weave incoming streams into turns
  useEffect(() => {
    let newStreamFound = false;
    
    // Check if any processed messages have a new stream_id
    processedMessages.forEach((msg) => {
      // @ts-ignore - TS doesn't know all ServerMessages have stream_id in this context, but token, tool_call, tool_result, stream_end do.
      const streamId = msg.stream_id;
      if (streamId && !knownStreams.current.has(streamId)) {
        knownStreams.current.add(streamId);
        setTurns((prev) => [...prev, { type: "ai", streamId }]);
        newStreamFound = true;
      }
    });

    if (newStreamFound) {
      scrollToBottom();
    }
  }, [processedMessages]);

  // Auto scroll
  const scrollToBottom = () => {
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || status !== "connected") return;

    const content = input.trim();
    
    // Add user turn immediately
    setTurns((prev) => [...prev, { type: "user", id: Date.now().toString(), content }]);
    
    // Send over websocket
    sendMessage({ type: "USER_MESSAGE", content });
    
    setInput("");
    scrollToBottom();
  };

  return (
    <div className="flex w-full max-w-7xl mx-auto h-[90vh] bg-surface/50 border border-white/10 rounded-3xl shadow-2xl backdrop-blur-xl overflow-hidden mt-10">
      
      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col p-6 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-white/10">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-gray-400">
              Alchemyst Agent
            </h1>
          </div>
          <div className="flex items-center space-x-4">
            <button
              onClick={() => { setShowContext(!showContext); setShowTimeline(false); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 ${
                showContext ? 'bg-orange-500 text-white shadow-[0_0_15px_rgba(249,115,22,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
              </svg>
              Context
            </button>
            <button
              onClick={() => { setShowTimeline(!showTimeline); setShowContext(false); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                showTimeline ? 'bg-blue-500 text-white shadow-[0_0_15px_rgba(59,130,246,0.4)]' : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              {showTimeline ? 'Hide Trace' : 'Show Trace'}
            </button>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-medium text-gray-400 uppercase tracking-widest">System Status</span>
              <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full glass-panel">
                <span className={`w-2 h-2 rounded-full ${
                  status === "connected" ? "bg-green-500 animate-pulse" : 
                  status === "connecting" || status === "reconnecting" ? "bg-yellow-500 animate-bounce" : 
                  "bg-red-500"
                }`} />
                <span className="text-xs font-medium capitalize text-gray-300">
                  {status}
                </span>
              </div>
            </div>
          </div>
        </div>

      {/* Chat History */}
      <div className="flex-1 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent">
        {turns.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center opacity-50 space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
              <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <p className="text-sm font-medium">No messages yet. Start a conversation.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {turns.map((turn, i) => {
              if (turn.type === "user") {
                return <MessageBubble key={turn.id} role="user" content={turn.content} />;
              } else {
                // Filter all processed messages for this AI stream
                // @ts-ignore
                const streamEvents = processedMessages.filter(m => m.stream_id === turn.streamId);
                return <MessageBubble key={turn.streamId} role="ai" serverEvents={streamEvents} />;
              }
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="mt-4 pt-4 relative">
        {/* Glow effect behind input */}
        <div className="absolute inset-0 top-4 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-500/10 blur-xl rounded-full" />
        
        <form onSubmit={handleSubmit} className="relative flex items-center glass-panel p-2 rounded-2xl">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={status !== "connected"}
            placeholder={status === "connected" ? "Message the agent..." : "Connecting to server..."}
            className="flex-1 bg-transparent border-none focus:outline-none focus:ring-0 text-white placeholder-gray-500 px-4 py-2"
          />
          <button
            type="submit"
            disabled={!input.trim() || status !== "connected"}
            className="ml-2 bg-accent hover:bg-blue-600 disabled:bg-gray-700 disabled:opacity-50 text-white p-2.5 rounded-xl transition-all duration-200 active:scale-95"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </form>
        </div>
      </div>

      {/* Side Panel: Trace Timeline */}
      {showTimeline && <TraceTimeline />}
      
      {/* Side Panel: Context Inspector */}
      {showContext && <ContextInspector />}
    </div>
  );
}

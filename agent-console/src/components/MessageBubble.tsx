import { ServerMessage } from "../types/protocol";
import { ToolCard } from "./ToolCard";
import { useMemo } from "react";

interface MessageBubbleProps {
  role: "user" | "ai";
  content?: string; // For user messages
  serverEvents?: ServerMessage[]; // For AI streams
}

export function MessageBubble({ role, content, serverEvents }: MessageBubbleProps) {
  // Group consecutive tokens into text blocks, interspersed with tool calls
  const parsedStream = useMemo(() => {
    if (role === "user") return null;
    
    const blocks: Array<{ type: "text", content: string } | { type: "tool", call: any, result: any }> = [];
    let currentText = "";

    serverEvents?.forEach((event) => {
      if (event.type === "TOKEN") {
        currentText += event.text;
      } else if (event.type === "TOOL_CALL") {
        if (currentText) {
          blocks.push({ type: "text", content: currentText });
          currentText = "";
        }
        blocks.push({ type: "tool", call: event, result: null });
      } else if (event.type === "TOOL_RESULT") {
        // Find the corresponding tool call and attach the result
        const toolBlock = blocks.find((b) => b.type === "tool" && b.call.call_id === event.call_id);
        if (toolBlock && toolBlock.type === "tool") {
          toolBlock.result = event;
        }
      }
    });

    if (currentText) {
      blocks.push({ type: "text", content: currentText });
    }

    return blocks;
  }, [role, serverEvents]);

  const isUser = role === "user";

  return (
    <div className={`flex w-full mb-6 ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-5 py-4 ${
          isUser
            ? "bg-accent text-white rounded-br-none shadow-lg shadow-blue-500/20"
            : "glass-panel text-gray-200 rounded-bl-none shadow-xl shadow-black/10"
        }`}
      >
        {/* Avatar/Role indicator */}
        <div className="flex items-center mb-2 space-x-2">
          <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
            isUser ? "bg-white/20 text-white" : "bg-accent/20 text-accent"
          }`}>
            {isUser ? "U" : "AI"}
          </div>
          <span className="text-xs font-medium uppercase tracking-wider opacity-70">
            {isUser ? "You" : "Agent Console"}
          </span>
        </div>

        {/* Content */}
        <div className="text-[15px] leading-relaxed whitespace-pre-wrap">
          {isUser && content}
          {parsedStream && parsedStream.map((block, idx) => {
            if (block.type === "text") {
              return <span key={`text-${idx}`}>{block.content}</span>;
            } else if (block.type === "tool") {
              return (
                <ToolCard
                  key={`tool-${block.call.call_id}`}
                  callId={block.call.call_id}
                  toolName={block.call.tool_name}
                  args={block.call.args}
                  result={block.result?.result}
                />
              );
            }
            return null;
          })}
          
          {/* Typing Indicator if waiting for more stream (inferred by no STREAM_END yet) */}
          {role === "ai" && serverEvents && !serverEvents.find(e => e.type === "STREAM_END") && (
            <span className="inline-block ml-1 w-1.5 h-4 bg-accent animate-pulse align-middle" />
          )}
        </div>
      </div>
    </div>
  );
}

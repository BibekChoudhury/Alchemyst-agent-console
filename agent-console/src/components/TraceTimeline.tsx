import React, { useState, useMemo } from 'react';
import { useProtocol } from '../lib/protocol-engine';
import { TraceEvent, TokenMessage } from '../types/protocol';

type GroupedEvent = 
  | { isGroup: false; event: TraceEvent }
  | { isGroup: true; type: 'TOKEN_GROUP'; id: string; events: TraceEvent[]; startTime: number; endTime: number; streamId: string; tokensCount: number };

export function TraceTimeline() {
  const traceEvents = useProtocol((s) => s.traceEvents);
  const highlightId = useProtocol((s) => s.highlightId);
  const setHighlightId = useProtocol((s) => s.setHighlightId);
  
  const [filterType, setFilterType] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // Process and group events
  const groupedEvents = useMemo(() => {
    const result: GroupedEvent[] = [];
    let currentTokenGroup: GroupedEvent & { isGroup: true } | null = null;

    for (const event of traceEvents) {
      if (event.message.type === 'TOKEN') {
        const msg = event.message as TokenMessage;
        if (!currentTokenGroup || currentTokenGroup.streamId !== msg.stream_id) {
          if (currentTokenGroup) result.push(currentTokenGroup);
          currentTokenGroup = {
            isGroup: true,
            type: 'TOKEN_GROUP',
            id: `group-${event.id}`,
            events: [event],
            startTime: event.timestamp,
            endTime: event.timestamp,
            streamId: msg.stream_id,
            tokensCount: 1,
          };
        } else {
          currentTokenGroup.events.push(event);
          currentTokenGroup.endTime = event.timestamp;
          currentTokenGroup.tokensCount++;
        }
      } else {
        if (currentTokenGroup) {
          result.push(currentTokenGroup);
          currentTokenGroup = null;
        }
        result.push({ isGroup: false, event });
      }
    }
    
    if (currentTokenGroup) {
      result.push(currentTokenGroup);
    }
    
    return result;
  }, [traceEvents]);

  // Apply filters
  const filteredEvents = useMemo(() => {
    return groupedEvents.filter((item) => {
      // Basic type filtering
      if (filterType !== 'ALL') {
        if (item.isGroup && filterType !== 'TOKEN') return false;
        if (!item.isGroup) {
          const type = item.event.message.type;
          if (filterType === 'PING/PONG' && type !== 'PING' && type !== 'PONG') return false;
          if (filterType === 'TOOL' && type !== 'TOOL_CALL' && type !== 'TOOL_RESULT' && type !== 'TOOL_ACK') return false;
          if (filterType === 'CONTEXT' && type !== 'CONTEXT_SNAPSHOT') return false;
          if (filterType === 'ERROR' && type !== 'ERROR') return false;
          if (filterType === 'USER' && type !== 'USER_MESSAGE') return false;
        }
      }

      // Search filtering
      if (search.trim()) {
        const term = search.toLowerCase();
        if (item.isGroup) {
          const combinedText = item.events.map(e => (e.message as TokenMessage).text).join('');
          if (!combinedText.toLowerCase().includes(term)) return false;
        } else {
          const contentStr = JSON.stringify(item.event.message).toLowerCase();
          if (!contentStr.includes(term)) return false;
        }
      }

      return true;
    });
  }, [groupedEvents, filterType, search]);

  const toggleGroup = (id: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="w-[400px] flex flex-col h-full bg-gray-900/80 backdrop-blur-md border-l border-white/10 text-xs overflow-hidden shrink-0 transition-all duration-300">
      <div className="p-4 border-b border-white/10 shrink-0 bg-gray-900/90">
        <h2 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          Real-Time Trace Timeline
        </h2>
        <div className="flex flex-col gap-2">
          <input
            type="text"
            placeholder="Search events..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors"
          />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors"
          >
            <option value="ALL">All Events</option>
            <option value="TOKEN">Tokens</option>
            <option value="TOOL">Tool Calls / Results</option>
            <option value="CONTEXT">Context Snapshots</option>
            <option value="PING/PONG">Ping / Pong (Heartbeat)</option>
            <option value="USER">User Messages</option>
            <option value="ERROR">Errors</option>
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        {filteredEvents.map((item, index) => {
          if (item.isGroup) {
            const isExpanded = expandedGroups.has(item.id);
            const duration = item.endTime - item.startTime;
            const fullText = item.events.map(e => (e.message as TokenMessage).text).join('');
            
            return (
              <div key={item.id} className="border border-blue-500/30 bg-blue-500/10 rounded-xl p-3 shadow-lg">
                <div 
                  className="flex justify-between items-center cursor-pointer text-blue-300"
                  onClick={() => toggleGroup(item.id)}
                >
                  <span className="font-mono font-bold flex items-center gap-2">
                    <span className={`transform transition-transform ${isExpanded ? 'rotate-90' : ''}`}>▶</span> 
                    TOKEN_GROUP
                  </span>
                  <span className="opacity-70">{item.tokensCount} tokens ({duration}ms)</span>
                </div>
                {isExpanded && (
                  <div className="mt-3 text-gray-300 whitespace-pre-wrap break-words border-t border-blue-500/30 pt-3 text-[11px] leading-relaxed">
                    {fullText}
                  </div>
                )}
              </div>
            );
          } else {
            const event = item.event;
            const type = event.message.type;
            const isOut = event.direction === 'out';
            
            // Get highlight ID based on event type
            let matchId = '';
            if (type === 'TOOL_CALL') matchId = (event.message as any).call_id;
            if (type === 'TOOL_RESULT') matchId = (event.message as any).call_id;
            
            const isHighlighted = highlightId && matchId === highlightId;
            
            let colorClass = 'border-gray-500/30 bg-gray-500/10 text-gray-300';
            let icon = '•';
            
            if (type === 'TOOL_CALL') {
              colorClass = 'border-purple-500/50 bg-purple-500/20 text-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.2)]';
              icon = '🔧';
            }
            if (type === 'TOOL_RESULT') {
              colorClass = 'border-green-500/50 bg-green-500/20 text-green-300 shadow-[0_0_10px_rgba(34,197,94,0.2)]';
              icon = '✅';
            }
            if (type === 'TOOL_ACK') {
              colorClass = 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300';
              icon = '✓';
            }
            if (type === 'PING' || type === 'PONG') {
              colorClass = 'border-yellow-500/50 bg-yellow-500/20 text-yellow-300';
              icon = '💓';
            }
            if (type === 'ERROR') {
              colorClass = 'border-red-500/50 bg-red-500/20 text-red-300';
              icon = '❌';
            }
            if (type === 'USER_MESSAGE') {
              colorClass = 'border-cyan-500/50 bg-cyan-500/20 text-cyan-300';
              icon = '👤';
            }
            if (type === 'CONTEXT_SNAPSHOT') {
              colorClass = 'border-orange-500/50 bg-orange-500/20 text-orange-300';
              icon = '📦';
            }

            return (
              <div 
                key={event.id}
                onClick={() => matchId && setHighlightId(matchId)}
                className={`border rounded-xl p-3 transition-all duration-300 ${colorClass} ${isHighlighted ? 'ring-2 ring-white scale-[1.02] bg-opacity-40' : ''} ${matchId ? 'cursor-pointer hover:bg-white/10' : ''}`}
              >
                <div className="flex justify-between items-center mb-2">
                  <span className="font-mono font-bold flex items-center gap-1.5">
                    <span>{icon}</span>
                    <span className="opacity-50">{isOut ? '↑ OUT:' : '↓ IN:'}</span> 
                    {type}
                  </span>
                  <span className="text-gray-400 text-[10px] tabular-nums tracking-wider">
                    {new Date(event.timestamp).toISOString().split('T')[1].replace('Z', '')}
                  </span>
                </div>
                <div className="font-mono overflow-x-auto whitespace-pre bg-black/40 rounded-lg p-2 text-[10px] leading-relaxed custom-scrollbar">
                  {JSON.stringify(event.message, null, 2)}
                </div>
              </div>
            );
          }
        })}
        {filteredEvents.length === 0 && (
          <div className="text-center text-gray-500 py-12 flex flex-col items-center gap-2">
            <svg className="w-8 h-8 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
            </svg>
            <span>No events match filters.</span>
          </div>
        )}
      </div>
    </div>
  );
}

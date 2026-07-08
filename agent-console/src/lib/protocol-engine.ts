import { create } from 'zustand';
import { ServerMessage, ClientMessage, TraceEvent, ContextSnapshotMessage } from '../types/protocol';

interface ProtocolState {
  status: 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
  expectedSeq: number;
  messageBuffer: Map<number, ServerMessage>;
  connectionUrl: string | null;
  
  // A log of all successfully processed messages, for tracing / UI.
  // A log of all successfully processed messages, for tracing / UI.
  processedMessages: ServerMessage[];
  
  // A raw log of every message sent and received
  traceEvents: TraceEvent[];
  
  // UI State for bidirectional highlighting
  highlightId: string | null;
  setHighlightId: (id: string | null) => void;
  
  // Context Snapshots for Context Inspector
  contextSnapshots: Map<string, ContextSnapshotMessage[]>;
  
  // Connection API
  connect: (url: string) => void;
  disconnect: () => void;
  sendMessage: (msg: ClientMessage) => void;
  
  // Internal Event Handlers
  _handleMessage: (event: MessageEvent) => void;
  _processMessage: (msg: ServerMessage) => void;
  _processBufferedMessages: () => void;
  _handleClose: () => void;
}

// Variables outside of the store state so they aren't part of React re-renders.
let ws: WebSocket | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let reconnectAttempts = 0;
const INITIAL_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 10000;

export const useProtocol = create<ProtocolState>((set, get) => ({
  status: 'disconnected',
  expectedSeq: 1, // Start expecting the very first sequence number (typically 1)
  messageBuffer: new Map(),
  processedMessages: [],
  traceEvents: [],
  highlightId: null,
  setHighlightId: (id) => set({ highlightId: id }),
  contextSnapshots: new Map(),
  connectionUrl: null as string | null,

  connect: (url: string) => {
    if (ws) {
      ws.close();
      ws = null;
    }
    
    // Clear any existing reconnect timers
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    set({ status: 'connecting', connectionUrl: url });
    ws = new WebSocket(url);

    ws.onopen = () => {
      set({ status: 'connected' });
      reconnectAttempts = 0; // Reset exponential backoff

      const state = get();
      // If we've already processed some messages, we resume from the last known seq
      if (state.expectedSeq > 1) {
        get().sendMessage({
          type: 'RESUME',
          last_seq: state.expectedSeq - 1
        });
      }
    };

    ws.onmessage = (event) => get()._handleMessage(event);

    ws.onclose = () => get()._handleClose();

    ws.onerror = (error) => {
      console.error('WebSocket Error:', error);
      // Let onclose handle the reconnection logic
    };
  },

  disconnect: () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      ws.close();
      ws = null;
    }
    set({
      status: 'disconnected',
      expectedSeq: 1,
      messageBuffer: new Map(),
      processedMessages: [],
      traceEvents: [],
      highlightId: null,
      contextSnapshots: new Map(),
    });
    reconnectAttempts = 0;
  },

  sendMessage: (msg: ClientMessage) => {
    if (msg.type === 'USER_MESSAGE') {
      // The server resets its sequence numbering and history for each new conversation turn.
      set({ expectedSeq: 1, messageBuffer: new Map() });
    }

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      
      // Log outgoing message to traceEvents
      set((state) => ({
        traceEvents: [...state.traceEvents, {
          id: `out-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          timestamp: Date.now(),
          direction: 'out',
          message: msg
        }]
      }));
    } else {
      console.warn('Attempted to send message while disconnected:', msg);
    }
  },

  _handleClose: () => {
    set({ status: 'reconnecting' });
    ws = null;

    // Exponential backoff
    const delay = Math.min(
      MAX_BACKOFF_MS,
      INITIAL_BACKOFF_MS * Math.pow(2, reconnectAttempts)
    );
    reconnectAttempts++;

    // Reconnect attempt
    const state = get();
    if (state.connectionUrl) {
      reconnectTimer = setTimeout(() => {
        get().connect(state.connectionUrl!);
      }, delay);
    }
  },

  _handleMessage: (event: MessageEvent) => {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(event.data);
    } catch (err) {
      console.error('Failed to parse WebSocket message:', event.data);
      return;
    }

    // Log incoming message to traceEvents
    set((state) => ({
      traceEvents: [...state.traceEvents, {
        id: `in-${Date.now()}-${msg.seq ?? Math.random().toString(36).substr(2, 5)}`,
        timestamp: Date.now(),
        direction: 'in',
        message: msg
      }]
    }));

    // Sequence buffering interlock
    const state = get();
    const seq = msg.seq;

    if (typeof seq !== 'number') {
      console.warn('Received message without valid sequence number:', msg);
      return;
    }

    if (seq < state.expectedSeq) {
      // Discard duplicate/old messages
      console.debug(`Discarding duplicate message seq=${seq}`);
      return;
    }

    // Heartbeat rule: Echo challenge immediately to avoid timeout, even if out of order
    // In chaos mode, corrupt PINGs (missing or empty challenge) are sent. We MUST reply to them!
    if (msg.type === 'PING') {
      get().sendMessage({ type: 'PONG', echo: msg.challenge || '' });
    }

    // Acknowledge TOOL_CALL immediately upon receipt to beat the 2-second timeout
    if (msg.type === 'TOOL_CALL' && msg.call_id) {
      get().sendMessage({ type: 'TOOL_ACK', call_id: msg.call_id });
    }

    if (seq > state.expectedSeq) {
      // Out of order message; place in buffer
      const newBuffer = new Map(state.messageBuffer);
      newBuffer.set(seq, msg);
      set({ messageBuffer: newBuffer });
      return;
    }

    // Process the correctly sequenced message
    get()._processMessage(msg);
    set((s) => ({ expectedSeq: s.expectedSeq + 1 }));

    // Chain processing any eligible messages sitting in the buffer
    get()._processBufferedMessages();
  },

  _processMessage: (msg: ServerMessage) => {
    // Commit the message to the DOM-facing timeline
    set((state) => {
      let updatedContextSnapshots = state.contextSnapshots;
      
      // Intercept CONTEXT_SNAPSHOT messages
      if (msg.type === 'CONTEXT_SNAPSHOT') {
        const contextId = msg.context_id;
        updatedContextSnapshots = new Map(state.contextSnapshots);
        const existing = updatedContextSnapshots.get(contextId) || [];
        updatedContextSnapshots.set(contextId, [...existing, msg]);
      }
      
      return { 
        processedMessages: [...state.processedMessages, msg],
        contextSnapshots: updatedContextSnapshots
      };
    });
  },

  _processBufferedMessages: () => {
    const state = get();
    let currentSeq = state.expectedSeq;
    const buffer = new Map(state.messageBuffer);

    while (buffer.has(currentSeq)) {
      const msg = buffer.get(currentSeq)!;
      buffer.delete(currentSeq);
      
      // Use standard processing to ensure all side effects (like Context Snapshots) occur
      get()._processMessage(msg);
      currentSeq++;
    }

    set({
      expectedSeq: currentSeq,
      messageBuffer: buffer
    });
  }
}));

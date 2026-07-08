# Architecture and Decisions (Agent Console)

## 1. Architectural Approach
The Agent Console was designed with a strict separation between **protocol state management** and **React DOM rendering**. Instead of using `useEffect` spaghetti to manage the WebSocket connection, I built a pure state machine using `Zustand` (`src/lib/protocol-engine.ts`). This ensures that the WebSocket connection, reordering buffers, and sequence deduplication run independently of React's render cycles, making the app immune to UI-driven race conditions.

## 2. Sequence-based Ordering and Deduplication
**Data Structure:** I used a `Map<number, ServerMessage>` for the out-of-order buffer (`messageBuffer`) and an integer `expectedSeq` to track the state. 

**Why?** A Map provides O(1) reads and writes. When Chaos Mode shuffles messages, any message where `seq > expectedSeq` is instantly placed in the Map. Once the missing `expectedSeq` arrives, a `while` loop checks the Map and flushes all contiguous buffered messages back into the main processing pipeline. 

**Deduplication:** To strictly handle Chaos Mode duplicates, the deduplication check (`seq < expectedSeq`) is executed at the absolute top of the `_handleMessage` function, before any side effects (like sending a `TOOL_ACK`) can occur.

## 3. Preventing Layout Shifts During Tool Calls
**Rendering Strategy:** `TOOL_CALL` events pause the incoming token stream. If the UI was re-rendering a monolithic text block, it would cause a flicker. To prevent this, the `MessageBubble` dynamically loops over the event array. It accumulates `TOKEN` text into a single `<span>`, but the moment it encounters a `TOOL_CALL`, it terminates the span and inserts a `ToolCard` component inline. When the `TOOL_RESULT` arrives, the `ToolCard` updates to a "finished" state and the loop naturally opens a new `<span>` for the resumed tokens. This creates a perfect visual interleave with zero DOM reflows.

## 4. Reconnection and State Recovery
**State Tracking:** The critical difference between "reconnect" and "recover" is knowing what the DOM actually consumed. Because `expectedSeq` is only incremented *after* a message successfully passes through `_processMessage`, it perfectly mirrors the DOM's state. 

**Resume Protocol:** When a connection drops (e.g., mid-tool-call), the UI remains exactly as it was (waiting). Upon reconnection, the exponential backoff succeeds and immediately fires `ws.onopen`. The socket reads `expectedSeq` from the Zustand store and sends `{ type: "RESUME", last_seq: expectedSeq > 1 ? expectedSeq - 1 : 0 }`. The server replays the missed `TOOL_RESULT`, which is seamlessly processed by the state machine and appended to the UI.

## 5. Identifying Protocol Failure Modes (Bonus)
During Chaos Mode testing, a massive latency spike of 5.4 seconds was injected by the server. This revealed a **race condition flaw in the protocol design itself**: 

The server imposes a strict 5-second timeout for the client to send a `TOOL_ACK`. However, because the latency spike delayed the `TOOL_CALL` from reaching the client, the client's instantaneous `TOOL_ACK` arrived at the server 1.4 seconds *after* the 5-second timer had expired on the server side. The server logged a `TOOL_ACK_TIMEOUT` violation and sent the `TOOL_RESULT` anyway. 

## 6. Scaling Considerations
- **Handling 50 Concurrent Agent Streams (Operations Dashboard):**
  If this needed to scale to 50 streams, I would implement **virtualization** (e.g., `@tanstack/react-virtual`) for the chat logs and Trace Timeline. I would also move the WebSocket protocol engine into a **Web Worker** to completely offload the JSON parsing and sequence sorting from the main thread, ensuring the UI thread never blocks during high-frequency token bursts across 50 sockets.
  
- **Handling 100x Longer Responses (Document Generation):**
  For 100x longer token streams, rendering thousands of `<span>` elements incrementally would eventually crash the DOM. I would implement a chunking strategy: once a text block exceeds a certain character limit, I would bake the raw text into a single string and only use incremental span rendering for the "active" tail end of the stream. Additionally, I would implement markdown parsing via a highly optimized WASM parser rather than native JavaScript.

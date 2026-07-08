# Alchemyst AI - Agent Console

## 1. Architectural Approach
The Agent Console separates the React rendering lifecycle from the WebSocket protocol lifecycle. Instead of using React `useEffect` hooks to manage the socket, I built a pure state machine using `Zustand` (`src/lib/protocol-engine.ts`) to handle sequence-based ordering, deduplication, and exponential backoff. This ensures that the UI never blocks the state machine, and the state machine can safely buffer and stitch together Chaos Mode payloads without causing React re-render thrashing.

## 2. State Machine Diagram
```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> Connecting : connect()
    Connecting --> Connected : ws.onopen
    Connected --> Streaming : receive(TOKEN)
    Streaming --> ToolCallPending : receive(TOOL_CALL)
    ToolCallPending --> Streaming : receive(TOOL_RESULT)
    
    Connected --> Reconnecting : ws.onclose (Connection Drop)
    Streaming --> Reconnecting : ws.onclose
    ToolCallPending --> Reconnecting : ws.onclose
    
    Reconnecting --> Resuming : ws.onopen
    Resuming --> Connected : send(RESUME)
```

## 3. Setup and Run Instructions
1. **Start the backend server:**
   ```bash
   cd ../agent-server
   docker build -t agent-server .
   docker run -p 4747:4747 agent-server --mode chaos
   ```
2. **Install and run the frontend:**
   ```bash
   cd agent-console
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000` in your browser.

## 4. Features & Completion of Tasks

- **Task 1 (Streaming & Tools):** Incremental token rendering with perfect tool-call interleaving (no layout shifts, instant `TOOL_ACK`).
- **Task 2 (Trace Timeline):** Real-time, batched trace view with bidirectional highlighting.
- **Task 3 (Context Inspector):** Highly performant recursive JSON diff engine with lazy-rendering and a history scrubber.
- **Task 4 (Reconnection Recovery):** Exponential backoff that sends a gapless `RESUME` payload based on the precise `last_seq` consumed by the DOM.
- **Task 5 (Chaos Survival):** Fully immune to random disconnects, latency spikes, corrupted PINGs, and duplicate packets.

## 5. Screenshots
*(Please drag and drop your screenshots here before submission)*
- `<img width="1532" height="898" alt="image" src="https://github.com/user-attachments/assets/e3b2128d-39e4-4321-9868-7ae464902209" />
`
- `<img width="1434" height="918" alt="image" src="https://github.com/user-attachments/assets/94be0e6d-b9e7-4f5e-9240-b7591b2d124b" />
`
- `<img width="1358" height="873" alt="image" src="https://github.com/user-attachments/assets/137aa8f9-1362-4983-a163-6b9a7050760b" />
`

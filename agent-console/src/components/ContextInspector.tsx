import React, { useState, useMemo } from 'react';
import { useProtocol } from '../lib/protocol-engine';
import { ContextSnapshotMessage } from '../types/protocol';

type DiffType = 'added' | 'removed' | 'modified' | 'unchanged';

interface DiffNode {
  type: DiffType;
  value: any;
  oldValue?: any;
  children?: Record<string, DiffNode>;
}

function computeDiff(oldObj: any, newObj: any): DiffNode {
  if (oldObj === newObj) {
    return { type: 'unchanged', value: newObj };
  }
  
  if (oldObj === undefined) {
    return { type: 'added', value: newObj };
  }
  
  if (newObj === undefined) {
    return { type: 'removed', value: oldObj };
  }
  
  if (typeof oldObj !== 'object' || typeof newObj !== 'object' || oldObj === null || newObj === null) {
    return { type: 'modified', value: newObj, oldValue: oldObj };
  }
  
  if (Array.isArray(oldObj) && Array.isArray(newObj)) {
    // Basic array diffing for simplicity, just compare elements by index
    const children: Record<string, DiffNode> = {};
    const maxLen = Math.max(oldObj.length, newObj.length);
    let allUnchanged = true;
    for (let i = 0; i < maxLen; i++) {
      const childDiff = computeDiff(oldObj[i], newObj[i]);
      children[i.toString()] = childDiff;
      if (childDiff.type !== 'unchanged') allUnchanged = false;
    }
    return { type: allUnchanged ? 'unchanged' : 'modified', value: newObj, children };
  }
  
  const children: Record<string, DiffNode> = {};
  let allUnchanged = true;
  const allKeys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
  
  allKeys.forEach(key => {
    const childDiff = computeDiff(oldObj[key], newObj[key]);
    children[key] = childDiff;
    if (childDiff.type !== 'unchanged') allUnchanged = false;
  });
  
  return { type: allUnchanged ? 'unchanged' : 'modified', value: newObj, children };
}

const TreeView = ({ node, name, depth = 0 }: { node: DiffNode; name: string; depth?: number }) => {
  const [expanded, setExpanded] = useState(depth < 2); // Lazy expansion: default open up to level 2
  
  const isObject = node.children !== undefined;
  
  let colorClass = 'text-gray-300';
  let bgClass = 'bg-transparent';
  
  if (node.type === 'added') {
    colorClass = 'text-green-400';
    bgClass = 'bg-green-500/10';
  } else if (node.type === 'removed') {
    colorClass = 'text-red-400 line-through';
    bgClass = 'bg-red-500/10';
  } else if (node.type === 'modified' && !isObject) {
    colorClass = 'text-yellow-400';
    bgClass = 'bg-yellow-500/10';
  }

  if (!isObject) {
    return (
      <div className={`pl-4 py-1 font-mono text-xs ${bgClass}`}>
        <span className="text-blue-300">{name}:</span>{' '}
        <span className={colorClass}>
          {JSON.stringify(node.value)}
        </span>
        {node.type === 'modified' && (
          <span className="ml-2 text-gray-500 line-through text-[10px]">
            {JSON.stringify(node.oldValue)}
          </span>
        )}
      </div>
    );
  }

  const isArray = Array.isArray(node.value);
  const bracketOpen = isArray ? '[' : '{';
  const bracketClose = isArray ? ']' : '}';

  return (
    <div className={`pl-4 font-mono text-xs ${node.type === 'modified' ? 'bg-yellow-500/5' : ''}`}>
      <div 
        className="flex items-center cursor-pointer hover:bg-white/5 py-1"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="w-4 text-gray-500 select-none">{expanded ? '▼' : '▶'}</span>
        <span className="text-blue-300">{name}:</span>
        {!expanded && (
          <span className="text-gray-500 ml-2">
            {bracketOpen} {Object.keys(node.children || {}).length} items {bracketClose}
          </span>
        )}
        {expanded && <span className="text-gray-500 ml-2">{bracketOpen}</span>}
      </div>
      
      {expanded && node.children && (
        <div className="border-l border-white/10 ml-2">
          {Object.entries(node.children).map(([key, childNode]) => (
            <TreeView key={key} name={key} node={childNode} depth={depth + 1} />
          ))}
        </div>
      )}
      {expanded && (
        <div className="pl-4 text-gray-500">{bracketClose}</div>
      )}
    </div>
  );
};

export function ContextInspector() {
  const contextSnapshots = useProtocol((s) => s.contextSnapshots);
  const contextIds = Array.from(contextSnapshots.keys());
  
  const [activeContextId, setActiveContextId] = useState<string>(contextIds[0] || '');
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  // Auto-select first context if none is selected
  useMemo(() => {
    if (!activeContextId && contextIds.length > 0) {
      setActiveContextId(contextIds[0]);
    }
  }, [contextIds, activeContextId]);

  // Handle active context changing or gaining new snapshots
  const snapshots = contextSnapshots.get(activeContextId) || [];
  
  // Auto-advance scrubber to latest if we are currently at the (previous) latest
  useMemo(() => {
    if (snapshots.length > 0 && currentIndex === snapshots.length - 2) {
      setCurrentIndex(snapshots.length - 1);
    }
    // Also if index is out of bounds, fix it
    if (currentIndex >= snapshots.length) {
      setCurrentIndex(Math.max(0, snapshots.length - 1));
    }
  }, [snapshots.length, currentIndex]);

  const currentSnapshot = snapshots[currentIndex];
  const previousSnapshot = currentIndex > 0 ? snapshots[currentIndex - 1] : undefined;

  const diffNode = useMemo(() => {
    if (!currentSnapshot) return null;
    return computeDiff(previousSnapshot?.data || {}, currentSnapshot.data);
  }, [currentSnapshot, previousSnapshot]);

  return (
    <div className="w-[450px] flex flex-col h-full bg-gray-900/90 backdrop-blur-md border-l border-white/10 shrink-0 transition-all duration-300 shadow-[-10px_0_30px_rgba(0,0,0,0.5)]">
      <div className="p-4 border-b border-white/10 shrink-0">
        <h2 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
          <svg className="w-4 h-4 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
          </svg>
          Context Inspector
        </h2>
        
        {contextIds.length > 0 ? (
          <div className="space-y-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Context ID</label>
              <select
                value={activeContextId}
                onChange={(e) => {
                  setActiveContextId(e.target.value);
                  setCurrentIndex(Math.max(0, (contextSnapshots.get(e.target.value)?.length || 1) - 1));
                }}
                className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-orange-500 text-xs font-mono"
              >
                {contextIds.map(id => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            </div>
            
            {snapshots.length > 0 && (
              <div className="bg-black/30 p-3 rounded-lg border border-white/5">
                <div className="flex justify-between items-center mb-2">
                  <label className="text-xs text-gray-400">History Scrubber</label>
                  <span className="text-xs font-mono text-orange-400 font-bold bg-orange-500/20 px-2 py-0.5 rounded">
                    Step {currentIndex + 1} of {snapshots.length}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex(prev => prev - 1)}
                    className="p-1.5 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-white/5 text-white transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={snapshots.length - 1}
                    value={currentIndex}
                    onChange={(e) => setCurrentIndex(Number(e.target.value))}
                    className="flex-1 accent-orange-500"
                  />
                  <button 
                    disabled={currentIndex === snapshots.length - 1}
                    onClick={() => setCurrentIndex(prev => prev + 1)}
                    className="p-1.5 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-white/5 text-white transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-gray-500 text-xs italic">
            No context snapshots received yet.
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
        {diffNode ? (
          <div className="bg-black/40 rounded-xl p-2 border border-white/5 shadow-inner">
            <div className="flex items-center gap-4 mb-3 p-2 border-b border-white/5 text-[10px] uppercase font-bold tracking-wider">
              <span className="text-green-400 flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400 inline-block"></span> Added</span>
              <span className="text-red-400 flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400 inline-block"></span> Removed</span>
              <span className="text-yellow-400 flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400 inline-block"></span> Modified</span>
            </div>
            <TreeView name="root" node={diffNode} />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full opacity-30 text-gray-400">
            <svg className="w-12 h-12 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
            </svg>
            <p className="text-sm">Waiting for context data...</p>
          </div>
        )}
      </div>
    </div>
  );
}

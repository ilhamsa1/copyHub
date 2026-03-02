import React, { useEffect, useState, useCallback, useRef } from 'react';
import { FrameInfo, FrameSnapshot, PluginMessage, UIMessage } from './types';
import FrameList from './components/FrameList';
import HistoryPanel from './components/HistoryPanel';

function postMessage(msg: UIMessage) {
  parent.postMessage({ pluginMessage: msg }, '*');
}

function ResizeHandle() {
  const handleRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    const handle = handleRef.current;
    if (!handle) return;

    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      startX = e.clientX;
      startY = e.clientY;
      startWidth = window.innerWidth;
      startHeight = window.innerHeight;
      
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      document.body.style.cursor = 'nwse-resize';
    };

    const onMouseMove = (e: MouseEvent) => {
      const newWidth = Math.max(400, startWidth + (e.clientX - startX));
      const newHeight = Math.max(300, startHeight + (e.clientY - startY));
      postMessage({ type: 'resize-ui', width: newWidth, height: newHeight });
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
    };

    handle.addEventListener('mousedown', onMouseDown);
    return () => {
      handle.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  return <div ref={handleRef} className="resize-handle" />;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export { postMessage, formatTime };

export default function App() {
  const [frames, setFrames] = useState<FrameInfo[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<FrameSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [previewingIndex, setPreviewingIndex] = useState<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }, []);

  const refreshFrames = useCallback(() => {
    setLoading(true);
    postMessage({ type: 'get-frames' });
  }, []);

  useEffect(() => {
    postMessage({ type: 'get-frames' });

    const handler = (event: MessageEvent) => {
      const msg = event.data?.pluginMessage as PluginMessage | undefined;
      if (!msg) return;

      switch (msg.type) {
        case 'frames-data':
          setFrames(msg.frames);
          setLoading(false);
          break;

        case 'history-data':
          setSnapshots(msg.snapshots);
          setHistoryLoading(false);
          break;

        case 'snapshot-taken':
          setSnapshots(msg.snapshots);
          setFrames((prev) =>
            prev.map((f) =>
              f.id === msg.frameId
                ? { ...f, snapshotCount: msg.snapshots.length, hasChanges: false }
                : f
            )
          );
          showToast('Snapshot saved');
          break;

        case 'rollback-done':
          showToast('Rollback applied - newer snapshots removed');
          setSnapshots(msg.snapshots);
          setPreviewingIndex(null);
          setFrames((prev) =>
            prev.map((f) =>
              f.id === msg.frameId
                ? { ...f, snapshotCount: msg.snapshots.length, hasChanges: false }
                : f
            )
          );
          setHistoryLoading(false);
          break;

        case 'preview-started':
          setPreviewingIndex(msg.snapshotIndex);
          showToast('Preview mode - frame shows snapshot state');
          break;

        case 'preview-cancelled':
          setPreviewingIndex(null);
          showToast('Preview cancelled - frame restored');
          break;

        case 'error':
          showToast(`Error: ${msg.message}`);
          setLoading(false);
          setHistoryLoading(false);
          break;
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [showToast, refreshFrames]);

  const handleSelectFrame = useCallback((frameId: string) => {
    // Cancel any active preview when switching frames
    if (previewingIndex !== null && selectedFrameId) {
      postMessage({ type: 'cancel-preview', frameId: selectedFrameId });
      setPreviewingIndex(null);
    }
    setSelectedFrameId(frameId);
    setHistoryLoading(true);
    postMessage({ type: 'get-history', frameId });
  }, [previewingIndex, selectedFrameId]);

  const handleTakeSnapshot = useCallback((frameId: string, label: string) => {
    postMessage({ type: 'take-snapshot', frameId, label });
  }, []);

  const handleRollback = useCallback((frameId: string, snapshotIndex: number) => {
    setHistoryLoading(true);
    postMessage({ type: 'rollback', frameId, snapshotIndex });
  }, []);

  const handleDeleteSnapshot = useCallback((frameId: string, snapshotIndex: number) => {
    postMessage({ type: 'delete-snapshot', frameId, snapshotIndex });
    setSnapshots((prev) => prev.filter((_, i) => i !== snapshotIndex));
    setFrames((prev) =>
      prev.map((f) =>
        f.id === frameId ? { ...f, snapshotCount: Math.max(0, f.snapshotCount - 1) } : f
      )
    );
    if (previewingIndex === snapshotIndex) {
      setPreviewingIndex(null);
    }
  }, [previewingIndex]);

  const handlePreview = useCallback((frameId: string, snapshotIndex: number) => {
    postMessage({ type: 'preview-snapshot', frameId, snapshotIndex });
  }, []);

  const handleCancelPreview = useCallback((frameId: string) => {
    postMessage({ type: 'cancel-preview', frameId });
  }, []);

  const selectedFrame = frames.find((f) => f.id === selectedFrameId) ?? null;

  return (
    <div className="app">
      {/* Top bar */}
      <div className="topbar">
        <div className="topbar__title">
          <div className="topbar__logo">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M1 5h8M5 1v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>
          Frame History
        </div>
        <div className="topbar__actions">
          <button
            className="btn btn--ghost btn--icon"
            onClick={refreshFrames}
            title="Refresh frames"
          >
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
              <path d="M11 6.5a4.5 4.5 0 1 1-1.32-3.18" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              <path d="M9.68 1v2.32H12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="main-content">
        <FrameList
          frames={frames}
          loading={loading}
          selectedFrameId={selectedFrameId}
          onSelectFrame={handleSelectFrame}
        />

        <HistoryPanel
          selectedFrame={selectedFrame}
          snapshots={snapshots}
          loading={historyLoading}
          previewingIndex={previewingIndex}
          onTakeSnapshot={handleTakeSnapshot}
          onRollback={handleRollback}
          onDeleteSnapshot={handleDeleteSnapshot}
          onPreview={handlePreview}
          onCancelPreview={handleCancelPreview}
        />
      </div>

      {toast && <div className="toast">{toast}</div>}
      <ResizeHandle />
    </div>
  );
}

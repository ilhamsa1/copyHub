import React, { useState, useEffect } from 'react';
import { FrameInfo, FrameSnapshot } from '../types';
import ChangeItem from './ChangeItem';

interface Props {
  selectedFrame: FrameInfo | null;
  snapshots: FrameSnapshot[];
  loading: boolean;
  previewingIndex: number | null;
  onTakeSnapshot: (frameId: string, label: string) => void;
  onRollback: (frameId: string, snapshotIndex: number) => void;
  onDeleteSnapshot: (frameId: string, snapshotIndex: number) => void;
  onPreview: (frameId: string, snapshotIndex: number) => void;
  onCancelPreview: (frameId: string) => void;
}

export default function HistoryPanel({
  selectedFrame,
  snapshots,
  loading,
  previewingIndex,
  onTakeSnapshot,
  onRollback,
  onDeleteSnapshot,
  onPreview,
  onCancelPreview,
}: Props) {
  const [snapshotLabel, setSnapshotLabel] = useState('');

  useEffect(() => {
    setSnapshotLabel('');
  }, [selectedFrame?.id]);

  if (!selectedFrame) {
    return (
      <div className="panel-right">
        <div className="select-prompt">
          <div className="empty-state__icon" style={{ fontSize: 32 }}>🕐</div>
          <div className="empty-state__title">Select a frame</div>
          <div className="empty-state__desc">
            Pick a frame from the left panel to view its change history and take snapshots.
          </div>
        </div>
      </div>
    );
  }

  const handleTakeSnapshot = () => {
    const label = snapshotLabel.trim() || `Snapshot ${snapshots.length + 1}`;
    onTakeSnapshot(selectedFrame.id, label);
    setSnapshotLabel('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleTakeSnapshot();
  };

  // Show newest first
  const orderedSnapshots = [...snapshots].reverse();

  return (
    <div className="panel-right">
      {/* Header */}
      <div className="history-header">
        <div className="history-header__frame-name">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <rect x="1" y="1" width="12" height="12" rx="1.5" stroke="var(--color-accent)" strokeWidth="1.4"/>
            <path d="M4 5h6M4 7.5h4" stroke="var(--color-accent)" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
          {selectedFrame.name}
        </div>
        <div className="history-header__actions">
          <input
            className="snapshot-input"
            type="text"
            placeholder="Snapshot label (optional)"
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={60}
          />
          <button
            className="btn btn--primary"
            onClick={handleTakeSnapshot}
            title="Save current state as a snapshot"
          >
            <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
              <path d="M5.5 1v9M1 5.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            Snapshot
          </button>
        </div>
      </div>

      {/* Changed banner */}
      {selectedFrame.hasChanges && snapshots.length > 0 && (
        <div className="changes-banner">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.2"/>
            <path d="M6 4v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
            <circle cx="6" cy="8.5" r="0.5" fill="currentColor"/>
          </svg>
          Frame has unsaved changes since last snapshot
        </div>
      )}

      {/* Snapshot list */}
      <div className="panel-body">
        {loading ? (
          <div className="empty-state">
            <div className="spinner" />
          </div>
        ) : orderedSnapshots.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state__icon">📸</div>
            <div className="empty-state__title">No snapshots yet</div>
            <div className="empty-state__desc">
              Click "Snapshot" to save the current state of this frame. You can rollback to any saved snapshot.
            </div>
          </div>
        ) : (
          <div className={`snapshot-list ${previewingIndex !== null ? 'snapshot-list--has-preview' : ''}`}>
            {orderedSnapshots.map((snap, displayIndex) => {
              const originalIndex = snapshots.length - 1 - displayIndex;
              const isLatest = displayIndex === 0;
              const isOtherWhilePreviewing = previewingIndex !== null && previewingIndex !== originalIndex;
              return (
                <ChangeItem
                  key={snap.timestamp}
                  snapshot={snap}
                  index={originalIndex}
                  isLatest={isLatest}
                  frameId={selectedFrame.id}
                  isPreviewing={previewingIndex === originalIndex}
                  isDimmed={isOtherWhilePreviewing}
                  onRollback={onRollback}
                  onDelete={onDeleteSnapshot}
                  onPreview={onPreview}
                  onCancelPreview={onCancelPreview}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

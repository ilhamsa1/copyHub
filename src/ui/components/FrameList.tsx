import React from 'react';
import { FrameInfo } from '../types';

interface Props {
  frames: FrameInfo[];
  loading: boolean;
  selectedFrameId: string | null;
  onSelectFrame: (id: string) => void;
}

function FrameIcon() {
  return (
    <svg className="frame-item__icon" viewBox="0 0 16 16" fill="none">
      <rect x="2" y="2" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.2"/>
      <rect x="9" y="2" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.2"/>
      <rect x="2" y="9" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.2"/>
      <rect x="9" y="9" width="5" height="5" rx="0.5" stroke="currentColor" strokeWidth="1.2"/>
    </svg>
  );
}

export default function FrameList({ frames, loading, selectedFrameId, onSelectFrame }: Props) {
  return (
    <div className="panel-left">
      <div className="panel-header">
        <span className="panel-header__label">Frames</span>
        {frames.length > 0 && (
          <span style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>{frames.length}</span>
        )}
      </div>
      <div className="panel-body">
        {loading ? (
          <div className="empty-state">
            <div className="spinner" />
          </div>
        ) : frames.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state__icon">🖼</div>
            <div className="empty-state__title">No frames found</div>
            <div className="empty-state__desc">Add frames to your page to start tracking</div>
          </div>
        ) : (
          frames.map((frame) => (
            <div
              key={frame.id}
              className={`frame-item${selectedFrameId === frame.id ? ' frame-item--active' : ''}`}
              onClick={() => onSelectFrame(frame.id)}
            >
              <FrameIcon />
              <div className="frame-item__info">
                <div className="frame-item__name" title={frame.name}>{frame.name}</div>
                <div className="frame-item__meta">
                  {frame.snapshotCount === 0
                    ? 'No snapshots'
                    : `${frame.snapshotCount} snapshot${frame.snapshotCount !== 1 ? 's' : ''}`}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {frame.hasChanges && <div className="frame-item__changed-dot" title="Changed since last snapshot" />}
                {frame.snapshotCount > 0 && (
                  <span className="frame-item__badge">{frame.snapshotCount}</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

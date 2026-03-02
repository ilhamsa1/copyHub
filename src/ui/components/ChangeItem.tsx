import React, { useState } from 'react';
import { FrameSnapshot } from '../types';
import { formatTime } from '../App';
import TextDiff from './TextDiff';

interface Props {
  snapshot: FrameSnapshot;
  index: number;
  isLatest: boolean;
  frameId: string;
  onRollback: (frameId: string, index: number) => void;
  onDelete: (frameId: string, index: number) => void;
}

export default function ChangeItem({ snapshot, index, isLatest, frameId, onRollback, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false);

  const handleRollbackClick = () => {
    if (isLatest) return;
    if (!confirming) {
      setConfirming(true);
      setTimeout(() => setConfirming(false), 3000);
    } else {
      setConfirming(false);
      onRollback(frameId, index);
    }
  };

  return (
    <div className="snapshot-item">
      <div className="snapshot-item__dot" />
      <div className="timeline-line" />
      <div className="snapshot-item__content">
        <div className="snapshot-item__header">
          <span className="snapshot-item__label">{snapshot.label}</span>
          {isLatest && <span className="snapshot-item__latest">Latest</span>}
        </div>
        <div className="snapshot-item__timestamp">
          {formatTime(snapshot.timestamp)}
        </div>
        {snapshot.diffSummary && (
          <div className="snapshot-item__diff" title={snapshot.diffSummary}>
            {snapshot.diffSummary}
          </div>
        )}
        {snapshot.textChanges && snapshot.textChanges.length > 0 && (
          <TextDiff textChanges={snapshot.textChanges} />
        )}
        <div className="snapshot-item__actions">
          {!isLatest && (
            <button
              className={`btn btn--sm ${confirming ? 'btn--primary' : 'btn--ghost'}`}
              onClick={handleRollbackClick}
              title={confirming ? 'Click again to confirm rollback' : 'Rollback to this version'}
            >
              {confirming ? '⚠ Confirm' : '↩ Rollback'}
            </button>
          )}
          <button
            className="btn btn--ghost btn--sm btn--danger"
            onClick={() => onDelete(frameId, index)}
            title="Delete snapshot"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}

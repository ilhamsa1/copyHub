import React, { useState } from 'react';
import { FrameSnapshot } from '../types';
import { formatTime } from '../App';
import TextDiff from './TextDiff';
import PropertyDiff from './PropertyDiff';

interface Props {
  snapshot: FrameSnapshot;
  index: number;
  isLatest: boolean;
  frameId: string;
  isPreviewing: boolean;
  isDimmed: boolean;
  onRollback: (frameId: string, index: number) => void;
  onDelete: (frameId: string, index: number) => void;
  onPreview: (frameId: string, index: number) => void;
  onCancelPreview: (frameId: string) => void;
}

export default function ChangeItem({ snapshot, index, isLatest, frameId, isPreviewing, isDimmed, onRollback, onDelete, onPreview, onCancelPreview }: Props) {
  const [confirmingRollback, setConfirmingRollback] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const handleRollbackClick = () => {
    if (isLatest) return;
    setConfirmingDelete(false);
    if (isPreviewing) {
      onCancelPreview(frameId);
    }
    if (!confirmingRollback) {
      setConfirmingRollback(true);
      setTimeout(() => setConfirmingRollback(false), 3000);
    } else {
      setConfirmingRollback(false);
      onRollback(frameId, index);
    }
  };

  const handleDeleteClick = () => {
    setConfirmingRollback(false);
    if (isPreviewing) {
      onCancelPreview(frameId);
    }
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      setTimeout(() => setConfirmingDelete(false), 3000);
    } else {
      setConfirmingDelete(false);
      onDelete(frameId, index);
    }
  };

  const handlePreviewClick = () => {
    setConfirmingRollback(false);
    setConfirmingDelete(false);
    if (isPreviewing) {
      onCancelPreview(frameId);
    } else {
      onPreview(frameId, index);
    }
  };

  const classNames = [
    'snapshot-item',
    confirmingDelete && 'snapshot-item--confirming-delete',
    isPreviewing && 'snapshot-item--previewing',
    isDimmed && 'snapshot-item--dimmed',
  ].filter(Boolean).join(' ');

  return (
    <div className={classNames}>
      <div className="snapshot-item__dot" />
      <div className="timeline-line" />
      <div className="snapshot-item__content">
        <div className="snapshot-item__header">
          <div className="snapshot-item__header-left">
            <span className="snapshot-item__label">{snapshot.label}</span>
            {isLatest && <span className="snapshot-item__latest">Latest</span>}
          </div>
          <button
            className={`snapshot-item__delete ${confirmingDelete ? 'snapshot-item__delete--confirming' : ''}`}
            onClick={handleDeleteClick}
            title={confirmingDelete ? 'Click again to confirm delete' : 'Delete snapshot'}
          >
            {confirmingDelete ? (
              <span className="snapshot-item__delete-confirm">Delete?</span>
            ) : (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M3 3l6 6M9 3L3 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            )}
          </button>
        </div>
        <div className="snapshot-item__meta">
          <span className="snapshot-item__timestamp">{formatTime(snapshot.timestamp)}</span>
          {snapshot.user && (
            <span className="snapshot-item__user" title={snapshot.user.name}>
              {snapshot.user.photoUrl ? (
                <img 
                  src={snapshot.user.photoUrl} 
                  alt=""
                  className="snapshot-item__avatar"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const placeholder = e.currentTarget.nextElementSibling as HTMLElement;
                    if (placeholder) placeholder.style.display = 'inline-flex';
                  }}
                />
              ) : null}
              <span 
                className="snapshot-item__avatar-placeholder"
                style={{ display: snapshot.user.photoUrl ? 'none' : 'inline-flex' }}
              >
                {snapshot.user.name.charAt(0).toUpperCase()}
              </span>
              <span className="snapshot-item__username">{snapshot.user.name}</span>
            </span>
          )}
        </div>
        {/* Only show diffSummary if there are no detailed changes to show */}
        {snapshot.diffSummary && 
         !(snapshot.textChanges && snapshot.textChanges.length > 0) &&
         !(snapshot.propertyChanges && snapshot.propertyChanges.length > 0) && (
          <div className="snapshot-item__diff" title={snapshot.diffSummary}>
            {snapshot.diffSummary}
          </div>
        )}
        {snapshot.textChanges && snapshot.textChanges.length > 0 && (
          <TextDiff textChanges={snapshot.textChanges} />
        )}
        {snapshot.propertyChanges && snapshot.propertyChanges.length > 0 && (
          <PropertyDiff propertyChanges={snapshot.propertyChanges} />
        )}
        {!isLatest && (
          <div className="snapshot-item__actions">
            <button
              className={`btn btn--sm ${isPreviewing ? 'btn--accent' : 'btn--ghost'}`}
              onClick={handlePreviewClick}
              title={isPreviewing ? 'Exit preview mode' : 'Preview this snapshot'}
            >
              {isPreviewing ? (
                <>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M3 3l6 6M9 3L3 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                  Exit Preview
                </>
              ) : (
                <>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M1 6s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                    <circle cx="6" cy="6" r="1.5" stroke="currentColor" strokeWidth="1.2"/>
                  </svg>
                  Preview
                </>
              )}
            </button>
            <button
              className={`btn btn--sm ${confirmingRollback ? 'btn--primary' : 'btn--ghost'}`}
              onClick={handleRollbackClick}
              title={confirmingRollback ? 'Click again to confirm rollback' : 'Rollback to this version'}
            >
              {confirmingRollback ? '⚠ Confirm rollback' : '↩ Rollback'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

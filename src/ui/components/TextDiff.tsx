import React, { useState } from 'react';
import { TextChange } from '../types';

interface Props {
  textChanges: TextChange[];
}

export default function TextDiff({ textChanges }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (textChanges.length === 0) return null;

  return (
    <div className="text-diff">
      <button
        className="text-diff__toggle"
        onClick={() => setExpanded(!expanded)}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          className={`text-diff__arrow ${expanded ? 'text-diff__arrow--expanded' : ''}`}
        >
          <path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        {textChanges.length} text change{textChanges.length !== 1 ? 's' : ''}
      </button>

      {expanded && (
        <div className="text-diff__content">
          {textChanges.map((change, idx) => (
            <div key={idx} className="text-diff__item">
              <div className="text-diff__node-name">{change.nodeName}</div>
              <div className="text-diff__comparison">
                <div className="text-diff__old">
                  <span className="text-diff__label">Before</span>
                  <span className="text-diff__value">{change.oldText || '(empty)'}</span>
                </div>
                <div className="text-diff__new">
                  <span className="text-diff__label">After</span>
                  <span className="text-diff__value">{change.newText || '(empty)'}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

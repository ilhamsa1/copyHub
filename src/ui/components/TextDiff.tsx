import React, { useState } from 'react';
import { TextChange } from '../types';

interface Props {
  textChanges: TextChange[];
}

function diffWords(oldText: string, newText: string): Array<{ text: string; type: 'same' | 'added' | 'removed' }> {
  const oldWords = oldText.split(/(\s+)/);
  const newWords = newText.split(/(\s+)/);
  const result: Array<{ text: string; type: 'same' | 'added' | 'removed' }> = [];

  // Simple word-level diff using longest common subsequence approach
  const lcs: number[][] = [];
  for (let i = 0; i <= oldWords.length; i++) {
    lcs[i] = [];
    for (let j = 0; j <= newWords.length; j++) {
      if (i === 0 || j === 0) {
        lcs[i][j] = 0;
      } else if (oldWords[i - 1] === newWords[j - 1]) {
        lcs[i][j] = lcs[i - 1][j - 1] + 1;
      } else {
        lcs[i][j] = Math.max(lcs[i - 1][j], lcs[i][j - 1]);
      }
    }
  }

  // Backtrack to find the diff
  let i = oldWords.length;
  let j = newWords.length;
  const stack: Array<{ text: string; type: 'same' | 'added' | 'removed' }> = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldWords[i - 1] === newWords[j - 1]) {
      stack.push({ text: oldWords[i - 1], type: 'same' });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || lcs[i][j - 1] >= lcs[i - 1][j])) {
      stack.push({ text: newWords[j - 1], type: 'added' });
      j--;
    } else {
      stack.push({ text: oldWords[i - 1], type: 'removed' });
      i--;
    }
  }

  // Reverse and merge consecutive same-type segments
  while (stack.length > 0) {
    const item = stack.pop()!;
    const last = result[result.length - 1];
    if (last && last.type === item.type) {
      last.text += item.text;
    } else {
      result.push(item);
    }
  }

  return result;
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
          {textChanges.map((change, idx) => {
            const diff = diffWords(change.oldText, change.newText);
            return (
              <div key={idx} className="text-diff__item">
                <div className="text-diff__node-name">{change.nodeName}</div>
                <div className="text-diff__text">
                  {diff.map((part, partIdx) => (
                    <span
                      key={partIdx}
                      className={`text-diff__part text-diff__part--${part.type}`}
                    >
                      {part.text}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

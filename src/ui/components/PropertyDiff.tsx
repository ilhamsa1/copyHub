import React, { useState } from 'react';
import { PropertyChange, PropertyChangeDetail } from '../types';

interface Props {
  propertyChanges: PropertyChange[];
}

function getNodeTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    RECTANGLE: 'Rectangle',
    ELLIPSE: 'Ellipse',
    TEXT: 'Text',
    FRAME: 'Frame',
    GROUP: 'Group',
    COMPONENT: 'Component',
    INSTANCE: 'Instance',
    VECTOR: 'Vector',
    LINE: 'Line',
    POLYGON: 'Polygon',
    STAR: 'Star',
    BOOLEAN_OPERATION: 'Boolean',
  };
  return labels[type] || type;
}

function getPropertyIcon(property: string): string {
  const icons: Record<string, string> = {
    Position: '↔',
    Size: '⬚',
    Opacity: '◐',
    Rotation: '↻',
    Name: 'Aa',
    Fill: '▣',
    Stroke: '□',
    Font: 'F',
    Effects: '✦',
    'Image Adjustments': '🖼',
  };
  return icons[property] || '•';
}

function ChangeRow({ change }: { change: PropertyChangeDetail }) {
  const hasColorSwatches = change.oldColor || change.newColor;

  return (
    <div className="prop-row">
      <div className="prop-row__header">
        <span className="prop-row__icon">{getPropertyIcon(change.property)}</span>
        <span className="prop-row__name">{change.property}</span>
        {change.delta && <span className="prop-row__delta">{change.delta}</span>}
      </div>
      
      <div className="prop-row__values">
        {hasColorSwatches ? (
          <>
            <div className="prop-row__color-group prop-row__color-group--old">
              {change.oldColor && (
                <span 
                  className="prop-row__swatch" 
                  style={{ backgroundColor: change.oldColor }}
                  title={change.oldColor}
                />
              )}
              <span className="prop-row__text">{change.oldValue}</span>
            </div>
            <span className="prop-row__arrow">→</span>
            <div className="prop-row__color-group prop-row__color-group--new">
              {change.newColor && (
                <span 
                  className="prop-row__swatch" 
                  style={{ backgroundColor: change.newColor }}
                  title={change.newColor}
                />
              )}
              <span className="prop-row__text">{change.newValue}</span>
            </div>
          </>
        ) : (
          <>
            <span className="prop-row__old">{change.oldValue}</span>
            <span className="prop-row__arrow">→</span>
            <span className="prop-row__new">{change.newValue}</span>
          </>
        )}
      </div>
    </div>
  );
}

export default function PropertyDiff({ propertyChanges }: Props) {
  const [expanded, setExpanded] = useState(true);

  if (propertyChanges.length === 0) return null;

  const totalChanges = propertyChanges.reduce((sum, pc) => sum + pc.changes.length, 0);

  return (
    <div className="prop-diff">
      <button
        className="prop-diff__toggle"
        onClick={() => setExpanded(!expanded)}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          className={`prop-diff__arrow ${expanded ? 'prop-diff__arrow--expanded' : ''}`}
        >
          <path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        {totalChanges} property change{totalChanges !== 1 ? 's' : ''} ({propertyChanges.length} element{propertyChanges.length !== 1 ? 's' : ''})
      </button>

      {expanded && (
        <div className="prop-diff__list">
          {propertyChanges.map((pc, idx) => (
            <div key={idx} className="prop-diff__item">
              <div className="prop-diff__node">
                <span className="prop-diff__node-name">{pc.nodeName}</span>
                <span className="prop-diff__node-type">{getNodeTypeLabel(pc.nodeType)}</span>
              </div>
              <div className="prop-diff__changes">
                {pc.changes.map((change, changeIdx) => (
                  <ChangeRow key={changeIdx} change={change} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

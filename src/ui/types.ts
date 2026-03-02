export interface SerializedPaint {
  type: string;
  color?: { r: number; g: number; b: number };
  opacity?: number;
  visible?: boolean;
}

export interface SerializedEffect {
  type: string;
  visible?: boolean;
  radius?: number;
  color?: { r: number; g: number; b: number; a: number };
  offset?: { x: number; y: number };
}

export interface SerializedNode {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fills: SerializedPaint[];
  strokes: SerializedPaint[];
  effects: SerializedEffect[];
  opacity: number;
  rotation: number;
  characters?: string;
  children?: SerializedNode[];
}

export interface TextChange {
  nodeName: string;
  nodeId: string;
  oldText: string;
  newText: string;
}

export interface FrameSnapshot {
  timestamp: number;
  label: string;
  state: SerializedNode;
  diffSummary?: string;
  textChanges?: TextChange[];
}

export interface FrameInfo {
  id: string;
  name: string;
  snapshotCount: number;
  hasChanges: boolean;
}

// Messages from UI → Plugin
export type UIMessage =
  | { type: 'get-frames' }
  | { type: 'get-history'; frameId: string }
  | { type: 'take-snapshot'; frameId: string; label: string }
  | { type: 'rollback'; frameId: string; snapshotIndex: number }
  | { type: 'delete-snapshot'; frameId: string; snapshotIndex: number }
  | { type: 'resize-ui'; width: number; height: number };

// Messages from Plugin → UI
export type PluginMessage =
  | { type: 'frames-data'; frames: FrameInfo[] }
  | { type: 'history-data'; frameId: string; snapshots: FrameSnapshot[] }
  | { type: 'snapshot-taken'; frameId: string; snapshots: FrameSnapshot[] }
  | { type: 'rollback-done'; frameId: string }
  | { type: 'error'; message: string };

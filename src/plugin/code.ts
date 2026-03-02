/// <reference types="@figma/plugin-typings" />

const HISTORY_KEY = 'frame-history-v1';
const MAX_SNAPSHOTS = 50;

// ─── Serialization ──────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SerializedPaint = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SerializedEffect = Record<string, any>;

interface SerializedNode {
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
  fontName?: { family: string; style: string };
  children?: SerializedNode[];
}

interface TextChange {
  nodeName: string;
  nodeId: string;
  oldText: string;
  newText: string;
}

interface PropertyChangeDetail {
  property: string;
  oldValue: string;
  newValue: string;
  delta?: string;
  direction?: 'up' | 'down' | 'left' | 'right' | 'up-left' | 'up-right' | 'down-left' | 'down-right';
  oldColor?: string;
  newColor?: string;
  changeType?: 'position' | 'size' | 'color' | 'font' | 'opacity' | 'rotation' | 'other';
}

interface SnapshotPropertyChange {
  nodeName: string;
  nodeId: string;
  nodeType: string;
  changes: PropertyChangeDetail[];
}

interface UserInfo {
  id: string;
  name: string;
  photoUrl?: string;
}

interface FrameSnapshot {
  timestamp: number;
  label: string;
  state: SerializedNode;
  diffSummary?: string;
  textChanges?: TextChange[];
  propertyChanges?: SnapshotPropertyChange[];
  user?: UserInfo;
}

function getCurrentUser(): UserInfo | undefined {
  const user = figma.currentUser;
  if (!user) return undefined;
  return {
    id: user.id ?? 'unknown',
    name: user.name ?? 'Unknown',
    photoUrl: user.photoUrl ?? undefined,
  };
}

// Deep-clone via JSON so every property of every paint/effect variant is preserved.
// This handles SOLID, IMAGE (scaleMode), GRADIENT_* (handles + stops), etc.
function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function serializeNode(node: SceneNode): SerializedNode {
  const base: SerializedNode = {
    id: node.id,
    name: node.name,
    type: node.type,
    x: 'x' in node ? (node.x as number) : 0,
    y: 'y' in node ? (node.y as number) : 0,
    width: 'width' in node ? (node.width as number) : 0,
    height: 'height' in node ? (node.height as number) : 0,
    fills: 'fills' in node && Array.isArray(node.fills)
      ? deepClone(node.fills as readonly Paint[]) as unknown as SerializedPaint[]
      : [],
    strokes: 'strokes' in node && Array.isArray(node.strokes)
      ? deepClone(node.strokes as readonly Paint[]) as unknown as SerializedPaint[]
      : [],
    effects: 'effects' in node && Array.isArray(node.effects)
      ? deepClone(node.effects as readonly Effect[]) as unknown as SerializedEffect[]
      : [],
    opacity: 'opacity' in node ? (node.opacity as number) : 1,
    rotation: 'rotation' in node ? (node.rotation as number) : 0,
  };

  if (node.type === 'TEXT') {
    const text = node as TextNode;
    base.characters = text.characters;
    if (text.fontName !== figma.mixed) {
      base.fontName = { family: text.fontName.family, style: text.fontName.style };
    }
  }

  if ('children' in node) {
    base.children = (node as ChildrenMixin).children.map(serializeNode);
  }

  return base;
}

// ─── Diff Summary ────────────────────────────────────────────────────────────

function diffSummary(prev: SerializedNode, curr: SerializedNode): string {
  const changes: string[] = [];

  if (prev.name !== curr.name) changes.push(`renamed to "${curr.name}"`);
  if (Math.round(prev.x) !== Math.round(curr.x) || Math.round(prev.y) !== Math.round(curr.y)) {
    changes.push(`moved (${Math.round(curr.x)}, ${Math.round(curr.y)})`);
  }
  if (Math.round(prev.width) !== Math.round(curr.width) || Math.round(prev.height) !== Math.round(curr.height)) {
    changes.push(`resized to ${Math.round(curr.width)}×${Math.round(curr.height)}`);
  }
  if (JSON.stringify(prev.fills) !== JSON.stringify(curr.fills)) changes.push('fills changed');
  if (JSON.stringify(prev.strokes) !== JSON.stringify(curr.strokes)) changes.push('strokes changed');
  if (JSON.stringify(prev.effects) !== JSON.stringify(curr.effects)) changes.push('effects changed');
  if (prev.opacity !== curr.opacity) changes.push(`opacity → ${Math.round(curr.opacity * 100)}%`);
  if ((prev.children?.length ?? 0) !== (curr.children?.length ?? 0)) {
    changes.push(`children: ${prev.children?.length ?? 0} → ${curr.children?.length ?? 0}`);
  }

  return changes.length > 0 ? changes.join(', ') : 'no changes detected';
}

// ─── Text Change Detection ───────────────────────────────────────────────────

function collectTextNodes(node: SerializedNode): Map<string, { name: string; text: string }> {
  const result = new Map<string, { name: string; text: string }>();

  function walk(n: SerializedNode) {
    if (n.type === 'TEXT' && n.characters !== undefined) {
      result.set(n.id, { name: n.name, text: n.characters });
    }
    if (n.children) {
      for (const child of n.children) {
        walk(child);
      }
    }
  }

  walk(node);
  return result;
}

function computeTextChanges(prev: SerializedNode, curr: SerializedNode): TextChange[] {
  const prevTexts = collectTextNodes(prev);
  const currTexts = collectTextNodes(curr);
  const changes: TextChange[] = [];

  // Check for changed or new text nodes
  for (const [id, currData] of currTexts) {
    const prevData = prevTexts.get(id);
    if (!prevData) {
      // New text node
      if (currData.text.trim()) {
        changes.push({
          nodeId: id,
          nodeName: currData.name,
          oldText: '',
          newText: currData.text,
        });
      }
    } else if (prevData.text !== currData.text) {
      // Changed text
      changes.push({
        nodeId: id,
        nodeName: currData.name,
        oldText: prevData.text,
        newText: currData.text,
      });
    }
  }

  // Check for deleted text nodes
  for (const [id, prevData] of prevTexts) {
    if (!currTexts.has(id) && prevData.text.trim()) {
      changes.push({
        nodeId: id,
        nodeName: prevData.name,
        oldText: prevData.text,
        newText: '',
      });
    }
  }

  return changes;
}

// ─── Property Change Detection (position, size, etc.) ────────────────────────

interface NodeProps {
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  rotation: number;
  fills: SerializedPaint[];
  strokes: SerializedPaint[];
  effects: SerializedEffect[];
  fillsJson: string;
  strokesJson: string;
  effectsJson: string;
  fontName?: { family: string; style: string };
}

function collectAllNodes(node: SerializedNode): Map<string, NodeProps> {
  const result = new Map<string, NodeProps>();

  function walk(n: SerializedNode) {
    const fills = n.fills || [];
    const strokes = n.strokes || [];
    const effects = n.effects || [];
    result.set(n.id, {
      name: n.name,
      type: n.type,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      opacity: n.opacity,
      rotation: n.rotation,
      fills,
      strokes,
      effects,
      fillsJson: JSON.stringify(fills),
      strokesJson: JSON.stringify(strokes),
      effectsJson: JSON.stringify(effects),
      fontName: n.fontName,
    });
    if (n.children) {
      for (const child of n.children) {
        walk(child);
      }
    }
  }

  walk(node);
  return result;
}

interface PropertyChangeDetail {
  property: string;
  oldValue: string;
  newValue: string;
  delta?: string;
  direction?: 'up' | 'down' | 'left' | 'right' | 'up-left' | 'up-right' | 'down-left' | 'down-right';
  oldColor?: string;
  newColor?: string;
  changeType?: 'position' | 'size' | 'color' | 'font' | 'opacity' | 'rotation' | 'other';
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.round(n * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function getFirstSolidColor(fills: SerializedPaint[]): { hex: string; r: number; g: number; b: number } | null {
  for (const fill of fills) {
    if (fill.type === 'SOLID' && fill.color) {
      return {
        hex: rgbToHex(fill.color.r, fill.color.g, fill.color.b),
        r: fill.color.r,
        g: fill.color.g,
        b: fill.color.b,
      };
    }
  }
  return null;
}

function describeImageFilters(fill: SerializedPaint): string {
  const filters: string[] = [];
  if (fill.filters) {
    if (fill.filters.exposure !== undefined && fill.filters.exposure !== 0) {
      filters.push(`Exp: ${Math.round(fill.filters.exposure * 100)}%`);
    }
    if (fill.filters.contrast !== undefined && fill.filters.contrast !== 0) {
      filters.push(`Con: ${Math.round(fill.filters.contrast * 100)}%`);
    }
    if (fill.filters.saturation !== undefined && fill.filters.saturation !== 0) {
      filters.push(`Sat: ${Math.round(fill.filters.saturation * 100)}%`);
    }
    if (fill.filters.temperature !== undefined && fill.filters.temperature !== 0) {
      filters.push(`Temp: ${Math.round(fill.filters.temperature * 100)}%`);
    }
    if (fill.filters.tint !== undefined && fill.filters.tint !== 0) {
      filters.push(`Tint: ${Math.round(fill.filters.tint * 100)}%`);
    }
    if (fill.filters.highlights !== undefined && fill.filters.highlights !== 0) {
      filters.push(`High: ${Math.round(fill.filters.highlights * 100)}%`);
    }
    if (fill.filters.shadows !== undefined && fill.filters.shadows !== 0) {
      filters.push(`Shad: ${Math.round(fill.filters.shadows * 100)}%`);
    }
  }
  return filters.length > 0 ? filters.join(', ') : '';
}

function describeFills(fills: SerializedPaint[]): string {
  if (fills.length === 0) return 'None';
  const types: string[] = [];
  for (const fill of fills) {
    if (fill.type === 'SOLID' && fill.color) {
      types.push(rgbToHex(fill.color.r, fill.color.g, fill.color.b));
    } else if (fill.type === 'IMAGE') {
      const filters = describeImageFilters(fill);
      types.push(filters ? `Image (${filters})` : 'Image');
    } else if (fill.type?.startsWith('GRADIENT')) {
      types.push('Gradient');
    } else {
      types.push(fill.type || 'Unknown');
    }
  }
  return types.join(', ');
}

function describeEffects(effects: SerializedEffect[]): string {
  if (effects.length === 0) return 'None';
  const descriptions: string[] = [];
  for (const effect of effects) {
    if (!effect.visible) continue;
    if (effect.type === 'DROP_SHADOW') {
      descriptions.push(`Drop Shadow (r:${Math.round(effect.radius || 0)})`);
    } else if (effect.type === 'INNER_SHADOW') {
      descriptions.push(`Inner Shadow (r:${Math.round(effect.radius || 0)})`);
    } else if (effect.type === 'LAYER_BLUR') {
      descriptions.push(`Layer Blur (r:${Math.round(effect.radius || 0)})`);
    } else if (effect.type === 'BACKGROUND_BLUR') {
      descriptions.push(`Background Blur (r:${Math.round(effect.radius || 0)})`);
    } else {
      descriptions.push(effect.type || 'Unknown');
    }
  }
  return descriptions.length > 0 ? descriptions.join(', ') : 'None';
}

function getDirection(dx: number, dy: number): PropertyChangeDetail['direction'] {
  const threshold = 0.5;
  const hasX = Math.abs(dx) > threshold;
  const hasY = Math.abs(dy) > threshold;
  
  if (!hasX && !hasY) return undefined;
  
  if (hasX && hasY) {
    if (dy < 0 && dx < 0) return 'up-left';
    if (dy < 0 && dx > 0) return 'up-right';
    if (dy > 0 && dx < 0) return 'down-left';
    return 'down-right';
  }
  
  if (hasY) return dy < 0 ? 'up' : 'down';
  return dx < 0 ? 'left' : 'right';
}

function formatDelta(value: number): string {
  const rounded = Math.round(value);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

function computePropertyChanges(prev: SerializedNode, curr: SerializedNode): SnapshotPropertyChange[] {
  const prevNodes = collectAllNodes(prev);
  const currNodes = collectAllNodes(curr);
  const changes: SnapshotPropertyChange[] = [];

  for (const [id, currProps] of currNodes) {
    const prevProps = prevNodes.get(id);
    if (!prevProps) continue;

    const propChanges: PropertyChangeDetail[] = [];

    // Position changes with delta and direction
    const dx = currProps.x - prevProps.x;
    const dy = currProps.y - prevProps.y;
    if (Math.round(prevProps.x) !== Math.round(currProps.x) || 
        Math.round(prevProps.y) !== Math.round(currProps.y)) {
      propChanges.push({
        property: 'Position',
        oldValue: `${Math.round(prevProps.x)}, ${Math.round(prevProps.y)}`,
        newValue: `${Math.round(currProps.x)}, ${Math.round(currProps.y)}`,
        delta: `${formatDelta(dx)}, ${formatDelta(dy)}`,
        direction: getDirection(dx, dy),
      });
    }

    // Size changes with delta
    const dw = currProps.width - prevProps.width;
    const dh = currProps.height - prevProps.height;
    if (Math.round(prevProps.width) !== Math.round(currProps.width) || 
        Math.round(prevProps.height) !== Math.round(currProps.height)) {
      propChanges.push({
        property: 'Size',
        oldValue: `${Math.round(prevProps.width)} × ${Math.round(prevProps.height)}`,
        newValue: `${Math.round(currProps.width)} × ${Math.round(currProps.height)}`,
        delta: `${formatDelta(dw)} × ${formatDelta(dh)}`,
      });
    }

    // Opacity changes
    const opacityDelta = Math.round((currProps.opacity - prevProps.opacity) * 100);
    if (Math.round(prevProps.opacity * 100) !== Math.round(currProps.opacity * 100)) {
      propChanges.push({
        property: 'Opacity',
        oldValue: `${Math.round(prevProps.opacity * 100)}%`,
        newValue: `${Math.round(currProps.opacity * 100)}%`,
        delta: `${formatDelta(opacityDelta)}%`,
      });
    }

    // Rotation changes
    const rotationDelta = currProps.rotation - prevProps.rotation;
    if (Math.round(prevProps.rotation) !== Math.round(currProps.rotation)) {
      propChanges.push({
        property: 'Rotation',
        oldValue: `${Math.round(prevProps.rotation)}°`,
        newValue: `${Math.round(currProps.rotation)}°`,
        delta: `${formatDelta(rotationDelta)}°`,
      });
    }

    // Name changes
    if (prevProps.name !== currProps.name) {
      propChanges.push({
        property: 'Name',
        oldValue: prevProps.name,
        newValue: currProps.name,
        changeType: 'other',
      });
    }

    // Fill changes - use JSON comparison to catch ALL changes including image filters
    if (prevProps.fillsJson !== currProps.fillsJson) {
      const prevFillDesc = describeFills(prevProps.fills);
      const currFillDesc = describeFills(currProps.fills);
      const prevColor = getFirstSolidColor(prevProps.fills);
      const currColor = getFirstSolidColor(currProps.fills);
      
      // Check if it's an image filter change
      const prevHasImage = prevProps.fills.some(f => f.type === 'IMAGE');
      const currHasImage = currProps.fills.some(f => f.type === 'IMAGE');
      const isImageFilterChange = prevHasImage && currHasImage && prevFillDesc === currFillDesc;
      
      propChanges.push({
        property: isImageFilterChange ? 'Image Adjustments' : 'Fill',
        oldValue: isImageFilterChange ? getImageFilterSummary(prevProps.fills) : prevFillDesc,
        newValue: isImageFilterChange ? getImageFilterSummary(currProps.fills) : currFillDesc,
        oldColor: prevColor?.hex,
        newColor: currColor?.hex,
        changeType: 'color',
      });
    }

    // Stroke changes - use JSON comparison
    if (prevProps.strokesJson !== currProps.strokesJson) {
      const prevStrokeDesc = describeFills(prevProps.strokes);
      const currStrokeDesc = describeFills(currProps.strokes);
      const prevColor = getFirstSolidColor(prevProps.strokes);
      const currColor = getFirstSolidColor(currProps.strokes);
      propChanges.push({
        property: 'Stroke',
        oldValue: prevStrokeDesc,
        newValue: currStrokeDesc,
        oldColor: prevColor?.hex,
        newColor: currColor?.hex,
        changeType: 'color',
      });
    }

    // Effect changes (shadows, blurs, etc.)
    if (prevProps.effectsJson !== currProps.effectsJson) {
      const prevEffectDesc = describeEffects(prevProps.effects);
      const currEffectDesc = describeEffects(currProps.effects);
      propChanges.push({
        property: 'Effects',
        oldValue: prevEffectDesc,
        newValue: currEffectDesc,
        changeType: 'other',
      });
    }

    // Font changes
    if (prevProps.fontName || currProps.fontName) {
      const prevFont = prevProps.fontName ? `${prevProps.fontName.family} ${prevProps.fontName.style}` : 'None';
      const currFont = currProps.fontName ? `${currProps.fontName.family} ${currProps.fontName.style}` : 'None';
      if (prevFont !== currFont) {
        propChanges.push({
          property: 'Font',
          oldValue: prevFont,
          newValue: currFont,
          changeType: 'font',
        });
      }
    }

    if (propChanges.length > 0) {
      changes.push({
        nodeId: id,
        nodeName: currProps.name,
        nodeType: currProps.type,
        changes: propChanges,
      });
    }
  }

  return changes;
}

function getImageFilterSummary(fills: SerializedPaint[]): string {
  for (const fill of fills) {
    if (fill.type === 'IMAGE' && fill.filters) {
      const parts: string[] = [];
      if (fill.filters.exposure !== undefined) parts.push(`Exp: ${Math.round(fill.filters.exposure * 100)}`);
      if (fill.filters.contrast !== undefined) parts.push(`Con: ${Math.round(fill.filters.contrast * 100)}`);
      if (fill.filters.saturation !== undefined) parts.push(`Sat: ${Math.round(fill.filters.saturation * 100)}`);
      if (fill.filters.temperature !== undefined) parts.push(`Temp: ${Math.round(fill.filters.temperature * 100)}`);
      if (fill.filters.tint !== undefined) parts.push(`Tint: ${Math.round(fill.filters.tint * 100)}`);
      if (fill.filters.highlights !== undefined) parts.push(`High: ${Math.round(fill.filters.highlights * 100)}`);
      if (fill.filters.shadows !== undefined) parts.push(`Shad: ${Math.round(fill.filters.shadows * 100)}`);
      return parts.length > 0 ? parts.join(', ') : 'Default';
    }
  }
  return 'None';
}

// ─── Storage helpers ─────────────────────────────────────────────────────────

function getHistory(node: FrameNode | ComponentNode | SectionNode): FrameSnapshot[] {
  try {
    const raw = node.getPluginData(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setHistory(node: FrameNode | ComponentNode | SectionNode, history: FrameSnapshot[]): void {
  node.setPluginData(HISTORY_KEY, JSON.stringify(history));
}

// ─── Frame detection helpers ──────────────────────────────────────────────────

function isTrackable(node: SceneNode): node is FrameNode | ComponentNode | SectionNode {
  return node.type === 'FRAME' || node.type === 'COMPONENT' || node.type === 'SECTION';
}

function getAllFrames(): Array<FrameNode | ComponentNode | SectionNode> {
  return figma.currentPage.children.filter(isTrackable) as Array<
    FrameNode | ComponentNode | SectionNode
  >;
}

function hasChangedSinceLastSnapshot(node: FrameNode | ComponentNode | SectionNode): boolean {
  const history = getHistory(node);
  if (history.length === 0) return true; // No snapshots yet means we should capture
  const lastState = history[history.length - 1].state;
  const current = serializeNode(node);
  return JSON.stringify(lastState) !== JSON.stringify(current);
}

// ─── Plugin init ─────────────────────────────────────────────────────────────

figma.showUI(__html__, { 
  width: 560, 
  height: 700, 
  title: 'CopyHub',
  themeColors: true,
});

// ─── Auto-snapshot on document changes ───────────────────────────────────────

const AUTO_SNAPSHOT_DELAY_MS = 2000; // Wait 2 seconds after last change before auto-saving
const pendingAutoSnapshots = new Map<string, ReturnType<typeof setTimeout>>();

// Flag to temporarily disable auto-snapshots during rollback or preview
let isRollingBack = false;
let isPreviewing = false;

// Store the current state before preview so we can restore it
const previewStates = new Map<string, SerializedNode>();

function scheduleAutoSnapshot(frameId: string) {
  // Don't schedule auto-snapshots during rollback or preview
  if (isRollingBack || isPreviewing) return;
  // Clear any existing timer for this frame
  const existing = pendingAutoSnapshots.get(frameId);
  if (existing) clearTimeout(existing);

  // Schedule a new snapshot after the debounce delay
  const timer = setTimeout(async () => {
    pendingAutoSnapshots.delete(frameId);

    const node = await figma.getNodeByIdAsync(frameId) as FrameNode | null;
    if (!node || !isTrackable(node)) return;

    const history = getHistory(node);
    const currentState = serializeNode(node);
    const lastSnapshot = history.length > 0 ? history[history.length - 1] : null;
    
    // Check if there are actual changes (or if this is the first snapshot)
    if (lastSnapshot && JSON.stringify(lastSnapshot.state) === JSON.stringify(currentState)) {
      return; // No actual changes
    }

    const summary = lastSnapshot ? diffSummary(lastSnapshot.state, currentState) : 'Initial snapshot';
    const textChanges = lastSnapshot ? computeTextChanges(lastSnapshot.state, currentState) : [];
    const propertyChanges = lastSnapshot ? computePropertyChanges(lastSnapshot.state, currentState) : [];

    const snapshot: FrameSnapshot = {
      timestamp: Date.now(),
      label: `Auto-save ${history.length + 1}`,
      state: currentState,
      diffSummary: summary,
      textChanges: textChanges.length > 0 ? textChanges : undefined,
      propertyChanges: propertyChanges.length > 0 ? propertyChanges : undefined,
      user: getCurrentUser(),
    };

    const updated = [...history, snapshot].slice(-MAX_SNAPSHOTS);
    setHistory(node, updated);

    // Notify UI about the new snapshot
    figma.ui.postMessage({
      type: 'snapshot-taken',
      frameId,
      snapshots: updated,
    });

    figma.notify(`Auto-saved snapshot for "${node.name}"`, { timeout: 1500 });
  }, AUTO_SNAPSHOT_DELAY_MS);

  pendingAutoSnapshots.set(frameId, timer);
}

// Find which tracked frame (if any) contains or is the changed node
async function findParentFrame(nodeId: string): Promise<string | null> {
  let node = await figma.getNodeByIdAsync(nodeId);
  while (node) {
    if (isTrackable(node as SceneNode)) {
      return node.id;
    }
    node = node.parent;
  }
  return null;
}

// Must load all pages before registering documentchange handler in dynamic-page mode
(async () => {
  await figma.loadAllPagesAsync();

  figma.on('documentchange', async (event) => {
    const affectedFrameIds = new Set<string>();

    for (const change of event.documentChanges) {
      if (change.type === 'PROPERTY_CHANGE' || change.type === 'CREATE' || change.type === 'DELETE') {
        const nodeId = 'id' in change ? change.id : null;
        if (nodeId) {
          const frameId = await findParentFrame(nodeId);
          if (frameId) {
            affectedFrameIds.add(frameId);
          }
        }
      }
    }

    for (const frameId of affectedFrameIds) {
      scheduleAutoSnapshot(frameId);
    }

    // Also update the UI to show "changed" indicators
    if (affectedFrameIds.size > 0) {
      const frames = getAllFrames();
      figma.ui.postMessage({
        type: 'frames-data',
        frames: frames.map((f) => ({
          id: f.id,
          name: f.name,
          snapshotCount: getHistory(f).length,
          hasChanges: hasChangedSinceLastSnapshot(f),
        })),
    });
    }
  });
})();

// ─── Message handler ──────────────────────────────────────────────────────────

figma.ui.onmessage = async (msg) => {
  try {
    switch (msg.type) {

      case 'get-frames': {
        const frames = getAllFrames();
        figma.ui.postMessage({
          type: 'frames-data',
          frames: frames.map((f) => ({
            id: f.id,
            name: f.name,
            snapshotCount: getHistory(f).length,
            hasChanges: hasChangedSinceLastSnapshot(f),
          })),
        });
        break;
      }

      case 'get-history': {
        const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
        if (!node || !isTrackable(node)) {
          figma.ui.postMessage({ type: 'error', message: 'Frame not found.' });
          break;
        }
        figma.ui.postMessage({
          type: 'history-data',
          frameId: msg.frameId,
          snapshots: getHistory(node),
        });
        break;
      }

      case 'take-snapshot': {
        console.log('[CopyHub] take-snapshot received:', msg);
        if (!msg.frameId) {
          figma.ui.postMessage({ type: 'error', message: 'No frame ID provided.' });
          break;
        }
        const node = await figma.getNodeByIdAsync(msg.frameId);
        console.log('[CopyHub] Node found:', node?.type, node?.name);
        if (!node) {
          figma.ui.postMessage({ type: 'error', message: `Frame not found: ${msg.frameId}` });
          break;
        }
        if (!isTrackable(node as SceneNode)) {
          figma.ui.postMessage({ type: 'error', message: `Node is not a trackable frame type: ${node.type}` });
          break;
        }
        const trackableNode = node as FrameNode | ComponentNode | SectionNode;
        const history = getHistory(trackableNode);
        const currentState = serializeNode(trackableNode);
        const lastSnapshot = history[history.length - 1];
        const summary = lastSnapshot ? diffSummary(lastSnapshot.state, currentState) : 'Initial snapshot';
        const textChanges = lastSnapshot ? computeTextChanges(lastSnapshot.state, currentState) : [];
        const propertyChanges = lastSnapshot ? computePropertyChanges(lastSnapshot.state, currentState) : [];

        const snapshot: FrameSnapshot = {
          timestamp: Date.now(),
          label: msg.label || `Snapshot ${history.length + 1}`,
          state: currentState,
          diffSummary: summary,
          textChanges: textChanges.length > 0 ? textChanges : undefined,
          propertyChanges: propertyChanges.length > 0 ? propertyChanges : undefined,
          user: getCurrentUser(),
        };

        const updated = [...history, snapshot].slice(-MAX_SNAPSHOTS);
        setHistory(trackableNode, updated);

        console.log('[CopyHub] Snapshot created, sending response');
        figma.ui.postMessage({
          type: 'snapshot-taken',
          frameId: msg.frameId,
          snapshots: updated,
        });
        figma.notify('Snapshot saved!', { timeout: 1500 });
        break;
      }

      case 'rollback': {
        const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
        if (!node || !isTrackable(node)) {
          figma.ui.postMessage({ type: 'error', message: 'Frame not found.' });
          break;
        }
        const history = getHistory(node);
        const snapshot = history[msg.snapshotIndex];
        if (!snapshot) {
          figma.ui.postMessage({ type: 'error', message: 'Snapshot not found.' });
          break;
        }

        // Disable auto-snapshots during rollback
        isRollingBack = true;
        
        // Cancel any active preview for this frame
        if (isPreviewing && previewStates.has(msg.frameId)) {
          previewStates.delete(msg.frameId);
          isPreviewing = false;
        }
        
        // Clear any pending auto-snapshot for this frame
        const pendingTimer = pendingAutoSnapshots.get(msg.frameId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingAutoSnapshots.delete(msg.frameId);
        }

        await applySnapshot(node, snapshot.state);

        // Remove all snapshots after the rolled-back-to snapshot
        // Keep only snapshots up to and including the selected one
        const trimmedHistory = history.slice(0, msg.snapshotIndex + 1);
        setHistory(node, trimmedHistory);

        figma.notify(`Rolled back "${node.name}" to: ${snapshot.label}`);
        figma.ui.postMessage({ 
          type: 'rollback-done', 
          frameId: msg.frameId,
          snapshots: trimmedHistory,
        });

        // Re-enable auto-snapshots after a short delay to let document changes settle
        setTimeout(() => {
          isRollingBack = false;
        }, 500);
        break;
      }

      case 'delete-snapshot': {
        const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
        if (!node || !isTrackable(node)) break;
        const history = getHistory(node);
        history.splice(msg.snapshotIndex, 1);
        setHistory(node, history);
        figma.ui.postMessage({
          type: 'history-data',
          frameId: msg.frameId,
          snapshots: history,
        });
        break;
      }

      case 'resize-ui': {
        figma.ui.resize(msg.width, msg.height);
        break;
      }

      case 'preview-snapshot': {
        const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
        if (!node || !isTrackable(node)) {
          figma.ui.postMessage({ type: 'error', message: 'Frame not found.' });
          break;
        }
        const history = getHistory(node);
        const snapshot = history[msg.snapshotIndex];
        if (!snapshot) {
          figma.ui.postMessage({ type: 'error', message: 'Snapshot not found.' });
          break;
        }

        // Store current state before applying preview
        isPreviewing = true;
        const currentState = serializeNode(node);
        previewStates.set(msg.frameId, currentState);

        // Clear any pending auto-snapshot for this frame
        const pendingTimer = pendingAutoSnapshots.get(msg.frameId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingAutoSnapshots.delete(msg.frameId);
        }

        // Apply the snapshot state temporarily
        await applySnapshot(node, snapshot.state);

        // Select and zoom to the frame so user can see the preview
        figma.currentPage.selection = [node];
        figma.viewport.scrollAndZoomIntoView([node]);

        figma.notify(`Preview: ${snapshot.label}`, { timeout: 2000 });
        figma.ui.postMessage({
          type: 'preview-started',
          frameId: msg.frameId,
          snapshotIndex: msg.snapshotIndex,
        });
        break;
      }

      case 'cancel-preview': {
        const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
        if (!node || !isTrackable(node)) {
          isPreviewing = false;
          previewStates.delete(msg.frameId);
          figma.ui.postMessage({ type: 'preview-cancelled', frameId: msg.frameId });
          break;
        }

        // Restore the original state from before preview
        const originalState = previewStates.get(msg.frameId);
        if (originalState) {
          await applySnapshot(node, originalState);
          previewStates.delete(msg.frameId);
        }

        isPreviewing = false;
        figma.notify('Preview cancelled', { timeout: 1500 });
        figma.ui.postMessage({ type: 'preview-cancelled', frameId: msg.frameId });
        break;
      }
    }
  } catch (err) {
    console.error('[CopyHub] Error in message handler:', err);
    figma.ui.postMessage({ type: 'error', message: `Error: ${String(err)}` });
  }
};

// ─── Rollback applier ────────────────────────────────────────────────────────

async function applySnapshot(node: FrameNode | ComponentNode | SectionNode, state: SerializedNode): Promise<void> {
  node.name = state.name;
  node.x = state.x;
  node.y = state.y;
  if ('resize' in node) {
    node.resize(state.width, state.height);
  }

  if ('fills' in node && state.fills.length > 0) {
    try {
      (node as GeometryMixin).fills = deepClone(state.fills) as Paint[];
    } catch (e) {
      console.warn('Could not restore fills on frame:', e);
    }
  }

  if ('strokes' in node && state.strokes.length > 0) {
    try {
      (node as GeometryMixin).strokes = deepClone(state.strokes) as Paint[];
    } catch (e) {
      console.warn('Could not restore strokes on frame:', e);
    }
  }

  if ('opacity' in node) {
    (node as BlendMixin).opacity = state.opacity;
  }

  await applyChildrenSnapshot(node, state.children ?? []);
}

async function applyChildrenSnapshot(
  parent: FrameNode | ComponentNode | SectionNode,
  childStates: SerializedNode[]
): Promise<void> {
  if (!('children' in parent)) return;

  const existingChildren = [...parent.children] as SceneNode[];

  for (const childState of childStates) {
    const existing = existingChildren.find((c) => c.id === childState.id);
    if (!existing) continue;

    if ('x' in existing) (existing as { x: number }).x = childState.x;
    if ('y' in existing) (existing as { y: number }).y = childState.y;
    if ('resize' in existing) (existing as FrameNode).resize(childState.width, childState.height);

    if ('opacity' in existing) {
      (existing as BlendMixin).opacity = childState.opacity;
    }

    if ('fills' in existing && childState.fills.length > 0) {
      try {
        (existing as GeometryMixin).fills = deepClone(childState.fills) as Paint[];
      } catch (e) {
        console.warn(`Could not restore fills on "${childState.name}":`, e);
      }
    }

    if ('strokes' in existing && childState.strokes.length > 0) {
      try {
        (existing as GeometryMixin).strokes = deepClone(childState.strokes) as Paint[];
      } catch (e) {
        console.warn(`Could not restore strokes on "${childState.name}":`, e);
      }
    }

    if (existing.type === 'TEXT' && childState.characters !== undefined) {
      const textNode = existing as TextNode;
      try {
        const fontToLoad: FontName = childState.fontName
          ? childState.fontName
          : (textNode.fontName !== figma.mixed ? textNode.fontName as FontName : { family: 'Inter', style: 'Regular' });
        await figma.loadFontAsync(fontToLoad);
        textNode.characters = childState.characters;
      } catch (e) {
        console.warn(`Could not restore text on "${childState.name}" (font unavailable):`, e);
      }
    }

    if ('children' in existing && childState.children) {
      await applyChildrenSnapshot(
        existing as FrameNode | ComponentNode | SectionNode,
        childState.children
      );
    }
  }
}

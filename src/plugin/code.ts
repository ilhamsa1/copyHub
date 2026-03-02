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

interface FrameSnapshot {
  timestamp: number;
  label: string;
  state: SerializedNode;
  diffSummary?: string;
  textChanges?: TextChange[];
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
      ? deepClone(node.fills as readonly Paint[])
      : [],
    strokes: 'strokes' in node && Array.isArray(node.strokes)
      ? deepClone(node.strokes as readonly Paint[])
      : [],
    effects: 'effects' in node && Array.isArray(node.effects)
      ? deepClone(node.effects as readonly Effect[])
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
  if (history.length === 0) return false;
  const lastState = history[history.length - 1].state;
  const current = serializeNode(node);
  return JSON.stringify(lastState) !== JSON.stringify(current);
}

// ─── Plugin init ─────────────────────────────────────────────────────────────

figma.showUI(__html__, { width: 460, height: 600, title: 'CopyHub' });

// ─── Auto-snapshot on document changes ───────────────────────────────────────

const AUTO_SNAPSHOT_DELAY_MS = 2000; // Wait 2 seconds after last change before auto-saving
const pendingAutoSnapshots = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleAutoSnapshot(frameId: string) {
  // Clear any existing timer for this frame
  const existing = pendingAutoSnapshots.get(frameId);
  if (existing) clearTimeout(existing);

  // Schedule a new snapshot after the debounce delay
  const timer = setTimeout(async () => {
    pendingAutoSnapshots.delete(frameId);

    const node = await figma.getNodeByIdAsync(frameId) as FrameNode | null;
    if (!node || !isTrackable(node)) return;
    if (!hasChangedSinceLastSnapshot(node)) return; // No actual changes

    const history = getHistory(node);
    const currentState = serializeNode(node);
    const lastSnapshot = history[history.length - 1];
    const summary = lastSnapshot ? diffSummary(lastSnapshot.state, currentState) : 'Initial snapshot';
    const textChanges = lastSnapshot ? computeTextChanges(lastSnapshot.state, currentState) : [];

    const snapshot: FrameSnapshot = {
      timestamp: Date.now(),
      label: `Auto-save ${history.length + 1}`,
      state: currentState,
      diffSummary: summary,
      textChanges: textChanges.length > 0 ? textChanges : undefined,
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
        return;
      }
      figma.ui.postMessage({
        type: 'history-data',
        frameId: msg.frameId,
        snapshots: getHistory(node),
      });
      break;
    }

    case 'take-snapshot': {
      const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
      if (!node || !isTrackable(node)) {
        figma.ui.postMessage({ type: 'error', message: 'Frame not found.' });
        return;
      }
      const history = getHistory(node);
      const currentState = serializeNode(node);
      const lastSnapshot = history[history.length - 1];
      const summary = lastSnapshot ? diffSummary(lastSnapshot.state, currentState) : 'Initial snapshot';
      const textChanges = lastSnapshot ? computeTextChanges(lastSnapshot.state, currentState) : [];

      const snapshot: FrameSnapshot = {
        timestamp: Date.now(),
        label: msg.label || `Snapshot ${history.length + 1}`,
        state: currentState,
        diffSummary: summary,
        textChanges: textChanges.length > 0 ? textChanges : undefined,
      };

      const updated = [...history, snapshot].slice(-MAX_SNAPSHOTS);
      setHistory(node, updated);

      figma.ui.postMessage({
        type: 'snapshot-taken',
        frameId: msg.frameId,
        snapshots: updated,
      });
      break;
    }

    case 'rollback': {
      const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
      if (!node || !isTrackable(node)) {
        figma.ui.postMessage({ type: 'error', message: 'Frame not found.' });
        return;
      }
      const history = getHistory(node);
      const snapshot = history[msg.snapshotIndex];
      if (!snapshot) {
        figma.ui.postMessage({ type: 'error', message: 'Snapshot not found.' });
        return;
      }

      applySnapshot(node, snapshot.state);

      figma.notify(`Rolled back "${node.name}" to: ${snapshot.label}`);
      figma.ui.postMessage({ type: 'rollback-done', frameId: msg.frameId });
      break;
    }

    case 'delete-snapshot': {
      const node = await figma.getNodeByIdAsync(msg.frameId) as FrameNode | null;
      if (!node || !isTrackable(node)) return;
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
  }
};

// ─── Rollback applier ────────────────────────────────────────────────────────

function applySnapshot(node: FrameNode | ComponentNode | SectionNode, state: SerializedNode): void {
  node.name = state.name;
  node.x = state.x;
  node.y = state.y;
  node.resize(state.width, state.height);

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

  applyChildrenSnapshot(node, state.children ?? []);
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

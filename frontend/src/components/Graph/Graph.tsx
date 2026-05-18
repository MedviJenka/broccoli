import {
  useRef,
  useState,
  useCallback,
  useEffect,
  useMemo,
  forwardRef,
  useImperativeHandle,
} from 'react';
import ForceGraph2D, {
  type ForceGraphMethods,
  type NodeObject,
  type LinkObject,
} from 'react-force-graph-2d';
import * as d3 from 'd3';
import styles from './Graph.module.css';
import { GraphControls } from './GraphControls';
import { COLOR, communityColor, projectColor, LINK_COLORS } from '@/styles/tokens';
import type { ColorMode, GraphNode, GraphLink } from '@/types/graph';

export interface GraphHandle {
  flyToNode: (nodeId: string) => void;
  fitView: () => void;
  resetZoom: () => void;
  centerSelection: () => void;
}

interface GraphProps {
  nodes: GraphNode[];
  links: GraphLink[];
  selectedNode: GraphNode | null;
  highlightedIds: Set<string>;
  hoveredNodeId: string | null;
  colorMode: ColorMode;
  godNodeIds: Set<string>;
  onNodeClick: (node: GraphNode | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onColorModeChange: (mode: ColorMode) => void;
}

// ─── Color helpers ────────────────────────────────────────────────────────────

function nodeFill(node: GraphNode, colorMode: ColorMode): string {
  if (colorMode === 'community' && node.communityId !== undefined && node.communityId !== null) {
    return communityColor(node.communityId);
  }
  if (colorMode === 'project' && node.projectId) {
    return projectColor(node.projectId);
  }
  return COLOR[node.group] ?? '#475569';
}

const rgbCache = new Map<string, { r: number; g: number; b: number }>();

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let cached = rgbCache.get(hex);
  if (cached) return cached;
  cached = {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
  rgbCache.set(hex, cached);
  return cached;
}

function colorWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ─── Canvas shape helpers ─────────────────────────────────────────────────────

function drawHexagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.75, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.75, cy);
  ctx.closePath();
}

function drawTriangle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.87, cy + r * 0.5);
  ctx.lineTo(cx - r * 0.87, cy + r * 0.5);
  ctx.closePath();
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, cornerRadius: number): void {
  const x = cx - size;
  const y = cy - size;
  const w = size * 2;
  const h = size * 2;
  const cr = Math.min(cornerRadius, size * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function drawNodeShape(ctx: CanvasRenderingContext2D, node: GraphNode, r: number): void {
  const cx = node.x ?? 0;
  const cy = node.y ?? 0;
  switch (node.kind) {
    case 'agent-def':
      drawHexagon(ctx, cx, cy, r);
      break;
    case 'command':
      drawDiamond(ctx, cx, cy, r);
      break;
    case 'skill':
      drawTriangle(ctx, cx, cy, r);
      break;
    case 'project-memory':
      drawRoundedRect(ctx, cx, cy, r * 0.85, r * 0.25);
      break;
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
  }
}

// ─── Graph component ──────────────────────────────────────────────────────────

type FGMethods = ForceGraphMethods<NodeObject<GraphNode>, LinkObject<GraphNode, GraphLink>>;

export const Graph = forwardRef<GraphHandle, GraphProps>(function Graph(
  {
    nodes,
    links,
    selectedNode,
    highlightedIds,
    hoveredNodeId,
    colorMode,
    godNodeIds,
    onNodeClick,
    onNodeHover,
    onColorModeChange,
  },
  ref,
) {
  const fgRef = useRef<FGMethods | undefined>(undefined);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    node: GraphNode;
  } | null>(null);

  // Pre-compute connected sets so we don't recalculate per-node per-frame
  const connectedMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const link of links) {
      const sourceId = typeof link.source === 'object' ? (link.source as GraphNode).id : link.source as string;
      const targetId = typeof link.target === 'object' ? (link.target as GraphNode).id : link.target as string;

      let sourceSet = map.get(sourceId);
      if (!sourceSet) { sourceSet = new Set([sourceId]); map.set(sourceId, sourceSet); }
      sourceSet.add(targetId);

      let targetSet = map.get(targetId);
      if (!targetSet) { targetSet = new Set([targetId]); map.set(targetId, targetSet); }
      targetSet.add(sourceId);
    }
    return map;
  }, [links]);

  // Nodes by ID for fast lookup
  const nodesById = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  // Stable refs for canvas callbacks
  const selectedNodeRef = useRef(selectedNode);
  const highlightedIdsRef = useRef(highlightedIds);
  const hoveredNodeIdRef = useRef(hoveredNodeId);
  const colorModeRef = useRef(colorMode);
  const godNodeIdsRef = useRef(godNodeIds);
  const connectedMapRef = useRef(connectedMap);

  useEffect(() => { selectedNodeRef.current = selectedNode; }, [selectedNode]);
  useEffect(() => { highlightedIdsRef.current = highlightedIds; }, [highlightedIds]);
  useEffect(() => { hoveredNodeIdRef.current = hoveredNodeId; }, [hoveredNodeId]);
  useEffect(() => { colorModeRef.current = colorMode; }, [colorMode]);
  useEffect(() => { godNodeIdsRef.current = godNodeIds; }, [godNodeIds]);
  useEffect(() => { connectedMapRef.current = connectedMap; }, [connectedMap]);

  // Resize observer
  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ w: rect.width, h: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Configure d3 forces after mount
  useEffect(() => {
    if (!fgRef.current) return;
    const linkForce = fgRef.current.d3Force('link');
    if (linkForce) {
      const lf = linkForce as d3.ForceLink<NodeObject<GraphNode>, LinkObject<GraphNode, GraphLink>>;
      lf.distance((link: LinkObject<GraphNode, GraphLink>) => {
        const l = link as unknown as GraphLink;
        if (l.type === 'main') return 165;
        if (l.type === 'cross') return 230;
        if (l.type === 'graphify') return 200;
        return 90;
      });
      lf.strength((link: LinkObject<GraphNode, GraphLink>) => {
        const l = link as unknown as GraphLink;
        if (l.type === 'cross') return 0.05;
        if (l.type === 'graphify') return 0.08;
        return 0.4;
      });
    }
    const chargeForce = fgRef.current.d3Force('charge');
    if (chargeForce) {
      (chargeForce as d3.ForceManyBody<NodeObject<GraphNode>>)
        .strength((node: NodeObject<GraphNode>) => -((node as unknown as GraphNode).size ?? 12) * 20);
    }
    fgRef.current.d3ReheatSimulation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, links]);

  // ─── GraphHandle imperative API ─────────────────────────────────────────────

  const flyToNode = useCallback((nodeId: string) => {
    const node = nodesById.get(nodeId);
    if (!node || node.x === undefined || node.y === undefined) return;
    fgRef.current?.centerAt(node.x, node.y, 600);
    fgRef.current?.zoom(1.8, 600);
  }, [nodesById]);

  const fitView = useCallback(() => {
    fgRef.current?.zoomToFit(400, 60);
  }, []);

  const resetZoom = useCallback(() => {
    fgRef.current?.zoom(1, 400);
    fgRef.current?.centerAt(0, 0, 400);
  }, []);

  const centerSelection = useCallback(() => {
    if (selectedNode) flyToNode(selectedNode.id);
  }, [selectedNode, flyToNode]);

  useImperativeHandle(ref, () => ({
    flyToNode, fitView, resetZoom, centerSelection,
  }), [flyToNode, fitView, resetZoom, centerSelection]);

  // ─── Custom node canvas renderer ────────────────────────────────────────────

  const nodeCanvasObject = useCallback((
    rawNode: NodeObject<GraphNode>,
    ctx: CanvasRenderingContext2D,
    globalScale: number,
  ) => {
    const node = rawNode as GraphNode;
    const selected = selectedNodeRef.current;
    const highlighted = highlightedIdsRef.current;
    const hovered = hoveredNodeIdRef.current;
    const mode = colorModeRef.current;
    const gods = godNodeIdsRef.current;
    const cMap = connectedMapRef.current;

    const cx = node.x ?? 0;
    const cy = node.y ?? 0;
    const r = node.size ?? 12;
    const baseColor = nodeFill(node, mode);

    const isSelected = selected?.id === node.id;
    const isHighlighted = highlighted.has(node.id);

    const focusId = selected?.id ?? hovered;
    let dimmed = false;
    let bright = false;

    if (focusId) {
      const connected = cMap.get(focusId);
      bright = connected ? connected.has(node.id) : node.id === focusId;
      dimmed = !bright;
    } else if (highlighted.size > 0) {
      bright = isHighlighted;
      dimmed = !isHighlighted;
    }

    // Outer glow halo
    const glowAlpha = dimmed ? 0.01 : (isSelected ? 0.45 : 0.18);
    ctx.fillStyle = colorWithAlpha(baseColor, glowAlpha);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.fill();

    // God node halo
    if (gods.has(node.id) && !dimmed) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 12, 0, Math.PI * 2);
      ctx.strokeStyle = colorWithAlpha('#fbbf24', 0.35);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Stale indicator
    if (node.stale) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = colorWithAlpha('#f97316', 0.7);
      ctx.lineWidth = 1.5;
      drawNodeShape(ctx, node, r + 3);
      ctx.stroke();
      ctx.restore();
    }

    // Glow for focused nodes
    if (isSelected || node.id === focusId) {
      ctx.shadowColor = baseColor;
      ctx.shadowBlur = 12;
    } else if (bright) {
      ctx.shadowColor = baseColor;
      ctx.shadowBlur = 5;
    }

    // Main shape
    ctx.fillStyle = colorWithAlpha(baseColor, dimmed ? 0.07 : 0.85);
    drawNodeShape(ctx, node, r);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Specular highlight
    if (!dimmed) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(cx - r * 0.2, cy - r * 0.2, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Label — skip when zoomed out and not relevant
    const showLabel =
      isSelected ||
      node.id === hovered ||
      isHighlighted ||
      node.isRoot ||
      gods.has(node.id) ||
      (globalScale >= 0.8 && !dimmed);

    if (showLabel) {
      const raw = node.label ?? '';
      const label = raw.length > 28 ? `${raw.slice(0, 26)}…` : raw;
      const fontSize = Math.min(Math.max(10 / globalScale, 10), 14);
      ctx.font = `${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.strokeStyle = '#060a14';
      ctx.lineWidth = 3 / globalScale;
      ctx.lineJoin = 'round';
      ctx.strokeText(label, cx, cy + r + 3);
      ctx.fillStyle = dimmed ? 'rgba(201,209,217,0.3)' : '#c9d1d9';
      ctx.fillText(label, cx, cy + r + 3);
    }
  }, []);

  // ─── Custom link canvas renderer ────────────────────────────────────────────

  const linkCanvasObject = useCallback((
    rawLink: LinkObject<GraphNode, GraphLink>,
    ctx: CanvasRenderingContext2D,
  ) => {
    const link = rawLink as unknown as GraphLink;
    const selected = selectedNodeRef.current;
    const hovered = hoveredNodeIdRef.current;

    const sourceNode = typeof link.source === 'object' ? link.source as GraphNode : null;
    const targetNode = typeof link.target === 'object' ? link.target as GraphNode : null;
    if (!sourceNode || !targetNode) return;

    const sourceId = sourceNode.id;
    const targetId = targetNode.id;
    const focusId = selected?.id ?? hovered;

    const isFocused = focusId ? (sourceId === focusId || targetId === focusId) : false;
    const hasAnyFocus = Boolean(focusId) || highlightedIdsRef.current.size > 0;

    let opacity: number;
    if (hasAnyFocus) {
      opacity = isFocused ? 0.9 : 0.04;
    } else {
      if (link.type === 'graphify') opacity = 0.35;
      else if (link.type === 'cross') opacity = 0.12;
      else if (link.type === 'main') opacity = 0.5;
      else opacity = 0.22;
    }

    const strokeWidth = isFocused && hasAnyFocus ? 2 : (link.type === 'main' ? 1.5 : 1);

    let color: string;
    if (link.type === 'graphify') color = LINK_COLORS.graphify ?? '#f59e0b';
    else if (link.type === 'main') color = LINK_COLORS.main ?? '#fbbf24';
    else color = LINK_COLORS.tree ?? '#334155';

    const sx = sourceNode.x ?? 0;
    const sy = sourceNode.y ?? 0;
    const tx = targetNode.x ?? 0;
    const ty = targetNode.y ?? 0;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = opacity;
    ctx.lineWidth = strokeWidth;

    if (link.type === 'cross' || link.type === 'graphify') {
      const curvature = link.type === 'cross' ? 0.25 : 0.15;
      ctx.setLineDash([4, 4]);
      const mx = (sx + tx) / 2;
      const my = (sy + ty) / 2;
      const dx = tx - sx;
      const dy = ty - sy;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const cpx = mx - (dy / len) * len * curvature;
      const cpy = my + (dx / len) * len * curvature;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(cpx, cpy, tx, ty);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    ctx.restore();
  }, []);

  // ─── Pointer area paint (stable reference) ──────────────────────────────────

  const nodePointerAreaPaint = useCallback((
    rawNode: NodeObject<GraphNode>,
    color: string,
    ctx: CanvasRenderingContext2D,
  ) => {
    const node = rawNode as unknown as GraphNode;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(node.x ?? 0, node.y ?? 0, (node.size ?? 12) + 10, 0, Math.PI * 2);
    ctx.fill();
  }, []);

  // ─── Interaction handlers ────────────────────────────────────────────────────

  const handleNodeClick = useCallback((rawNode: NodeObject<GraphNode>) => {
    onNodeClick(rawNode as GraphNode);
  }, [onNodeClick]);

  const handleBackgroundClick = useCallback(() => {
    onNodeClick(null);
  }, [onNodeClick]);

  const handleNodeHover = useCallback((rawNode: NodeObject<GraphNode> | null) => {
    const nodeId = rawNode ? (rawNode as GraphNode).id : null;
    onNodeHover(nodeId);
    if (!rawNode) {
      setTooltip(null);
    }
  }, [onNodeHover]);

  const handleMouseMove = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const hid = hoveredNodeIdRef.current;
    if (!hid) { setTooltip(null); return; }
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const hNode = nodesById.get(hid);
    if (!hNode) return;
    setTooltip({
      x: event.clientX - rect.left + 14,
      y: event.clientY - rect.top - 8,
      node: hNode,
    });
  }, [nodesById]);

  // ─── Render ──────────────────────────────────────────────────────────────────

  const graphData = useMemo(
    () => ({ nodes: nodes as NodeObject<GraphNode>[], links: links as LinkObject<GraphNode, GraphLink>[] }),
    [nodes, links],
  );

  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTooltip(null)}
    >
      <ForceGraph2D
        ref={fgRef as React.MutableRefObject<FGMethods>}
        width={size.w}
        height={size.h}
        graphData={graphData}
        backgroundColor="#060a14"
        nodeId="id"
        nodeVal={rawNode => (rawNode as unknown as GraphNode).size ?? 12}
        nodeCanvasObject={nodeCanvasObject}
        nodeCanvasObjectMode={() => 'replace'}
        linkCanvasObject={linkCanvasObject}
        linkCanvasObjectMode={() => 'replace'}
        linkDirectionalArrowLength={0}
        onNodeClick={handleNodeClick}
        onNodeHover={handleNodeHover}
        onBackgroundClick={handleBackgroundClick}
        d3AlphaDecay={0.03}
        d3VelocityDecay={0.4}
        cooldownTicks={150}
        warmupTicks={50}
        nodePointerAreaPaint={nodePointerAreaPaint}
      />
      {tooltip && (
        <div
          className={styles.tooltip}
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <div className={styles.tooltipTitle}>{tooltip.node.label}</div>
          <div className={styles.tooltipMeta}>
            {tooltip.node.kind.replace(/-/g, ' ')}
            {tooltip.node.communityLabel ? ` · ${tooltip.node.communityLabel}` : ''}
            {tooltip.node.neighborCount !== undefined ? ` · ${tooltip.node.neighborCount} links` : ''}
            {tooltip.node.stale ? ' · ⚠ stale' : ''}
          </div>
        </div>
      )}
      <div className={styles.badge}>
        {nodes.length} nodes · {links.length} links
      </div>
      <GraphControls
        colorMode={colorMode}
        hasSelection={selectedNode !== null}
        onFitView={fitView}
        onResetZoom={resetZoom}
        onCenterSelection={centerSelection}
        onColorModeChange={onColorModeChange}
      />
    </div>
  );
});

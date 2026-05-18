#!/usr/bin/env tsx
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const SCRIPTS_DIR = resolve(__filename, '..');
const MEMORY_DIR  = resolve(SCRIPTS_DIR, '..');
const REPO_ROOT   = resolve(MEMORY_DIR, '../../..');
const GRAPHIFY_OUT_DIR = process.env['GRAPHIFY_OUT_DIR']
  ? resolve(process.env['GRAPHIFY_OUT_DIR'])
  : resolve(REPO_ROOT, 'graphify-out');
const GRAPHIFY_JSON   = resolve(GRAPHIFY_OUT_DIR, 'graph.json');
const GRAPHIFY_REPORT = resolve(GRAPHIFY_OUT_DIR, 'GRAPH_REPORT.md');

type SourceKind = 'agent-memory' | 'project-memory' | 'agent-def' | 'command' | 'skill';
type NodeGroup  = 'root' | 'memory' | 'agent' | 'warning' | 'ok' | 'cyan' | 'dim';
type LinkType   = 'tree' | 'main' | 'cross' | 'graphify';

interface GNode {
  id: string;
  label: string;
  group: NodeGroup;
  size: number;
  kind: SourceKind;
  bodyMarkdown: string;
  filePath: string;
  frontmatter: Record<string, string>;
  parentId?: string;
  isRoot?: boolean;
  neighborCount?: number;
  graphifyId?: string;
  communityId?: number | null;
  communityLabel?: string;
  hyperedgeIds?: string[];
}

interface GLink {
  source: string;
  target: string;
  type: LinkType;
}

interface GraphifyNode {
  id: string;
  label: string;
  source_file?: string;
  community?: number;
}

interface GraphifyEdge {
  source: string;
  target: string;
  source_file?: string;
}

interface GraphifyHyperedge {
  id: string;
  label: string;
  nodes: string[];
}

interface GraphifyGraph {
  nodes: GraphifyNode[];
  links: GraphifyEdge[];
  graph?: { hyperedges?: GraphifyHyperedge[] };
}

interface CommunityMeta {
  id: number;
  label: string;
  color: string;
}

interface HyperedgeMeta {
  id: string;
  label: string;
  memberFilePaths: string[];
  memberNodeIds: string[];
}

interface ScanOutput {
  nodes: GNode[];
  links: GLink[];
  generated: string;
  counts: {
    nodes: number;
    links: number;
    treeLinks: number;
    crossLinks: number;
    graphifyLinks?: number;
  };
}

interface MergeResult {
  nodes: GNode[];
  links: GLink[];
  communities: CommunityMeta[];
  hyperedges: HyperedgeMeta[];
  godNodeIds: string[];
}

const COMMUNITY_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316',
  '#eab308', '#22c55e', '#14b8a6', '#0ea5e9',
];

const MAX_GRAPHIFY_LINKS = 40;
const MAX_GOD_NODES = 10;

function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, '/').toLowerCase();
}

function pathSuffix(filePath: string): string {
  const norm = normalizePath(filePath);
  const claudeIdx = norm.indexOf('.claude/');
  if (claudeIdx >= 0) return norm.slice(claudeIdx);
  const memoryIdx = norm.indexOf('/memory/');
  if (memoryIdx >= 0) return norm.slice(memoryIdx);
  return norm;
}

function pathsMatch(memoryPath: string, graphifyPath: string): boolean {
  if (!memoryPath || !graphifyPath) return false;
  const memorySuffix = pathSuffix(memoryPath);
  const graphifySuffix = pathSuffix(graphifyPath);
  if (memorySuffix === graphifySuffix) return true;
  return memorySuffix.endsWith(graphifySuffix) || graphifySuffix.endsWith(memorySuffix);
}

function parseCommunityLabels(reportRaw: string): Map<number, string> {
  const labels = new Map<number, string>();
  const pattern = /### Community (\d+) - "([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(reportRaw)) !== null) {
    const id = parseInt(match[1] ?? '0', 10);
    const label = match[2] ?? `Community ${id}`;
    labels.set(id, label);
  }
  return labels;
}

function computeNeighborCounts(nodes: GNode[], links: GLink[]): void {
  const counts = new Map<string, number>();
  for (const node of nodes) counts.set(node.id, 0);
  for (const link of links) {
    counts.set(link.source, (counts.get(link.source) ?? 0) + 1);
    counts.set(link.target, (counts.get(link.target) ?? 0) + 1);
  }
  for (const node of nodes) {
    node.neighborCount = counts.get(node.id) ?? 0;
  }
}

export function mergeGraphify(scanOutput: ScanOutput): MergeResult {
  const { nodes, links } = scanOutput;
  const communities: CommunityMeta[] = [];
  const hyperedges: HyperedgeMeta[] = [];
  const godNodeIds: string[] = [];

  computeNeighborCounts(nodes, links);

  if (!existsSync(GRAPHIFY_JSON)) {
    console.warn('⚠ graphify-out/graph.json not found — skipping community merge');
    return { nodes, links, communities, hyperedges, godNodeIds };
  }

  let graphifyData: GraphifyGraph;
  try {
    graphifyData = JSON.parse(readFileSync(GRAPHIFY_JSON, 'utf8')) as GraphifyGraph;
  } catch {
    console.warn('⚠ Failed to parse graphify-out/graph.json — skipping merge');
    return { nodes, links, communities, hyperedges, godNodeIds };
  }

  const communityLabels = existsSync(GRAPHIFY_REPORT)
    ? parseCommunityLabels(readFileSync(GRAPHIFY_REPORT, 'utf8'))
    : new Map<number, string>();

  const graphifyByPath = new Map<string, GraphifyNode>();
  for (const graphifyNode of graphifyData.nodes) {
    if (graphifyNode.source_file) {
      graphifyByPath.set(pathSuffix(graphifyNode.source_file), graphifyNode);
    }
  }

  const memoryRootByPath = new Map<string, GNode>();
  for (const node of nodes) {
    if (node.isRoot && node.filePath) {
      memoryRootByPath.set(pathSuffix(node.filePath), node);
    }
  }

  const graphifyIdToMemoryId = new Map<string, string>();

  for (const node of nodes) {
    if (!node.filePath) continue;
    const suffix = pathSuffix(node.filePath);
    let graphifyNode: GraphifyNode | undefined = graphifyByPath.get(suffix);
    if (!graphifyNode) {
      for (const [graphifySuffix, candidate] of graphifyByPath) {
        if (suffix.endsWith(graphifySuffix) || graphifySuffix.endsWith(suffix)) {
          graphifyNode = candidate;
          break;
        }
      }
    }
    if (!graphifyNode) continue;

    node.graphifyId = graphifyNode.id;
    if (graphifyNode.community !== undefined) {
      node.communityId = graphifyNode.community;
      node.communityLabel = communityLabels.get(graphifyNode.community) ?? `Community ${graphifyNode.community}`;
    }
    if (node.isRoot) {
      graphifyIdToMemoryId.set(graphifyNode.id, node.id);
    }
  }

  for (const node of nodes) {
    if (node.communityId !== undefined && node.communityId !== null) continue;
    if (!node.parentId) continue;
    const parent = nodes.find(n => n.id === node.parentId);
    if (parent?.communityId !== undefined && parent.communityId !== null) {
      node.communityId = parent.communityId;
      node.communityLabel = parent.communityLabel;
      if (parent.graphifyId) node.graphifyId = parent.graphifyId;
    }
  }

  const communityIds = new Set<number>();
  for (const node of nodes) {
    if (node.communityId !== undefined && node.communityId !== null) {
      communityIds.add(node.communityId);
    }
  }
  for (const communityId of [...communityIds].sort((a, b) => a - b)) {
    communities.push({
      id: communityId,
      label: communityLabels.get(communityId) ?? `Community ${communityId}`,
      color: COMMUNITY_COLORS[communityId % COMMUNITY_COLORS.length] ?? '#6366f1',
    });
  }

  const rawHyperedges = graphifyData.graph?.hyperedges ?? [];
  for (const hyperedge of rawHyperedges) {
    const memberNodeIds: string[] = [];
    const memberFilePaths: string[] = [];
    for (const graphifyNodeId of hyperedge.nodes) {
      const memoryId = graphifyIdToMemoryId.get(graphifyNodeId);
      if (memoryId) memberNodeIds.push(memoryId);
      const graphifyNode = graphifyData.nodes.find(n => n.id === graphifyNodeId);
      if (graphifyNode?.source_file) memberFilePaths.push(graphifyNode.source_file);
    }
    hyperedges.push({
      id: hyperedge.id,
      label: hyperedge.label,
      memberFilePaths,
      memberNodeIds,
    });
    for (const memoryId of memberNodeIds) {
      const node = nodes.find(n => n.id === memoryId);
      if (!node) continue;
      if (!node.hyperedgeIds) node.hyperedgeIds = [];
      if (!node.hyperedgeIds.includes(hyperedge.id)) node.hyperedgeIds.push(hyperedge.id);
    }
  }

  const degreeMap = new Map<string, number>();
  for (const edge of graphifyData.links) {
    degreeMap.set(edge.source, (degreeMap.get(edge.source) ?? 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) ?? 0) + 1);
  }
  const rankedGraphifyIds = [...degreeMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  for (const graphifyId of rankedGraphifyIds) {
    if (godNodeIds.length >= MAX_GOD_NODES) break;
    const memoryId = graphifyIdToMemoryId.get(graphifyId);
    if (memoryId && !godNodeIds.includes(memoryId)) godNodeIds.push(memoryId);
  }

  const seenPairs = new Set(links.map(l => {
    const s = l.source < l.target ? l.source : l.target;
    const t = l.source < l.target ? l.target : l.source;
    return `${s}|${t}`;
  }));

  const graphifyLinks: GLink[] = [];
  for (const edge of graphifyData.links) {
    if (graphifyLinks.length >= MAX_GRAPHIFY_LINKS) break;
    const sourceMemoryId = graphifyIdToMemoryId.get(edge.source);
    const targetMemoryId = graphifyIdToMemoryId.get(edge.target);
    if (!sourceMemoryId || !targetMemoryId) continue;
    if (sourceMemoryId === targetMemoryId) continue;
    const pairKey = sourceMemoryId < targetMemoryId
      ? `${sourceMemoryId}|${targetMemoryId}`
      : `${targetMemoryId}|${sourceMemoryId}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    graphifyLinks.push({ source: sourceMemoryId, target: targetMemoryId, type: 'graphify' });
  }

  const allLinks = [...links, ...graphifyLinks];
  computeNeighborCounts(nodes, allLinks);

  console.log(`✓ graphify merge: ${communities.length} communities, ${hyperedges.length} hyperedges, ${godNodeIds.length} god nodes, ${graphifyLinks.length} graphify links`);

  return {
    nodes,
    links: allLinks,
    communities,
    hyperedges,
    godNodeIds,
  };
}

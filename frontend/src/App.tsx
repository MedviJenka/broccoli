import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import fallbackData from '@/data/graph.generated.json';
import { Graph, type GraphHandle } from '@/components/Graph/Graph';
import { Panel } from '@/components/Panel/Panel';
import { Header } from '@/components/Header/Header';
import { Legend } from '@/components/Legend/Legend';
import { ActivityFeed } from '@/components/Activity/ActivityFeed';
import { useSearch } from '@/hooks/useSearch';
import {
  buildNodesById,
  getNeighbors,
  getNodesByFilePath,
} from '@/utils/graphHelpers';
import type {
  ColorMode,
  GraphData,
  GraphLink,
  GraphNode,
  NodeGroup,
  SourceKind,
} from '@/types/graph';
import styles from './App.module.css';

const EMPTY_GRAPH: GraphData = {
  nodes: [], links: [], generated: '',
  communities: [], hyperedges: [], godNodeIds: [],
  counts: { nodes: 0, links: 0, treeLinks: 0, crossLinks: 0, graphifyLinks: 0 },
};
export default function App() {
  const graphRef = useRef<GraphHandle>(null);
  const [graphData, setGraphData]               = useState<GraphData>(EMPTY_GRAPH);
  const [loading, setLoading]                   = useState(true);
  const [selectedNode, setSelectedNode]         = useState<GraphNode | null>(null);
  const [hiddenGroups, setHiddenGroups]         = useState<Set<NodeGroup>>(new Set());
  const [hiddenKinds, setHiddenKinds]           = useState<Set<SourceKind>>(new Set());
  const [activeCommunity, setActiveCommunity]   = useState<number | null>(null);
  const [godNodesOnly, setGodNodesOnly]         = useState(false);
  const [colorMode, setColorMode]               = useState<ColorMode>('group');
  const [hoveredNodeId, setHoveredNodeId]       = useState<string | null>(null);
  const [searchQuery, setSearchQuery]           = useState('');
  const [searchFocusIndex, setSearchFocusIndex] = useState(0);
  const [searchOpen, setSearchOpen]             = useState(false);
  const [activeProject, setActiveProject]       = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadGraph() {
      try {
        const res = await fetch('/api/v1/memory/graph');
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setGraphData(data as GraphData);
        } else {
          if (!cancelled) setGraphData(fallbackData as unknown as GraphData);
        }
      } catch {
        if (!cancelled) setGraphData(fallbackData as unknown as GraphData);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadGraph();
    return () => { cancelled = true; };
  }, []);

  const godNodeIds = useMemo(
    () => new Set(graphData.godNodeIds ?? []),
    [graphData],
  );

  const allNodesById = useMemo(
    () => buildNodesById(graphData.nodes),
    [graphData],
  );

  const hubNode = useMemo(
    () => graphData.nodes.find(node => node.isRoot && node.group === 'root') ?? null,
    [graphData],
  );

  const allProjects = useMemo(() => {
    const seen = new Set<string>();
    for (const node of graphData.nodes) {
      if (node.projectId) seen.add(node.projectId);
    }
    return [...seen].sort();
  }, [graphData]);

  const visibleNodes = useMemo(() => {
    return graphData.nodes.filter(node => {
      if (hiddenGroups.has(node.group)) return false;
      if (hiddenKinds.has(node.kind)) return false;
      if (activeCommunity !== null && node.communityId !== activeCommunity) return false;
      if (godNodesOnly && !godNodeIds.has(node.id)) return false;
      if (activeProject !== null && node.projectId !== activeProject) return false;
      return true;
    });
  }, [graphData, hiddenGroups, hiddenKinds, activeCommunity, godNodesOnly, godNodeIds, activeProject]);

  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map(node => node.id)),
    [visibleNodes],
  );

  const visibleLinks = useMemo(
    () => graphData.links.filter(link => {
      const sourceId = typeof link.source === 'object'
        ? (link.source as GraphNode).id
        : link.source as string;
      const targetId = typeof link.target === 'object'
        ? (link.target as GraphNode).id
        : link.target as string;
      return visibleNodeIds.has(sourceId) && visibleNodeIds.has(targetId);
    }) as GraphLink[],
    [graphData, visibleNodeIds],
  );

  const { highlightedIds, results: searchResults, totalMatchCount: searchTotalCount } = useSearch(
    graphData.nodes,
    searchQuery,
    visibleNodeIds,
    godNodeIds,
  );

  useEffect(() => {
    setSearchFocusIndex(0);
  }, [searchQuery]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const searchInput = document.querySelector<HTMLInputElement>('[aria-label="Search nodes"]');
      const searchFocused = document.activeElement === searchInput;

      if (event.key === 'Escape') {
        if (searchFocused && searchQuery.trim()) {
          setSearchQuery('');
          setSearchOpen(false);
          return;
        }
        setSelectedNode(null);
        setSearchOpen(false);
        return;
      }
      if (event.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        event.preventDefault();
        searchInput?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [searchQuery]);

  useEffect(() => {
    if (selectedNode && !visibleNodeIds.has(selectedNode.id)) {
      setSelectedNode(null);
    }
  }, [selectedNode, visibleNodeIds]);

  const navigateToNode = useCallback((nodeId: string) => {
    const node = allNodesById.get(nodeId);
    if (!node) return;
    setSelectedNode(node);
    graphRef.current?.flyToNode(nodeId);
  }, [allNodesById]);

  const handleNodeClick = useCallback((node: GraphNode | null) => {
    setSelectedNode(previous => (previous?.id === node?.id ? null : node));
  }, []);

  const handleGroupToggle = useCallback((group: NodeGroup) => {
    setHiddenGroups(previous => {
      const next = new Set(previous);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }, []);

  const handleKindToggle = useCallback((kind: SourceKind) => {
    setHiddenKinds(previous => {
      const next = new Set(previous);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }, []);

  const revealNodeInFilters = useCallback((node: GraphNode) => {
    setHiddenGroups(previous => {
      if (!previous.has(node.group)) return previous;
      const next = new Set(previous);
      next.delete(node.group);
      return next;
    });
    setHiddenKinds(previous => {
      if (!previous.has(node.kind)) return previous;
      const next = new Set(previous);
      next.delete(node.kind);
      return next;
    });
    if (activeCommunity !== null && node.communityId !== activeCommunity) {
      setActiveCommunity(null);
    }
    if (godNodesOnly && !godNodeIds.has(node.id)) {
      setGodNodesOnly(false);
    }
  }, [activeCommunity, godNodesOnly, godNodeIds]);

  const handleSearchSelect = useCallback((nodeId: string) => {
    const node = allNodesById.get(nodeId);
    if (node) revealNodeInFilters(node);
    navigateToNode(nodeId);
    setSearchOpen(false);
  }, [allNodesById, revealNodeInFilters, navigateToNode]);

  const handleSearchClear = useCallback(() => {
    setSearchQuery('');
    setSearchFocusIndex(0);
    setSearchOpen(false);
  }, []);

  const handleRescan = useCallback(async () => {
    await fetch('/api/v1/memory/scan', { method: 'POST' });
    const res = await fetch('/api/v1/memory/graph');
    if (res.ok) {
      const data = await res.json();
      setGraphData(data as GraphData);
    }
  }, []);

  const handleSearchKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      handleSearchClear();
      return;
    }
    if (searchResults.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSearchFocusIndex(index => Math.min(index + 1, searchResults.length - 1));
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSearchFocusIndex(index => Math.max(index - 1, 0));
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const result = searchResults[searchFocusIndex];
      if (result) handleSearchSelect(result.id);
    }
  }, [searchResults, searchFocusIndex, handleSearchSelect, handleSearchClear]);

  const panelNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    return getNeighbors(selectedNode.id, graphData.nodes, graphData.links);
  }, [selectedNode, graphData]);

  const panelSameFile = useMemo(() => {
    if (!selectedNode?.filePath) return [];
    return getNodesByFilePath(selectedNode.filePath, graphData.nodes);
  }, [selectedNode, graphData]);

  const panelParentNode = useMemo(() => {
    if (!selectedNode?.parentId) return null;
    return allNodesById.get(selectedNode.parentId) ?? null;
  }, [selectedNode, allNodesById]);

  const communities = graphData.communities ?? [];
  const hyperedges = graphData.hyperedges ?? [];

  if (loading) {
    return <div className={styles.root} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>Loading graph…</div>;
  }

  return (
    <div className={styles.root}>
      <Header
        nodeCount={visibleNodes.length}
        linkCount={visibleLinks.length}
        communityCount={communities.length}
        generated={graphData.generated}
        query={searchQuery}
        searchResults={searchResults}
        searchTotalCount={searchTotalCount}
        searchFocusIndex={searchFocusIndex}
        searchOpen={searchOpen}
        onQuery={setSearchQuery}
        onSearchFocusIndexChange={setSearchFocusIndex}
        onSearchSelect={handleSearchSelect}
        onSearchOpenChange={setSearchOpen}
        onSearchKeyDown={handleSearchKeyDown}
        onSearchClear={handleSearchClear}
        onRescan={handleRescan}
      />
      <div className={styles.main}>
        <Graph
          ref={graphRef}
          nodes={visibleNodes}
          links={visibleLinks}
          selectedNode={selectedNode}
          highlightedIds={highlightedIds}
          hoveredNodeId={hoveredNodeId}
          colorMode={colorMode}
          godNodeIds={godNodeIds}
          onNodeClick={handleNodeClick}
          onNodeHover={setHoveredNodeId}
          onColorModeChange={setColorMode}
        />
        <Legend
          hiddenGroups={hiddenGroups}
          hiddenKinds={hiddenKinds}
          activeCommunity={activeCommunity}
          godNodesOnly={godNodesOnly}
          communities={communities}
          projects={allProjects}
          activeProject={activeProject}
          onGroupToggle={handleGroupToggle}
          onKindToggle={handleKindToggle}
          onCommunitySelect={communityId => {
            setActiveCommunity(communityId);
            if (communityId !== null) setGodNodesOnly(false);
          }}
          onGodNodesOnlyToggle={() => {
            setGodNodesOnly(previous => !previous);
            if (!godNodesOnly) setActiveCommunity(null);
          }}
          onProjectSelect={setActiveProject}
        />
        {selectedNode && (
          <Panel
            node={selectedNode}
            hubNode={hubNode}
            parentNode={panelParentNode}
            neighbors={panelNeighbors}
            sameFileNodes={panelSameFile}
            hyperedges={hyperedges}
            isGodNode={godNodeIds.has(selectedNode.id)}
            onClose={() => setSelectedNode(null)}
            onNavigate={navigateToNode}
          />
        )}
        <ActivityFeed
          onFileClick={filePath => {
            // Find the root node for this file and navigate to it
            const node = graphData.nodes.find(n => n.filePath.endsWith(filePath));
            if (node) navigateToNode(node.id);
          }}
        />
      </div>
      {communities.length === 0 && (
        <div className={styles.hint}>
          Run graphify on the repo, then npm run scan for community overlays
        </div>
      )}
    </div>
  );
}

import { useRef, useEffect, useMemo } from 'react';
import Fuse, { type FuseResultMatch } from 'fuse.js';
import type { GraphNode, SearchResult } from '@/types/graph';
import { basenameFromPath, snippetAroundMatch } from '@/utils/searchHighlight';

const MAX_RESULTS = 12;

function matchIndices(
  matches: readonly FuseResultMatch[] | undefined,
  key: string,
): ReadonlyArray<readonly [number, number]> {
  if (!matches) return [];
  const found = matches.find(match => match.key === key);
  return found?.indices ?? [];
}

/** Parse `project:foo bar baz` prefix syntax.
 *  Returns { projectFilter, textQuery } where projectFilter may be null. */
function parseQuery(raw: string): { projectFilter: string | null; textQuery: string } {
  const match = raw.match(/^project:(\S+)\s*(.*)/i);
  if (match) {
    return { projectFilter: match[1] ?? null, textQuery: match[2]?.trim() ?? '' };
  }
  return { projectFilter: null, textQuery: raw };
}

export function useSearch(
  nodes: GraphNode[],
  query: string,
  visibleNodeIds: Set<string>,
  godNodeIds: Set<string>,
): {
  highlightedIds: Set<string>;
  results: SearchResult[];
  totalMatchCount: number;
} {
  const fuseRef = useRef(
    new Fuse<GraphNode>(nodes, {
      keys: [
        { name: 'label',            weight: 0.45 },
        { name: 'bodyMarkdown',     weight: 0.25 },
        { name: 'filePath',         weight: 0.15 },
        { name: 'communityLabel',   weight: 0.1 },
        { name: 'kind',             weight: 0.05 },
        { name: 'projectId',        weight: 0.05 },
      ],
      threshold: 0.38,
      ignoreLocation: true,
      minMatchCharLength: 1,
      includeMatches: true,
    }),
  );

  useEffect(() => {
    fuseRef.current.setCollection(nodes);
  }, [nodes]);

  return useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return { highlightedIds: new Set<string>(), results: [], totalMatchCount: 0 };
    }

    const { projectFilter, textQuery } = parseQuery(trimmed);

    // Pre-filter nodes by project when project: prefix is used
    let searchPool: GraphNode[] = nodes;
    if (projectFilter) {
      const lower = projectFilter.toLowerCase();
      searchPool = nodes.filter(n => n.projectId?.toLowerCase().includes(lower));
      fuseRef.current.setCollection(searchPool);
    }

    let fuseResults;
    if (textQuery) {
      fuseResults = fuseRef.current.search(textQuery);
    } else if (projectFilter) {
      // project filter only — return all filtered nodes
      fuseResults = searchPool.map(n => ({ item: n, score: 0, matches: [] }));
    } else {
      fuseResults = fuseRef.current.search(trimmed);
    }

    // Restore full collection if we changed it
    if (projectFilter) {
      fuseRef.current.setCollection(nodes);
    }

    const totalMatchCount = fuseResults.length;
    const topResults = fuseResults.slice(0, MAX_RESULTS);

    const results: SearchResult[] = topResults.map(fuseResult => {
      const node = fuseResult.item;
      const labelMatches = matchIndices(fuseResult.matches as FuseResultMatch[], 'label');
      const bodyMatches = matchIndices(fuseResult.matches as FuseResultMatch[], 'bodyMarkdown');

      return {
        id:              node.id,
        label:           node.label,
        kind:            node.kind,
        group:           node.group,
        score:           fuseResult.score ?? 0,
        fileName:        basenameFromPath(node.filePath),
        communityLabel:  node.communityLabel,
        projectId:       node.projectId,
        snippet:         snippetAroundMatch(node.bodyMarkdown, bodyMatches),
        labelMatches,
        snippetMatches:  bodyMatches,
        hiddenByFilter:  !visibleNodeIds.has(node.id),
        isGodNode:       godNodeIds.has(node.id),
      };
    });

    return {
      highlightedIds: new Set(results.map(result => result.id)),
      results,
      totalMatchCount,
    };
  }, [nodes, query, visibleNodeIds, godNodeIds]);
}

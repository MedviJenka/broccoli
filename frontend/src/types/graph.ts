export type SourceKind = 'agent-memory' | 'project-memory' | 'agent-def' | 'command' | 'skill';
export type NodeGroup  = 'root' | 'memory' | 'agent' | 'warning' | 'ok' | 'cyan' | 'dim';
export type LinkType   = 'tree' | 'main' | 'cross' | 'graphify';
export type ColorMode  = 'group' | 'community' | 'project';

export interface GraphNode {
  id:               string;
  label:            string;
  group:            NodeGroup;
  size:             number;
  kind:             SourceKind;
  bodyMarkdown:     string;
  filePath:         string;
  frontmatter:      Record<string, string>;
  parentId?:        string;
  isRoot?:          boolean;
  neighborCount?:   number;
  graphifyId?:      string;
  communityId?:     number | null;
  communityLabel?: string;
  hyperedgeIds?:    string[];
  stale?:           boolean;
  projectId?:       string;
  // Force simulation sets these at runtime:
  x?:  number;
  y?:  number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
  index?: number;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  type:   LinkType;
  index?: number;
}

export interface CommunityMeta {
  id:    number;
  label: string;
  color: string;
}

export interface HyperedgeMeta {
  id:               string;
  label:            string;
  memberFilePaths:  string[];
  memberNodeIds?:   string[];
}

export interface GraphData {
  nodes:       GraphNode[];
  links:       GraphLink[];
  generated:   string;
  communities: CommunityMeta[];
  hyperedges:  HyperedgeMeta[];
  godNodeIds:  string[];
  counts: {
    nodes:         number;
    links:         number;
    treeLinks:     number;
    crossLinks:    number;
    graphifyLinks: number;
  };
}

export type GroupVisibility = Record<NodeGroup, boolean>;

export interface SearchResult {
  id:               string;
  label:            string;
  kind:             SourceKind;
  group:            NodeGroup;
  score:            number;
  fileName:         string;
  communityLabel?:  string;
  projectId?:       string;
  snippet:          string;
  labelMatches:     ReadonlyArray<readonly [number, number]>;
  snippetMatches:   ReadonlyArray<readonly [number, number]>;
  hiddenByFilter:   boolean;
  isGodNode:        boolean;
}

import type { NodeGroup } from '@/types/graph';

export const COLOR: Record<NodeGroup, string> = {
  root:    '#fbbf24',
  memory:  '#3b82f6',
  agent:   '#a855f7',
  warning: '#f97316',
  ok:      '#22c55e',
  cyan:    '#06b6d4',
  dim:     '#475569',
};

export const COLOR_GLOW: Record<NodeGroup, string> = {
  root:    'rgba(251,191,36,0.4)',
  memory:  'rgba(59,130,246,0.4)',
  agent:   'rgba(168,85,247,0.4)',
  warning: 'rgba(249,115,22,0.4)',
  ok:      'rgba(34,197,94,0.4)',
  cyan:    'rgba(6,182,212,0.4)',
  dim:     'rgba(71,85,105,0.3)',
};

export const GROUP_LABELS: Record<NodeGroup, string> = {
  root:    'Hub / Root',
  memory:  'Project Memory',
  agent:   'Agent / Reviewer',
  warning: 'Warning / Bug',
  ok:      'Confirmed Pattern',
  cyan:    'Schema / Convention',
  dim:     'File / Sub-node',
};

export const KIND_LABELS: Record<string, string> = {
  'agent-memory':   'Agent Memory',
  'project-memory': 'Project Memory',
  'agent-def':      'Agent Definition',
  'command':        'Command',
  'skill':          'Skill',
};

export const ALL_GROUPS: NodeGroup[] = ['root', 'memory', 'agent', 'warning', 'ok', 'cyan', 'dim'];

export const ALL_KINDS = ['agent-memory', 'project-memory', 'agent-def', 'command', 'skill'] as const;

export const LINK_COLORS: Record<string, string> = {
  tree:     '#334155',
  main:     '#fbbf24',
  cross:    '#475569',
  graphify: '#f59e0b',
};

export const COMMUNITY_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316',
  '#eab308', '#22c55e', '#14b8a6', '#0ea5e9',
];

export function communityColor(communityId: number | null | undefined): string {
  if (communityId === undefined || communityId === null) return COLOR.dim;
  return COMMUNITY_COLORS[communityId % COMMUNITY_COLORS.length] ?? COLOR.dim;
}

export const PROJECT_COLORS = [
  '#34d399', '#60a5fa', '#f472b6', '#fb923c', '#a78bfa',
  '#2dd4bf', '#facc15', '#f87171', '#4ade80', '#38bdf8',
];

// Deterministic color for a project string (hash-based)
export function projectColor(projectId: string | undefined | null): string {
  if (!projectId) return COLOR.dim;
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  }
  return PROJECT_COLORS[hash % PROJECT_COLORS.length] ?? COLOR.dim;
}

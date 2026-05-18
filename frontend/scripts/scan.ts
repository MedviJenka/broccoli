#!/usr/bin/env tsx
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeGraphify } from './merge-graphify.ts';

const __filename  = fileURLToPath(import.meta.url);
const SCRIPTS_DIR  = resolve(__filename, '..');
const MEMORY_DIR   = resolve(SCRIPTS_DIR, '..');
const BACKEND_DIR  = resolve(MEMORY_DIR, '..');
const CLAUDE_DIR   = resolve(BACKEND_DIR, '.claude');
const USER_HOME    = process.env['USERPROFILE'] ?? process.env['HOME'] ?? '';
const GLOBAL_CLAUDE = resolve(USER_HOME, '.claude');
const OUTPUT       = resolve(MEMORY_DIR, 'src/data/graph.generated.json');

// ─── Types (local copies — scan.ts can't import from src/) ───────────────────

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
  stale?: boolean;
  projectId?: string;
}
interface GLink { source: string; target: string; type: LinkType; }

// ─── Helpers ─────────────────────────────────────────────────────────────────

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function fileSlug(filePath: string): string {
  const norm = filePath.replace(/\\/g, '/');
  const afterClaude = norm.split('.claude/').at(-1) ?? basename(filePath);
  return slug(afterClaude.replace(/\.md$/, ''));
}

function parseFrontmatter(raw: string): { fm: Record<string, string>; body: string } {
  if (!raw.startsWith('---')) return { fm: {}, body: raw };
  const end = raw.indexOf('\n---', 3);
  if (end === -1) return { fm: {}, body: raw };
  const fm: Record<string, string> = {};
  for (const line of raw.slice(4, end).split('\n')) {
    const m = line.match(/^([\w-]+)\s*:\s*(.+)$/);
    if (m?.[1] && m[2]) fm[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return { fm, body: raw.slice(end + 4).trimStart() };
}

interface HeadingSection { heading: string; content: string; }

function parseHeadings(body: string): HeadingSection[] {
  const sections: HeadingSection[] = [];
  let curHeading: string | null = null;
  const curLines: string[] = [];
  for (const line of body.split('\n')) {
    if (line.startsWith('## ')) {
      if (curHeading !== null) sections.push({ heading: curHeading, content: curLines.join('\n').trim() });
      curHeading = line.replace(/^##\s+/, '').trim();
      curLines.length = 0;
    } else if (curHeading !== null) {
      curLines.push(line);
    }
  }
  if (curHeading !== null) sections.push({ heading: curHeading, content: curLines.join('\n').trim() });
  return sections;
}

const WARNING_WORDS = ['anti-pattern','bug','warning','critical','issue','error','broken','gap','known','missing','recurring'];
const OK_WORDS      = ['confirmed','pattern','works','fixed','convention','verified','good','resolved'];
const CYAN_WORDS    = ['schema','convention','decision','architecture','design','migration','naming','port'];

function classifyGroup(heading: string, kind: SourceKind, fmColor?: string): NodeGroup {
  if (kind === 'agent-def') {
    const map: Record<string, NodeGroup> = {
      cyan: 'cyan', orange: 'warning', purple: 'agent', green: 'ok',
      blue: 'memory', amber: 'root', red: 'warning', yellow: 'ok', pink: 'agent',
    };
    if (fmColor && map[fmColor]) return map[fmColor] as NodeGroup;
    return 'agent';
  }
  if (kind === 'project-memory') return 'memory';
  if (kind === 'command' || kind === 'skill') return 'dim';
  const h = heading.toLowerCase();
  if (WARNING_WORDS.some(w => h.includes(w))) return 'warning';
  if (OK_WORDS.some(w => h.includes(w)))      return 'ok';
  if (CYAN_WORDS.some(w => h.includes(w)))    return 'cyan';
  return 'dim';
}

function kindRootGroup(kind: SourceKind): NodeGroup {
  if (kind === 'agent-memory')   return 'agent';
  if (kind === 'project-memory') return 'memory';
  if (kind === 'agent-def')      return 'agent';
  return 'dim';
}

function nodeSize(isRoot: boolean, kind: SourceKind): number {
  if (!isRoot) return 12;
  if (kind === 'agent-memory' || kind === 'project-memory') return 22;
  if (kind === 'agent-def') return 16;
  return 13;
}

// ─── File discovery ───────────────────────────────────────────────────────────

function findMdFiles(dir: string, filter?: (path: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  function walk(d: string): void {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) { walk(full); }
      else if (entry.isFile() && entry.name.endsWith('.md')) {
        if (!filter || filter(full)) results.push(full);
      }
    }
  }
  walk(dir);
  return results;
}

// ─── Stale detection ─────────────────────────────────────────────────────────

// Extract file-like paths from markdown body (e.g. path/to/file.ts)
function extractFilePaths(body: string): string[] {
  const matches = body.matchAll(/\b([\w./\\-]+\/[\w./\\-]+\.\w{1,10})\b/g);
  return [...matches].map(m => m[1] ?? '').filter(Boolean);
}

function detectStale(body: string, nodeFilePath: string): boolean {
  if (!nodeFilePath) return false;
  const nodeDir = dirname(nodeFilePath);
  for (const ref of extractFilePaths(body)) {
    // Try absolute and relative-to-node-file resolution
    const candidates = [
      resolve(ref),
      resolve(nodeDir, ref),
    ];
    if (candidates.some(p => existsSync(p))) continue;
    return true;
  }
  return false;
}

// ─── Project ID extraction ────────────────────────────────────────────────────

function extractProjectId(filePath: string): string | undefined {
  // Matches ~/.claude/projects/<projectId>/... or ../.claude/projects/<projectId>/...
  const norm = filePath.replace(/\\/g, '/');
  const m = norm.match(/\.claude\/projects\/([^/]+)\//);
  return m?.[1] ?? undefined;
}

// ─── Cross-link keyword extraction ───────────────────────────────────────────

const STOP = new Set(['this','that','with','from','have','been','will','when','then','they','them',
  'each','also','only','used','uses','must','should','would','which','into','before','after','every',
  'some','none','both','more','than','adds','sets','gets','note','notes','always','never','path',
  'file','code','true','false','null','type','name','line','lines','return','using','where','here']);

function keywords(node: GNode): Set<string> {
  const text = node.label + ' ' + node.bodyMarkdown;
  const code  = [...text.matchAll(/`([^`\n]+)`/g)].flatMap(m => (m[1] ?? '').split(/\W+/));
  const plain = text.replace(/`[^`\n]+`/g, ' ').split(/\W+/);
  return new Set(
    [...code, ...plain]
      .map(t => t.toLowerCase())
      .filter(t => t.length >= 5 && !STOP.has(t) && !/^\d+$/.test(t))
  );
}

// ─── Main build ───────────────────────────────────────────────────────────────

function build(): void {
  const nodes: GNode[] = [];
  const treeLinks: GLink[] = [];
  const seenIds = new Set<string>();
  const seenPairs = new Set<string>();

  function uniqueId(base: string): string {
    let id = base; let n = 2;
    while (seenIds.has(id)) id = `${base}-${n++}`;
    seenIds.add(id);
    return id;
  }

  function addLink(s: string, t: string, type: LinkType): void {
    const key = s < t ? `${s}|${t}` : `${t}|${s}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);
    treeLinks.push({ source: s, target: t, type });
  }

  // Hub — named after the main project directory
  const hubLabel = basename(BACKEND_DIR);
  const hubId = uniqueId(`${slug(hubLabel)}-hub`);
  nodes.push({
    id: hubId, label: hubLabel, group: 'root', size: 28, kind: 'agent-def',
    isRoot: true,
    bodyMarkdown: `Root node for **${hubLabel}** — scanned from \`${BACKEND_DIR}\``,
    filePath: '', frontmatter: {},
  });

  function dedup(paths: string[]): string[] {
    const seen = new Set<string>();
    return paths.filter(p => {
      const norm = resolve(p);
      if (seen.has(norm)) return false;
      seen.add(norm);
      return true;
    });
  }

  const sources: Array<{ files: string[]; kind: SourceKind }> = [
    { files: dedup([
      ...findMdFiles(join(CLAUDE_DIR, 'agent-memory')),
      ...findMdFiles(join(GLOBAL_CLAUDE, 'agent-memory')),
    ]), kind: 'agent-memory' },
    { files: dedup([
      ...findMdFiles(join(CLAUDE_DIR, 'agents')),
      ...findMdFiles(join(GLOBAL_CLAUDE, 'agents')),
    ]), kind: 'agent-def' },
    { files: dedup([
      ...findMdFiles(join(CLAUDE_DIR, 'commands')),
      ...findMdFiles(join(GLOBAL_CLAUDE, 'commands')),
    ]), kind: 'command' },
    { files: dedup([
      ...findMdFiles(join(CLAUDE_DIR, 'skills'), f => basename(f) === 'SKILL.md'),
      ...findMdFiles(join(GLOBAL_CLAUDE, 'skills'), f => basename(f) === 'SKILL.md'),
    ]), kind: 'skill' },
    { files: findMdFiles(join(GLOBAL_CLAUDE, 'projects'), f => f.replace(/\\/g,'/').includes('/memory/')), kind: 'project-memory' },
  ];

  for (const { files, kind } of sources) {
    for (const filePath of files) {
      let raw: string;
      try { raw = readFileSync(filePath, 'utf8'); }
      catch { continue; }

      const { fm, body } = parseFrontmatter(raw);
      const sections     = parseHeadings(body);
      const label        = fm['name'] ?? basename(filePath, '.md');
      const fid          = fileSlug(filePath);
      const rootId       = uniqueId(`${fid}--root`);
      const normalizedPath = filePath.replace(/\\/g, '/');

      const projectId = extractProjectId(normalizedPath);
      nodes.push({
        id: rootId, label, group: kindRootGroup(kind),
        size: nodeSize(true, kind), kind,
        isRoot: true,
        bodyMarkdown: sections.length === 0 ? body.slice(0, 800) : `**File:** \`${basename(filePath)}\`\n\n${fm['description'] ?? ''}`,
        filePath: normalizedPath,
        frontmatter: fm,
        projectId,
      });
      addLink(hubId, rootId, 'main');

      for (const { heading, content } of sections) {
        const hid   = uniqueId(`${fid}--${slug(heading)}`);
        const group = classifyGroup(heading, kind, fm['color']);
        const stale = kind === 'project-memory' ? detectStale(content, normalizedPath) : undefined;
        nodes.push({
          id: hid, label: heading, group,
          size: nodeSize(false, kind), kind,
          isRoot: false,
          parentId: rootId,
          bodyMarkdown: content,
          filePath: normalizedPath,
          frontmatter: fm,
          stale: stale || undefined,
          projectId,
        });
        addLink(rootId, hid, 'tree');
      }
    }
  }

  // Cross-links via keyword overlap
  const MAX_CROSS = 80;
  const crossLinks: GLink[] = [];
  const kwCache = new Map(nodes.map(n => [n.id, keywords(n)]));
  const fileOf  = new Map(nodes.map(n => [n.id, n.filePath]));

  outer:
  for (let i = 0; i < nodes.length - 1; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (crossLinks.length >= MAX_CROSS) break outer;
      const a = nodes[i]; const b = nodes[j];
      if (!a || !b) continue;
      if (fileOf.get(a.id) === fileOf.get(b.id)) continue;
      if (a.group === 'root' || b.group === 'root') continue;
      const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
      if (seenPairs.has(pairKey)) continue;
      const kwA = kwCache.get(a.id) ?? new Set<string>();
      const kwB = kwCache.get(b.id) ?? new Set<string>();
      const overlap = [...kwA].filter(k => kwB.has(k)).length;
      if (overlap >= 4) {
        crossLinks.push({ source: a.id, target: b.id, type: 'cross' });
        seenPairs.add(pairKey);
      }
    }
  }

  const scanLinks = [...treeLinks, ...crossLinks];
  const treeCount = treeLinks.length;
  const crossCount = crossLinks.length;

  const merged = mergeGraphify({
    nodes,
    links: scanLinks,
    generated: new Date().toISOString(),
    counts: {
      nodes: nodes.length,
      links: scanLinks.length,
      treeLinks: treeCount,
      crossLinks: crossCount,
    },
  });

  const graphifyLinkCount = merged.links.filter(l => l.type === 'graphify').length;

  writeFileSync(OUTPUT, JSON.stringify({
    nodes: merged.nodes,
    links: merged.links,
    generated: new Date().toISOString(),
    communities: merged.communities,
    hyperedges: merged.hyperedges,
    godNodeIds: merged.godNodeIds,
    counts: {
      nodes: merged.nodes.length,
      links: merged.links.length,
      treeLinks: treeCount,
      crossLinks: crossCount,
      graphifyLinks: graphifyLinkCount,
    },
  }, null, 2));

  console.log(`✓ scan: ${merged.nodes.length} nodes, ${treeCount} tree + ${crossCount} cross + ${graphifyLinkCount} graphify = ${merged.links.length} links`);
  console.log(`  → ${OUTPUT}`);
}

build();

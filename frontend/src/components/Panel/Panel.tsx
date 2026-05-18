import { useMemo, useCallback, useState } from 'react';
import { marked } from 'marked';
import styles from './Panel.module.css';
import { COLOR, KIND_LABELS } from '@/styles/tokens';
import type { GraphNode, HyperedgeMeta } from '@/types/graph';

interface PanelProps {
  node: GraphNode;
  hubNode: GraphNode | null;
  parentNode: GraphNode | null;
  neighbors: GraphNode[];
  sameFileNodes: GraphNode[];
  hyperedges: HyperedgeMeta[];
  isGodNode: boolean;
  onClose: () => void;
  onNavigate: (nodeId: string) => void;
}

function ageLabel(frontmatter: Record<string, string>): string | null {
  const sessionId = frontmatter['originSessionId'];
  if (!sessionId) return null;
  return `session ${sessionId.slice(0, 8)}…`;
}

export function Panel({
  node,
  hubNode,
  parentNode,
  neighbors,
  sameFileNodes,
  hyperedges,
  isGodNode,
  onClose,
  onNavigate,
}: PanelProps) {
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const html = useMemo(() => {
    if (!node.bodyMarkdown) return '';
    return marked.parse(node.bodyMarkdown) as string;
  }, [node.bodyMarkdown]);

  const color = COLOR[node.group];
  const age = ageLabel(node.frontmatter);
  const normalizedPath = node.filePath ? node.filePath.replace(/\\/g, '/') : '';
  const vscodeLink = normalizedPath ? `vscode://file/${normalizedPath}` : null;
  const model = node.frontmatter['model'];
  const kindLabel = KIND_LABELS[node.kind] ?? node.kind.replace(/-/g, ' ');

  const nodeHyperedges = hyperedges.filter(
    hyperedge => node.hyperedgeIds?.includes(hyperedge.id),
  );

  const copyMarkdown = useCallback(() => {
    if (!node.bodyMarkdown) return;
    void navigator.clipboard.writeText(node.bodyMarkdown);
  }, [node.bodyMarkdown]);

  const handleEditOpen = useCallback(() => {
    setEditContent(node.bodyMarkdown ?? '');
    setSaveError(null);
    setEditing(true);
  }, [node.bodyMarkdown]);

  const handleEditCancel = useCallback(() => {
    setEditing(false);
    setSaveError(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (!normalizedPath) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch('/api/v1/memory/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: normalizedPath, content: editContent }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Save failed' })) as { detail?: string };
        setSaveError(err.detail ?? 'Save failed');
        return;
      }
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [normalizedPath, editContent]);

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <nav className={styles.breadcrumb} aria-label="Node path">
          {hubNode && (
            <>
              <button type="button" className={styles.crumb} onClick={() => onNavigate(hubNode.id)}>
                {hubNode.label}
              </button>
              <span className={styles.crumbSep}>›</span>
            </>
          )}
          {parentNode && parentNode.id !== node.id && (
            <>
              <button type="button" className={styles.crumb} onClick={() => onNavigate(parentNode.id)}>
                {parentNode.label}
              </button>
              <span className={styles.crumbSep}>›</span>
            </>
          )}
          <span className={styles.crumbCurrent}>{node.label}</span>
        </nav>
        <div className={styles.topRow}>
          <div className={styles.title}>{node.label}</div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close panel">✕</button>
        </div>
        <div className={styles.badges}>
          <span className={styles.badge} style={{ background: `${color}22`, color }}>
            {node.group}
          </span>
          <span className={`${styles.badge} ${styles.meta}`}>{kindLabel}</span>
          {model && <span className={`${styles.badge} ${styles.meta}`}>{model}</span>}
          {age && <span className={`${styles.badge} ${styles.meta}`}>{age}</span>}
          {isGodNode && <span className={styles.godBadge}>★ Highly connected</span>}
          {node.communityLabel && (
            <span className={`${styles.badge} ${styles.meta}`}>{node.communityLabel}</span>
          )}
          {node.stale && (
            <span className={`${styles.badge} ${styles.staleBadge}`}>⚠ stale</span>
          )}
          {node.projectId && (
            <span className={`${styles.badge} ${styles.projectBadge}`}>{node.projectId}</span>
          )}
        </div>
      </div>

      <div className={styles.body}>
        {neighbors.length > 0 && (
          <section className={styles.section}>
            <div className={styles.sectionLabel}>Related ({neighbors.length})</div>
            <div className={styles.chips}>
              {neighbors.slice(0, 12).map(neighbor => (
                <button
                  key={neighbor.id}
                  type="button"
                  className={styles.chip}
                  onClick={() => onNavigate(neighbor.id)}
                >
                  {neighbor.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {sameFileNodes.length > 1 && (
          <section className={styles.section}>
            <div className={styles.sectionLabel}>Same file</div>
            <div className={styles.chips}>
              {sameFileNodes
                .filter(sibling => sibling.id !== node.id)
                .slice(0, 10)
                .map(sibling => (
                  <button
                    key={sibling.id}
                    type="button"
                    className={styles.chip}
                    onClick={() => onNavigate(sibling.id)}
                  >
                    {sibling.label}
                  </button>
                ))}
            </div>
          </section>
        )}

        {nodeHyperedges.length > 0 && (
          <section className={styles.section}>
            <div className={styles.sectionLabel}>Teams</div>
            <div className={styles.chips}>
              {nodeHyperedges.map(hyperedge => (
                <span key={hyperedge.id} className={styles.teamBadge}>{hyperedge.label}</span>
              ))}
            </div>
          </section>
        )}

        {editing ? (
          <div className={styles.editor}>
            <textarea
              className={styles.editorTextarea}
              value={editContent}
              onChange={e => setEditContent(e.target.value)}
              aria-label="Edit memory content"
              rows={16}
            />
            {saveError && (
              <div className={styles.saveError}>{saveError}</div>
            )}
            <div className={styles.editorActions}>
              <button
                type="button"
                className={styles.actionBtnPrimary}
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleEditCancel}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          html ? (
            <div
              className="md-body"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <div className={styles.empty}>No content available.</div>
          )
        )}

        <div className={styles.actions}>
          <button type="button" className={styles.actionBtn} onClick={() => onNavigate(node.id)}>
            Center in graph
          </button>
          {node.bodyMarkdown && !editing && (
            <button type="button" className={styles.actionBtn} onClick={copyMarkdown}>
              Copy markdown
            </button>
          )}
          {node.filePath && !editing && (
            <button type="button" className={styles.actionBtn} onClick={handleEditOpen}>
              Edit
            </button>
          )}
          {vscodeLink && !editing && (
            <a className={styles.actionBtn} href={vscodeLink} title="Open source file in VS Code">
              Open in VS Code
            </a>
          )}
        </div>
      </div>
    </aside>
  );
}

import { useState, useEffect, useCallback } from 'react';
import styles from './ActivityFeed.module.css';

export interface ActivityEntry {
  hash: string;
  author: string;
  email: string;
  timestamp: number;
  message: string;
  files: string[];
}

interface ActivityFeedProps {
  /** Called when a file in the feed is clicked — should navigate to that node */
  onFileClick?: (filePath: string) => void;
}

function timeAgo(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function ActivityFeed({ onFileClick }: ActivityFeedProps) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/memory/activity');
      if (res.ok) {
        const data = await res.json() as { entries: ActivityEntry[] };
        setEntries(data.entries ?? []);
      }
    } catch {
      // activity feed is non-critical — fail silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <aside className={`${styles.feed} ${collapsed ? styles.collapsed : ''}`}>
      <div className={styles.feedHeader}>
        <span className={styles.feedTitle}>Activity</span>
        <button
          type="button"
          className={styles.collapseBtn}
          onClick={() => setCollapsed(p => !p)}
          aria-label={collapsed ? 'Expand activity feed' : 'Collapse activity feed'}
          title={collapsed ? 'Expand' : 'Collapse'}
        >
          {collapsed ? '◀' : '▶'}
        </button>
      </div>
      {!collapsed && (
        <div className={styles.timeline}>
          {loading ? (
            <div className={styles.empty}>Loading…</div>
          ) : entries.length === 0 ? (
            <div className={styles.empty}>No git activity found in ~/.claude</div>
          ) : (
            entries.map(entry => (
              <div key={entry.hash} className={styles.entry}>
                <div className={styles.entryMeta}>
                  <span className={styles.author}>{entry.author}</span>
                  <span className={styles.time}>{timeAgo(entry.timestamp)}</span>
                </div>
                <div className={styles.message}>{entry.message}</div>
                {entry.files.length > 0 && (
                  <div className={styles.files}>
                    {entry.files.slice(0, 5).map(file => (
                      <button
                        key={file}
                        type="button"
                        className={styles.fileChip}
                        onClick={() => onFileClick?.(file)}
                        title={file}
                      >
                        {file.split('/').at(-1) ?? file}
                      </button>
                    ))}
                    {entry.files.length > 5 && (
                      <span className={styles.moreFiles}>+{entry.files.length - 5}</span>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </aside>
  );
}

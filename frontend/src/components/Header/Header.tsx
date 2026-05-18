import { useRef, useState } from 'react';
import styles from './Header.module.css';
import { SearchDropdown } from '@/components/Search/SearchDropdown';
import type { SearchResult } from '@/types/graph';

interface HeaderProps {
  nodeCount: number;
  linkCount: number;
  communityCount: number;
  generated: string;
  query: string;
  searchResults: SearchResult[];
  searchTotalCount: number;
  searchFocusIndex: number;
  searchOpen: boolean;
  onQuery: (query: string) => void;
  onSearchFocusIndexChange: (index: number) => void;
  onSearchSelect: (nodeId: string) => void;
  onSearchOpenChange: (open: boolean) => void;
  onSearchKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onSearchClear: () => void;
  onRescan?: () => Promise<void>;
}

export function Header({
  nodeCount,
  linkCount,
  communityCount,
  generated,
  query,
  searchResults,
  searchTotalCount,
  searchFocusIndex,
  searchOpen,
  onQuery,
  onSearchFocusIndexChange,
  onSearchSelect,
  onSearchOpenChange,
  onSearchKeyDown,
  onSearchClear,
  onRescan,
}: HeaderProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const date = generated ? new Date(generated).toLocaleDateString() : '';
  const hasQuery = query.trim().length > 0;
  const activeOptionId = searchResults[searchFocusIndex]
    ? `search-option-${searchFocusIndex}`
    : undefined;

  const handleRescan = async () => {
    if (!onRescan || scanning) return;
    setScanning(true);
    try {
      await onRescan();
    } finally {
      setScanning(false);
    }
  };

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <span className={styles.logo}>⬡</span>
        <div>
          <span className={styles.title}>Broccoli</span>
          <span className={styles.subtitle}>memory · agents · patterns</span>
        </div>
      </div>
      <div className={styles.spacer} />
      <div className={styles.stats}>
        <span className={styles.pill}>{nodeCount} nodes</span>
        <span className={styles.pill}>{linkCount} links</span>
        {communityCount > 0 && (
          <span className={styles.pill}>{communityCount} communities</span>
        )}
        {date && <span className={styles.date}>{date}</span>}
      </div>
      <a
        href="/api/v1/memory/export"
        download="broccoli-memory-export.md"
        className={styles.rescanBtn}
        title="Export graph as Markdown"
      >
        ↓ Export
      </a>
      {onRescan && (
        <button
          type="button"
          className={styles.rescanBtn}
          onClick={handleRescan}
          disabled={scanning}
          title="Re-scan memory files and refresh graph"
        >
          {scanning ? <span className={styles.spinner} aria-hidden /> : '↺'}
          {scanning ? 'Scanning…' : 'Rescan'}
        </button>
      )}
      <div className={`${styles.searchWrap} ${searchOpen ? styles.searchWrapOpen : ''}`}>
        <span className={styles.searchIcon} aria-hidden>⌕</span>
        <input
          ref={searchRef}
          className={styles.search}
          type="search"
          placeholder="Search labels, files, memory…  (/)"
          value={query}
          onChange={event => {
            onQuery(event.target.value);
            onSearchOpenChange(true);
          }}
          onFocus={() => onSearchOpenChange(true)}
          onBlur={() => setTimeout(() => onSearchOpenChange(false), 180)}
          onKeyDown={onSearchKeyDown}
          spellCheck={false}
          aria-label="Search nodes"
          aria-expanded={searchOpen && hasQuery}
          aria-controls="memory-search-results"
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          role="combobox"
        />
        {hasQuery && (
          <button
            type="button"
            className={styles.clearButton}
            onClick={onSearchClear}
            aria-label="Clear search"
          >
            ×
          </button>
        )}
        <SearchDropdown
          results={searchResults}
          totalMatchCount={searchTotalCount}
          focusIndex={searchFocusIndex}
          query={query.trim()}
          onSelect={onSearchSelect}
          onFocusIndexChange={onSearchFocusIndexChange}
          visible={searchOpen && hasQuery}
        />
      </div>
    </header>
  );
}

import { useEffect, useRef } from 'react';
import styles from './SearchDropdown.module.css';
import { COLOR, GROUP_LABELS, KIND_LABELS } from '@/styles/tokens';
import { renderHighlightedText } from '@/utils/searchHighlight';
import type { SearchResult } from '@/types/graph';

interface SearchDropdownProps {
  results: SearchResult[];
  totalMatchCount: number;
  focusIndex: number;
  query: string;
  onSelect: (nodeId: string) => void;
  onFocusIndexChange: (index: number) => void;
  visible: boolean;
}

export function SearchDropdown({
  results,
  totalMatchCount,
  focusIndex,
  query,
  onSelect,
  onFocusIndexChange,
  visible,
}: SearchDropdownProps) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const focusedItem = listRef.current?.children[focusIndex] as HTMLElement | undefined;
    focusedItem?.scrollIntoView({ block: 'nearest' });
  }, [focusIndex]);

  if (!visible) return null;

  const hiddenCount = results.filter(result => result.hiddenByFilter).length;
  const truncated = totalMatchCount > results.length;

  if (results.length === 0) {
    return (
      <div className={styles.dropdown} role="presentation">
        <div className={styles.header}>
          <span className={styles.headerTitle}>No results</span>
        </div>
        <div className={styles.empty}>
          Nothing matches <strong>{query}</strong>. Try a heading name, agent, or keyword from memory text.
        </div>
        <div className={styles.footer}>
          <span>↑↓ navigate</span>
          <span>Esc clear</span>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.dropdown} role="presentation">
      <div className={styles.header}>
        <span className={styles.headerTitle}>
          {totalMatchCount} match{totalMatchCount === 1 ? '' : 'es'}
          {truncated ? ` · top ${results.length}` : ''}
        </span>
        {hiddenCount > 0 && (
          <span className={styles.headerNote}>
            {hiddenCount} hidden by filters
          </span>
        )}
      </div>
      <ul
        id="memory-search-results"
        className={styles.list}
        ref={listRef}
        role="listbox"
        aria-label="Search results"
      >
        {results.map((result, index) => (
          <li key={result.id} role="option" aria-selected={index === focusIndex}>
            <button
              type="button"
              id={`search-option-${index}`}
              className={`${styles.item} ${index === focusIndex ? styles.focused : ''}`}
              onMouseEnter={() => onFocusIndexChange(index)}
              onMouseDown={event => event.preventDefault()}
              onClick={() => onSelect(result.id)}
            >
              <span
                className={styles.groupDot}
                style={{ background: COLOR[result.group] }}
                title={GROUP_LABELS[result.group]}
              />
              <span className={styles.itemBody}>
                <span className={styles.labelRow}>
                  <span className={styles.label}>
                    {renderHighlightedText(result.label, result.labelMatches)}
                  </span>
                  {result.isGodNode && <span className={styles.godBadge}>god</span>}
                  {result.hiddenByFilter && (
                    <span className={styles.filterBadge}>filtered</span>
                  )}
                </span>
                <span className={styles.metaRow}>
                  <span className={styles.kind}>{KIND_LABELS[result.kind] ?? result.kind}</span>
                  {result.fileName && (
                    <>
                      <span className={styles.metaSep}>·</span>
                      <span className={styles.fileName}>{result.fileName}</span>
                    </>
                  )}
                  {result.communityLabel && (
                    <>
                      <span className={styles.metaSep}>·</span>
                      <span className={styles.community}>{result.communityLabel}</span>
                    </>
                  )}
                  {result.projectId && (
                    <>
                      <span className={styles.metaSep}>·</span>
                      <span className={styles.project}>{result.projectId}</span>
                    </>
                  )}
                </span>
                {result.snippet && (
                  <span className={styles.snippet}>
                    {renderHighlightedText(result.snippet, result.snippetMatches)}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.footer}>
        <span>↑↓</span>
        <span>Enter open</span>
        <span>Esc clear</span>
      </div>
    </div>
  );
}

import styles from './Legend.module.css';
import { COLOR, GROUP_LABELS, ALL_GROUPS, KIND_LABELS, ALL_KINDS, LINK_COLORS } from '@/styles/tokens';
import type { CommunityMeta, NodeGroup, SourceKind } from '@/types/graph';

interface LegendProps {
  hiddenGroups: Set<NodeGroup>;
  hiddenKinds: Set<SourceKind>;
  activeCommunity: number | null;
  godNodesOnly: boolean;
  communities: CommunityMeta[];
  projects?: string[];
  activeProject?: string | null;
  onGroupToggle: (group: NodeGroup) => void;
  onKindToggle: (kind: SourceKind) => void;
  onCommunitySelect: (communityId: number | null) => void;
  onGodNodesOnlyToggle: () => void;
  onProjectSelect?: (projectId: string | null) => void;
}

export function Legend({
  hiddenGroups,
  hiddenKinds,
  activeCommunity,
  godNodesOnly,
  communities,
  projects = [],
  activeProject = null,
  onGroupToggle,
  onKindToggle,
  onCommunitySelect,
  onGodNodesOnlyToggle,
  onProjectSelect,
}: LegendProps) {
  return (
    <div className={styles.legend}>
      <div className={styles.section}>
        <div className={styles.title}>Semantic groups</div>
        {ALL_GROUPS.map(group => (
          <button
            key={group}
            type="button"
            className={`${styles.item} ${hiddenGroups.has(group) ? styles.hidden : ''}`}
            onClick={() => onGroupToggle(group)}
            title={hiddenGroups.has(group) ? 'Show' : 'Hide'}
          >
            <div className={styles.dot} style={{ background: COLOR[group] }} />
            <span className={styles.itemLabel}>{GROUP_LABELS[group]}</span>
          </button>
        ))}
      </div>

      <div className={styles.section}>
        <div className={styles.title}>Source kind</div>
        {ALL_KINDS.map(kind => (
          <button
            key={kind}
            type="button"
            className={`${styles.item} ${hiddenKinds.has(kind) ? styles.hidden : ''}`}
            onClick={() => onKindToggle(kind)}
            title={hiddenKinds.has(kind) ? 'Show' : 'Hide'}
          >
            <div className={`${styles.dot} ${styles.dotSquare}`} />
            <span className={styles.itemLabel}>{KIND_LABELS[kind] ?? kind}</span>
          </button>
        ))}
      </div>

      {communities.length > 0 && (
        <div className={styles.section}>
          <div className={styles.title}>Communities</div>
          <div className={styles.chips}>
            <button
              type="button"
              className={`${styles.chip} ${activeCommunity === null && !godNodesOnly ? styles.chipActive : ''}`}
              onClick={() => onCommunitySelect(null)}
            >
              All
            </button>
            {communities.map(community => (
              <button
                key={community.id}
                type="button"
                className={`${styles.chip} ${activeCommunity === community.id ? styles.chipActive : ''}`}
                onClick={() => onCommunitySelect(
                  activeCommunity === community.id ? null : community.id,
                )}
              >
                <span className={styles.chipDot} style={{ background: community.color }} />
                {community.label}
              </button>
            ))}
            <button
              type="button"
              className={`${styles.chip} ${godNodesOnly ? styles.chipActive : ''}`}
              onClick={onGodNodesOnlyToggle}
            >
              ★ God nodes
            </button>
          </div>
        </div>
      )}

      {projects.length > 0 && onProjectSelect && (
        <div className={styles.section}>
          <div className={styles.title}>Projects</div>
          <div className={styles.chips}>
            <button
              type="button"
              className={`${styles.chip} ${activeProject === null ? styles.chipActive : ''}`}
              onClick={() => onProjectSelect(null)}
            >
              All
            </button>
            {projects.map(projectId => (
              <button
                key={projectId}
                type="button"
                className={`${styles.chip} ${activeProject === projectId ? styles.chipActive : ''}`}
                onClick={() => onProjectSelect(activeProject === projectId ? null : projectId)}
              >
                {projectId}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={styles.section}>
        <div className={styles.title}>Link types</div>
        <div className={styles.linkRow}>
          <span className={styles.linkSample} style={{ borderColor: LINK_COLORS.tree }} />
          <span className={styles.itemLabel}>Tree</span>
        </div>
        <div className={styles.linkRow}>
          <span className={`${styles.linkSample} ${styles.linkDashed}`} style={{ borderColor: LINK_COLORS.cross }} />
          <span className={styles.itemLabel}>Cross (keywords)</span>
        </div>
        <div className={styles.linkRow}>
          <span className={`${styles.linkSample} ${styles.linkDotted}`} style={{ borderColor: LINK_COLORS.graphify }} />
          <span className={styles.itemLabel}>Graphify</span>
        </div>
      </div>
    </div>
  );
}

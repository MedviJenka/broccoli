import styles from './GraphControls.module.css';
import type { ColorMode } from '@/types/graph';

interface GraphControlsProps {
  colorMode: ColorMode;
  hasSelection: boolean;
  onFitView: () => void;
  onResetZoom: () => void;
  onCenterSelection: () => void;
  onColorModeChange: (mode: ColorMode) => void;
}

export function GraphControls({
  colorMode,
  hasSelection,
  onFitView,
  onResetZoom,
  onCenterSelection,
  onColorModeChange,
}: GraphControlsProps) {
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Graph controls">
      <button type="button" className={styles.btn} onClick={onFitView} title="Fit view">
        Fit
      </button>
      <button type="button" className={styles.btn} onClick={onResetZoom} title="Reset zoom">
        Reset
      </button>
      <button
        type="button"
        className={styles.btn}
        onClick={onCenterSelection}
        disabled={!hasSelection}
        title="Center on selection"
      >
        Center
      </button>
      <span className={styles.divider} />
      <button
        type="button"
        className={`${styles.btn} ${colorMode === 'group' ? styles.active : ''}`}
        onClick={() => onColorModeChange('group')}
        title="Color by semantic group"
      >
        Group
      </button>
      <button
        type="button"
        className={`${styles.btn} ${colorMode === 'community' ? styles.active : ''}`}
        onClick={() => onColorModeChange('community')}
        title="Color by graphify community"
      >
        Community
      </button>
      <button
        type="button"
        className={`${styles.btn} ${colorMode === 'project' ? styles.active : ''}`}
        onClick={() => onColorModeChange('project')}
        title="Color by project"
      >
        Project
      </button>
    </div>
  );
}

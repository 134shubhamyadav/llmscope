export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#11131B',
  borderColor: 'rgba(255, 255, 255, 0.12)',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#F3F4F8',
  boxShadow: '0 12px 28px -8px rgba(0, 0, 0, 0.65)',
  padding: '8px 12px',
};

export const CHART_GRID_STROKE = 'rgba(255, 255, 255, 0.06)';
export const CHART_AXIS_STROKE = '#687185';

export const MOTION_EASE = [0.16, 1, 0.3, 1] as const;
export const MOTION_EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;
export const MOTION_EASE_EXIT = [0.4, 0, 1, 1] as const;

export const FAST_TRANSITION = {
  duration: 0.16,
  ease: MOTION_EASE,
};

export const PAGE_ENTER_TRANSITION = {
  duration: 0.2,
  ease: MOTION_EASE_SMOOTH,
};

export const PAGE_EXIT_TRANSITION = {
  duration: 0.1,
  ease: MOTION_EASE_EXIT,
};

export const TAB_ENTER_TRANSITION = {
  duration: 0.16,
  ease: MOTION_EASE_SMOOTH,
};

export const TAB_EXIT_TRANSITION = {
  duration: 0.09,
  ease: MOTION_EASE_EXIT,
};

export const SPRING_INDICATOR = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 38,
  mass: 0.78,
};

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.85,
};

export const NAV_SECTION_ORDER = [
  'overview',
  'playground',
  'compare',
  'requests',
  'traces',
  'logs',
  'reliability',
  'alerts',
  'analytics',
  'models',
  'settings',
] as const;


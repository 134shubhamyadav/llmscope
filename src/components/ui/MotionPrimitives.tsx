import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  MOTION_EASE_SMOOTH,
  PAGE_ENTER_TRANSITION,
  PAGE_EXIT_TRANSITION,
  TAB_ENTER_TRANSITION,
  TAB_EXIT_TRANSITION,
} from './tokens';

/**
 * Directional GPU-composited page transition.
 * Animates strictly opacity + translateY + subtle scale (zero layout reflow)
 * and cleanly resets window scroll once the outgoing view exits.
 */
export function PageTransition({
  routeKey,
  direction = 1,
  children,
}: {
  routeKey: string;
  direction?: 1 | -1;
  children: React.ReactNode;
}) {
  const offset = direction >= 0 ? 8 : -8;

  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      onExitComplete={() => {
        if (typeof window !== 'undefined' && window.scrollY > 0) {
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }
      }}
    >
      <motion.div
        key={routeKey}
        initial={{ opacity: 0, y: offset, scale: 0.997 }}
        animate={{
          opacity: 1,
          y: 0,
          scale: 1,
          transition: PAGE_ENTER_TRANSITION,
        }}
        exit={{
          opacity: 0,
          y: -offset * 0.5,
          scale: 0.998,
          transition: PAGE_EXIT_TRANSITION,
        }}
        style={{ willChange: 'transform, opacity' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Horizontal directional transition for sub-page tab panels (Reliability, Alerts, Settings).
 * Fast 160ms enter / 90ms exit so tab switches feel tactile with zero perceived latency.
 */
export function TabPanelTransition({
  tabKey,
  direction = 1,
  children,
  className = '',
}: {
  tabKey: string;
  direction?: 1 | -1;
  children: React.ReactNode;
  className?: string;
}) {
  const offset = direction >= 0 ? 6 : -6;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tabKey}
        initial={{ opacity: 0, x: offset }}
        animate={{
          opacity: 1,
          x: 0,
          transition: TAB_ENTER_TRANSITION,
        }}
        exit={{
          opacity: 0,
          x: -offset * 0.6,
          transition: TAB_EXIT_TRANSITION,
        }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Compact vertical stagger container for dashboard bands.
 * Tight 30ms step keeps all content readable immediately (no delayed reveals).
 */
export function StaggerGroup({
  children,
  className = 'space-y-5',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.032,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 6 },
        visible: {
          opacity: 1,
          y: 0,
          transition: {
            duration: 0.18,
            ease: MOTION_EASE_SMOOTH,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth directional crossfade for the header breadcrumb page title.
 */
export function AnimatedHeaderTitle({
  title,
  direction = 1,
}: {
  title: string;
  direction?: 1 | -1;
}) {
  const offset = direction >= 0 ? 6 : -6;

  return (
    <div className="relative overflow-hidden h-5 flex items-center min-w-0">
      <AnimatePresence mode="wait" initial={false}>
        <motion.h1
          key={title}
          initial={{ opacity: 0, y: offset }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: 0.16, ease: MOTION_EASE_SMOOTH },
          }}
          exit={{
            opacity: 0,
            y: -offset,
            transition: { duration: 0.09, ease: [0.4, 0, 1, 1] },
          }}
          className="font-semibold text-[#F3F4F8] whitespace-nowrap truncate tracking-[-0.01em] leading-5"
        >
          {title}
        </motion.h1>
      </AnimatePresence>
    </div>
  );
}

/**
 * Top-edge 1.5px route transition progress sweep (compositor-only scaleX + opacity).
 * Fires once per route change to give crisp spatial confirmation without layout shift.
 */
export function RouteTransitionBar({ routeKey }: { routeKey: string }) {
  return (
    <motion.div
      key={routeKey}
      aria-hidden="true"
      initial={{ scaleX: 0, opacity: 0.9 }}
      animate={{ scaleX: [0, 0.72, 1], opacity: [0.95, 0.85, 0] }}
      transition={{ duration: 0.34, times: [0, 0.55, 1], ease: MOTION_EASE_SMOOTH }}
      className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-[1.5px] origin-left bg-gradient-to-r from-[#7C6FF7] via-[#38BDF8] to-transparent"
    />
  );
}

/**
 * Purposeful 4-bar real-time activity waveform (compositor-only scaleY).
 * Render strictly during active SSE token streaming or live probe dispatch.
 */
export function StreamingWaveIndicator({
  color = '#7C6FF7',
  className = '',
}: {
  color?: string;
  className?: string;
}) {
  const bars = [
    { delay: 0, peak: 1 },
    { delay: 0.12, peak: 0.75 },
    { delay: 0.24, peak: 1 },
    { delay: 0.36, peak: 0.65 },
  ];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-end gap-[2px] h-3.5 w-3.5 shrink-0 ${className}`}
    >
      {bars.map((bar, i) => (
        <motion.span
          key={i}
          style={{ backgroundColor: color, transformOrigin: 'bottom' }}
          className="w-[2px] h-full rounded-[1px]"
          initial={{ scaleY: 0.3 }}
          animate={{ scaleY: [0.28, bar.peak, 0.35] }}
          transition={{
            duration: 0.72,
            repeat: Infinity,
            repeatType: 'mirror',
            delay: bar.delay,
            ease: 'easeInOut',
          }}
        />
      ))}
    </span>
  );
}

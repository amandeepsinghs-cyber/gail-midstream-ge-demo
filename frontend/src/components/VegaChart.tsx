import { useEffect, useRef } from 'react';
import embed, { VisualizationSpec } from 'vega-embed';

interface Props {
  spec: Record<string, unknown>;
  darkMode?: boolean;
}

export function VegaChart({ spec, darkMode = false }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !spec) return;
    let view: { finalize: () => void } | null = null;
    let cancelled = false;

    const themedSpec: VisualizationSpec = {
      ...(spec as VisualizationSpec),
      background: 'transparent',
      config: {
        ...((spec.config as Record<string, unknown>) || {}),
        axis: {
          ...(((spec.config as Record<string, Record<string, unknown>>)?.axis) || {}),
          labelColor: darkMode ? '#cbd5e1' : '#334155',
          titleColor: darkMode ? '#e2e8f0' : '#0f172a',
          gridColor: darkMode ? '#334155' : '#e2e8f0',
        },
        legend: {
          ...(((spec.config as Record<string, Record<string, unknown>>)?.legend) || {}),
          labelColor: darkMode ? '#cbd5e1' : '#334155',
          titleColor: darkMode ? '#e2e8f0' : '#0f172a',
        },
        title: {
          color: darkMode ? '#f8fafc' : '#1B365D',
          subtitleColor: darkMode ? '#94a3b8' : '#64748b',
        },
      },
    };

    embed(el, themedSpec, { actions: false, renderer: 'svg' })
      .then((res) => {
        if (cancelled) {
          res.view.finalize();
        } else {
          view = res.view;
        }
      })
      .catch(() => {
        // Ignore transient unmount errors
      });

    return () => {
      cancelled = true;
      view?.finalize();
    };
  }, [spec, darkMode]);

  return <div ref={containerRef} className="w-full overflow-x-auto" />;
}

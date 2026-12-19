import { useMemo } from 'react'

export type ChartViewMode = 'latency' | 'throughput'

interface TelemetryChartProps {
  mode: ChartViewMode
  onModeChange: (mode: ChartViewMode) => void
  idleSamples: number[]
  dlLoadedSamples: number[]
  ulLoadedSamples: number[]
  dlSeriesMbps: number[]
  ulSeriesMbps: number[]
  planMbps: number
}

const CHART_W = 760
const CHART_H = 230
const PAD_L = 46
const PAD_R = 16
const PAD_T = 18
const PAD_B = 24

export function TelemetryChart({
  mode,
  onModeChange,
  idleSamples,
  dlLoadedSamples,
  ulLoadedSamples,
  dlSeriesMbps,
  ulSeriesMbps,
  planMbps,
}: TelemetryChartProps) {
  const plotW = CHART_W - PAD_L - PAD_R
  const plotH = CHART_H - PAD_T - PAD_B

  const latencyBars = useMemo(() => {
    const combined: Array<{ val: number; kind: 'idle' | 'dl' | 'ul' }> = [
      ...idleSamples.map((val) => ({ val, kind: 'idle' as const })),
      ...dlLoadedSamples.map((val) => ({ val, kind: 'dl' as const })),
      ...ulLoadedSamples.map((val) => ({ val, kind: 'ul' as const })),
    ]
    if (combined.length === 0) return { items: [], maxY: 125 }
    const rawMax = Math.max(...combined.map((c) => c.val), 60)
    const maxY = Math.ceil(rawMax / 25) * 25
    const slotW = plotW / Math.max(combined.length, 28)
    const barW = Math.max(3, Math.min(13, slotW * 0.68))

    const items = combined.map((c, idx) => {
      const x = PAD_L + idx * slotW + (slotW - barW) / 2
      const h = Math.max(2, (c.val / maxY) * plotH)
      const y = PAD_T + plotH - h
      return { ...c, x, y, w: barW, h }
    })
    return { items, maxY }
  }, [idleSamples, dlLoadedSamples, ulLoadedSamples, plotW, plotH])

  const throughputPaths = useMemo(() => {
    const maxVal = Math.max(planMbps * 1.15, ...dlSeriesMbps, ...ulSeriesMbps, 50)
    const maxY = Math.ceil(maxVal / 50) * 50

    const buildLine = (series: number[]) => {
      if (series.length === 0) return { line: '', area: '' }
      const pts = series.map((v, i) => {
        const x =
          series.length === 1
            ? PAD_L + plotW / 2
            : PAD_L + (i / (series.length - 1)) * plotW
        const y = PAD_T + plotH - Math.min(1, v / maxY) * plotH
        return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
      })
      const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
      const baseLineY = PAD_T + plotH
      const area = `${line} L${pts[pts.length - 1].x},${baseLineY} L${pts[0].x},${baseLineY} Z`
      return { line, area }
    }

    const planY = Math.round((PAD_T + plotH - (planMbps / maxY) * plotH) * 10) / 10

    return {
      maxY,
      planY,
      dl: buildLine(dlSeriesMbps),
      ul: buildLine(ulSeriesMbps),
    }
  }, [dlSeriesMbps, ulSeriesMbps, planMbps, plotW, plotH])

  const yTicks = useMemo(() => {
    const top = mode === 'latency' ? latencyBars.maxY : throughputPaths.maxY
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      label: Math.round(top * (1 - ratio)),
      y: Math.round((PAD_T + ratio * plotH) * 10) / 10,
    }))
  }, [mode, latencyBars.maxY, throughputPaths.maxY, plotH])

  const hasLatencyData =
    idleSamples.length + dlLoadedSamples.length + ulLoadedSamples.length > 0
  const hasThroughputData = dlSeriesMbps.length + ulSeriesMbps.length > 0

  return (
    <div className="@container pt-4 border-t border-border">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold tracking-tight text-ink">
            {mode === 'latency'
              ? 'Probe-by-Probe Latency & Loaded Bufferbloat'
              : 'Live Throughput Trajectory vs Plan Ceiling'}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            {mode === 'latency' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-signal" />
                  Idle
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-warn" />
                  Download Load
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-danger" />
                  Upload Load
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-signal" />
                  Download Mbps
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-ink" />
                  Upload Mbps
                </span>
              </>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Telemetry chart view"
          className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'latency'}
            onClick={() => onModeChange('latency')}
            className={`btn-tactile cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium ${
              mode === 'latency'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Latency (ms)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'throughput'}
            onClick={() => onModeChange('throughput')}
            className={`btn-tactile cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium ${
              mode === 'throughput'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Throughput (Mbps)
          </button>
        </div>
      </div>

      <div className="relative h-[var(--chart-height)] w-full select-none">
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="h-full w-full overflow-visible"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            mode === 'latency'
              ? 'Latency probes chart in milliseconds'
              : 'Throughput speed chart in megabits per second'
          }
        >
          {yTicks.map((t) => (
            <g key={t.y}>
              <line
                x1={PAD_L}
                x2={CHART_W - PAD_R}
                y1={t.y}
                y2={t.y}
                stroke="var(--color-border)"
                strokeWidth="1"
                strokeDasharray={t.label === 0 ? undefined : '3 4'}
              />
              <text
                x={PAD_L - 8}
                y={t.y + 3.5}
                textAnchor="end"
                className="fill-ink-subtle font-mono text-[10px] tabular"
              >
                {t.label}
              </text>
            </g>
          ))}

          {mode === 'latency' ? (
            hasLatencyData ? (
              <g>
                {latencyBars.items.map((bar, idx) => {
                  const fill =
                    bar.kind === 'idle'
                      ? 'var(--color-signal)'
                      : bar.kind === 'dl'
                        ? 'var(--color-warn)'
                        : 'var(--color-danger)'
                  return (
                    <rect
                      key={`${bar.kind}-${idx}`}
                      x={bar.x}
                      y={bar.y}
                      width={bar.w}
                      height={bar.h}
                      rx={2}
                      fill={fill}
                      fillOpacity={0.9}
                    >
                      <title>{`${bar.kind.toUpperCase()} sample #${idx + 1}: ${bar.val} ms`}</title>
                    </rect>
                  )
                })}
              </g>
            ) : null
          ) : (
            <g>
              <line
                x1={PAD_L}
                x2={CHART_W - PAD_R}
                y1={throughputPaths.planY}
                y2={throughputPaths.planY}
                stroke="var(--color-ink-subtle)"
                strokeWidth="1.2"
                strokeDasharray="6 4"
              />
              <text
                x={CHART_W - PAD_R - 4}
                y={Math.max(12, throughputPaths.planY - 5)}
                textAnchor="end"
                className="fill-ink-muted font-mono text-[10px] tabular"
              >
                Plan {planMbps} Mbps
              </text>

              {throughputPaths.dl.area ? (
                <>
                  <path
                    d={throughputPaths.dl.area}
                    fill="var(--color-signal)"
                    fillOpacity={0.14}
                  />
                  <path
                    d={throughputPaths.dl.line}
                    fill="none"
                    stroke="var(--color-signal)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : null}

              {throughputPaths.ul.area ? (
                <>
                  <path
                    d={throughputPaths.ul.area}
                    fill="var(--color-ink)"
                    fillOpacity={0.08}
                  />
                  <path
                    d={throughputPaths.ul.line}
                    fill="none"
                    stroke="var(--color-ink)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : null}
            </g>
          )}
        </svg>

        {((mode === 'latency' && !hasLatencyData) ||
          (mode === 'throughput' && !hasThroughputData)) ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center pl-8">
            <p className="rounded-lg border border-border bg-surface/95 px-4 py-2 text-xs text-ink-muted text-center mx-4">
              Start <strong className="font-semibold text-ink">Run Full Suite</strong> or trigger an individual stage to plot live telemetry.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  )
}

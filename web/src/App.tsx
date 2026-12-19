import { useCallback, useMemo, useRef, useState } from 'react'
import { MotionConfig, motion } from 'motion/react'
import {
  ArrowDown,
  ArrowUp,
  CheckCircle,
  Cpu,
  Gauge,
  Globe,
  Info,
  Play,
  Pulse,
  Question,
  Stop,
  WarningCircle,
  WifiHigh,
} from '@phosphor-icons/react'
import { TelemetryChart, type ChartViewMode } from './components/TelemetryChart'
import { LanWifiChecklist } from './components/LanWifiChecklist'
import { BufferbloatFaq } from './components/BufferbloatFaq'
import {
  buildDiagnosticInsights,
  computeBufferbloatGrade,
  evaluateUseCaseSuitability,
  measureDns,
  measureDownloadWithLoad,
  measureIdlePing,
  measureLanHop,
  measureUploadWithLoad,
  readBrowserLinkInfo,
  round1,
  type DnsResolverMetric,
  type LanHopResult,
  type PingSummary,
  type ThroughputResult,
} from './lib/networkTests'
import {
  validateLanTargetUrl,
  validatePlanMbpsInput,
} from './lib/validation'

type ActivePhase =
  | 'idle'
  | 'lan'
  | 'ping'
  | 'download'
  | 'upload'
  | 'dns'
  | 'complete'
  | 'aborted'

const LAN_PRESETS = [
  { label: 'Gateway 192.168.1.1 (HTTP)', url: 'http://192.168.1.1' },
  { label: 'Gateway 192.168.1.1 (HTTPS)', url: 'https://192.168.1.1' },
  { label: 'Gateway 192.168.0.1 (HTTP)', url: 'http://192.168.0.1' },
  { label: 'Gateway 10.0.0.1 (HTTP)', url: 'http://10.0.0.1' },
] as const

const PLAN_OPTIONS = [50, 100, 150, 300, 500, 1000] as const

const PHASE_LABEL: Record<ActivePhase, string> = {
  idle: 'Ready — Configure your gateway & plan speed, then run the suite',
  lan: 'Stage 1/5 · Measuring local LAN / Wi-Fi hop to gateway…',
  ping: 'Stage 2/5 · Measuring unloaded internet latency & RFC jitter (24 probes)…',
  download: 'Stage 3/5 · Saturating download & sampling loaded ping…',
  upload: 'Stage 4/5 · Saturating upload & sampling loaded ping…',
  dns: 'Stage 5/5 · Benchmarking DNS-over-HTTPS resolvers…',
  complete: 'Suite complete — Bufferbloat rank, suitability & SQM values updated',
  aborted: 'Diagnostic stopped by user',
}

export function App() {
  const [lanTarget, setLanTarget] = useState<string>('http://192.168.1.1')
  const [planInputText, setPlanInputText] = useState<string>('150')
  const [isCustomPlan, setIsCustomPlan] = useState<boolean>(false)
  const [chartMode, setChartMode] = useState<ChartViewMode>('latency')
  const [phase, setPhase] = useState<ActivePhase>('idle')

  const [lanResult, setLanResult] = useState<LanHopResult | null>(null)
  const [idlePing, setIdlePing] = useState<PingSummary | null>(null)
  const [downloadResult, setDownloadResult] = useState<ThroughputResult | null>(null)
  const [uploadResult, setUploadResult] = useState<ThroughputResult | null>(null)
  const [dnsResults, setDnsResults] = useState<DnsResolverMetric[]>([])

  const [liveIdleSamples, setLiveIdleSamples] = useState<number[]>([])
  const [liveDlSamples, setLiveDlSamples] = useState<number[]>([])
  const [liveUlSamples, setLiveUlSamples] = useState<number[]>([])
  const [liveDlSeries, setLiveDlSeries] = useState<number[]>([])
  const [liveUlSeries, setLiveUlSeries] = useState<number[]>([])
  const [liveCurrentMbps, setLiveCurrentMbps] = useState<number | null>(null)
  const [liveLoadedPingMs, setLiveLoadedPingMs] = useState<number | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const browserInfo = useMemo(() => readBrowserLinkInfo(), [])

  const lanValidation = useMemo(() => validateLanTargetUrl(lanTarget), [lanTarget])
  const planValidation = useMemo(
    () => validatePlanMbpsInput(planInputText),
    [planInputText],
  )

  const effectivePlanMbps = planValidation.value ?? 150

  const isRunning =
    phase === 'lan' ||
    phase === 'ping' ||
    phase === 'download' ||
    phase === 'upload' ||
    phase === 'dns'

  const stopTest = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setPhase('aborted')
    setLiveCurrentMbps(null)
    setLiveLoadedPingMs(null)
  }, [])

  const runStage = useCallback(
    async (stage: 'full' | 'lan' | 'ping' | 'download' | 'upload' | 'dns') => {
      if ((stage === 'full' || stage === 'lan') && !lanValidation.valid) return
      if (stage === 'full' && !planValidation.valid) return

      abortRef.current?.abort()
      const ctrl = new AbortController()
      abortRef.current = ctrl

      if (stage === 'full') {
        setLanResult(null)
        setIdlePing(null)
        setDownloadResult(null)
        setUploadResult(null)
        setDnsResults([])
        setLiveIdleSamples([])
        setLiveDlSamples([])
        setLiveUlSamples([])
        setLiveDlSeries([])
        setLiveUlSeries([])
      }

      try {
        if (stage === 'full' || stage === 'lan') {
          setPhase('lan')
          const res = await measureLanHop(
            lanValidation.value ?? lanTarget,
            ctrl.signal,
          )
          setLanResult(res)
        }

        if (stage === 'full' || stage === 'ping') {
          setPhase('ping')
          setChartMode('latency')
          setLiveIdleSamples([])
          const pingRes = await measureIdlePing(ctrl.signal, (samples) => {
            setLiveIdleSamples(samples)
          })
          setIdlePing(pingRes)
          setLiveIdleSamples(pingRes.samples)
        }

        if (stage === 'full' || stage === 'download') {
          setPhase('download')
          setChartMode('throughput')
          setLiveDlSeries([])
          setLiveDlSamples([])
          const dl = await measureDownloadWithLoad(ctrl.signal, (p) => {
            setLiveCurrentMbps(p.currentMbps)
            setLiveLoadedPingMs(p.loadedPingMs)
            setLiveDlSeries(p.seriesMbps)
            setLiveDlSamples(p.loadedSamples)
          })
          setDownloadResult(dl)
          setLiveDlSeries(dl.seriesMbps)
          setLiveDlSamples(dl.loadedPing.samples)
          setLiveCurrentMbps(null)
          setLiveLoadedPingMs(null)
        }

        if (stage === 'full' || stage === 'upload') {
          setPhase('upload')
          setChartMode('throughput')
          setLiveUlSeries([])
          setLiveUlSamples([])
          const ul = await measureUploadWithLoad(ctrl.signal, (p) => {
            setLiveCurrentMbps(p.currentMbps)
            setLiveLoadedPingMs(p.loadedPingMs)
            setLiveUlSeries(p.seriesMbps)
            setLiveUlSamples(p.loadedSamples)
          })
          setUploadResult(ul)
          setLiveUlSeries(ul.seriesMbps)
          setLiveUlSamples(ul.loadedPing.samples)
          setLiveCurrentMbps(null)
          setLiveLoadedPingMs(null)
        }

        if (stage === 'full' || stage === 'dns') {
          setPhase('dns')
          const dns = await measureDns(ctrl.signal)
          setDnsResults(dns)
        }

        if (stage === 'full') {
          setChartMode('latency')
        }
        setPhase('complete')
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          setPhase('aborted')
        } else {
          setPhase('complete')
        }
      } finally {
        setLiveCurrentMbps(null)
        setLiveLoadedPingMs(null)
      }
    },
    [lanTarget, lanValidation, planValidation.valid],
  )

  const bloatInfo = useMemo(() => {
    if (!idlePing || !downloadResult || !uploadResult) return null
    return computeBufferbloatGrade(
      idlePing.medianMs,
      downloadResult.loadedPing.medianMs,
      uploadResult.loadedPing.medianMs,
    )
  }, [idlePing, downloadResult, uploadResult])

  const useCases = useMemo(
    () =>
      evaluateUseCaseSuitability({
        idlePing,
        downloadResult,
        uploadResult,
        bloatInfo,
      }),
    [idlePing, downloadResult, uploadResult, bloatInfo],
  )

  const insights = useMemo(
    () =>
      buildDiagnosticInsights({
        lanResult,
        idlePing,
        downloadResult,
        uploadResult,
        bloatInfo,
        planMbps: effectivePlanMbps,
      }),
    [lanResult, idlePing, downloadResult, uploadResult, bloatInfo, effectivePlanMbps],
  )

  const displayDlMbps =
    phase === 'download' && liveCurrentMbps !== null
      ? liveCurrentMbps
      : downloadResult?.mbps ?? null
  const displayUlMbps =
    phase === 'upload' && liveCurrentMbps !== null
      ? liveCurrentMbps
      : uploadResult?.mbps ?? null
  const displayLoadedDelta =
    liveLoadedPingMs !== null
      ? liveLoadedPingMs
      : bloatInfo !== null
        ? bloatInfo.worstBloatMs
        : null

  const gradeColorClass =
    bloatInfo === null
      ? 'text-ink'
      : bloatInfo.grade === 'A+' || bloatInfo.grade === 'A'
        ? 'text-signal-ink'
        : bloatInfo.grade === 'B'
          ? 'text-warn-ink'
          : 'text-danger-ink'

  const canRunFull = !isRunning && lanValidation.valid && planValidation.valid

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-[100dvh] w-full text-ink">
        {/* Sticky Brand Header Bar */}
        <div className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-[var(--space-shell-x)] py-2.5">
            <a href="#top" className="inline-flex items-center gap-2.5 group min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink text-surface shadow-xs">
                <Pulse size={17} weight="bold" className="text-signal" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tracking-tight text-ink">
                    NetPulse 6J01
                  </span>
                  <span className="hidden sm:inline-flex rounded border border-signal/30 bg-signal-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-signal-ink">
                    OpenWrt Lab
                  </span>
                </div>
                <p className="truncate font-mono text-[10.5px] text-ink-muted">
                  JioRouter AX6000 (JIDU6J01) &amp; Universal Bufferbloat Workbench
                </p>
              </div>
            </a>

            <nav aria-label="Quick sections" className="flex flex-wrap items-center gap-1.5">
              <a
                href="#live-suite"
                className="btn-tactile inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-canvas/70 px-2.5 text-xs font-medium text-ink-muted hover:border-border-strong hover:text-ink"
              >
                <Gauge size={13} weight="bold" />
                Live Suite
              </a>
              <a
                href="#test-matrix"
                className="btn-tactile inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-canvas/70 px-2.5 text-xs font-medium text-ink-muted hover:border-border-strong hover:text-ink"
              >
                <Info size={13} weight="bold" />
                Test Matrix
              </a>
              <a
                href="#faq-section"
                className="btn-tactile inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-canvas/70 px-2.5 text-xs font-medium text-ink-muted hover:border-border-strong hover:text-ink"
              >
                <Question size={13} weight="bold" />
                SQM &amp; FAQ
              </a>
              <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-muted px-2.5 text-[11px] font-mono text-ink-muted">
                <span
                  className={`h-2 w-2 rounded-full ${
                    browserInfo.online ? 'bg-signal' : 'bg-danger'
                  }`}
                />
                {browserInfo.online ? 'Online' : 'Offline'} ·{' '}
                {browserInfo.protocol.replace(':', '').toUpperCase()}
              </span>
            </nav>
          </div>
        </div>

        <div
          id="top"
          className="mx-auto max-w-[1380px] px-[var(--space-shell-x)] py-[var(--space-shell-y)] space-y-[var(--space-gap)]"
        >
          {/* Focused Hero Title */}
          <header className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div className="space-y-1">
              <h1 className="text-[var(--text-hero)] font-semibold tracking-tight leading-[1.08] text-ink">
                LAN, Wi-Fi &amp; Bufferbloat Telemetry Lab
              </h1>
              <p className="text-sm text-ink-muted max-w-[74ch]">
                Read-only diagnostics for <strong className="font-medium text-ink">JioRouter AX6000 (JIDU6J01)</strong> and any OpenWrt router: measure local hop latency, RFC jitter, download/upload throughput, <strong className="font-medium text-ink">A+ to F bufferbloat rank</strong>, and DNS consistency.
              </p>
            </div>
          </header>

          {/* Dedicated Control Workbench Bar (Mobile, Tablet Portrait/Landscape & Desktop Ready) */}
          <section
            id="live-suite"
            aria-label="Test configuration and controls"
            className="scroll-mt-20 rounded-xl border border-border bg-surface p-[var(--space-panel)] space-y-3.5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-start">
              <label className="lg:col-span-3 flex flex-col gap-1.5 text-xs font-medium text-ink-muted">
                <span>Gateway Preset</span>
                <select
                  aria-label="Gateway preset"
                  value={
                    LAN_PRESETS.some((p) => p.url === lanTarget) ? lanTarget : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setLanTarget(e.target.value)
                  }}
                  disabled={isRunning}
                  className="field-focus min-h-11 w-full rounded-lg border border-border bg-canvas/60 px-3 text-base sm:text-xs font-mono text-ink focus:border-signal disabled:opacity-60"
                >
                  {LAN_PRESETS.map((p) => (
                    <option key={p.url} value={p.url}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom Gateway URL</option>
                </select>
              </label>

              <div className="lg:col-span-4 flex flex-col gap-1.5">
                <label
                  htmlFor="lan-target-input"
                  className="text-xs font-medium text-ink-muted"
                >
                  Target Router URL (LAN Hop Probe)
                </label>
                <input
                  id="lan-target-input"
                  type="url"
                  value={lanTarget}
                  onChange={(e) => setLanTarget(e.target.value)}
                  disabled={isRunning}
                  aria-invalid={!lanValidation.valid}
                  placeholder="http://192.168.1.1"
                  className={`field-focus min-h-11 w-full rounded-lg border bg-canvas/60 px-3 text-base sm:text-xs font-mono text-ink disabled:opacity-60 ${
                    lanValidation.valid
                      ? 'border-border focus:border-signal'
                      : 'border-danger focus:border-danger'
                  }`}
                />
                {lanValidation.error ? (
                  <p className="text-[11px] font-medium text-danger-ink">
                    {lanValidation.error}
                  </p>
                ) : null}
              </div>

              <div className="lg:col-span-2 flex flex-col gap-1.5">
                <label
                  htmlFor={isCustomPlan ? 'custom-plan-input' : 'plan-select'}
                  className="text-xs font-medium text-ink-muted"
                >
                  ISP Plan Ceiling
                </label>
                {isCustomPlan ? (
                  <div className="flex gap-1.5">
                    <input
                      id="custom-plan-input"
                      type="text"
                      inputMode="decimal"
                      value={planInputText}
                      onChange={(e) => setPlanInputText(e.target.value)}
                      disabled={isRunning}
                      aria-invalid={!planValidation.valid}
                      aria-label="Custom ISP plan speed in Mbps"
                      placeholder="e.g. 150"
                      className={`field-focus min-h-11 w-full rounded-lg border bg-canvas/60 px-2.5 text-base sm:text-xs font-mono text-ink disabled:opacity-60 tabular ${
                        planValidation.valid
                          ? 'border-border focus:border-signal'
                          : 'border-danger focus:border-danger'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => {
                        setIsCustomPlan(false)
                        setPlanInputText('150')
                      }}
                      className="btn-tactile min-h-11 shrink-0 rounded-lg border border-border bg-canvas px-2.5 text-xs text-ink-muted hover:text-ink"
                    >
                      Presets
                    </button>
                  </div>
                ) : (
                  <select
                    id="plan-select"
                    aria-label="ISP plan speed"
                    value={
                      PLAN_OPTIONS.includes(effectivePlanMbps as (typeof PLAN_OPTIONS)[number])
                        ? String(effectivePlanMbps)
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value === 'custom') {
                        setIsCustomPlan(true)
                      } else {
                        setPlanInputText(e.target.value)
                      }
                    }}
                    disabled={isRunning}
                    className="field-focus min-h-11 w-full rounded-lg border border-border bg-canvas/60 px-3 text-base sm:text-xs font-mono text-ink focus:border-signal disabled:opacity-60 tabular"
                  >
                    {PLAN_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m} Mbps
                      </option>
                    ))}
                    <option value="custom">Custom Mbps…</option>
                  </select>
                )}
                {isCustomPlan && planValidation.error ? (
                  <p className="text-[11px] font-medium text-danger-ink">
                    {planValidation.error}
                  </p>
                ) : null}
              </div>

              <div className="lg:col-span-3 flex flex-col gap-1.5">
                <span className="hidden lg:block text-xs font-medium text-transparent select-none">
                  Action
                </span>
                {isRunning ? (
                  <button
                    type="button"
                    onClick={stopTest}
                    className="btn-tactile inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-danger/40 bg-danger-soft px-4 text-xs font-semibold text-danger-ink hover:bg-danger/15"
                  >
                    <Stop size={15} weight="fill" />
                    Stop Running Test
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canRunFull}
                    onClick={() => runStage('full')}
                    className="btn-tactile inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 text-xs font-semibold text-surface hover:bg-ink/90 disabled:opacity-45"
                  >
                    <Play size={14} weight="fill" />
                    Run Full Suite
                  </button>
                )}
              </div>
            </div>

            {/* Live Status + Individual Stage Toolbar */}
            <div className="flex flex-col gap-2.5 border-t border-border pt-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    isRunning
                      ? 'bg-signal animate-pulse'
                      : phase === 'complete'
                        ? 'bg-signal'
                        : phase === 'aborted'
                          ? 'bg-warn'
                          : 'bg-border-strong'
                  }`}
                />
                <p className="text-xs font-medium text-ink truncate">
                  {PHASE_LABEL[phase]}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'lan', label: '1. LAN Hop', blocked: !lanValidation.valid },
                    { id: 'ping', label: '2. Idle Ping', blocked: false },
                    { id: 'download', label: '3. Download', blocked: false },
                    { id: 'upload', label: '4. Upload', blocked: false },
                    { id: 'dns', label: '5. DNS', blocked: false },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    disabled={isRunning || btn.blocked}
                    onClick={() => runStage(btn.id)}
                    className={`btn-tactile min-h-10 sm:min-h-9 rounded-md border px-2.5 text-xs sm:text-[11px] font-medium ${
                      phase === btn.id
                        ? 'border-signal bg-signal-soft text-signal-ink'
                        : 'border-border bg-canvas text-ink-muted hover:border-border-strong hover:text-ink'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Primary Asymmetric Grid (1 col mobile/tablet portrait, 12-col split on tablet landscape/desktop) */}
          <main className="grid grid-cols-1 lg:grid-cols-12 gap-[var(--space-gap)] items-start">
            {/* Left 8 Cols: Unified Instrument Telemetry Stage + Waveform Latency Comparison + Breakdown */}
            <div className="lg:col-span-8 space-y-[var(--space-gap)] min-w-0">
              <motion.section
                aria-label="Live telemetry readout and chart"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
                className="rounded-xl border border-border bg-surface p-[var(--space-panel)] space-y-4"
              >
                {/* Unified Hairline-Divided Instrument Readout Strip */}
                <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border rounded-lg border border-border bg-canvas/45">
                  <div className="p-3.5 min-w-0">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Download</span>
                      <ArrowDown size={14} weight="bold" className="text-signal" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-[var(--text-kpi)] font-semibold tracking-tight text-ink tabular">
                        {displayDlMbps !== null ? displayDlMbps.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-mono text-ink-subtle">Mbps</span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-subtle tabular truncate">
                      {downloadResult
                        ? downloadResult.rateLimited
                          ? 'Edge 429 limit · retry in 30s'
                          : `Peak ${downloadResult.peakMbps} · ${Math.round((downloadResult.mbps / effectivePlanMbps) * 100)}% of plan`
                        : `Target ${effectivePlanMbps} Mbps`}
                    </p>
                  </div>

                  <div className="p-3.5 min-w-0">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Upload</span>
                      <ArrowUp size={14} weight="bold" className="text-ink" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-[var(--text-kpi)] font-semibold tracking-tight text-ink tabular">
                        {displayUlMbps !== null ? displayUlMbps.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-mono text-ink-subtle">Mbps</span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-subtle tabular truncate">
                      {uploadResult
                        ? uploadResult.mbps < effectivePlanMbps * 0.72
                          ? `Remote PoP cap · Loaded ${uploadResult.loadedPing.medianMs} ms`
                          : `Peak ${uploadResult.peakMbps} · Loaded ${uploadResult.loadedPing.medianMs} ms`
                        : 'Remote HTTPS XHR (~75–90 cap)'}
                    </p>
                  </div>

                  <div className="p-3.5 min-w-0">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Unloaded &amp; Jitter</span>
                      <WifiHigh size={14} weight="bold" className="text-signal" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-[var(--text-kpi)] font-semibold tracking-tight text-ink tabular">
                        {idlePing ? idlePing.medianMs.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-mono text-ink-subtle">ms</span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-subtle tabular truncate">
                      {idlePing
                        ? `Jitter ${idlePing.jitterMs} ms · RFC ${idlePing.rfcJitterMs} ms`
                        : '24 unloaded probes'}
                    </p>
                  </div>

                  <div className="p-3.5 min-w-0">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Bufferbloat Grade</span>
                      <Gauge size={14} weight="bold" className="text-warn" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span
                        className={`font-mono text-[var(--text-grade)] leading-none font-semibold tracking-tight tabular ${gradeColorClass}`}
                      >
                        {bloatInfo ? bloatInfo.grade : '—'}
                      </span>
                      <span className="text-xs font-mono text-ink-subtle tabular">
                        {displayLoadedDelta !== null
                          ? liveLoadedPingMs !== null
                            ? `${displayLoadedDelta} ms`
                            : `+${displayLoadedDelta} ms`
                          : '+Δ ms'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-subtle tabular truncate">
                      {bloatInfo
                        ? `DL +${bloatInfo.dlBloatMs} · UL +${bloatInfo.ulBloatMs} ms`
                        : 'Worst loaded delta'}
                    </p>
                  </div>
                </div>

                {/* Waveform-Style 3-Phase Latency & Real-Time Use-Case Suitability Strip */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-lg border border-border bg-canvas/35 p-3.5">
                  <div className="md:col-span-5 space-y-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Unloaded vs Loaded Latency
                    </h2>
                    <div className="grid grid-cols-3 gap-2 font-mono tabular text-xs">
                      <div className="rounded-md border border-border bg-surface p-2">
                        <div className="text-[10px] font-sans text-ink-muted">Unloaded</div>
                        <div className="mt-0.5 font-semibold text-ink">
                          {idlePing ? `${idlePing.medianMs} ms` : '—'}
                        </div>
                      </div>
                      <div className="rounded-md border border-border bg-surface p-2">
                        <div className="text-[10px] font-sans text-ink-muted">DL Active</div>
                        <div className="mt-0.5 font-semibold text-ink">
                          {downloadResult
                            ? `+${Math.max(0, Math.round((downloadResult.loadedPing.medianMs - (idlePing?.medianMs ?? 0)) * 10) / 10)} ms`
                            : '—'}
                        </div>
                      </div>
                      <div className="rounded-md border border-border bg-surface p-2">
                        <div className="text-[10px] font-sans text-ink-muted">UL Active</div>
                        <div className="mt-0.5 font-semibold text-ink">
                          {uploadResult
                            ? `+${Math.max(0, Math.round((uploadResult.loadedPing.medianMs - (idlePing?.medianMs ?? 0)) * 10) / 10)} ms`
                            : '—'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-7 space-y-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Real-Time Quality Suitability
                    </h2>
                    <div className="grid grid-cols-2 gap-2">
                      {useCases.map((uc) => {
                        const badgeClass =
                          uc.status === 'Pass'
                            ? 'border-signal/30 bg-signal-soft text-signal-ink'
                            : uc.status === 'Fair'
                              ? 'border-warn/30 bg-warn-soft text-warn-ink'
                              : uc.status === 'Risk'
                                ? 'border-danger/30 bg-danger-soft text-danger-ink'
                                : 'border-border bg-surface-muted text-ink-muted'
                        return (
                          <div
                            key={uc.name}
                            className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 min-w-0"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[11.5px] font-medium text-ink">
                                {uc.name}
                              </div>
                              <div className="truncate font-mono text-[10px] text-ink-subtle tabular">
                                {uc.note}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${badgeClass}`}
                            >
                              {uc.status}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>

                {/* Live Chart */}
                <TelemetryChart
                  mode={chartMode}
                  onModeChange={setChartMode}
                  idleSamples={liveIdleSamples}
                  dlLoadedSamples={liveDlSamples}
                  ulLoadedSamples={liveUlSamples}
                  dlSeriesMbps={liveDlSeries}
                  ulSeriesMbps={liveUlSeries}
                  planMbps={effectivePlanMbps}
                />
              </motion.section>

              {/* Stage-by-Stage Breakdown (Responsive Cards on Mobile, Table on md+) */}
              <section
                aria-label="Stage-by-stage breakdown"
                className="rounded-xl border border-border bg-surface p-[var(--space-panel)]"
              >
                <h2 className="text-sm font-semibold tracking-tight text-ink mb-3">
                  Detailed Stage Telemetry
                </h2>

                {/* Mobile Stacked Layout */}
                <div className="space-y-2.5 md:hidden font-mono text-xs tabular">
                  <div className="rounded-lg border border-border bg-canvas/55 p-3 space-y-1">
                    <div className="font-sans font-semibold text-ink">LAN / Wi-Fi Hop</div>
                    <div className="text-ink-muted">
                      {lanResult?.summary
                        ? `Median ${lanResult.summary.medianMs} ms · Min/p95/Max ${lanResult.summary.minMs}/${lanResult.summary.p95Ms}/${lanResult.summary.maxMs} ms · Jitter ${lanResult.summary.jitterMs} ms`
                        : lanResult?.note ?? 'Pending'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/55 p-3 space-y-1">
                    <div className="font-sans font-semibold text-ink">Unloaded Internet Ping</div>
                    <div className="text-ink-muted">
                      {idlePing
                        ? `Median ${idlePing.medianMs} ms · Min/p95/Max ${idlePing.minMs}/${idlePing.p95Ms}/${idlePing.maxMs} ms · Jitter ${idlePing.jitterMs} ms`
                        : 'Pending'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/55 p-3 space-y-1">
                    <div className="font-sans font-semibold text-ink">Download + Loaded Ping</div>
                    <div className="text-ink-muted">
                      {downloadResult
                        ? `${downloadResult.mbps} Mbps · Loaded median ${downloadResult.loadedPing.medianMs} ms (p95 ${downloadResult.loadedPing.p95Ms} ms)`
                        : 'Pending'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/55 p-3 space-y-1">
                    <div className="font-sans font-semibold text-ink">Upload + Loaded Ping</div>
                    <div className="text-ink-muted">
                      {uploadResult
                        ? `${uploadResult.mbps} Mbps · Loaded median ${uploadResult.loadedPing.medianMs} ms (p95 ${uploadResult.loadedPing.p95Ms} ms)`
                        : 'Pending'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/55 p-3 space-y-1">
                    <div className="font-sans font-semibold text-ink">DNS-over-HTTPS</div>
                    <div className="text-ink-muted">
                      {dnsResults.length > 0
                        ? dnsResults
                            .map((d) => `${d.name}: ${d.avgMs ?? 'ERR'} ms`)
                            .join(' · ')
                        : 'Pending'}
                    </div>
                  </div>
                </div>

                {/* Tablet & Desktop Table Layout */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-[11px] font-medium text-ink-muted">
                        <th className="pb-2 pr-3">Diagnostic Stage</th>
                        <th className="pb-2 pr-3">Primary Metric</th>
                        <th className="pb-2 pr-3">Min / Median / p95 / Max</th>
                        <th className="pb-2">Jitter &amp; Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70 font-mono text-[11.5px] tabular">
                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-medium text-ink">
                          LAN / Wi-Fi Hop
                        </td>
                        <td className="py-2.5 pr-3 text-ink">
                          {lanResult?.summary ? `${lanResult.summary.medianMs} ms` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-ink-muted">
                          {lanResult?.summary
                            ? `${lanResult.summary.minMs} / ${lanResult.summary.medianMs} / ${lanResult.summary.p95Ms} / ${lanResult.summary.maxMs} ms`
                            : '—'}
                        </td>
                        <td className="py-2.5 font-sans text-ink-muted">
                          {lanResult
                            ? lanResult.status === 'ok' && lanResult.summary
                              ? `Jitter ${lanResult.summary.jitterMs} ms (RFC ${lanResult.summary.rfcJitterMs} ms) · ${lanResult.summary.lossPct}% loss`
                              : lanResult.note
                            : 'Pending'}
                        </td>
                      </tr>

                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-medium text-ink">
                          Unloaded Internet Ping
                        </td>
                        <td className="py-2.5 pr-3 text-ink">
                          {idlePing ? `${idlePing.medianMs} ms` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-ink-muted">
                          {idlePing
                            ? `${idlePing.minMs} / ${idlePing.medianMs} / ${idlePing.p95Ms} / ${idlePing.maxMs} ms`
                            : '—'}
                        </td>
                        <td className="py-2.5 font-sans text-ink-muted">
                          {idlePing
                            ? `Jitter ${idlePing.jitterMs} ms (RFC ${idlePing.rfcJitterMs} ms) · ${idlePing.lossPct}% loss`
                            : 'Pending'}
                        </td>
                      </tr>

                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-medium text-ink">
                          Download + Loaded Ping
                        </td>
                        <td className="py-2.5 pr-3 text-ink">
                          {downloadResult ? `${downloadResult.mbps} Mbps` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-ink-muted">
                          {downloadResult
                            ? `${downloadResult.loadedPing.minMs} / ${downloadResult.loadedPing.medianMs} / ${downloadResult.loadedPing.p95Ms} / ${downloadResult.loadedPing.maxMs} ms`
                            : '—'}
                        </td>
                        <td className="py-2.5 font-sans text-ink-muted">
                          {downloadResult
                            ? `Loaded jitter ${downloadResult.loadedPing.jitterMs} ms · Peak ${downloadResult.peakMbps} Mbps`
                            : 'Pending'}
                        </td>
                      </tr>

                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-medium text-ink">
                          Upload + Loaded Ping
                        </td>
                        <td className="py-2.5 pr-3 text-ink">
                          {uploadResult ? `${uploadResult.mbps} Mbps` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-ink-muted">
                          {uploadResult
                            ? `${uploadResult.loadedPing.minMs} / ${uploadResult.loadedPing.medianMs} / ${uploadResult.loadedPing.p95Ms} / ${uploadResult.loadedPing.maxMs} ms`
                            : '—'}
                        </td>
                        <td className="py-2.5 font-sans text-ink-muted">
                          {uploadResult
                            ? `Loaded jitter ${uploadResult.loadedPing.jitterMs} ms · Peak ${uploadResult.peakMbps} Mbps`
                            : 'Pending'}
                        </td>
                      </tr>

                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-medium text-ink">
                          DNS-over-HTTPS Lookup
                        </td>
                        <td className="py-2.5 pr-3 text-ink">
                          {dnsResults.length > 0
                            ? dnsResults
                                .map((d) => (d.avgMs !== null ? `${d.avgMs} ms` : 'ERR'))
                                .join(' · ')
                            : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-ink-muted">
                          {dnsResults.length > 0
                            ? dnsResults
                                .map((d) =>
                                  d.minMs !== null && d.maxMs !== null
                                    ? `${d.minMs}–${d.maxMs} ms`
                                    : '—',
                                )
                                .join(' · ')
                            : '—'}
                        </td>
                        <td className="py-2.5 font-sans text-ink-muted">
                          {dnsResults.length > 0
                            ? 'Cloudflare (1.1.1.1) & Google (8.8.8.8)'
                            : 'Pending'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Right 4 Cols (2 cols on Tablet Portrait, 1 col right sidebar on lg+): Insights + SQM CAKE + Client Context */}
            <aside className="lg:col-span-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-[var(--space-gap)] min-w-0">
              {/* Live Quality Findings & Suggestions */}
              <div className="rounded-xl border border-border bg-surface p-[var(--space-panel)] space-y-3">
                <h2 className="text-sm font-semibold tracking-tight text-ink">
                  Automated Quality Insights
                </h2>

                {insights.length === 0 ? (
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Run tests to generate live, measurement-backed insights for Wi-Fi hop jitter, throughput vs plan ceiling, bufferbloat rank, and SQM tuning.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {insights.map((item) => {
                      const boxStyle =
                        item.severity === 'good'
                          ? 'border-signal/25 bg-signal-soft/60'
                          : item.severity === 'warn'
                            ? 'border-warn/30 bg-warn-soft/70'
                            : 'border-danger/30 bg-danger-soft/70'
                      const Icon = item.severity === 'good' ? CheckCircle : WarningCircle
                      const iconColor =
                        item.severity === 'good'
                          ? 'text-signal'
                          : item.severity === 'warn'
                            ? 'text-warn-ink'
                            : 'text-danger'

                      return (
                        <div key={item.id} className={`rounded-lg border p-3 ${boxStyle}`}>
                          <div className="flex items-start gap-2">
                            <Icon size={15} weight="bold" className={`mt-0.5 shrink-0 ${iconColor}`} />
                            <div className="space-y-1 min-w-0">
                              <h3 className="text-xs font-semibold text-ink">{item.title}</h3>
                              <p className="text-[11.5px] leading-relaxed text-ink-muted">
                                {item.detail}
                              </p>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Read-Only Expected Speed & Bufferbloat Benchmarks (No Config Changes) */}
              <div className="rounded-xl border border-border bg-surface p-[var(--space-panel)] space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-signal-ink">
                  <Gauge size={15} weight="bold" className="text-signal" />
                  Speed vs. Bloat Reference ({effectivePlanMbps} Mbps Plan)
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-border bg-canvas/60 px-3 py-2.5">
                    <div className="text-[11px] font-medium text-ink-muted">Raw Line (SQM Off)</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-ink tabular">
                      {round1(effectivePlanMbps * 0.93)}–{round1(effectivePlanMbps * 1.01)} Mbps
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-ink-subtle tabular">
                      ~{round1((effectivePlanMbps * 0.93) / 8)}–{round1((effectivePlanMbps * 1.01) / 8)} MB/s · Grade B/C bloat
                    </div>
                  </div>
                  <div className="rounded-lg border border-signal/25 bg-signal-soft/30 px-3 py-2.5">
                    <div className="text-[11px] font-medium text-signal-ink">Shaped CAKE (A / A+)</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-ink tabular">
                      {round1(effectivePlanMbps * 0.81)}–{round1(effectivePlanMbps * 0.88)} Mbps
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-ink-subtle tabular">
                      ~{round1((effectivePlanMbps * 0.81) / 8)}–{round1((effectivePlanMbps * 0.88) / 8)} MB/s · +1–5 ms bloat
                    </div>
                  </div>
                </div>

                <p className="text-[11.5px] leading-relaxed text-ink-muted">
                  Strictly read-only diagnostic benchmarks—nothing on this site modifies your router configuration. Remote browser HTTPS upload (<code className="font-mono text-ink">/__up</code>) commonly plateaus around ~75–90 Mbps; use a local ISP Speedtest server for full upstream speed.
                </p>
              </div>

              {/* Client & Hosting Info */}
              <div className="md:col-span-2 lg:col-span-1 rounded-xl border border-border bg-surface p-[var(--space-panel)] space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Globe size={15} weight="bold" className="text-signal" />
                  Client Link Context
                </div>

                <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-border bg-canvas/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">Effective Type</dt>
                    <dd className="mt-0.5 font-mono font-medium text-ink">
                      {browserInfo.effectiveType}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">CPU Threads</dt>
                    <dd className="mt-0.5 font-mono font-medium text-ink tabular">
                      {browserInfo.cores}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">Est. Downlink</dt>
                    <dd className="mt-0.5 font-mono font-medium text-ink tabular">
                      {browserInfo.downlinkMbps !== null
                        ? `${browserInfo.downlinkMbps} Mbps`
                        : '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-canvas/60 px-3 py-2">
                    <dt className="text-[11px] text-ink-muted">Est. RTT</dt>
                    <dd className="mt-0.5 font-mono font-medium text-ink tabular">
                      {browserInfo.rttMs !== null ? `${browserInfo.rttMs} ms` : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-lg border border-border bg-surface-muted/70 p-3 text-xs text-ink-muted space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-ink">
                    <Cpu size={14} weight="bold" className="text-signal" />
                    Browser Probe Methodology
                  </div>
                  <p className="leading-relaxed">
                    Latency probes use an isolated <code className="font-mono text-ink">cloudflare-dns.com</code> HTTP/2 connection separate from <code className="font-mono text-ink">speed.cloudflare.com</code> streams. Remote HTTPS upload (<code className="font-mono text-ink">/__up</code>) may plateau around ~75–90 Mbps even on 150 Mbps fiber; test local Speedtest.net for peak ISP upload.
                  </p>
                </div>
              </div>
            </aside>
          </main>

          {/* Complete Universal LAN/Wi-Fi Test Matrix */}
          <LanWifiChecklist
            lanResult={lanResult}
            idlePing={idlePing}
            downloadResult={downloadResult}
            uploadResult={uploadResult}
            dnsResults={dnsResults}
            bloatInfo={bloatInfo}
            planMbps={effectivePlanMbps}
          />

          {/* Bufferbloat Ranking, SQM, CAKE & FAQ Section */}
          <BufferbloatFaq currentGrade={bloatInfo?.grade ?? null} />
        </div>
      </div>
    </MotionConfig>
  )
}

export default App

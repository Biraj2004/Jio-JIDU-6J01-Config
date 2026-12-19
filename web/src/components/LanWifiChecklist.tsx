import { CheckCircle, Clock, ShieldCheck, WarningCircle } from '@phosphor-icons/react'
import type {
  BufferbloatGrade,
  DnsResolverMetric,
  LanHopResult,
  PingSummary,
  ThroughputResult,
} from '../lib/networkTests'

interface LanWifiChecklistProps {
  lanResult: LanHopResult | null
  idlePing: PingSummary | null
  downloadResult: ThroughputResult | null
  uploadResult: ThroughputResult | null
  dnsResults: DnsResolverMetric[]
  bloatInfo: { grade: BufferbloatGrade; worstBloatMs: number } | null
  planMbps: number
}

interface ChecklistRow {
  id: string
  testName: string
  whatItChecks: string
  targetThreshold: string
  status: 'pass' | 'warn' | 'fail' | 'pending'
  measuredText: string
}

export function LanWifiChecklist({
  lanResult,
  idlePing,
  downloadResult,
  uploadResult,
  dnsResults,
  bloatInfo,
  planMbps,
}: LanWifiChecklistProps) {
  const dnsOk = dnsResults.filter((d) => d.status === 'ok')
  const dnsAvg =
    dnsOk.length > 0
      ? Math.round((dnsOk.reduce((a, b) => a + (b.avgMs ?? 0), 0) / dnsOk.length) * 10) / 10
      : null

  const rows: ChecklistRow[] = [
    {
      id: 'lan-hop',
      testName: '1. LAN / Wi-Fi Hop Latency & Jitter',
      whatItChecks:
        'Probes your local router gateway IP to isolate wireless airtime jitter and wall-attenuation spikes before traffic ever touches your ISP.',
      targetThreshold: 'Median < 6 ms · Jitter < 4 ms · 0% loss',
      status:
        lanResult === null
          ? 'pending'
          : lanResult.status === 'ok' && lanResult.summary
            ? lanResult.summary.medianMs <= 8 && lanResult.summary.jitterMs <= 5
              ? 'pass'
              : 'warn'
            : 'warn',
      measuredText:
        lanResult === null
          ? 'Pending test'
          : lanResult.status === 'ok' && lanResult.summary
            ? `${lanResult.summary.medianMs} ms median · ${lanResult.summary.jitterMs} ms jitter`
            : lanResult.status === 'blocked-mixed-content'
              ? 'HTTPS mixed-content block (test on http://)'
              : 'Gateway unreachable',
    },
    {
      id: 'idle-ping',
      testName: '2. Idle Internet Ping & RFC Jitter',
      whatItChecks:
        'Fires 24 uncached edge probes to measure baseline path latency, p95 tail spikes, RFC-3550 jitter, and packet drops.',
      targetThreshold: 'Jitter < 10 ms · Loss 0%',
      status:
        idlePing === null
          ? 'pending'
          : idlePing.lossPct > 0
            ? 'fail'
            : idlePing.jitterMs <= 12
              ? 'pass'
              : 'warn',
      measuredText:
        idlePing === null
          ? 'Pending test'
          : `${idlePing.medianMs} ms median · ${idlePing.jitterMs} ms jitter · ${idlePing.lossPct}% loss`,
    },
    {
      id: 'throughput',
      testName: '3. Download & Upload Saturation',
      whatItChecks: `Runs multi-stream payload transfers to check whether your LAN/Wi-Fi delivers the full capacity of your ${planMbps} Mbps plan.`,
      targetThreshold: `>= 85% of ${planMbps} Mbps plan`,
      status:
        downloadResult === null || uploadResult === null
          ? 'pending'
          : downloadResult.mbps >= planMbps * 0.85
            ? 'pass'
            : downloadResult.mbps >= planMbps * 0.6
              ? 'warn'
              : 'fail',
      measuredText:
        downloadResult === null && uploadResult === null
          ? 'Pending test'
          : `${downloadResult ? `${downloadResult.mbps} Mbps down` : '—'} · ${
              uploadResult ? `${uploadResult.mbps} Mbps up` : '—'
            }`,
    },
    {
      id: 'bufferbloat',
      testName: '4. Loaded Latency & Bufferbloat (Gaming + Stream)',
      whatItChecks:
        'Samples ping DURING simultaneous download & upload saturation to reveal queue bloat that spikes game ping while streaming.',
      targetThreshold: 'Bloat +Δ < 15 ms (Grade A / A+)',
      status:
        bloatInfo === null
          ? 'pending'
          : bloatInfo.worstBloatMs < 15
            ? 'pass'
            : bloatInfo.worstBloatMs < 50
              ? 'warn'
              : 'fail',
      measuredText:
        bloatInfo === null
          ? 'Run Download & Upload tests'
          : `Grade ${bloatInfo.grade} (+${bloatInfo.worstBloatMs} ms max bloat)`,
    },
    {
      id: 'dns',
      testName: '5. DNS Resolution Consistency',
      whatItChecks:
        'Benchmarks uncached DNS-over-HTTPS query times against Cloudflare and Google resolvers for snappy browsing and matchmaking.',
      targetThreshold: 'Avg < 65 ms · All resolvers OK',
      status:
        dnsResults.length === 0
          ? 'pending'
          : dnsOk.length === dnsResults.length && (dnsAvg ?? 999) < 85
            ? 'pass'
            : dnsOk.length > 0
              ? 'warn'
              : 'fail',
      measuredText:
        dnsResults.length === 0
          ? 'Pending test'
          : dnsAvg !== null
            ? `${dnsAvg} ms avg (${dnsOk.length}/${dnsResults.length} OK)`
            : 'Resolvers failed',
    },
    {
      id: 'rf-physical',
      testName: '6. Physical Link, Channel Width & DFS Audit (On Router)',
      whatItChecks:
        'Verify inside your router admin that Ethernet ports negotiate 1 Gbps (not 10/100 Mbps), 2.4 GHz uses 20 MHz (Ch 1/6/11), 5 GHz avoids DFS drops, and no two devices share a MAC.',
      targetThreshold: '1 Gbps Full · 20 MHz (2.4G) · Non-DFS (5G)',
      status: 'pending',
      measuredText: 'Inspect in router admin UI / CLI',
    },
  ]

  return (
    <section
      id="test-matrix"
      aria-labelledby="checklist-heading"
      className="scroll-mt-20 rounded-xl border border-border bg-surface p-[var(--space-panel)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3.5 mb-4">
        <div>
          <h2
            id="checklist-heading"
            className="text-[var(--text-title)] font-semibold tracking-tight text-ink"
          >
            Essential LAN &amp; Wi-Fi Diagnostic Matrix
          </h2>
          <p className="text-xs text-ink-muted mt-0.5 max-w-[72ch]">
            All five browser telemetry checks update live as tests complete; item #6 is a quick router-side physical verification.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-ink-muted">
          <ShieldCheck size={14} weight="bold" className="text-signal" />
          100% Live Browser Measurements
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {rows.map((row) => {
          const badgeStyle =
            row.status === 'pass'
              ? 'bg-signal-soft text-signal-ink border-signal/25'
              : row.status === 'warn'
                ? 'bg-warn-soft text-warn-ink border-warn/30'
                : row.status === 'fail'
                  ? 'bg-danger-soft text-danger-ink border-danger/30'
                  : 'bg-surface-muted text-ink-muted border-border'

          const StatusIcon =
            row.status === 'pass'
              ? CheckCircle
              : row.status === 'pending'
                ? Clock
                : WarningCircle

          return (
            <article
              key={row.id}
              className="rounded-lg border border-border bg-canvas/55 p-3.5 flex flex-col justify-between gap-2.5 min-w-0"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">{row.testName}</h3>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular ${badgeStyle}`}
                  >
                    <StatusIcon size={12} weight="bold" />
                    {row.status === 'pass'
                      ? 'Healthy'
                      : row.status === 'warn'
                        ? 'Review'
                        : row.status === 'fail'
                          ? 'Issue'
                          : row.id === 'rf-physical'
                            ? 'Manual'
                            : 'Pending'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {row.whatItChecks}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/80 pt-2 text-[11px]">
                <span className="font-mono text-ink-subtle tabular">
                  Target: {row.targetThreshold}
                </span>
                <span className="font-mono font-medium text-ink tabular">
                  {row.measuredText}
                </span>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

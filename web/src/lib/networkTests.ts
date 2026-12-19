export interface PingSummary {
  samples: number[]
  minMs: number
  medianMs: number
  avgMs: number
  p95Ms: number
  maxMs: number
  jitterMs: number
  rfcJitterMs: number
  lossPct: number
  handshakeMs?: number
}

export interface LanHopResult {
  target: string
  status: 'ok' | 'unreachable' | 'blocked-mixed-content'
  note: string
  summary: PingSummary | null
}

export interface ThroughputProgress {
  phase: 'download' | 'upload'
  currentMbps: number
  peakMbps: number
  loadedPingMs: number | null
  elapsedPct: number
  seriesMbps: number[]
  loadedSamples: number[]
}

export interface ThroughputResult {
  mbps: number
  peakMbps: number
  totalBytes: number
  durationMs: number
  seriesMbps: number[]
  loadedPing: PingSummary
  rateLimited?: boolean
}

export interface DnsResolverMetric {
  name: string
  avgMs: number | null
  minMs: number | null
  maxMs: number | null
  status: 'ok' | 'failed'
}

export interface BrowserLinkInfo {
  effectiveType: string
  downlinkMbps: number | null
  rttMs: number | null
  saveData: boolean
  protocol: string
  online: boolean
  cores: number
}

export type BufferbloatGrade = 'A+' | 'A' | 'B' | 'C' | 'D' | 'F'

export interface BufferbloatTier {
  grade: BufferbloatGrade
  thresholdLabel: string
  summary: string
}

export const BUFFERBLOAT_TIERS: readonly BufferbloatTier[] = [
  { grade: 'A+', thresholdLabel: '< 5 ms', summary: 'Imperceptible added latency under load' },
  { grade: 'A', thresholdLabel: '5 – < 15 ms', summary: 'Excellent for competitive gaming & calls' },
  { grade: 'B', thresholdLabel: '15 – < 30 ms', summary: 'Good; minor delay under saturation' },
  { grade: 'C', thresholdLabel: '30 – < 60 ms', summary: 'Moderate bloat; voice/FPS may jitter' },
  { grade: 'D', thresholdLabel: '60 – < 200 ms', summary: 'High bloat; noticeable lag under load' },
  { grade: 'F', thresholdLabel: '>= 200 ms', summary: 'Severe bloat; SQM (CAKE) needed' },
]

export interface UseCaseAssessment {
  name: string
  status: 'Pass' | 'Fair' | 'Risk' | 'Pending'
  note: string
}

export interface DiagnosticInsight {
  id: string
  severity: 'good' | 'warn' | 'bad'
  title: string
  detail: string
}

const CF_PROBE_URL = 'https://cloudflare-dns.com/dns-query?name=one.one.one.one&type=A'
const CF_DOWN_URL = 'https://speed.cloudflare.com/__down?bytes=25000000'
const CF_UP_URL = 'https://speed.cloudflare.com/__up'

export function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function waitMs(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function summarizeSamples(
  samples: number[],
  failures: number,
  handshakeMs?: number,
): PingSummary {
  const total = samples.length + failures
  const lossPct = total > 0 ? round1((failures / total) * 100) : 0
  if (samples.length === 0) {
    return {
      samples: [],
      minMs: 0,
      medianMs: 0,
      avgMs: 0,
      p95Ms: 0,
      maxMs: 0,
      jitterMs: 0,
      rfcJitterMs: 0,
      lossPct,
      handshakeMs,
    }
  }
  const sorted = [...samples].sort((a, b) => a - b)
  const sum = samples.reduce((acc, v) => acc + v, 0)
  const mid = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))

  let deltaSum = 0
  let rfcJ = 0
  for (let i = 1; i < samples.length; i++) {
    const d = Math.abs(samples[i] - samples[i - 1])
    deltaSum += d
    rfcJ += (d - rfcJ) / 16
  }
  const jitterMs = samples.length > 1 ? deltaSum / (samples.length - 1) : 0

  return {
    samples,
    minMs: round1(sorted[0]),
    medianMs: round1(median),
    avgMs: round1(sum / samples.length),
    p95Ms: round1(sorted[p95Index]),
    maxMs: round1(sorted[sorted.length - 1]),
    jitterMs: round1(jitterMs),
    rfcJitterMs: round1(rfcJ),
    lossPct,
    handshakeMs: handshakeMs !== undefined ? round1(handshakeMs) : undefined,
  }
}

async function singleFetchProbe(
  url: string,
  mode: RequestMode,
  timeoutMs: number,
  outerSignal: AbortSignal,
  headers?: Record<string, string>,
): Promise<number | null> {
  const ctrl = new AbortController()
  const onOuterAbort = () => ctrl.abort()
  outerSignal.addEventListener('abort', onOuterAbort, { once: true })
  const timeout = window.setTimeout(() => ctrl.abort(), timeoutMs)
  const sep = url.includes('?') ? '&' : '?'
  const target = `${url}${sep}_t=${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const start = performance.now()
  try {
    await fetch(target, {
      method: 'GET',
      mode,
      headers,
      cache: 'no-store',
      signal: ctrl.signal,
    })
    return performance.now() - start
  } catch (err) {
    if (outerSignal.aborted) {
      throw err
    }
    return null
  } finally {
    window.clearTimeout(timeout)
    outerSignal.removeEventListener('abort', onOuterAbort)
  }
}

export async function measureLanHop(
  targetUrl: string,
  signal: AbortSignal,
  onSample?: (samples: number[]) => void,
): Promise<LanHopResult> {
  const cleanTarget = targetUrl.trim().replace(/\/+$/, '')
  if (!cleanTarget) {
    return {
      target: '',
      status: 'unreachable',
      note: 'Enter a valid http:// or https:// router gateway URL.',
      summary: null,
    }
  }
  if (
    window.location.protocol === 'https:' &&
    cleanTarget.toLowerCase().startsWith('http://')
  ) {
    return {
      target: cleanTarget,
      status: 'blocked-mixed-content',
      note: 'Served over HTTPS: browsers block http:// LAN probes (mixed-content). Run locally via http:// or probe an https:// gateway.',
      summary: null,
    }
  }

  const warmup = await singleFetchProbe(cleanTarget, 'no-cors', 1800, signal)
  if (warmup === null) {
    return {
      target: cleanTarget,
      status: 'unreachable',
      note: 'No response within 1.8 s. Verify the gateway IP, subnet reachability, or untrusted local HTTPS certificate.',
      summary: null,
    }
  }

  const samples: number[] = []
  let failures = 0
  for (let i = 0; i < 15; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const rtt = await singleFetchProbe(cleanTarget, 'no-cors', 1500, signal)
    if (rtt === null) {
      failures++
    } else {
      samples.push(round1(rtt))
      onSample?.([...samples])
    }
    await waitMs(60, signal)
  }

  return {
    target: cleanTarget,
    status: samples.length > 0 ? 'ok' : 'unreachable',
    note:
      samples.length > 0
        ? '15 local HTTP timing probes completed.'
        : 'All LAN probes timed out.',
    summary: summarizeSamples(samples, failures, warmup),
  }
}

export async function measureIdlePing(
  signal: AbortSignal,
  onSample?: (samples: number[]) => void,
): Promise<PingSummary> {
  const probeHeaders = { Accept: 'application/dns-json' }
  const warmup = await singleFetchProbe(CF_PROBE_URL, 'cors', 3500, signal, probeHeaders)
  const samples: number[] = []
  let failures = 0

  for (let i = 0; i < 24; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const rtt = await singleFetchProbe(CF_PROBE_URL, 'cors', 3000, signal, probeHeaders)
    if (rtt === null) {
      failures++
    } else {
      samples.push(round1(rtt))
      onSample?.([...samples])
    }
    await waitMs(55, signal)
  }

  return summarizeSamples(samples, failures, warmup ?? undefined)
}

export async function measureDownloadWithLoad(
  signal: AbortSignal,
  onProgress: (p: ThroughputProgress) => void,
): Promise<ThroughputResult> {
  const durationTargetMs = 7600
  const warmupMs = 700
  const loadCtrl = new AbortController()
  const onOuterAbort = () => loadCtrl.abort()
  signal.addEventListener('abort', onOuterAbort, { once: true })

  let totalBytes = 0
  let steadyBytes = 0
  let steadyStart = 0
  let peakMbps = 0
  const startTime = performance.now()
  const seriesMbps: number[] = []
  const loadedSamples: number[] = []
  let pingFailures = 0
  let rateLimited = false

  const stopTimer = window.setTimeout(() => loadCtrl.abort(), durationTargetMs)

  const streamWorker = async (workerId: number) => {
    while (!loadCtrl.signal.aborted) {
      try {
        const res = await fetch(
          `${CF_DOWN_URL}&w=${workerId}&_t=${Date.now()}`,
          { cache: 'no-store', signal: loadCtrl.signal },
        )
        if (res.status === 429) {
          rateLimited = true
          break
        }
        if (!res.ok) break
        const reader = res.body?.getReader()
        if (!reader) break
        while (!loadCtrl.signal.aborted) {
          const { done, value } = await reader.read()
          if (done) break
          const len = value?.byteLength ?? 0
          totalBytes += len
          if (performance.now() - startTime >= warmupMs) {
            if (steadyStart === 0) steadyStart = performance.now()
            steadyBytes += len
          }
        }
      } catch {
        break
      }
    }
  }

  const pingSampler = async () => {
    const probeHeaders = { Accept: 'application/dns-json' }
    while (!loadCtrl.signal.aborted) {
      const rtt = await singleFetchProbe(
        CF_PROBE_URL,
        'cors',
        2500,
        loadCtrl.signal,
        probeHeaders,
      ).catch(() => null)
      if (loadCtrl.signal.aborted) break
      if (rtt === null) {
        pingFailures++
      } else {
        loadedSamples.push(round1(rtt))
      }
      await waitMs(210, loadCtrl.signal).catch(() => undefined)
    }
  }

  const ticker = window.setInterval(() => {
    const now = performance.now()
    const elapsed = now - startTime
    const activeMs = steadyStart > 0 ? Math.max(250, now - steadyStart) : Math.max(250, elapsed)
    const activeBytes = steadyStart > 0 ? steadyBytes : totalBytes
    const mbps = round1((activeBytes * 8) / (activeMs / 1000) / 1_000_000)
    if (mbps > peakMbps && elapsed >= warmupMs) peakMbps = mbps
    seriesMbps.push(mbps)
    onProgress({
      phase: 'download',
      currentMbps: mbps,
      peakMbps,
      loadedPingMs: loadedSamples.length > 0 ? loadedSamples[loadedSamples.length - 1] : null,
      elapsedPct: Math.min(100, Math.round((elapsed / durationTargetMs) * 100)),
      seriesMbps: [...seriesMbps],
      loadedSamples: [...loadedSamples],
    })
  }, 210)

  try {
    await Promise.all([
      streamWorker(1),
      streamWorker(2),
      streamWorker(3),
      pingSampler(),
    ])
  } finally {
    window.clearTimeout(stopTimer)
    window.clearInterval(ticker)
    signal.removeEventListener('abort', onOuterAbort)
  }

  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

  const totalDuration = Math.max(300, performance.now() - (steadyStart || startTime))
  const finalBytes = steadyStart > 0 ? steadyBytes : totalBytes
  const mbps = round1((finalBytes * 8) / (totalDuration / 1000) / 1_000_000)

  return {
    mbps,
    peakMbps: Math.max(peakMbps, mbps),
    totalBytes,
    durationMs: Math.round(performance.now() - startTime),
    seriesMbps: seriesMbps.length > 0 ? seriesMbps : [mbps],
    loadedPing: summarizeSamples(loadedSamples, pingFailures),
    rateLimited,
  }
}

function buildRandomChunk(bytes: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(bytes))
  const step = 65536
  for (let i = 0; i < bytes; i += step) {
    const slice = buf.subarray(i, Math.min(i + step, bytes))
    crypto.getRandomValues(slice)
  }
  return buf
}

export async function measureUploadWithLoad(
  signal: AbortSignal,
  onProgress: (p: ThroughputProgress) => void,
): Promise<ThroughputResult> {
  const durationTargetMs = 7400
  const warmupMs = 800
  const chunkSize = 4 * 1_048_576 // 4 MiB per continuous XHR stream across 4 workers
  const payload = buildRandomChunk(chunkSize)

  const loadCtrl = new AbortController()
  const onOuterAbort = () => loadCtrl.abort()
  signal.addEventListener('abort', onOuterAbort, { once: true })

  let completedTotalBytes = 0
  let warmupBaselineBytes = -1
  let steadyStart = 0
  let peakMbps = 0
  let rateLimited = false
  const inFlightBytes = [0, 0, 0, 0]
  const startTime = performance.now()
  const seriesMbps: number[] = []
  const loadedSamples: number[] = []
  let pingFailures = 0

  const getTotalUploaded = () =>
    completedTotalBytes +
    inFlightBytes[0] +
    inFlightBytes[1] +
    inFlightBytes[2] +
    inFlightBytes[3]

  const stopTimer = window.setTimeout(() => loadCtrl.abort(), durationTargetMs)

  const runSingleXhr = (idx: number) =>
    new Promise<void>((resolve) => {
      if (loadCtrl.signal.aborted) {
        resolve()
        return
      }
      const xhr = new XMLHttpRequest()
      const onAbort = () => {
        xhr.abort()
        resolve()
      }
      loadCtrl.signal.addEventListener('abort', onAbort, { once: true })

      xhr.open('POST', `${CF_UP_URL}?w=${idx}&_t=${Date.now()}`, true)
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable || ev.loaded > 0) {
          inFlightBytes[idx] = ev.loaded
          const elapsed = performance.now() - startTime
          if (elapsed >= warmupMs && warmupBaselineBytes < 0) {
            warmupBaselineBytes = getTotalUploaded()
            steadyStart = performance.now()
          }
        }
      }
      xhr.onload = () => {
        loadCtrl.signal.removeEventListener('abort', onAbort)
        if (xhr.status === 429) {
          rateLimited = true
          inFlightBytes[idx] = 0
          resolve()
          return
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          completedTotalBytes += chunkSize
        }
        inFlightBytes[idx] = 0
        resolve()
      }
      xhr.onerror = () => {
        loadCtrl.signal.removeEventListener('abort', onAbort)
        inFlightBytes[idx] = 0
        resolve()
      }
      xhr.onabort = () => {
        loadCtrl.signal.removeEventListener('abort', onAbort)
        resolve()
      }
      xhr.send(payload)
    })

  const uploadWorker = async (idx: number) => {
    while (!loadCtrl.signal.aborted && !rateLimited) {
      await runSingleXhr(idx)
    }
  }

  const pingSampler = async () => {
    const probeHeaders = { Accept: 'application/dns-json' }
    while (!loadCtrl.signal.aborted) {
      const rtt = await singleFetchProbe(
        CF_PROBE_URL,
        'cors',
        2500,
        loadCtrl.signal,
        probeHeaders,
      ).catch(() => null)
      if (loadCtrl.signal.aborted) break
      if (rtt === null) {
        pingFailures++
      } else {
        loadedSamples.push(round1(rtt))
      }
      await waitMs(220, loadCtrl.signal).catch(() => undefined)
    }
  }

  const ticker = window.setInterval(() => {
    const now = performance.now()
    const elapsed = now - startTime
    const totalNow = getTotalUploaded()
    if (elapsed >= warmupMs && warmupBaselineBytes < 0) {
      warmupBaselineBytes = totalNow
      steadyStart = now
    }
    const activeMs =
      steadyStart > 0 ? Math.max(250, now - steadyStart) : Math.max(250, elapsed)
    const activeBytes =
      warmupBaselineBytes >= 0 ? Math.max(0, totalNow - warmupBaselineBytes) : totalNow
    const mbps = round1((activeBytes * 8) / (activeMs / 1000) / 1_000_000)
    if (mbps > peakMbps && elapsed >= warmupMs) peakMbps = mbps
    seriesMbps.push(mbps)
    onProgress({
      phase: 'upload',
      currentMbps: mbps,
      peakMbps,
      loadedPingMs: loadedSamples.length > 0 ? loadedSamples[loadedSamples.length - 1] : null,
      elapsedPct: Math.min(100, Math.round((elapsed / durationTargetMs) * 100)),
      seriesMbps: [...seriesMbps],
      loadedSamples: [...loadedSamples],
    })
  }, 210)

  try {
    await Promise.all([
      uploadWorker(0),
      uploadWorker(1),
      uploadWorker(2),
      uploadWorker(3),
      pingSampler(),
    ])
  } finally {
    window.clearTimeout(stopTimer)
    window.clearInterval(ticker)
    signal.removeEventListener('abort', onOuterAbort)
  }

  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

  const totalBytes = getTotalUploaded()
  const totalDuration = Math.max(300, performance.now() - (steadyStart || startTime))
  const finalBytes =
    warmupBaselineBytes >= 0 ? Math.max(0, totalBytes - warmupBaselineBytes) : totalBytes
  const mbps = round1((finalBytes * 8) / (totalDuration / 1000) / 1_000_000)

  return {
    mbps,
    peakMbps: Math.max(peakMbps, mbps),
    totalBytes,
    durationMs: Math.round(performance.now() - startTime),
    seriesMbps: seriesMbps.length > 0 ? seriesMbps : [mbps],
    loadedPing: summarizeSamples(loadedSamples, pingFailures),
    rateLimited,
  }
}

export async function measureDns(signal: AbortSignal): Promise<DnsResolverMetric[]> {
  const endpoints = [
    {
      name: 'Cloudflare DoH (1.1.1.1)',
      url: 'https://cloudflare-dns.com/dns-query?name=example.com&type=A',
      headers: { Accept: 'application/dns-json' },
    },
    {
      name: 'Google DoH (8.8.8.8)',
      url: 'https://dns.google/resolve?name=example.com&type=A',
      headers: { Accept: 'application/json' },
    },
  ]

  const results: DnsResolverMetric[] = []
  for (const ep of endpoints) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const times: number[] = []
    for (let i = 0; i < 6; i++) {
      const ctrl = new AbortController()
      const onOuter = () => ctrl.abort()
      signal.addEventListener('abort', onOuter, { once: true })
      const tOut = window.setTimeout(() => ctrl.abort(), 3000)
      const start = performance.now()
      try {
        const res = await fetch(`${ep.url}&_r=${Math.random()}`, {
          headers: ep.headers,
          cache: 'no-store',
          signal: ctrl.signal,
        })
        if (res.ok && i > 0) {
          times.push(performance.now() - start)
        }
      } catch {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      } finally {
        window.clearTimeout(tOut)
        signal.removeEventListener('abort', onOuter)
      }
      await waitMs(40, signal)
    }
    if (times.length === 0) {
      results.push({ name: ep.name, avgMs: null, minMs: null, maxMs: null, status: 'failed' })
    } else {
      const avg = times.reduce((a, b) => a + b, 0) / times.length
      results.push({
        name: ep.name,
        avgMs: round1(avg),
        minMs: round1(Math.min(...times)),
        maxMs: round1(Math.max(...times)),
        status: 'ok',
      })
    }
  }
  return results
}

export function computeBufferbloatGrade(
  idleMedianMs: number,
  downloadMedianMs: number,
  uploadMedianMs: number,
): { grade: BufferbloatGrade; worstBloatMs: number; dlBloatMs: number; ulBloatMs: number } {
  const dlBloatMs = round1(Math.max(0, downloadMedianMs - idleMedianMs))
  const ulBloatMs = round1(Math.max(0, uploadMedianMs - idleMedianMs))
  const worstBloatMs = Math.max(dlBloatMs, ulBloatMs)

  let grade: BufferbloatGrade = 'F'
  if (worstBloatMs < 5) grade = 'A+'
  else if (worstBloatMs < 15) grade = 'A'
  else if (worstBloatMs < 30) grade = 'B'
  else if (worstBloatMs < 60) grade = 'C'
  else if (worstBloatMs < 200) grade = 'D'

  return { grade, worstBloatMs, dlBloatMs, ulBloatMs }
}

export function evaluateUseCaseSuitability(params: {
  idlePing: PingSummary | null
  downloadResult: ThroughputResult | null
  uploadResult: ThroughputResult | null
  bloatInfo: { grade: BufferbloatGrade; worstBloatMs: number } | null
}): UseCaseAssessment[] {
  const { idlePing, downloadResult, uploadResult, bloatInfo } = params
  if (!idlePing || !downloadResult || !uploadResult || !bloatInfo) {
    return [
      { name: 'Low-Latency Gaming', status: 'Pending', note: 'Needs Idle + Loaded test' },
      { name: 'Video Calls / Streaming', status: 'Pending', note: 'Needs Upload + Bloat test' },
      { name: '4K Media Streaming', status: 'Pending', note: 'Needs Download test' },
      { name: 'Web Browsing', status: 'Pending', note: 'Needs Ping + Download test' },
    ]
  }

  const lossOk = idlePing.lossPct === 0
  const gamingStatus: UseCaseAssessment['status'] =
    !lossOk || bloatInfo.worstBloatMs >= 30 || idlePing.jitterMs > 18
      ? 'Risk'
      : bloatInfo.worstBloatMs < 15 && idlePing.jitterMs <= 10
        ? 'Pass'
        : 'Fair'

  const callsStatus: UseCaseAssessment['status'] =
    uploadResult.mbps < 5 || bloatInfo.worstBloatMs >= 60
      ? 'Risk'
      : uploadResult.mbps >= 15 && bloatInfo.worstBloatMs < 30
        ? 'Pass'
        : 'Fair'

  const video4kStatus: UseCaseAssessment['status'] =
    downloadResult.mbps >= 25 ? 'Pass' : downloadResult.mbps >= 10 ? 'Fair' : 'Risk'

  const webStatus: UseCaseAssessment['status'] =
    downloadResult.mbps >= 10 && lossOk ? 'Pass' : 'Fair'

  return [
    {
      name: 'Low-Latency Gaming',
      status: gamingStatus,
      note: `+${bloatInfo.worstBloatMs} ms bloat · ${idlePing.jitterMs} ms jitter`,
    },
    {
      name: 'Video Calls / Streaming',
      status: callsStatus,
      note: `${uploadResult.mbps} Mbps up · Grade ${bloatInfo.grade}`,
    },
    {
      name: '4K Media Streaming',
      status: video4kStatus,
      note: `${downloadResult.mbps} Mbps down (>= 25 Mbps ideal)`,
    },
    {
      name: 'Web Browsing',
      status: webStatus,
      note: `${idlePing.medianMs} ms median · ${idlePing.lossPct}% loss`,
    },
  ]
}

export type SqmProfile = 'balanced' | 'max'

export function buildSqmConfig(
  downloadMbps: number,
  uploadMbps: number,
  wanIface = 'wan',
  profile: SqmProfile = 'max',
) {
  const dlKbps =
    profile === 'balanced'
      ? Math.max(5000, Math.round((downloadMbps * 853.4) / 1000) * 1000)
      : Math.max(5000, Math.round(downloadMbps * 920))
  const ulKbps =
    profile === 'balanced'
      ? Math.max(2000, Math.round((uploadMbps * 906.7) / 1000) * 1000)
      : Math.max(2000, Math.round(uploadMbps * 920))

  const uciCommands = [
    `uci set sqm.eth1.enabled='1'`,
    `uci set sqm.eth1.interface='${wanIface}'`,
    `uci set sqm.eth1.download='${dlKbps}'`,
    `uci set sqm.eth1.upload='${ulKbps}'`,
    `uci set sqm.eth1.qdisc='cake'`,
    `uci set sqm.eth1.script='layer_cake.qos'`,
    `uci set sqm.eth1.qdisc_advanced='1'`,
    `uci set sqm.eth1.squash_dscp='1'`,
    `uci set sqm.eth1.squash_ingress='1'`,
    `uci set sqm.eth1.ingress_ecn='ECN'`,
    `uci set sqm.eth1.egress_ecn='ECN'`,
    `uci set sqm.eth1.qdisc_really_really_advanced='1'`,
    `uci set sqm.eth1.iqdisc_opts='nat dual-dsthost ingress'`,
    `uci set sqm.eth1.eqdisc_opts='nat dual-srchost'`,
    `uci set sqm.eth1.linklayer='ethernet'`,
    `uci set sqm.eth1.overhead='18'`,
    `uci commit sqm && /etc/init.d/sqm enable && /etc/init.d/sqm restart`,
  ].join('\n')

  const rollbackCommands = [
    `uci set sqm.eth1.enabled='0'`,
    `uci commit sqm && /etc/init.d/sqm stop`,
  ].join('\n')

  const expectedSpeedtestDl = round1((dlKbps / 1000) * 0.954)
  const expectedSpeedtestUl = round1((ulKbps / 1000) * 0.954)

  return {
    dlKbps,
    ulKbps,
    expectedSpeedtestDl,
    expectedSpeedtestUl,
    uciCommands,
    rollbackCommands,
  }
}

export function buildDiagnosticInsights(params: {
  lanResult: LanHopResult | null
  idlePing: PingSummary | null
  downloadResult: ThroughputResult | null
  uploadResult: ThroughputResult | null
  bloatInfo: { grade: BufferbloatGrade; worstBloatMs: number; dlBloatMs: number; ulBloatMs: number } | null
  planMbps: number
}): DiagnosticInsight[] {
  const insights: DiagnosticInsight[] = []
  const { lanResult, idlePing, downloadResult, uploadResult, bloatInfo, planMbps } = params

  if (lanResult?.status === 'ok' && lanResult.summary) {
    if (lanResult.summary.jitterMs > 5 || lanResult.summary.p95Ms > 18) {
      insights.push({
        id: 'lan-jitter',
        severity: 'warn',
        title: `Elevated LAN/Wi-Fi hop jitter (${lanResult.summary.jitterMs} ms)`,
        detail:
          'Local wireless interference or weak signal is adding jitter before traffic reaches your ISP. Switch 2.4 GHz to 20 MHz, move 5 GHz to a non-DFS channel (36–48 or 149–161), or test via wired Ethernet.',
      })
    } else {
      insights.push({
        id: 'lan-clean',
        severity: 'good',
        title: `Clean local hop (${lanResult.summary.medianMs} ms median · ${lanResult.summary.jitterMs} ms jitter)`,
        detail: 'Your link between this client and your local router gateway is steady and low-jitter.',
      })
    }
  }

  if (idlePing) {
    if (idlePing.lossPct > 0) {
      insights.push({
        id: 'idle-loss',
        severity: 'bad',
        title: `Packet timeouts detected (${idlePing.lossPct}% loss)`,
        detail:
          'Check Ethernet patch cables, optical/ONU power levels, or local wireless congestion.',
      })
    } else if (idlePing.jitterMs > 12) {
      insights.push({
        id: 'idle-jitter',
        severity: 'warn',
        title: `Noticeable idle internet jitter (${idlePing.jitterMs} ms)`,
        detail:
          'Background uploads or neighboring Wi-Fi traffic may be competing for airtime or upstream bandwidth.',
      })
    }
  }

  if (downloadResult) {
    if (downloadResult.rateLimited) {
      insights.push({
        id: 'dl-ratelimit',
        severity: 'warn',
        title: 'Download endpoint briefly throttled (HTTP 429)',
        detail:
          'Cloudflare speed edge rate-limits repeated bursts from the same IP. Wait ~30–60 seconds and re-run Download to verify peak throughput.',
      })
    } else {
      const ratio = downloadResult.mbps / Math.max(1, planMbps)
      if (ratio < 0.72) {
        insights.push({
          id: 'dl-low',
          severity: 'warn',
          title: `Download (${downloadResult.mbps} Mbps) is below 75% of your ${planMbps} Mbps plan`,
          detail:
            'If SQM CAKE is active at ~85% of line speed, expect ~118–122 Mbps on a 150 Mbps plan. Otherwise check if Ethernet negotiated 100 Mbps or Wi-Fi is on 2.4 GHz.',
        })
      } else {
        insights.push({
          id: 'dl-good',
          severity: 'good',
          title: `Strong download delivery (${downloadResult.mbps} Mbps sustained)`,
          detail: `Achieving ${Math.round(ratio * 100)}% of your ${planMbps} Mbps plan target.`,
        })
      }
    }
  }

  if (uploadResult && uploadResult.mbps < planMbps * 0.72) {
    insights.push({
      id: 'ul-browser-cap',
      severity: 'warn',
      title: `Browser upload plateaued at ${uploadResult.mbps} Mbps (remote HTTPS PoP limit)`,
      detail:
        'Browser XHR POST to speed.cloudflare.com/__up commonly caps around ~75–90 Mbps in some regions even on 150+ Mbps fiber—while still loading upload queues enough to measure bufferbloat. Use a local ISP Speedtest server to verify full ~125–152 Mbps upload.',
    })
  }

  if (bloatInfo && uploadResult && downloadResult) {
    if (bloatInfo.worstBloatMs >= 35) {
      insights.push({
        id: 'bloat-high',
        severity: 'bad',
        title: `High bufferbloat (+${bloatInfo.worstBloatMs} ms under load · Grade ${bloatInfo.grade})`,
        detail:
          'Full download/upload traffic is filling router or ISP queues, causing gaming/call ping spikes. Enable SQM (CAKE) on OpenWrt or Smart Queue/Adaptive QoS at ~92% of measured speed.',
      })
    } else if (bloatInfo.worstBloatMs >= 15) {
      insights.push({
        id: 'bloat-mod',
        severity: 'warn',
        title: `Moderate bufferbloat (+${bloatInfo.worstBloatMs} ms · Grade ${bloatInfo.grade})`,
        detail:
          'Enabling CAKE SQM shaped to ~92% of measured Download and Upload can tighten loaded ping below +15 ms for competitive gaming + streaming.',
      })
    } else {
      insights.push({
        id: 'bloat-low',
        severity: 'good',
        title: `Low bufferbloat (+${bloatInfo.worstBloatMs} ms · Grade ${bloatInfo.grade})`,
        detail:
          'Latency stays flat even when bandwidth is fully saturated—ideal for gaming while streaming or downloading.',
      })
    }
  }

  return insights
}

export function readBrowserLinkInfo(): BrowserLinkInfo {
  const nav = navigator as Navigator & {
    connection?: {
      effectiveType?: string
      downlink?: number
      rtt?: number
      saveData?: boolean
    }
  }
  const conn = nav.connection
  return {
    effectiveType: conn?.effectiveType ?? 'Unavailable',
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : null,
    saveData: Boolean(conn?.saveData),
    protocol: window.location.protocol,
    online: navigator.onLine,
    cores: navigator.hardwareConcurrency || 4,
  }
}

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDiagnosticInsights,
  buildSqmConfig,
  computeBufferbloatGrade,
  evaluateUseCaseSuitability,
  summarizeSamples,
} from './networkTests.ts'

test('summarizeSamples computes min, median, avg, p95, max, jitter, rfcJitter, and lossPct', () => {
  const res = summarizeSamples([10, 14, 12, 18, 26], 1, 22.34)
  assert.equal(res.minMs, 10)
  assert.equal(res.medianMs, 14)
  assert.equal(res.avgMs, 16)
  assert.equal(res.maxMs, 26)
  assert.equal(res.jitterMs, 5)
  assert.equal(res.lossPct, 16.7)
  assert.equal(res.handshakeMs, 22.3)
  assert.ok(res.rfcJitterMs > 0)
})

test('summarizeSamples handles empty and single-sample edge cases gracefully', () => {
  const empty = summarizeSamples([], 5)
  assert.equal(empty.minMs, 0)
  assert.equal(empty.avgMs, 0)
  assert.equal(empty.lossPct, 100)

  const single = summarizeSamples([18.4], 0)
  assert.equal(single.medianMs, 18.4)
  assert.equal(single.jitterMs, 0)
  assert.equal(single.lossPct, 0)
})

test('computeBufferbloatGrade matches exact A+ through F boundary thresholds', () => {
  assert.equal(computeBufferbloatGrade(20, 24.9, 22).grade, 'A+')
  assert.equal(computeBufferbloatGrade(20, 25.0, 22).grade, 'A')
  assert.equal(computeBufferbloatGrade(20, 34.9, 22).grade, 'A')
  assert.equal(computeBufferbloatGrade(20, 35.0, 22).grade, 'B')
  assert.equal(computeBufferbloatGrade(20, 50.0, 22).grade, 'C')
  assert.equal(computeBufferbloatGrade(20, 80.0, 22).grade, 'D')
  assert.equal(computeBufferbloatGrade(20, 220.0, 22).grade, 'F')
})

test('buildSqmConfig computes 92% max and 85%/90% balanced kbps plus 1-click rollback', () => {
  const maxCfg = buildSqmConfig(150, 100, 'wan')
  assert.equal(maxCfg.dlKbps, 138000)
  assert.equal(maxCfg.ulKbps, 92000)
  assert.match(maxCfg.uciCommands, /uci set sqm\.eth1\.interface='wan'/)
  assert.match(maxCfg.uciCommands, /uci set sqm\.eth1\.qdisc='cake'/)
  assert.match(maxCfg.uciCommands, /ingress/)

  const balCfg = buildSqmConfig(150, 150, 'wan', 'balanced')
  assert.equal(balCfg.dlKbps, 128000)
  assert.equal(balCfg.ulKbps, 136000)
  assert.equal(balCfg.expectedSpeedtestDl, 122.1)
  assert.equal(balCfg.expectedSpeedtestUl, 129.7)
  assert.match(balCfg.rollbackCommands, /uci set sqm\.eth1\.enabled='0'/)
  assert.match(balCfg.rollbackCommands, /\/etc\/init\.d\/sqm stop/)
})

test('evaluateUseCaseSuitability classifies gaming, video calls, 4K, and web cleanly', () => {
  const idle = summarizeSamples([16, 17, 16, 17], 0)
  const dl = {
    mbps: 144,
    peakMbps: 150,
    totalBytes: 1000,
    durationMs: 7000,
    seriesMbps: [144],
    loadedPing: summarizeSamples([18, 19, 18], 0),
  }
  const ul = {
    mbps: 140,
    peakMbps: 148,
    totalBytes: 1000,
    durationMs: 7000,
    seriesMbps: [140],
    loadedPing: summarizeSamples([20, 21, 20], 0),
  }
  const bloat = computeBufferbloatGrade(idle.medianMs, dl.loadedPing.medianMs, ul.loadedPing.medianMs)
  assert.equal(bloat.grade, 'A+')

  const cases = evaluateUseCaseSuitability({
    idlePing: idle,
    downloadResult: dl,
    uploadResult: ul,
    bloatInfo: bloat,
  })
  assert.equal(cases.every((c) => c.status === 'Pass'), true)
})

test('buildDiagnosticInsights flags high bufferbloat and low download cleanly', () => {
  const idle = summarizeSamples([16, 17, 16, 17], 0)
  const dl = {
    mbps: 90,
    peakMbps: 95,
    totalBytes: 1000,
    durationMs: 7000,
    seriesMbps: [90],
    loadedPing: summarizeSamples([95, 105, 100], 0),
  }
  const ul = {
    mbps: 90,
    peakMbps: 92,
    totalBytes: 1000,
    durationMs: 7000,
    seriesMbps: [90],
    loadedPing: summarizeSamples([80, 85, 82], 0),
  }
  const bloat = computeBufferbloatGrade(idle.medianMs, dl.loadedPing.medianMs, ul.loadedPing.medianMs)
  const insights = buildDiagnosticInsights({
    lanResult: null,
    idlePing: idle,
    downloadResult: dl,
    uploadResult: ul,
    bloatInfo: bloat,
    planMbps: 150,
  })
  assert.ok(insights.some((i) => i.id === 'dl-low'))
  assert.ok(insights.some((i) => i.id === 'ul-browser-cap'))
  assert.ok(insights.some((i) => i.id === 'bloat-high'))
})

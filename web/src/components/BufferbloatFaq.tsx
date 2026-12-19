import { CaretDown, Question } from '@phosphor-icons/react'
import { useState } from 'react'
import { BUFFERBLOAT_TIERS, type BufferbloatGrade } from '../lib/networkTests'

interface BufferbloatFaqProps {
  currentGrade: BufferbloatGrade | null
}

interface FaqItem {
  id: string
  q: string
  a: string
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: 'what-is-bufferbloat',
    q: 'What is Bufferbloat, and why does ping jump above 100 ms during Speedtests?',
    a: 'Bufferbloat happens when a router, modem, or ISP queues too many large download/upload packets inside oversized memory buffers instead of dropping or pacing them. Small real-time packets (like game ticks, Discord voice, or video calls) get stuck waiting at the back of the queue, spiking latency even though your Mbps looks fast.',
  },
  {
    id: 'how-ranked',
    q: 'How is the Bufferbloat Grade (A+ through F) calculated?',
    a: 'We measure your unloaded (idle) median ping first, then continuously sample latency on a separate HTTP/2 origin while saturating Download and Upload. Your grade is determined by the worst added latency (+Δ ms = loaded median minus idle median) shown in the ranking table above.',
  },
  {
    id: 'what-is-sqm',
    q: 'What is SQM (Smart Queue Management)?',
    a: 'SQM is a router traffic-shaping engine (built into OpenWrt via sqm-scripts) that intentionally caps throughput slightly below your ISP ceiling (typically 90–95%). Keeping the bottleneck inside your own router lets the queue stay tiny and fair, preventing ISP/modem buffers from overflowing.',
  },
  {
    id: 'what-is-cake',
    q: 'What is CAKE, and should I choose layer_cake.qos or piece_of_cake.qos?',
    a: 'CAKE (Common Applications Kept Enhanced) is the modern Linux/OpenWrt qdisc used by SQM. It combines per-host and per-flow fairness (so one torrent or 4K stream cannot starve another device’s game) with active queue management (CoDel). Use layer_cake.qos when you want DiffServ priority tiers (voice/gaming ahead of bulk downloads), or piece_of_cake.qos for simple single-tier fairness with lowest CPU overhead.',
  },
  {
    id: 'jitter-types',
    q: 'What is the difference between Consecutive Jitter and RFC-3550 Jitter?',
    a: 'Consecutive Jitter averages the step-by-step variation |RTT[i] - RTT[i-1]| across probes, making sudden spikes immediately obvious. RFC-3550 Jitter (used in VoIP/RTP) applies a 1/16 exponential smoothing filter to model sustained stream variance.',
  },
  {
    id: 'https-lan-probe',
    q: 'Why do HTTPS sites block http://192.168.1.1 LAN probes?',
    a: 'When NetPulse Lab is opened over https:// (such as GitHub Pages), browser mixed-content security blocks fetch() calls to plain http:// local router IPs. Run the app locally over http:// (or point to an https:// router address with a trusted cert) to measure your local Wi-Fi/LAN hop directly.',
  },
]

export function BufferbloatFaq({ currentGrade }: BufferbloatFaqProps) {
  const [openId, setOpenId] = useState<string | null>('what-is-bufferbloat')

  return (
    <section
      id="faq-section"
      aria-labelledby="faq-heading"
      className="scroll-mt-20 rounded-xl border border-border bg-surface p-[var(--space-panel)] space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3.5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-signal-ink">
            <Question size={15} weight="bold" className="text-signal" />
            Bufferbloat Grading, SQM &amp; CAKE Reference
          </div>
          <h2
            id="faq-heading"
            className="mt-1 text-[var(--text-title)] font-semibold tracking-tight text-ink"
          >
            Understanding Your Rank, SQM &amp; Network Quality
          </h2>
        </div>
      </div>

      {/* Grading Scale Reference (Waveform-style A+ to F thresholds) */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-2.5">
          Bufferbloat Ranking Scale (Added Latency +Δ ms Under Load)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {BUFFERBLOAT_TIERS.map((tier) => {
            const isCurrent = currentGrade === tier.grade
            const tone =
              tier.grade === 'A+' || tier.grade === 'A'
                ? 'text-signal-ink border-signal/30 bg-signal-soft/55'
                : tier.grade === 'B'
                  ? 'text-warn-ink border-warn/30 bg-warn-soft/55'
                  : 'text-danger-ink border-danger/30 bg-danger-soft/45'

            return (
              <div
                key={tier.grade}
                className={`rounded-lg border p-3 transition-shadow ${
                  isCurrent
                    ? `${tone} ring-2 ring-ink/20`
                    : 'border-border bg-canvas/55 text-ink'
                }`}
              >
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-mono text-lg font-bold tabular">{tier.grade}</span>
                  <span className="font-mono text-[11px] font-medium opacity-85 tabular">
                    {tier.thresholdLabel}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-ink-muted">
                  {tier.summary}
                </p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Interactive Accessible FAQ Accordion */}
      <div className="divide-y divide-border rounded-lg border border-border bg-canvas/40">
        {FAQ_ITEMS.map((item) => {
          const isOpen = openId === item.id
          return (
            <div key={item.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="btn-tactile flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs sm:text-sm font-semibold text-ink hover:bg-surface-muted/60"
              >
                <span>{item.q}</span>
                <CaretDown
                  size={15}
                  weight="bold"
                  className={`shrink-0 text-ink-muted transition-transform duration-200 ${
                    isOpen ? 'rotate-180 text-ink' : ''
                  }`}
                />
              </button>
              {isOpen ? (
                <div className="px-4 pb-4 text-xs sm:text-[13px] leading-relaxed text-ink-muted max-w-[78ch]">
                  {item.a}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}

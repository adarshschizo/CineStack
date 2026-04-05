import type { MetricItem } from '../types/vlms'

type MetricStripProps = {
  items: MetricItem[]
}

export function MetricStrip({ items }: MetricStripProps) {
  return (
    <section className="metrics-strip" aria-label="Product highlights">
      {items.map((item) => (
        <article key={item.label}>
          <strong>{item.value}</strong>
          <span>{item.label}</span>
        </article>
      ))}
    </section>
  )
}
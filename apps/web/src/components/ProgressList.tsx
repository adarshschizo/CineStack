import type { ProgressItem } from '../types/vlms'

type ProgressListProps = {
  items: ProgressItem[]
}

export function ProgressList({ items }: ProgressListProps) {
  return (
    <div className="bar-cluster">
      {items.map((item) => (
        <div key={item.label}>
          <span>{item.label}</span>
          <div className="bar-track">
            <i className={`bar-fill ${item.widthClass}`} />
          </div>
        </div>
      ))}
    </div>
  )
}
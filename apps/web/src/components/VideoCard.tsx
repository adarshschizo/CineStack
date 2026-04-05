import { Link } from 'react-router-dom'
import type { VideoRecord } from '../types/vlms'

type VideoCardProps = {
  video: VideoRecord
  onOpen?: (videoId: string) => void
}

export function VideoCard({ video, onOpen }: VideoCardProps) {
  return (
    <article className={`library-card ${video.accent}`}>
      <div className="library-card__content">
        <p className="library-card__label">Featured asset</p>
        <h3>{video.title}</h3>
        <p>{video.category} | {video.duration} | {video.visibility}</p>
      </div>
      <div className="library-card__footer">
        <div className="tag-list tag-list--on-card">
          {video.tags.slice(0, 3).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        <Link
          className="library-card__link"
          to={`/player?video=${video.id}`}
          onClick={() => onOpen?.(video.id)}
        >
          Preview player
        </Link>
      </div>
    </article>
  )
}
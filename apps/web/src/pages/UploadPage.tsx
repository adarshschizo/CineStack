import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { SectionHeading } from '../components/SectionHeading'
import { useVlms } from '../context/VlmsContext'
import { defaultUploadForm, uploadChecks } from '../data/mockData'
import { useAsyncData } from '../hooks/useAsyncData'
import { api } from '../services/api'
import type { UploadInput } from '../types/vlms'

export function UploadPage() {
  const [form, setForm] = useState<UploadInput>(defaultUploadForm)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [successId, setSuccessId] = useState<string | null>(null)
  const [statusText, setStatusText] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { revision } = useVlms()
  const { uploadVideo } = useVlms()
  const { data, loading } = useAsyncData(() => api.getUploadOverview(), [revision])

  function setField<Key extends keyof UploadInput>(key: Key, value: UploadInput[Key]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!form.title.trim() || !form.category.trim()) {
      setStatusText('Title and category are required before submitting.')
      setSuccessId(null)
      return
    }

    if (!selectedFile) {
      setStatusText('Choose a video file before submitting the upload.')
      setSuccessId(null)
      return
    }

    setIsSubmitting(true)
    setStatusText('')

    try {
      const created = await uploadVideo({
        ...form,
        tags: form.tags.map((tag) => tag.trim()).filter(Boolean),
      }, selectedFile)

      setSuccessId(created.id)
      setStatusText(`${created.title} was added to the review queue.`)
      setSelectedFile(null)
      setForm({
        ...defaultUploadForm,
        title: '',
        description: '',
        tags: [],
      })
    } catch (error) {
      setSuccessId(null)
      setStatusText(error instanceof Error ? error.message : 'Upload failed.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="page-shell">
      <section className="page-hero page-hero--upload">
        <SectionHeading
          eyebrow="Upload workspace"
          title="Exercise the video intake flow through the backend."
          text="This page now submits metadata through the API and reads back pipeline state from the server-side catalog."
        />
      </section>

      <section className="content-section split-layout split-layout--balanced">
        <article className="dashboard-card form-card">
          <div className="dashboard-card__header">
            <h3>New asset</h3>
            <span>Prototype form</span>
          </div>

          <div className="upload-dropzone">
            <strong>Select a source video</strong>
            <span>Accepted: MP4, MOV, MKV, or WebM up to 4 GB for this prototype</span>
            <label className="file-picker" htmlFor="upload-file">
              <span>{selectedFile ? selectedFile.name : 'Choose video file'}</span>
              <input
                id="upload-file"
                type="file"
                accept="video/mp4,video/quicktime,video/x-matroska,video/webm,.mp4,.mov,.mkv,.webm"
                onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
              />
            </label>
            {selectedFile ? (
              <p className="status-copy">
                {(selectedFile.size / (1024 * 1024)).toFixed(1)} MB selected for upload.
              </p>
            ) : null}
          </div>

          <form className="field-grid" onSubmit={handleSubmit}>
            <label>
              <span>Title</span>
              <input
                type="text"
                value={form.title}
                onChange={(event) => setField('title', event.target.value)}
              />
            </label>
            <label>
              <span>Category</span>
              <input
                type="text"
                value={form.category}
                onChange={(event) => setField('category', event.target.value)}
              />
            </label>
            <label>
              <span>Visibility</span>
              <select
                value={form.visibility}
                onChange={(event) =>
                  setField('visibility', event.target.value as UploadInput['visibility'])
                }
              >
                <option value="Public">Public</option>
                <option value="Private review">Private review</option>
                <option value="Draft">Draft</option>
              </select>
            </label>
            <label>
              <span>Tags</span>
              <input
                type="text"
                value={form.tags.join(', ')}
                onChange={(event) =>
                  setField(
                    'tags',
                    event.target.value
                      .split(',')
                      .map((tag) => tag.trim())
                      .filter(Boolean),
                  )
                }
              />
            </label>
            <label>
              <span>Duration</span>
              <input
                type="text"
                value={form.duration}
                onChange={(event) => setField('duration', event.target.value)}
              />
            </label>
            <label>
              <span>Language</span>
              <input
                type="text"
                value={form.language}
                onChange={(event) => setField('language', event.target.value)}
              />
            </label>
            <label>
              <span>Uploaded by</span>
              <input
                type="text"
                value={form.uploadedBy}
                onChange={(event) => setField('uploadedBy', event.target.value)}
              />
            </label>
            <label className="field-grid__full">
              <span>Description</span>
              <textarea
                value={form.description}
                onChange={(event) => setField('description', event.target.value)}
              />
            </label>

            <div className="field-grid__full form-actions">
              <button className="primary-action button-reset" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Submitting...' : 'Queue upload'}
              </button>
              {statusText ? <p className="status-copy">{statusText}</p> : null}
              {successId ? (
                <Link className="secondary-action" to={`/player?video=${successId}`}>
                  Open uploaded asset
                </Link>
              ) : null}
            </div>
          </form>
        </article>

        <article className="dashboard-card stack-card">
          <div className="dashboard-card__header">
            <h3>Upload checklist</h3>
            <span>Required</span>
          </div>
          <ul className="check-list">
            {uploadChecks.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>
      </section>

      <section className="content-section split-layout split-layout--balanced">
        <article className="dashboard-card stack-card">
          <div className="dashboard-card__header">
            <h3>Processing pipeline</h3>
            <span>Live state mock</span>
          </div>
          <div className="stage-list">
            {(data?.processingStages ?? []).map((stage) => (
              <div key={stage.name} className={`stage-row stage-row--${stage.state}`}>
                <span className="stage-dot" />
                <p>{stage.name}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="dashboard-card stack-card">
          <div className="dashboard-card__header">
            <h3>Recent uploads</h3>
            <span>{loading ? 'Loading...' : 'Shared app state'}</span>
          </div>
          <div className="recent-list">
            {(data?.recentUploads ?? []).map((video) => (
              <div key={video.id} className="recent-row">
                <div>
                  <strong>{video.title}</strong>
                  <span>{video.category} | {video.duration} | {video.visibility}</span>
                </div>
                <Link className="secondary-action recent-row__action" to={`/player?video=${video.id}`}>
                  Preview
                </Link>
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  )
}
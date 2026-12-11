import { useState, type FormEvent } from 'react'
import { PageHeader } from '../components/Layout'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea, Toggle } from '../components/ui'
import { useToast } from '../context/contexts'
import { api } from '../lib/api'
import { useQuery } from '../lib/hooks'

type TrainingKind = 'video' | 'pdf' | 'guide'

interface TrainingItem {
  id: string
  title: string
  description: string
  kind: TrainingKind
  videoUrl: string | null
  body: string
  steps: string[]
  file: { filename: string; size: number } | null
  published: boolean
  archived: boolean
  sortOrder: number
  createdAt: string
}

interface TrainingForm {
  id: string
  title: string
  description: string
  kind: TrainingKind
  videoUrl: string
  body: string
  steps: string
  published: boolean
  sortOrder: number
}

const emptyForm: TrainingForm = {
  id: '',
  title: '',
  description: '',
  kind: 'video',
  videoUrl: '',
  body: '',
  steps: '',
  published: false,
  sortOrder: 0,
}

function formFor(item: TrainingItem): TrainingForm {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    kind: item.kind,
    videoUrl: item.videoUrl ?? '',
    body: item.body,
    steps: item.steps.join('\n'),
    published: item.published,
    sortOrder: item.sortOrder,
  }
}

export function PartnerTrainingPage() {
  const toast = useToast()
  const { data, error, reload } = useQuery('partner-training-admin', () => api.get<{ items: TrainingItem[] }>('/admin/partner-training'))
  const [form, setForm] = useState<TrainingForm>(emptyForm)
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  function resetForm() {
    setForm(emptyForm)
    setFile(null)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (form.title.trim().length < 2) {
      toast.error('Enter a title with at least 2 characters.')
      return
    }
    if (form.kind === 'pdf' && !file && !data?.items.some((item) => item.id === form.id && item.file)) {
      toast.error('Choose a PDF file for this training material.')
      return
    }
    if (file && (file.type !== 'application/pdf' || file.size > 10 * 1024 * 1024)) {
      toast.error('Choose a PDF file no larger than 10 MB.')
      return
    }

    const body = new FormData()
    body.set('title', form.title.trim())
    body.set('description', form.description)
    body.set('kind', form.kind)
    body.set('videoUrl', form.videoUrl.trim())
    body.set('body', form.body)
    body.set('steps', JSON.stringify(form.steps.split('\n').map((step) => step.trim()).filter(Boolean)))
    body.set('published', String(form.published))
    body.set('sortOrder', String(form.sortOrder))
    if (file) body.set('file', file)

    setSaving(true)
    try {
      if (form.id) await api.uploadPut(`/admin/partner-training/${encodeURIComponent(form.id)}`, body)
      else await api.upload('/admin/partner-training', body)
      toast.success(form.id ? 'Training material updated.' : 'Training material added.')
      resetForm()
      await reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
    } finally {
      setSaving(false)
    }
  }

  async function setArchived(item: TrainingItem, archived: boolean) {
    setUpdatingId(item.id)
    try {
      await api.patch(`/admin/partner-training/${encodeURIComponent(item.id)}/archive`, { archived })
      toast.success(archived ? 'Training material archived.' : 'Training material restored.')
      await reload({ silent: true })
    } catch (caught) {
      toast.error(caught)
    } finally {
      setUpdatingId(null)
    }
  }

  const visibleItems = (data?.items ?? []).filter((item) => showArchived || !item.archived)

  return (
    <>
      <PageHeader
        title="Partner training"
        description="Create and publish videos, PDF materials, and step-by-step guides for partner accounts."
        actions={<Button icon="plus" onClick={resetForm}>New material</Button>}
      />
      <div className="crm-grid crm-grid-2">
        <Card title={form.id ? 'Edit training material' : 'Add training material'}>
          <form className="crm-form-stack" onSubmit={(event) => void save(event)}>
            <Field label="Title" required>
              <Input value={form.title} maxLength={120} onChange={(event) => setForm({ ...form, title: event.target.value })} />
            </Field>
            <Field label="Short description">
              <Textarea rows={2} maxLength={800} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </Field>
            <div className="crm-form-grid">
              <Field label="Material type" required>
                <Select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as TrainingKind })}>
                  <option value="video">YouTube video</option>
                  <option value="pdf">PDF document</option>
                  <option value="guide">Text and steps</option>
                </Select>
              </Field>
              <Field label="Display order" hint="Lower numbers appear first">
                <Input type="number" min={0} max={1000} value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: Number(event.target.value) || 0 })} />
              </Field>
              {form.kind === 'video' && (
                <div className="crm-span-2">
                  <Field label="YouTube URL" required hint="Paste a YouTube video, Shorts, or embed URL.">
                    <Input type="url" value={form.videoUrl} onChange={(event) => setForm({ ...form, videoUrl: event.target.value })} placeholder="https://www.youtube.com/watch?v=..." />
                  </Field>
                </div>
              )}
              {form.kind === 'pdf' && (
                <div className="crm-span-2">
                  <Field label="PDF file" required={!form.id} hint={file?.name ?? (form.id ? 'Leave empty to keep the current file.' : 'PDF only, up to 10 MB.')}>
                    <Input type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                  </Field>
                </div>
              )}
              {form.kind === 'guide' && (
                <>
                  <div className="crm-span-2">
                    <Field label="Guide text" hint="Optional when you provide steps">
                      <Textarea rows={5} maxLength={12_000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
                    </Field>
                  </div>
                  <div className="crm-span-2">
                    <Field label="Steps" hint="Put one step on each line, up to 30 steps">
                      <Textarea rows={5} value={form.steps} onChange={(event) => setForm({ ...form, steps: event.target.value })} />
                    </Field>
                  </div>
                </>
              )}
            </div>
            <Toggle label="Published" description="Published materials are visible to signed-in partner accounts." checked={form.published} onChange={(published) => setForm({ ...form, published })} />
            <div className="crm-card-actions">
              {form.id && <Button onClick={resetForm}>Cancel edit</Button>}
              <Button type="submit" variant="primary" loading={saving}>{form.id ? 'Save changes' : 'Add material'}</Button>
            </div>
          </form>
        </Card>

        <Card
          title={`Materials${data ? ` (${visibleItems.length})` : ''}`}
          actions={<Button size="sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide archived' : 'Show archived'}</Button>}
        >
          {error && !data ? <ErrorState error={error} onRetry={() => void reload()} /> : !data ? <Skeleton rows={5} /> : visibleItems.length === 0 ? (
            <EmptyState title={showArchived ? 'No training materials' : 'No active materials'} description="Add a video, PDF, or guide to make it available in the partner portal." />
          ) : (
            <ul className="crm-service-list">
              {visibleItems.map((item) => (
                <li key={item.id} className={item.archived ? 'inactive' : ''}>
                  <div className="crm-service-row">
                    <div className="crm-service-name">
                      <strong>{item.title}</strong>
                      <small>{item.kind === 'video' ? 'YouTube video' : item.kind === 'pdf' ? item.file?.filename ?? 'PDF document' : 'Text and steps'}</small>
                    </div>
                    <Badge tone={item.archived ? 'gray' : item.published ? 'green' : 'amber'}>
                      {item.archived ? 'Archived' : item.published ? 'Published' : 'Draft'}
                    </Badge>
                    <Button size="sm" onClick={() => { setForm(formFor(item)); setFile(null) }}>Edit</Button>
                    <Button
                      size="sm"
                      variant={item.archived ? 'secondary' : 'danger'}
                      loading={updatingId === item.id}
                      disabled={updatingId !== null && updatingId !== item.id}
                      onClick={() => void setArchived(item, !item.archived)}
                    >
                      {item.archived ? 'Restore' : 'Archive'}
                    </Button>
                  </div>
                  {item.description && <p className="crm-field-hint">{item.description}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}

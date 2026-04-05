import type {
  FeatureCard,
  QueueItem,
  RoleItem,
  StageState,
  UploadInput,
  VideoRecord,
} from '../types/vlms'

export const defaultUploadForm: UploadInput = {
  title: 'AI Foundations Masterclass',
  description:
    'Long-form course content prepared for review, transcoding, and later release to the public library.',
  category: 'Education',
  visibility: 'Private review',
  tags: ['ai', 'training', 'premium'],
  duration: '42 min',
  language: 'English',
  uploadedBy: 'Content Ops',
}

export const featureCards: FeatureCard[] = [
  {
    eyebrow: 'Ingest',
    title: 'Upload once, deliver everywhere.',
    copy:
      'Prepare original files, capture metadata, and keep every asset version in one place before streaming ever starts.',
  },
  {
    eyebrow: 'Discovery',
    title: 'Search by title, tags, people, and format.',
    copy:
      'Surface the right clip quickly with structured metadata, collections, and saved views for editors and admins.',
  },
  {
    eyebrow: 'Playback',
    title: 'Stream a library that feels instant.',
    copy:
      'Feature high-priority content, preview durations, and expose playback status without building the full backend yet.',
  },
]

export const workflow = [
  'Upload masters and trailers into curated collections.',
  'Annotate each asset with tags, rights, language, and category.',
  'Review publishing status from one operations dashboard.',
  'Expose featured titles and recent additions to viewers.',
]

export const seedVideos: VideoRecord[] = [
  {
    id: 'ai-foundations',
    title: 'AI Foundations',
    description: 'Flagship course introducing the platform learning catalog.',
    category: 'Education',
    duration: '42 min',
    visibility: 'Public',
    status: 'ready',
    accent: 'sunrise',
    tags: ['ai', 'course', 'featured'],
    language: 'English',
    uploadedBy: 'Academy Team',
    featured: true,
    chapters: [
      { time: '00:00', title: 'Opening overview' },
      { time: '04:12', title: 'Metadata strategy' },
      { time: '11:48', title: 'Search and recommendations' },
      { time: '18:30', title: 'Publishing checklist' },
    ],
    relatedIds: ['ai-course-ch4', 'tagging-workshop'],
  },
  {
    id: 'launch-reel',
    title: 'Product Launch Reel',
    description: 'Short release reel used by the marketing team for launch campaigns.',
    category: 'Marketing',
    duration: '08 min',
    visibility: 'Private review',
    status: 'review',
    accent: 'lagoon',
    tags: ['launch', 'campaign', 'promo'],
    language: 'English',
    uploadedBy: 'Creative Studio',
    featured: true,
    chapters: [
      { time: '00:00', title: 'Opening visual hook' },
      { time: '01:15', title: 'Feature montage' },
      { time: '03:40', title: 'Customer proof' },
    ],
    relatedIds: ['rollout-recap'],
  },
  {
    id: 'field-interview-archive',
    title: 'Field Interview Archive',
    description: 'Long-form field interview archive prepared for documentary review.',
    category: 'Documentary',
    duration: '61 min',
    visibility: 'Draft',
    status: 'draft',
    accent: 'ember',
    tags: ['archive', 'field', 'interview'],
    language: 'English',
    uploadedBy: 'Archive Team',
    featured: false,
    chapters: [
      { time: '00:00', title: 'Context setting' },
      { time: '16:45', title: 'Interview segment one' },
      { time: '33:20', title: 'Interview segment two' },
    ],
    relatedIds: ['partner-interview'],
  },
  {
    id: 'rollout-recap',
    title: 'Platform Rollout Recap',
    description: 'Operations summary documenting the latest media platform release.',
    category: 'Operations',
    duration: '12 min',
    visibility: 'Public',
    status: 'ready',
    accent: 'lagoon',
    tags: ['ops', 'release', 'internal'],
    language: 'English',
    uploadedBy: 'Ops Team',
    featured: false,
    chapters: [
      { time: '00:00', title: 'Release notes' },
      { time: '05:22', title: 'Operational risks' },
      { time: '09:54', title: 'Next actions' },
    ],
    relatedIds: ['launch-reel'],
  },
  {
    id: 'tagging-workshop',
    title: 'Media Tagging Workshop',
    description: 'Internal training on metadata conventions and search hygiene.',
    category: 'Training',
    duration: '27 min',
    visibility: 'Public',
    status: 'ready',
    accent: 'sunrise',
    tags: ['metadata', 'training', 'search'],
    language: 'English',
    uploadedBy: 'Training Team',
    featured: false,
    chapters: [
      { time: '00:00', title: 'Naming conventions' },
      { time: '07:48', title: 'Taxonomy rules' },
      { time: '15:05', title: 'Quality review' },
    ],
    relatedIds: ['ai-foundations', 'ai-course-ch4'],
  },
  {
    id: 'ai-course-ch4',
    title: 'AI Course Chapter 4',
    description: 'Advanced lesson pending final tagging cleanup before release.',
    category: 'Education',
    duration: '19 min',
    visibility: 'Private review',
    status: 'processing',
    accent: 'ember',
    tags: ['ai', 'chapter', 'review'],
    language: 'English',
    uploadedBy: 'Academy Team',
    featured: false,
    chapters: [
      { time: '00:00', title: 'Lesson setup' },
      { time: '06:22', title: 'Hands-on walkthrough' },
      { time: '14:10', title: 'Wrap-up' },
    ],
    relatedIds: ['ai-foundations', 'tagging-workshop'],
  },
]

export const searchTags = ['AI tutorial', 'launch reel', 'documentary', 'private archive']

export const roleItems: RoleItem[] = [
  { title: 'Admin', detail: 'Delete, publish, manage users' },
  { title: 'Uploader', detail: 'Create assets and edit metadata' },
  { title: 'Viewer', detail: 'Browse and stream approved videos' },
]

export const uploadChecks = [
  'Validate file size and accepted codec',
  'Capture title, category, and rights holder',
  'Queue thumbnails, previews, and HLS outputs',
  'Mark status for review before publishing',
]

export const processingStages: Array<{ name: string; state: StageState }> = [
  { name: 'Upload received', state: 'done' },
  { name: 'Metadata enriched', state: 'done' },
  { name: 'Transcoding queued', state: 'active' },
  { name: 'Published to viewers', state: 'pending' },
]

export const moderationQueue: QueueItem[] = [
  {
    title: 'Partner interview archive',
    issue: 'Missing usage rights confirmation',
    owner: 'Legal review',
  },
  {
    title: 'Feature launch trailer',
    issue: 'Poster frame not selected',
    owner: 'Creative team',
  },
  {
    title: 'AI course chapter 4',
    issue: 'Auto tags require cleanup',
    owner: 'Content ops',
  },
]

export const adminStats = [
  { value: '318', label: 'videos uploaded this week' },
  { value: '29', label: 'assets awaiting approval' },
  { value: '97.2%', label: 'successful playback sessions' },
]
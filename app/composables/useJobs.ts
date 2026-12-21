// Positions are read live, in the browser, from the Rumbo platform's public API (read-only, no key).
// Nothing is fetched at build time: what the platform has published is what the visitor sees.

/** A published position, as the list endpoint returns it. */
export interface Job {
  /** The platform's slug: it is the route here and the apply link there. */
  slug: string
  title: string
  /** Discipline, e.g. Ingeniería, Data & AI. */
  practices: string[]
  /** Area of expertise, e.g. Backend, DevOps. */
  areas: string[]
  /** Platform label: Junior, Semi Senior, Senior, Lead or Principal. Empty when not set. */
  seniority: string[]
  /** Remote, Hybrid or On-site, mapped from the platform's modality. Empty when not set. */
  workModes: string[]
  /** The platform's own modality label, with its detail ("Híbrido 3x5"). */
  modality: string | null
  /** Empty when the position has no location. */
  location: string
  /** YYYY-MM-DD (UTC), when the position was published on the platform. */
  published: string
  summary: string
}

/** A position with the content of its detail page. Plain text; an empty list hides its section. */
export interface JobDetail extends Job {
  /** The platform's application page for this position. */
  applyUrl: string
  sections: {
    /** One entry per paragraph. */
    about: string[]
    responsibilities: string[]
    requirements: string[]
    nice: string[]
    /** One entry per paragraph. */
    company: string[]
    process: string[]
  }
  offer: string[]
  technologies: string[]
}

type Raw = Record<string, unknown>

// Field readers: an unexpected shape becomes an error state instead of a half-rendered page.
const invalid = (key: string): never => {
  throw new Error(`Unexpected API shape: ${key}`)
}
const text = (raw: Raw, key: string) => {
  const value = raw[key]
  return typeof value === 'string' && value.trim() ? value.trim() : invalid(key)
}
const optionalText = (raw: Raw, key: string) => {
  const value = raw[key]
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value.trim() : invalid(key)
}
const textList = (raw: Raw, key: string) => {
  const value = raw[key]
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) return invalid(key)
  return (value as string[]).map((item) => item.trim()).filter(Boolean)
}
/** Blank lines separate paragraphs. */
const paragraphs = (value: string) => value.split(/(?:\r?\n\s*){2,}/).map((p) => p.trim()).filter(Boolean)

/** Platform labels ("Remoto", "Híbrido 3x5", "Presencial") → the keys the site translates. */
const WORK_MODES: [RegExp, string][] = [
  [/^remoto/i, 'Remote'],
  [/^h[ií]brido/i, 'Hybrid'],
  [/^presencial/i, 'On-site'],
]
const workMode = (label: string) => WORK_MODES.find(([re]) => re.test(label))?.[1] ?? label

const toJob = (raw: Raw): Job => {
  if (!raw || typeof raw !== 'object') invalid('oportunidad')
  const publishedAt = new Date(text(raw, 'publicadaEn'))
  if (Number.isNaN(publishedAt.getTime())) invalid('publicadaEn')
  const area = optionalText(raw, 'area')
  const seniority = optionalText(raw, 'seniority')
  const modality = optionalText(raw, 'modalidad')
  return {
    slug: text(raw, 'slug'),
    title: text(raw, 'titulo'),
    practices: [text(raw, 'disciplina')],
    areas: area ? [area] : [],
    seniority: seniority ? [seniority] : [],
    workModes: modality ? [workMode(modality)] : [],
    modality: modality || null,
    location: optionalText(raw, 'ubicacion'),
    published: publishedAt.toISOString().slice(0, 10),
    summary: text(raw, 'resumen'),
  }
}

const toJobDetail = (raw: Raw, applyUrl: string): JobDetail => ({
  ...toJob(raw),
  applyUrl,
  sections: {
    about: paragraphs(text(raw, 'sobreLaOportunidad')),
    responsibilities: textList(raw, 'queHaras'),
    requirements: textList(raw, 'queBuscamos'),
    nice: textList(raw, 'niceToHave'),
    company: paragraphs(optionalText(raw, 'descripcionEmpresa')),
    process: textList(raw, 'procesoEvaluacion'),
  },
  offer: textList(raw, 'queOfrecemos'),
  technologies: textList(raw, 'tecnologias'),
})

const useJobsApi = () => {
  const platform = useRuntimeConfig().public.jobsApiUrl
  // The dev server proxies /api/publico to the platform (nuxt.config.ts), so local work needs no CORS
  // setup. The published site calls the platform directly, which must allow the site's origin.
  const base = import.meta.dev ? '' : platform
  return {
    get: (path = '') => $fetch<Raw>(`${base}/api/publico/oportunidades${path}`, { timeout: 15_000 }),
    applyUrl: (slug: string) => `${platform}/apply/${slug}`,
  }
}

/** Published positions, newest first. Fetched in the browser on every visit to the page. */
export const useJobList = () => {
  const api = useJobsApi()
  return useLazyAsyncData(
    'jobs',
    async () => {
      const { oportunidades } = await api.get()
      if (!Array.isArray(oportunidades)) return invalid('oportunidades')
      return [...(oportunidades as Raw[])]
        .sort((a, b) => (String(a?.publicadaEn) < String(b?.publicadaEn) ? 1 : -1))
        .map(toJob)
    },
    { server: false, default: () => [] as Job[] },
  )
}

/** One position with its detail content. The error has `statusCode` 404 when it is no longer published. */
export const useJobDetail = (slug: string) => {
  const api = useJobsApi()
  return useLazyAsyncData(
    `job-${slug}`,
    async () => toJobDetail(await api.get(`/${encodeURIComponent(slug)}`), api.applyUrl(slug)),
    { server: false },
  )
}

/** True until the first answer arrives: nothing is fetched while prerendering. */
export const isJobsLoading = (status: string) => status === 'idle' || status === 'pending'

// Accent- and case-insensitive, so "programacion" matches "Programación".
export const normalizeSearch = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Searchable text per slug. The list has no technologies, so each detail is fetched in the background
 * to let "AWS" or ".NET" match; until (or unless) it arrives, the search covers the card's own text.
 */
export const useJobSearchIndex = (jobs: Ref<Job[]>) => {
  const api = useJobsApi()
  const details = useState<Record<string, string>>('jobs-search', () => ({}))
  if (import.meta.client) {
    watch(
      jobs,
      (list) => {
        for (const { slug } of list) {
          if (slug in details.value) continue
          details.value[slug] = ''
          api
            .get(`/${encodeURIComponent(slug)}`)
            .then((raw) => {
              const detail = toJobDetail(raw, '')
              details.value[slug] = [...detail.technologies, ...Object.values(detail.sections).flat(), ...detail.offer].join(' ')
            })
            .catch(() => {})
        }
      },
      { immediate: true },
    )
  }
  return computed(
    () =>
      new Map(
        jobs.value.map((j) => [
          j.slug,
          normalizeSearch([j.title, ...j.areas, ...j.practices, ...j.seniority, j.summary, details.value[j.slug] ?? ''].join(' ')),
        ]),
      ),
  )
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The whole description as HTML, for the JobPosting structured data. */
export const jobDescriptionHtml = (job: JobDetail) => {
  const p = (items: string[]) => items.map((item) => `<p>${escapeHtml(item)}</p>`).join('')
  const ul = (title: string, items: string[]) =>
    items.length ? `<h3>${title}</h3><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''
  return [
    p(job.sections.about),
    ul('Lo que harás', job.sections.responsibilities),
    ul('Lo que buscamos', job.sections.requirements),
    ul('Deseable', job.sections.nice),
    job.sections.company.length ? `<h3>Sobre la empresa</h3>${p(job.sections.company)}` : '',
    ul('Tecnologías', job.technologies),
    ul('Qué ofrecemos', job.offer),
    ul('Proceso de evaluación', job.sections.process),
  ].join('')
}

const WORK_MODE_KEYS: Record<string, string> = { Remote: 'remote', Hybrid: 'hybrid', 'On-site': 'onsite' }

/** Translated labels for the platform's values, falling back to the raw value for new options. */
export const useJobLabels = () => {
  const { t, te } = useI18n()
  const label = (key: string, value: string) => (te(key) ? t(key) : value)
  const workMode = (value: string) => label(`jobs.work_mode.${WORK_MODE_KEYS[value] ?? value}`, value)
  const seniority = (value: string) => label(`jobs.seniority_level.${value.toLowerCase()}`, value)
  return {
    workMode,
    seniority,
    isRemote: (job: Job) => job.workModes.includes('Remote'),
    /** Translated modality keeping the platform's detail: "Híbrido 3x5" reads "Hybrid 3x5" in English. */
    modalityDetail: (job: Job) =>
      job.workModes.map((mode) => (WORK_MODE_KEYS[mode] && job.modality ? job.modality.replace(/^\S+/, workMode(mode)) : workMode(mode))).join(' · '),
    level: (job: Job) => job.seniority.map(seniority).join(' · '),
  }
}

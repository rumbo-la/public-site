# Arquitectura

Cómo está construido el sitio de Rumbo y por qué. Para el día a día (comandos, dónde editar), ver el [README](../README.md).

## Visión general

El sitio es **100 % estático**. Todo el HTML se genera en el build y se sirve como archivos: no hay servidor de aplicación, base de datos ni API propia en producción. Lo dinámico (formularios, analítica, agenda) vive en servicios externos.

```mermaid
flowchart LR
  subgraph Fuentes
    Repo[Repositorio<br/>páginas, textos, imágenes]
    Plat[(Plataforma de Rumbo<br/>API pública)]
  end
  subgraph Build["Build (GitHub Actions)"]
    Repo --> Gen[nuxt generate]
    Gen --> Out[.output/public]
  end
  Out -->|npe| Pages[GitHub Pages<br/>beta.rumbo.la]
  Out -->|main| CPanel[cPanel por FTP<br/>rumbo.la]
  subgraph Navegador
    GA[Google Analytics]
    Cal[Calendly]
    Apply[Plataforma<br/>/apply/slug]
    FE[Feathery]
  end
  CPanel -.-> Navegador
  Plat -.->|posiciones, en vivo| Navegador
```

**Por qué estático:** el contenido cambia poco, el hosting de producción es un cPanel compartido (solo archivos) y así no hay nada que mantener ni atacar en el servidor. El costo es que cualquier cambio de contenido del repositorio necesita un build. La excepción son las posiciones: el navegador las pide a la plataforma en cada visita.

## Aplicación (Nuxt 4)

| Aspecto | Decisión |
| --- | --- |
| Renderizado | `ssr: true` + `nitro.preset: 'static'`: cada ruta se prerenderiza a HTML y luego Vue hidrata en el navegador. |
| Código | Estructura de Nuxt 4 en `app/`. Componentes, composables y utilidades auto-importados. |
| Estado | Sin store global. Estado compartido con `useState` en composables (`useJoin`, `useContact`); preferencias en `localStorage` (cookies). |
| Estilos | Tailwind 3 + SCSS con scope (`@apply`). Tema en `tailwind/`. Ver [design system](design-system.md). |
| Calidad | ESLint 9 (`@nuxt/eslint`), Prettier y `vue-tsc` (`typeCheck: true`). |

### Rutas

| Ruta | Página | Notas |
| --- | --- | --- |
| `/` | `pages/index.vue` | Home |
| `/staffing`, `/recruiting` | servicios | |
| `/why-rumbo`, `/community` | propuesta de valor y comunidad de talento | |
| `/careers` | `pages/careers/index.vue` | Listado de posiciones con buscador y filtros. Los datos se piden a la plataforma en el navegador. |
| `/careers/<slug>` | `pages/careers/[slug].vue` | Detalle de una Posición. No se prerenderiza: el servidor entrega `200.html` y el navegador pide el detalle. |
| `/t-c` | términos y condiciones | |

Cada ruta existe sin prefijo (inglés), con `/en/` y con `/es/`.

## Internacionalización

- `@nuxtjs/i18n` con `strategy: 'prefix_and_default'` e inglés como idioma por defecto.
- Mensajes en `i18n/locales/{en,es}.json`. Algunas claves llevan HTML y se renderizan con `v-html` (la regla `vue/no-v-html` está desactivada a propósito; el contenido es propio).
- `detectBrowserLanguage` redirige la raíz según el idioma del navegador y lo recuerda en la cookie `i18n_redirected`.
- Los enlaces internos usan `NuxtLinkLocale` para conservar el idioma.

## SEO

- `usePageSeo('CLAVE')` fija título, descripción, keywords, Open Graph y Twitter por idioma desde `app/constants/meta.ts`.
- `app.vue` agrega `lang`, canonical y alternates `hreflang` con `useLocaleHead`.
- Canonical y sitemap apuntan siempre a `https://rumbo.la`, también en beta, para que Google no indexe beta como contenido duplicado.
- `@nuxtjs/sitemap` genera `sitemap_index.xml` con las páginas fijas. Las posiciones no figuran en el sitemap, porque no se conocen al generar el sitio.
- Cada posición agrega datos estructurados `JobPosting` (Google for Jobs) desde el navegador, cuando el detalle termina de cargar; no están en el HTML inicial.

## Oportunidades: lectura en vivo desde la plataforma

Las posiciones se publican desde la plataforma de Rumbo (`platform.rumbo.la`). El sitio no las guarda ni las sincroniza: el navegador las pide a la API pública en cada visita (`app/composables/useJobs.ts`).

```mermaid
sequenceDiagram
  participant V as Navegador
  participant W as rumbo.la (archivos estáticos)
  participant P as Plataforma (API pública)
  V->>W: /careers
  W-->>V: página con el estado "Cargando"
  V->>P: GET /api/publico/oportunidades
  P-->>V: Posiciones publicadas
  V->>P: GET /api/publico/oportunidades/<slug> (una por posición, para el buscador)
  V->>W: /careers/<slug>
  W-->>V: 200.html (aplicación)
  V->>P: GET /api/publico/oportunidades/<slug>
  P-->>V: contenido público del detalle, o 404
```

Correspondencia de campos (`Job` y `JobDetail`):

| Campo de la API | En el sitio |
| --- | --- |
| `slug`, `titulo` | `slug`, `title` |
| `disciplina`, `area` | `practices`, `areas` |
| `seniority` ("Junior", "Semi Senior", "Senior", "Lead", "Principal") | `seniority` |
| `modalidad` ("Remoto", "Híbrido 3x5", "Presencial") | `workModes` (`Remote`, `Hybrid`, `On-site`, que el sitio traduce) y `modality` (la etiqueta original, con su detalle) |
| `ubicacion`, `resumen` | `location`, `summary` |
| `publicadaEn` (ISO 8601, UTC) | `published` (`YYYY-MM-DD`); también ordena el listado, de más reciente a más antigua |
| `sobreLaOportunidad`, `descripcionEmpresa` (texto) | `sections.about`, `sections.company` (un elemento por párrafo) |
| `queHaras`, `queBuscamos`, `niceToHave`, `procesoEvaluacion` (listas) | `sections.responsibilities`, `requirements`, `nice`, `process` |
| `tecnologias`, `queOfrecemos` | `technologies`, `offer` |
| — | `applyUrl`: `<plataforma>/apply/<slug>` |

`seniority`, `modalidad`, `ubicacion`, `area` y `descripcionEmpresa` pueden venir en `null`, y las listas vacías: el dato o la sección simplemente no se muestra.

Decisiones:

- **En vivo, no en el build.** Lo publicado o retirado en la plataforma se ve sin desplegar el sitio. La API responde con `Cache-Control: max-age=300`, así que el cambio puede tardar hasta 5 minutos.
- **CORS.** El pedido sale del navegador, así que la plataforma debe permitir el origen del sitio con `API_PUBLICA_ORIGEN` (`https://rumbo.la` en producción, `https://beta.rumbo.la` en NPE). Sin eso el listado muestra el aviso de error. En desarrollo, `nitro.devProxy` reenvía `/api/publico` a la plataforma y no hace falta.
- **Configurable por ambiente.** La base se toma de `JOBS_API_URL` al generar el sitio (por defecto `https://platform.rumbo.la`) y queda en `runtimeConfig.public.jobsApiUrl`. `build.yml` la recibe como `jobs-api-url`: producción pasa `vars.JOBS_API_URL` y beta `vars.JOBS_API_URL_BETA` (por defecto `https://platform-npe.rumbo.la`). El enlace de postulación usa la misma base.
- **Ambiente identificable.** `build.yml` recibe también `site-env` y lo pasa como `SITE_ENV` (queda en `runtimeConfig.public.siteEnv`). `app/components/EnvRibbon.vue`, montado en el layout, muestra un listón diagonal en la esquina inferior izquierda de todas las páginas: "TEST ENVIRONMENT" en beta (`npe`), "LOCAL ENVIRONMENT" con `npm run dev` (cuando `SITE_ENV` no está definida) y nada en producción (`production`, valor por defecto de `build.yml` y de cualquier build sin la variable).
- **Detalle sin archivo propio.** `/careers/<slug>` no se prerenderiza. En producción, `public/.htaccess` entrega `200.html` para esas rutas; en GitHub Pages lo hace `404.html`. El navegador resuelve el slug y pide el detalle.
- **Estados.** Mientras carga se muestra "Cargando oportunidades…". Si la API falla o cambia de forma, un aviso con "Reintentar". Si el detalle responde 404, "Esta oportunidad ya no está disponible". Cero posiciones muestra el estado vacío.
- **Texto plano.** La API entrega texto, y el sitio lo pinta como texto (sin `v-html`): quien edita una Posición no puede inyectar HTML ni scripts.
- **Buscador por tecnología.** El listado no trae tecnologías, así que el sitio pide en segundo plano el detalle de cada posición para incluirlo en la búsqueda. El límite de la API es de 300 pedidos por IP cada 5 minutos.

## CI/CD

| Workflow | Disparador | Hace |
| --- | --- | --- |
| `build.yml` | Reutilizable (`workflow_call`) | `npm ci`, lint, typecheck, `generate` y sube `.output/public` como artefacto `site`. Recibe `jobs-api-url`, la plataforma de la que el sitio leerá las posiciones. |
| `ci.yml` | Pull requests | Ejecuta `build.yml`. |
| `deploy-beta.yml` | Push a `npe`, manual | `build.yml` con `vars.JOBS_API_URL_BETA` (por defecto `platform-npe.rumbo.la`) → GitHub Pages (environment `github-pages`). Cancela despliegues anteriores en curso. |
| `deploy-production.yml` | Push a `main`, horarios, manual | `build.yml` con `vars.JOBS_API_URL` (por defecto `platform.rumbo.la`) → FTP a cPanel (environment `production`). Nunca cancela un despliegue en curso. |

Los horarios (`cron`) se escriben en UTC; Lima es UTC−5. GitHub puede retrasar o descartar ejecuciones programadas en el minuto 0 de cada hora.

## Seguridad

| Medida | Dónde |
| --- | --- |
| Acciones de GitHub fijadas por SHA (versión en comentario) | `.github/workflows/*.yml` |
| `persist-credentials: false` en el checkout | `build.yml` |
| Permisos mínimos por workflow y por job | `permissions:` |
| Environments restringidos por rama (`npe` → beta, `main` → producción) | Configuración del repo |
| Contraseña FTP como secreto; FTPS por defecto | `deploy-production.yml` |
| HTTPS forzado, archivos ocultos bloqueados, cabeceras `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` | `public/.htaccess` |
| Google Analytics con consentimiento `denied` por defecto | `app/app.vue`, `CookieConsent.vue` |

Herramientas de verificación: `npm audit`, `actionlint`, `zizmor` (auditoría de workflows) y Dependabot sobre `main`.

## Deuda técnica conocida

- Modales de contacto y de unión sin usar (`Contact*`, `JoinUs*`) con un endpoint de Apps Script público.
- Escala tipográfica definida en `tailwind/font.js` pero no conectada al tema.
- Varios colores escritos a mano en lugar de tokens (ver [design system](design-system.md#deuda)).
- El contenido de las posiciones solo existe en español: la versión en inglés lo muestra tal cual.
- Las posiciones se pintan en el navegador: no están en el HTML inicial ni en el sitemap, lo que limita su indexación en buscadores.
- El buscador pide el detalle de cada posición para poder buscar por tecnología (un pedido por posición en cada visita al listado). Si la API incluyera `tecnologias` en el listado, bastaría un pedido.

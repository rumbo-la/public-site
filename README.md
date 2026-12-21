# Rumbo — sitio público

Sitio de marketing de [rumbo.la](https://rumbo.la): staffing y recruiting de talento digital en Latinoamérica, más la sección **Oportunidades** con las posiciones abiertas que se publican desde la plataforma de Rumbo (`platform.rumbo.la`).

| Entorno | URL | Se publica desde |
| --- | --- | --- |
| Producción | https://rumbo.la | `main` → cPanel por FTP |
| NPE (beta) | https://beta.rumbo.la | rama `npe` → GitHub Pages |

## Documentación

| Documento | Para qué |
| --- | --- |
| [`docs/product.md`](docs/product.md) | Qué es Rumbo, a quién le habla el sitio, servicios, páginas y objetivos de cada una. |
| [`docs/architecture.md`](docs/architecture.md) | Cómo está construido: generación estática, i18n, SEO, lectura de posiciones desde la plataforma, CI/CD y seguridad. |
| [`docs/design-system.md`](docs/design-system.md) | Colores, tipografía, espaciado, componentes y patrones visuales. |
| [`CLAUDE.md`](CLAUDE.md) | Guía corta para trabajar en el repo con Claude Code. |

## Puesta en marcha

Requisitos: **Node 24** (npm 11). El `package-lock.json` se genera con npm 11; con npm 10, `npm ci` falla.

```bash
npm install          # instala dependencias y ejecuta `nuxt prepare`
npm run dev          # levanta http://localhost:3000
```

Las posiciones de `/careers` se leen en el navegador desde la API pública de la plataforma. Para leer de otro ambiente o de una plataforma local, y usar otro puerto: `JOBS_API_URL=http://localhost:3000 npm run dev -- --port 3100`.

## Comandos

```bash
npm run dev              # desarrollo con recarga en caliente
npm run generate         # build estática en .output/public
npm run lint             # eslint (lint:fix corrige lo automático)
npm run typecheck        # vue-tsc sobre todo el proyecto
npm run format           # prettier sobre app/ y la configuración
npm run images:optimize  # convierte imágenes pesadas de public/images a WebP
npx serve .output/public -l 3000   # probar la build tal como se publica
```

Antes de abrir un pull request: `lint`, `typecheck` y `generate` deben pasar (es lo mismo que verifica CI).

## Stack

| Pieza | Versión | Uso |
| --- | --- | --- |
| [Nuxt](https://nuxt.com) | 4.5 | Sitio estático (`nitro.preset: 'static'`), Vue 3.5 y TypeScript 5.9. |
| `@nuxtjs/i18n` | 10 | Inglés por defecto sin prefijo, español en `/es/...`. |
| `@nuxtjs/sitemap` | 8 | `sitemap_index.xml` con una entrada por idioma, incluidas las posiciones. |
| `@nuxtjs/tailwindcss` | 6 | Tailwind CSS 3; estilos con `@apply` en SCSS con scope. |
| `@nuxt/eslint` | 1 | ESLint 9 (config plana) + Prettier + `vue-tsc`. |
| `keen-slider` | 6 | Carrusel de expertos en Comunidad. |
| `sharp` | dev | Conversión de imágenes a WebP. |

## Estructura

```
app/
  app.vue            Google Analytics, lang, canonical y hreflang
  layouts/           default: cabecera fija, pie y banner de cookies
  pages/             index, staffing, recruiting, why-rumbo, community, t-c,
                     careers/index (listado) y careers/[slug] (detalle)
  components/        secciones por página (Home*, Staffing*, Common*, …),
                     JobCard y JobIcon (Oportunidades), ui/ e icon/
  composables/       usePageSeo, useJobs, useCookieConsent, …
  constants/         SEO por página, clientes, expertos, disciplinas, FAQ, URLs
  helpers/  types/   utilidades y tipos compartidos
i18n/locales/        es.json y en.json
public/              imágenes, fuentes, favicons, robots.txt y .htaccess de producción
scripts/             optimize-images.mjs
tailwind/            colores, breakpoints, contenedor y fuentes
docs/                producto, arquitectura y design system
.github/workflows/   build (reutilizable), ci, deploy-beta y deploy-production
```

## Dónde se edita el contenido

| Contenido | Dónde | Cómo |
| --- | --- | --- |
| **Posiciones abiertas** | Plataforma de Rumbo (`platform.rumbo.la`) | Publicar o retirar la Posición y editar su contenido público. Se ve en el sitio de inmediato, sin deploy (la API guarda caché de 5 minutos). Ver [Oportunidades](#oportunidades). |
| Textos de las páginas | `i18n/locales/es.json` y `en.json` | Misma clave en ambos idiomas. Algunas claves admiten HTML simple (`<b>`, `<br />`, `<span>`). |
| Título y descripción SEO | `app/constants/meta.ts` | Campos `_es` y `_en`; cada página llama a `usePageSeo('CLAVE')`. |
| Logos de clientes | `app/constants/clients.ts` | Agregar `{ file, name }` y el SVG en `public/images/clients/`. |
| Expertos de la comunidad | `app/constants/experts.ts` | Foto WebP y logos SVG en `public/images/community/experts/`. |
| Disciplinas y roles | `app/constants/disciplines.ts` | `children` (tiempo completo) y `childrenFractional` (por horas). |
| Preguntas frecuentes | `app/constants/faq.ts` | Listas `faqs_es` y `faqs_en`. |
| Términos y condiciones | `app/pages/t-c.vue` | Bloques por idioma en la misma página. |
| Imágenes | `public/images/` | Subir en WebP o ejecutar `npm run images:optimize`. |

## Oportunidades

Las posiciones se publican desde la plataforma de Rumbo, no desde este repositorio, y el sitio las lee **en vivo desde el navegador** (`app/composables/useJobs.ts`). No hay sincronización en el build:

1. `/careers` pide el listado a `GET <plataforma>/api/publico/oportunidades` cada vez que se abre.
2. `/careers/<slug>` pide el detalle a `GET <plataforma>/api/publico/oportunidades/<slug>` y lo muestra por secciones: sobre la oportunidad, lo que harás, lo que buscamos, deseable, sobre la empresa, tecnologías, qué ofrecemos y proceso de evaluación. Una sección sin contenido no se muestra.
3. El slug es el de la plataforma, y los botones "Postular" llevan a `<plataforma>/apply/<slug>`.

La plataforma se elige al generar el sitio con la variable `JOBS_API_URL`: producción usa `https://platform.rumbo.la` (valor por defecto) y beta `https://platform-npe.rumbo.la`.

Una Posición despublicada, cerrada o en pausa deja de aparecer en cuanto vence la caché de la API (5 minutos); su detalle muestra "Esta oportunidad ya no está disponible". Si la API no responde, el listado muestra un aviso con "Reintentar" y el resto del sitio sigue funcionando.

**Requisito en la plataforma:** como el pedido sale del navegador, la plataforma debe permitir el origen del sitio (`API_PUBLICA_ORIGEN=https://rumbo.la` en producción y `https://beta.rumbo.la` en NPE). Sin eso el navegador bloquea la respuesta y el listado muestra el aviso de error. En `npm run dev` no hace falta: el servidor de desarrollo reenvía `/api/publico` a la plataforma.

## Ramas y despliegue (GitHub Flow)

```
feat/mi-cambio ──merge──▶ npe ──push──▶ Deploy NPE ──▶ beta.rumbo.la
       │
       └──pull request──▶ CI (lint, typecheck, generate)
                              │
                           merge
                              ▼
main ──push / horario──▶ Deploy production ──▶ rumbo.la (cPanel)
```

1. Crear una rama desde `main` con prefijo `feat/` (también `fix/` o `docs/`).
2. Para probar en NPE, hacer merge de la rama a `npe` y push: cada push a `npe` publica beta.rumbo.la. `npe` es una rama permanente que acumula lo que está en prueba; NPE lee las posiciones de `platform-npe.rumbo.la`.
3. Abrir un pull request de la rama del cambio a `main` (no desde `npe`, para no arrastrar cambios ajenos); CI debe pasar.
4. El merge publica producción. Además, producción se reconstruye a las 05:37, 13:00 y 18:00 (Lima); las posiciones ya no dependen de esos horarios, porque se leen en vivo.

Si `npe` se aleja demasiado de `main`, se puede recrear desde `main`.

Nunca hacer push directo a `main`: cada push publica producción.

### Configuración en GitHub

| Elemento | Valor |
| --- | --- |
| Environment `github-pages` | Solo la rama `npe`. Dominio `beta.rumbo.la`. |
| Environment `production` | Solo `main`. |
| Secreto | `FTP_PASSWORD` |
| Variables | `FTP_SERVER`, `FTP_USERNAME`, `FTP_SERVER_DIR` (por defecto `public_html/`), `FTP_PROTOCOL` (`ftps` por defecto; `ftps-legacy` o `ftp`), `PRODUCTION_URL`, `JOBS_API_URL` (producción, por defecto `https://platform.rumbo.la`), `JOBS_API_URL_BETA` (beta, por defecto `https://platform-npe.rumbo.la`) |
| DNS (GoDaddy) | `CNAME beta → rumbo-la.github.io` |

Producción se sube con [FTP-Deploy-Action](https://github.com/SamKirkland/FTP-Deploy-Action): solo envía archivos modificados y deja `.ftp-deploy-sync-state.json` en el servidor (bloqueado por `.htaccess`).

## Integraciones externas

| Servicio | Dónde | Notas |
| --- | --- | --- |
| Plataforma de Rumbo | `app/composables/useJobs.ts` | Fuente de las posiciones: API pública de solo lectura, sin llave ni token, consultada desde el navegador. "Postular" lleva a `/apply/<slug>` de la plataforma. |
| Google Analytics `G-EP076L8Y45` | `app/app.vue` | Consentimiento `denied` hasta aceptar el banner de cookies (`rumbo_cookie_consent` en `localStorage`). |
| Calendly | `app/constants/calendly.ts` | Botones "Conversemos" y "Let's talk". |
| Feathery | `app/constants/typePartner.ts`, `CommonLookingForYou.vue` | Formularios de comunidad y partners. |
| WhatsApp | `ContactDefault.vue` | Contacto directo. |
| Google Fonts | `nuxt.config.ts` | Space Grotesk; DxGrafik se sirve desde `public/fonts/`. |

## Pendientes conocidos

- Los modales de contacto y de unión (`Contact*.vue`, `JoinUs*.vue`, `useContact`, `useJoin`) no se muestran en ninguna página. Su endpoint de Google Apps Script es público y no tiene protección contra spam.
- En la versión en español quedan textos en inglés (por ejemplo el titular de la home y la descripción de "Especialistas y Managers").
- Los textos de las posiciones solo existen en español; `/en/careers` los muestra en español.
- La versión en español de términos y condiciones necesita revisión legal.

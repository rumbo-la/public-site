<template>
  <div v-if="label" class="env-ribbon" :class="`env-ribbon--${kind}`" role="note" :aria-label="label">
    <span class="env-ribbon__label">{{ label }}</span>
  </div>
</template>

<script setup lang="ts">
// Diagonal corner ribbon that marks every non-production site, so nobody
// mistakes a local or beta build for the live one. Production renders nothing.
const { t } = useI18n()
const { siteEnv } = useRuntimeConfig().public

// SITE_ENV wins when set; otherwise the dev server is "local" and a build is "production".
const env = siteEnv || (import.meta.dev ? 'local' : 'production')
const kind = env === 'production' ? null : env === 'local' ? 'local' : 'test'
const label = computed(() => (kind ? t(`env.${kind}_ribbon`) : ''))
</script>

<style lang="scss" scoped>
.env-ribbon {
  // Bottom-left keeps it clear of the fixed header; it never captures clicks.
  @apply fixed bottom-0 left-0 w-[170px] h-[170px] overflow-hidden pointer-events-none z-[200];

  &__label {
    @apply absolute block w-[240px] py-2 text-center text-[12px] leading-none font-bold uppercase
      tracking-wide shadow-md;
    left: -62px;
    bottom: 44px;
    transform: rotate(45deg);
  }

  &--test &__label {
    @apply text-black bg-amber-400;
  }

  &--local &__label {
    @apply text-white bg-sky-600;
  }
}
</style>

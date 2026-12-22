<template>
    <figure class="static-diagram">
        <div class="diagram" v-html="svg" />
        <button
            type="button"
            class="copy-source"
            :class="{ copied }"
            :title="copied ? 'Copied' : 'Copy source code'"
            :aria-label="copied ? 'Copied' : 'Copy source code'"
            @click="copy(decodeURIComponent(source))"
        />
    </figure>
</template>
<script setup lang="ts">
import { useClipboard } from "@vueuse/core";

defineProps({
    /**
     * The uri encoded source code of the diagram
     */
    source: {
        type: String,
        required: true
    },
    /**
     * The rendered diagram
     */
    svg: {
        type: String,
        required: true
    }
});

const { copy, copied } = useClipboard({ legacy: true });
</script>
<style scoped>
.static-diagram {
    position: relative;
    margin: 16px 0;
    padding: 24px;
    border: 1px solid var(--vp-c-divider);
    border-radius: 8px;
    color: var(--vp-c-text-1);
}

.diagram :deep(svg) {
    display: block;
    margin: 0 auto;
    max-width: 100%;
    height: auto;
}

.copy-source {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 36px;
    height: 36px;
    border: 1px solid var(--vp-c-divider);
    border-radius: 4px;
    background: var(--vp-c-bg-soft) var(--vp-icon-copy) center / 18px no-repeat;
    opacity: 0;
    transition: opacity 0.25s;
}

.copy-source.copied {
    background-image: var(--vp-icon-copied);
}

.static-diagram:hover .copy-source,
.copy-source:focus-visible,
.copy-source.copied {
    opacity: 1;
}

@media (hover: none) {
    .static-diagram {
        padding-top: 52px;
    }

    .copy-source {
        opacity: 1;
    }
}
</style>

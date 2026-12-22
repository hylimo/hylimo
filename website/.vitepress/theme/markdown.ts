import type { MarkdownRenderer, MarkdownOptions } from "vitepress";
import { hylLanguage } from "./hylLanguage.js";
import { renderStaticDiagram } from "./staticDiagram.js";

/**
 * Key under which the sources of the static diagrams of a page are collected in the markdown env
 */
const staticDiagramsKey = Symbol("staticDiagrams");

/**
 * Creates the placeholder for a static diagram, which is replaced after the page is rendered
 *
 * @param index the index of the diagram on the page
 * @returns the placeholder
 */
function staticDiagramPlaceholder(index: number): string {
    return `<!--static-diagram:${index}-->`;
}

/**
 * Adds support for two kinds of code blocks:
 * - `hylimo` is replaced by a live editor
 * - `hylimo static` is replaced by the diagram, which is already rendered at build time
 *
 * @param renderer the renderer to configure
 */
function config(renderer: MarkdownRenderer) {
    const defaultRenderer = renderer.renderer.rules.fence;

    if (defaultRenderer == undefined) {
        throw new Error("defaultRenderer is undefined");
    }

    renderer.renderer.rules.fence = (tokens, idx, options, env, self) => {
        const token = tokens[idx];
        const langauge = token.info.trim();
        if (langauge === "hylimo") {
            return `<EmbeddedHylimoEditor code="${encodeURIComponent(token.content)}"/>`;
        }
        if (langauge === "hylimo static") {
            const sources: string[] = (env[staticDiagramsKey] ??= []);
            sources.push(token.content);
            return staticDiagramPlaceholder(sources.length - 1);
        }

        return defaultRenderer(tokens, idx, options, env, self);
    };

    const defaultRenderAsync = renderer.renderAsync.bind(renderer);
    renderer.renderAsync = async (src, env = {}) => {
        env[staticDiagramsKey] = [];
        let html = await defaultRenderAsync(src, env);
        for (const [index, source] of (env[staticDiagramsKey] as string[]).entries()) {
            const svg = renderer.utils.escapeHtml(await renderStaticDiagram(source));
            const component = `<StaticDiagram source="${encodeURIComponent(source)}" svg="${svg}"/>`;
            html = html.replace(staticDiagramPlaceholder(index), () => component);
        }
        return html;
    };
}

export default {
    config,
    languages: [hylLanguage],
    languageLabel: {
        hyl: "HyLiMo"
    }
} satisfies MarkdownOptions;

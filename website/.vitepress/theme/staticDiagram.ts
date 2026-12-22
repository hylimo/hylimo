import type { DiagramEngine } from "@hylimo/diagram";

/**
 * Placeholder colors used while rendering, replaced by css colors afterwards.
 * This way, a diagram only has to be rendered once, and follows the theme of the website.
 */
const themeColors = {
    primary: { placeholder: "#010203", css: "currentColor" },
    background: { placeholder: "#040506", css: "var(--vp-c-bg)" }
};

/**
 * The maximum number of steps the interpreter can perform per diagram
 */
const maxExecutionSteps = 1000000;

/**
 * Already rendered diagrams by their source code.
 * Necessary because the same page is rendered multiple times, e.g. also for the search index.
 */
const cache = new Map<string, Promise<string>>();

/**
 * The engine used to render all diagrams, created when it is required for the first time
 */
let engine: Promise<DiagramEngine> | undefined = undefined;

/**
 * Renders a diagram to an svg which can be inlined into a page.
 * Intended to be used at build time, runs without a language server.
 *
 * @param source the source code of the diagram
 * @returns the svg, rejects if the diagram contains any errors
 */
export function renderStaticDiagram(source: string): Promise<string> {
    let result = cache.get(source);
    if (result == undefined) {
        result = renderDiagram(source);
        cache.set(source, result);
    }
    return result;
}

/**
 * Renders a diagram without using the cache
 *
 * @param source the source code of the diagram
 * @returns the svg
 */
async function renderDiagram(source: string): Promise<string> {
    engine ??= import("@hylimo/diagram").then(({ DiagramEngine }) => new DiagramEngine([], maxExecutionSteps));
    const { errors, layoutedDiagram } = await (
        await engine
    ).render(source, {
        theme: "light",
        primaryColor: themeColors.primary.placeholder,
        backgroundColor: themeColors.background.placeholder,
        enableFontSubsetting: true,
        enableExternalFonts: false
    });
    const messages = Object.values(errors).flatMap((group: { message: string }[]) =>
        group.map((error) => error.message)
    );
    if (messages.length > 0 || layoutedDiagram == undefined) {
        throw new Error(`Cannot render diagram: ${messages.join("\n") || "no diagram created"}\n\n${source}`);
    }
    const { SVGRenderer } = await import("@hylimo/diagram-render-svg");
    let svg = await new SVGRenderer(0).render(layoutedDiagram.rootElement, false);
    for (const { placeholder, css } of Object.values(themeColors)) {
        svg = svg.replaceAll(placeholder, css);
    }
    return svg;
}

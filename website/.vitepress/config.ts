import { defineConfig, postcssIsolateStyles } from "vitepress";
import markdown from "./theme/markdown.js";
import { withPwa } from "@vite-pwa/vitepress";

/**
 * The path the website is served from, has to start and end with a slash.
 * Only differs from the default if the website is not deployed to the root of a domain, e.g. on the GitHub Pages of a fork.
 */
const base = process.env.WEBSITE_BASE || "/";

export default withPwa(
    defineConfig({
        title: "HyLiMo",
        base,
        markdown,
        themeConfig: {
            logo: {
                src: "/icons/hylimo.svg",
                width: 35,
                height: 35
            },
            nav: [
                { component: "NavTeleportTarget", props: { "target-id": "diagram-select" } },
                { component: "CustomNavBarMenuLink", props: { item: { text: "Docs", link: "/docs/docs" } } },
                { component: "NavTeleportTarget", props: { "target-id": "copy-diagram-link" } },
                { component: "NavTeleportTarget", props: { "target-id": "save-diagram" } },
                { component: "NavTeleportTarget", props: { "target-id": "export-diagram" } },
                { component: "Settings" }
            ],

            sidebar: [
                {
                    text: "Getting Started",
                    collapsed: false,
                    items: [
                        { text: "Introduction", link: "/docs/docs" },
                        { text: "Hybrid Editor", link: "/docs/editor" },
                        { text: "SyncScript", link: "/docs/syncscript" },
                        { text: "Diagram DSL", link: "/docs/diagram" },
                        { text: "Elements", link: "/docs/elements" },
                        { text: "Shapes", link: "/docs/shapes" }
                    ]
                },
                {
                    text: "Diagram Types",
                    collapsed: false,
                    items: [
                        { text: "UML Class Diagram", link: "/docs/class" },
                        { text: "UML Component Diagram", link: "/docs/component" },
                        { text: "UML Sequence Diagram", link: "/docs/sequence" },
                        { text: "UML Activity Diagram", link: "/docs/activity" },
                        { text: "UML Deployment Diagram", link: "/docs/deployment" },
                        { text: "UML Use Case Diagram", link: "/docs/usecase" },
                        { text: "UML Diagram", link: "/docs/uml" }
                    ]
                },
                {
                    text: "Development",
                    collapsed: false,
                    items: [
                        { text: "Overview", link: "/docs/dev/overview" },
                        { text: "Architecture", link: "/docs/dev/architecture" },
                        { text: "From Text to Diagram", link: "/docs/dev/text-to-diagram" },
                        { text: "From Diagram to Text", link: "/docs/dev/diagram-to-text" },
                        { text: "Language Server and Website", link: "/docs/dev/language-server" },
                        { text: "Graphical Editor", link: "/docs/dev/graphical-editor" },
                        { text: "Extending HyLiMo", link: "/docs/dev/extending" }
                    ]
                }
            ],

            search: {
                provider: "local"
            },

            socialLinks: [{ icon: "github", link: "https://github.com/hylimo/hylimo" }]
        },
        head: [
            [
                "meta",
                {
                    name: "description",
                    content: "Graphical and text editor for diagrams, especially UML diagrams"
                }
            ],
            ["link", { rel: "icon", href: `${base}favicon.ico` }],
            [
                "meta",
                {
                    name: "keywords",
                    content: "UML diagram editor, graphical editor, text editor, diagram editor"
                }
            ],
            [
                "meta",
                {
                    name: "charset",
                    content: "UTF-8"
                }
            ]
        ],
        vite: {
            resolve: {
                dedupe: ["vscode"]
            },
            worker: {
                format: "es"
            },
            server: {
                host: "127.0.0.1"
            },
            css: {
                postcss: {
                    /* Prevents the styles for documentation content from leaking into elements with the class vp-raw */
                    plugins: [postcssIsolateStyles({ includeFiles: [/vp-doc\.css/] })]
                }
            }
        },
        vue: {
            template: {
                compilerOptions: {
                    isCustomElement: (tag) => tag == "relative-time"
                }
            }
        },
        pwa: {
            registerType: "autoUpdate",
            injectRegister: false,
            manifest: {
                name: "HyLiMo",
                short_name: "HyLiMo",
                theme_color: "#1B1B1F",
                background_color: "#1B1B1F",
                icons: [
                    {
                        src: "icons/hylimo-128px.avif",
                        sizes: "128x128",
                        type: "image/avif"
                    },
                    {
                        src: "icons/hylimo-192px.avif",
                        sizes: "192x192",
                        type: "image/avif"
                    },
                    {
                        src: "icons/hylimo-256px.avif",
                        sizes: "256x256",
                        type: "image/avif"
                    },
                    {
                        src: "icons/hylimo-256px.jpg",
                        sizes: "256x256",
                        type: "image/jpeg"
                    },
                    {
                        src: "icons/hylimo-256px.webp",
                        sizes: "256x256",
                        type: "image/webp"
                    },
                    {
                        src: "icons/hylimo-512px.avif",
                        sizes: "512x512",
                        type: "image/avif"
                    },
                    {
                        src: "icons/hylimo.svg",
                        sizes: "128x128",
                        type: "image/svg+xml"
                    }
                ],
                file_handlers: [{ action: "./", accept: { "text/*": [".hyl"] } }]
            },
            maximumFileSizeToCacheInBytes: 10 * 1024 ** 2,
            generateSW: {
                skipWaiting: true,
                clientsClaim: true
            },
            devOptions: {
                enabled: true,
                suppressWarnings: true,
                navigateFallback: base
            }
        }
    })
);

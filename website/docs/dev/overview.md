---
outline: deep
---

# Development overview

This section describes the structure and the internals of HyLiMo for contributors.
For the usage of HyLiMo, see the [introduction](../docs.md).

All diagrams on these pages are HyLiMo diagrams.
Their source code can be copied using the button in the upper right corner.

## Setup

Required: a current [Node.js](https://nodejs.org) LTS release and npm.

```sh
git clone https://github.com/hylimo/hylimo.git
cd hylimo
npm install
npm run build
npm run dev
```

The website, including the editor, is now available at `http://localhost:5173`.

`npm run build` has to run once before the website can start, because the website consumes the _compiled_ packages (their `lib` directories).
While working on a package, keep the compiler running in a second terminal:

```sh
npm run watch
```

| Command                                           | What it does                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| `npm run build`                                   | Builds all packages, including the bundled WebAssembly libraries                  |
| `npm run build:packages`                          | Builds only the TypeScript packages, which is enough unless `wasm-libs` changed   |
| `npm run watch`                                   | Rebuilds the TypeScript packages on every change                                  |
| `npm run dev`                                     | Starts the website in development mode                                            |
| `npm run build -w website`                        | Builds the production website, which also reports dead links in the documentation |
| `npm run lint` / `npm run format`                 | Fixes lint problems / formats all files, append `:check` to only report problems  |
| `node packages/cli/lib/index.js -f <in> -o <out>` | Renders a `.hyl` file to `.svg` or `.pdf` without a browser                       |

::: warning Building with `tsc -b`
Always use the npm scripts, which use `tsconfig.build.json`.
Running `tsc -b` without it writes the output next to the source files.
:::

There is no automated test suite.
Changes are checked by building, linting, and rendering diagrams: the files in [`website/examples`](https://github.com/hylimo/hylimo/tree/main/website/examples) cover all diagram types, so rendering them with the CLI before and after a change reveals unintended differences.

## Concept

The source code is the only persisted representation of a diagram.
Graphical edits are translated into modifications of the source code, from which the diagram is then rendered again:

```hylimo static
activityDiagram {
    object("Text") layout {
        pos = apos(0, 0)
        width = 160
    }
    action("Interpret and layout") layout {
        pos = apos(300, 0)
        width = 220
    }
    object("Diagram") layout {
        pos = apos(300, 200)
        width = 160
    }
    action("Translate into text edit") layout {
        pos = apos(0, 200)
        width = 240
    }

    Text --> `Interpret and layout`
    `Interpret and layout` --> Diagram with {
        over = start(0.25).line(end(0.75))
    }
    Diagram --> `Translate into text edit` with {
        over = start(0.5).line(end(0))
        label("drag, resize, ...", 0.5, 20)
    }
    `Translate into text edit` --> Text with {
        over = start(0.75).line(end(0.25))
    }
}
```

Both directions and the involved components are described on the following pages:

- [From text to diagram](./text-to-diagram.md) describes parser, interpreter and layout
- [From diagram to text](./diagram-to-text.md) describes the translation of graphical edits into text edits
- [Architecture](./architecture.md) describes the packages and their dependencies
- [Language server and website](./language-server.md) describes the language server and its integration into the website
- [Graphical editor](./graphical-editor.md) describes the Sprotty-based user interface
- [Extending HyLiMo](./extending.md) contains instructions for common extensions

## Code locations

| Topic                                           | Location                                                                                                                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language syntax                                 | [`core/src/parser`](https://github.com/hylimo/hylimo/tree/main/packages/core/src/parser), and the formatter and syntax highlighting, see [below](#cross-package-changes)                                           |
| Built-in functions such as `list` or `if`       | [`core/src/stdlib`](https://github.com/hylimo/hylimo/tree/main/packages/core/src/stdlib)                                                                                                                           |
| Diagram elements such as `class` or `comment`   | [`diagram/src/module/diagrams/content`](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/module/diagrams/content)                                                                                   |
| Diagram types and their elements                | [`diagram/src/module/diagrams`](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/module/diagrams)                                                                                                   |
| Layout of elements                              | [`diagram/src/layout`](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/layout)                                                                                                                     |
| Text modifications of graphical edits           | the `edits` of the element, see [From diagram to text](./diagram-to-text.md#edit-definitions)                                                                                                                      |
| Predictions for graphical edits                 | [`language-server/src/edit/handlers`](https://github.com/hylimo/hylimo/tree/main/packages/language-server/src/edit/handlers)                                                                                       |
| Completion and formatting                       | [`language-server/src/completion`](https://github.com/hylimo/hylimo/tree/main/packages/language-server/src/completion), [`format`](https://github.com/hylimo/hylimo/tree/main/packages/language-server/src/format) |
| Mouse interaction, toolbox, selection, snapping | [`diagram-ui/src/features`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features)                                                                                                           |
| SVG and PDF export                              | [`diagram-render-svg`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-render-svg), [`diagram-render-pdf`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-render-pdf)                     |
| Editor page, settings, documentation            | [`website`](https://github.com/hylimo/hylimo/tree/main/website)                                                                                                                                                    |

### Cross-package changes

The following changes affect multiple packages, and missing changes are not necessarily reported by the compiler:

- **Syntax**: the parser in `core`, the [printers](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/format/printers.ts) of the formatter, and the syntax highlighting in [`monaco-editor-support`](https://github.com/hylimo/hylimo/tree/main/packages/monaco-editor-support) and for [this documentation](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/theme/hylLanguage.ts)
- **Element types** in the rendered diagram: the model in `diagram-common`, the layout config in `diagram`, the model class and view in `diagram-ui`, and the SVG and PDF renderers
- **Edit types**: the type in `diagram-common`, its values in `diagram-protocol`, the handler in `language-server`, and the interaction in `diagram-ui`

## Fork deployment

The [workflow](https://github.com/hylimo/hylimo/blob/main/.github/workflows/deploy.yaml) which deploys the official website also deploys forks to their own GitHub Pages.
This provides a public preview of changes, for example for a pull request.
It requires a one-time setup in the fork:

1. Open the **Actions** tab and enable workflows, as GitHub disables them in new forks
2. Open **Settings → Pages** and select **GitHub Actions** as source
3. Push to `main`, or start the workflow manually with **Run workflow** in the **Actions** tab

The website is then available at `https://<user>.github.io/<repository>/`.
Without the second step, the workflow still builds everything, but skips the deployment and leaves a notice on the workflow run.

To deploy a branch other than `main`, select it when starting the workflow manually.
By default, GitHub only allows deployments from the default branch, so first allow the branch in **Settings → Environments → github-pages**.

Outside of a workflow, the environment variable `WEBSITE_BASE` sets the path the website is served from:

```sh
WEBSITE_BASE=/hylimo/ npm run build -w website
```

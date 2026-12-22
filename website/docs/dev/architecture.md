---
outline: deep
---

# Architecture

HyLiMo is a TypeScript monorepo based on npm workspaces.
The libraries are located in [`packages`](https://github.com/hylimo/hylimo/tree/main/packages), and the [`website`](https://github.com/hylimo/hylimo/tree/main/website) combines them into the web-based editor.

## Packages

An arrow means "depends on".
Only the necessary arrows are drawn: if a package can already be reached via another one, a direct dependency on it is omitted.

```hylimo static
componentDiagram(showComponentKeyword = false, showComponentSymbol = false) {
    dx = 270
    dy = 130

    pkg = {
        (name, column, row) = args
        component(name) layout {
            pos = apos(column * dx, row * dy)
            width = 210
        }
    }

    down = {
        (from, to) = args
        from --> to with {
            over = start(0.25).line(end(0.75))
        }
    }

    editorSupport = pkg("monaco-editor-support", 0, 0)
    website = pkg("website", 1, 0)
    cli = pkg("cli", 2, 0)
    server = pkg("language-server", 0, 1)
    ui = pkg("diagram-ui", 1, 1)
    pdf = pkg("diagram-render-pdf", 2, 1)
    protocol = pkg("diagram-protocol", 1, 2)
    svg = pkg("diagram-render-svg", 2, 2)
    common = pkg("diagram-common", 1, 3)
    diagram = pkg("diagram", 1, 4)
    core = pkg("core", 0, 5)
    fontFiles = pkg("fonts", 1, 5)
    wasm = pkg("wasm-libs", 2, 5)

    down(website, ui)
    down(cli, pdf)
    down(ui, protocol)
    down(pdf, svg)
    down(protocol, common)
    down(diagram, fontFiles)

    website --> editorSupport with {
        over = start(0.5).line(end(0))
    }
    website --> server with {
        over = start(0.3).axisAligned(-0.5, end(0.75))
    }
    website --> pdf with {
        over = start(0.2).axisAligned(-0.5, end(0.7))
    }
    ui --> svg with {
        over = start(0.2).axisAligned(-0.5, end(0.7))
    }
    server --> protocol with {
        over = start(0.2).axisAligned(-0.5, end(0.7))
    }
    server --> diagram with {
        over = start(0.25).axisAligned(0, end(0.5))
    }
    svg --> diagram with {
        over = start(0.25).axisAligned(0, end(0))
    }
    diagram --> common with {
        over = start(0.75).line(end(0.25))
    }
    diagram --> core with {
        over = start(0.3).axisAligned(-0.5, end(0.75))
    }
    diagram --> wasm with {
        over = start(0.2).axisAligned(-0.5, end(0.75))
    }
}
```

| Package                                                                                              | Responsibility                                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [`core`](https://github.com/hylimo/hylimo/tree/main/packages/core)                                   | [SyncScript](../syncscript.md): lexer, parser, interpreter, types and standard library. Knows nothing about diagrams                   |
| [`diagram`](https://github.com/hylimo/hylimo/tree/main/packages/diagram)                             | The diagram DSL, all diagram types, and the layout engine. `DiagramEngine` turns text into a diagram                                   |
| [`diagram-common`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-common)               | The model of a layouted diagram, and the geometry shared by server, user interface and renderers                                       |
| [`diagram-protocol`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-protocol)           | The messages exchanged between graphical editor and language server                                                                    |
| [`language-server`](https://github.com/hylimo/hylimo/tree/main/packages/language-server)             | Manages open documents: diagnostics, completion, formatting, and the translation of graphical edits into text edits                    |
| [`diagram-ui`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui)                       | The graphical editor, based on [Sprotty](https://sprotty.org)                                                                          |
| [`diagram-render-svg`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-render-svg)       | Renders a layouted diagram to SVG                                                                                                      |
| [`diagram-render-pdf`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-render-pdf)       | Renders a layouted diagram to PDF                                                                                                      |
| [`cli`](https://github.com/hylimo/hylimo/tree/main/packages/cli)                                     | Command line interface to render `.hyl` files                                                                                          |
| [`monaco-editor-support`](https://github.com/hylimo/hylimo/tree/main/packages/monaco-editor-support) | Syntax highlighting, language configuration and themes for the Monaco text editor                                                      |
| [`fonts`](https://github.com/hylimo/hylimo/tree/main/packages/fonts)                                 | The default fonts, embedded into JavaScript files                                                                                      |
| [`wasm-libs`](https://github.com/hylimo/hylimo/tree/main/packages/wasm-libs)                         | WebAssembly libraries (font subsetting, path simplification), embedded into JavaScript files so that they work in browsers and Node.js |

## Package boundaries

- **Language and diagrams**: `core` contains no diagram-specific code. Diagram functionality is passed to the interpreter as `InterpreterModule`s, which contain expressions evaluated before the source code
- **Diagram model**: [`Root`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/model/elements/root.ts) and its children are plain JSON objects without methods or references to the interpreter. They can therefore be sent from a worker to the user interface, and are the only input of the renderers
- **Server and user interface**: both communicate only using `diagram-protocol`. `diagram-ui` depends neither on `core` nor on `language-server`, so any information about the source code has to be part of the diagram or of a message

## Entry points

- The **CLI** creates a `DiagramEngine`, renders a file, and passes the result to a renderer. Its [single source file](https://github.com/hylimo/hylimo/blob/main/packages/cli/src/index.ts) is the shortest complete example of the pipeline
- The **website** runs the language server in web workers, and connects it to the Monaco text editor and the graphical editor, see [Language server and website](./language-server.md)

## Conventions

- Public API is exported from the `src/index.ts` of a package. Other packages import from the package name, never from a path inside of it
- Relative imports end with `.js`, as the compiled files are ES modules
- Exported and internal members are documented with JSDoc blocks. Line comments are not used
- Versions of all packages are kept in sync with `npm run set-version <version>`

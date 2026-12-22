---
outline: deep
---

# Language server and website

The [language server](https://github.com/hylimo/hylimo/tree/main/packages/language-server) manages open documents, and provides diagnostics, completion, formatting and graphical editing.
It communicates using the [Language Server Protocol](https://microsoft.github.io/language-server-protocol/) (LSP), extended by diagram-specific messages.

## Runtime architecture

The website has no backend.
The language server runs in web workers, so that rendering a diagram does not block the user interface:

```hylimo static
deploymentDiagram {
    device("Browser") {
        executionEnvironment("Main thread", keyword = "thread") {
            component("Text editor", keyword = "Monaco") layout {
                pos = apos(0, 0)
                width = 220
            }
            component("Graphical editor", keyword = "Sprotty") layout {
                pos = apos(380, 0)
                width = 220
            }
            component("Language client") layout {
                pos = apos(0, 170)
                width = 220
            }
            `Text editor` -- `Language client` with {
                over = start(0.25).line(end(0.75))
            }
            `Graphical editor` -- `Language client` with {
                over = start(0.25).axisAligned(0, end(0))
            }
        } layout {
            pos = apos(0, 0)
        }
        executionEnvironment("Primary worker", keyword = "web worker") {
            component("Primary server", keyword = "LanguageServer") layout {
                width = 220
            }
        } layout {
            pos = apos(-190, 440)
        }
        executionEnvironment("Secondary worker", keyword = "web worker") {
            component("Secondary server", keyword = "LanguageServer") layout {
                width = 220
            }
        } layout {
            pos = apos(190, 440)
        }
        `Language client` -- `Primary server` with {
            over = start(0.34).line(end(0.66))
            label("LSP", 0.27, 25)
        }
        `Primary server` -- `Secondary server` with {
            over = start(0).line(end(0.5))
        }
    }
}
```

Both workers execute the [same code](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/util/languageServer.ts).
The [`lspPlugin`](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/theme/lspPlugin.ts) of the website starts them, configures one of them as the secondary server, and forwards messages between them.
There is one language client and one pair of workers per browser tab, shared by all editors on a page.

- The **primary server** handles all documents, completion, formatting, and graphical edits
- The **secondary server** only executes and layouts diagrams on behalf of the primary one. The primary server therefore stays responsive, and can answer with [predictions](./diagram-to-text.md#prediction) while a diagram is being rendered

If no secondary server is available, the primary one renders diagrams itself.

## Language server structure

[`LanguageServer`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/languageServer.ts) registers the handlers for all LSP messages, and distributes them to the other classes:

```hylimo static
<!--@include: ../../examples/language-server.hyl-->
```

| Class                                                                                                                                             | Responsibility                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [`Diagram`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/diagram/diagram.ts)                                           | The state of one open document: its current diagram, and its `TransactionManager`. Renders after each change and publishes diagnostics |
| [`DiagramImplementationManager`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/diagram/diagramImplementationManager.ts) | Decides where a diagram is rendered: in the same process (local), or in another language server (remote)                               |
| [`DiagramServerManager`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/diagramServerManager.ts)                         | Manages the connected graphical editors. There can be several of them for one document                                                 |
| [`DiagramServer`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/edit/diagramServer.ts)                                  | The counterpart of one graphical editor. Based on the server part of Sprotty, sends diagrams and receives actions                      |
| [`CompletionEngine`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/completion/completionEngine.ts)                      | Code completion, see below                                                                                                             |

If no diagram can be created because of an error, only the diagnostics are updated.
The graphical editor keeps showing the last valid diagram, but does not allow editing it.

### Messages

The regular LSP messages are used for everything related to text.
The additional ones are defined in [`diagram-protocol`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-protocol/src):

- **Opening, closing, and actions**: a graphical editor registers for a document. Afterwards, both sides exchange Sprotty _actions_, small JSON objects with a `kind`
- **Diagram requests**: render some source code once, without opening a document. This is used for the previews on the website
- **Configuration**: theme, precision of graphical edits, and which features of the graphical editor are enabled
- **Remote messages**: the communication between primary and secondary server

## Completion

SyncScript is dynamic, so the available functions at a specific position can only be determined by executing the code.
This is implemented by the [`CompletionEngine`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/completion/completionEngine.ts):

```hylimo static
activityDiagram {
    dy = 105

    step = {
        (name, row) = args
        action(name) layout {
            pos = apos(0, row * dy)
            width = 300
        }
    }

    parseCode = step("Parse, tolerating incomplete code", 0)
    replaceCode = step("Replace expression at the cursor", 1)
    execute = step("Execute the code", 2)
    reached = decision("Cursor reached?") layout {
        pos = apos(0, 3.3 * dy)
    }
    collect = step("Read fields of the target object", 4.6)
    items = object("Completion items") layout {
        pos = apos(0, 5.6 * dy)
    }
    nothing = object("No items") layout {
        pos = apos(260, 3.3 * dy)
    }

    down = {
        (from, to) = args
        from --> to with {
            over = start(0.25).line(end(0.75))
        }
    }

    down(parseCode, replaceCode)
    down(replaceCode, execute)
    down(execute, reached)
    down(collect, items)
    reached --> collect with {
        over = start(0.25).line(end(0.75))
        label("[yes]", 0.5, 30)
    }
    reached --> nothing with {
        over = start(0).line(end(0.5))
        label("[no]", 0.4, 22)
    }
}
```

The expression at the cursor is replaced by one which throws a [`CompletionError`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/completion/completionError.ts) containing the available fields.
This stops the execution, and the items are returned as result.
Documentation and snippets come from the `docs`, `params` and `snippet` given to `fun` and `jsFun`.

## Formatting

The [formatter](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/format/formatter.ts) is a Prettier plugin based on the concrete syntax tree of the parser.
Each grammar rule needs a [printer](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/format/printers.ts), which has to be adapted if the syntax changes.

## Website

The website is a [VitePress](https://vitepress.dev) site, whose pages contain Vue components:

| Path                                                                                                            | Contents                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [`docs`](https://github.com/hylimo/hylimo/tree/main/website/docs)                                               | This documentation                                                                                                         |
| [`examples`](https://github.com/hylimo/hylimo/tree/main/website/examples)                                       | The example diagrams, listed in [`examples.ts`](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/examples.ts) |
| [`HylimoEditor.vue`](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/components/HylimoEditor.vue) | The hybrid editor: Monaco, the graphical editor, and the synchronization between them                                      |
| [`Home.vue`](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/components/Home.vue)                 | The main page: opening, saving, sharing and exporting diagrams                                                             |
| [`theme`](https://github.com/hylimo/hylimo/tree/main/website/.vitepress/theme)                                  | Setup of the language client, styles, and default settings                                                                 |

The language of a code block in the documentation decides how it is displayed:

| Language        | Result                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `hylimo`        | A live editor, used for interactive examples                                                                      |
| `hylimo static` | The diagram as an image, used on these pages. It is rendered at build time, so an invalid diagram fails the build |
| `hyl`           | Only the highlighted source code                                                                                  |

---
outline: deep
---

# Graphical editor

The package [`diagram-ui`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui) contains the graphical editor.
It is based on [Sprotty](https://sprotty.org), a framework for web-based diagrams.
For its general concepts, see the [Sprotty documentation](https://sprotty.org/docs/).

## Data flow

Sprotty uses a unidirectional data flow.
All changes to the displayed diagram are performed by dispatching an action:

```hylimo static
activityDiagram {
    dx = 330
    dy = 160

    node = {
        (creator, name, column, row) = args
        creator(name) layout {
            pos = apos(column * dx, row * dy)
            width = 220
        }
    }

    listener = node(action, "Mouse listener", 0, 0)
    dispatcher = node(action, "ActionDispatcher", 0, 1)
    stack = node(action, "Command", 0, 2)
    model = node(object, "Model (S* classes)", 0, 3)
    view = node(action, "View", 1, 3)
    dom = node(object, "SVG in the browser", 1, 0)
    proxy = node(action, "DiagramServerProxy", -1, 1)
    server = node(object, "Language server", -1, 2)

    down = {
        (from, to, text) = args
        from --> to with {
            over = start(0.25).line(end(0.75))
            if(text != null) {
                label(text, 0.5, 45)
            }
        }
    }

    down(listener, dispatcher, "actions")
    down(dispatcher, stack, "local")
    down(stack, model, "changes")
    proxy <--> server with {
        over = start(0.25).line(end(0.75))
    }
    model --> view
    view --> dom with {
        over = start(0.75).line(end(0.25))
    }
    dom --> listener with {
        over = start(0.5).line(end(0))
        label("events", 0.5, -22)
    }
    dispatcher --> proxy with {
        over = start(0.55).line(end(0.95))
        label("edits", 0.5, -22)
    }
    proxy --> dispatcher with {
        over = start(0.05).line(end(0.45))
        label("updates", 0.5, -4)
    }
}
```

- **Mouse and key listeners** convert DOM events into actions
- **Commands** handle actions locally, for example to change the selection or the viewport
- The [**`DiagramServerProxy`**](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/base/diagramServerProxy.ts) forwards all actions which concern the source code to the [language server](./language-server.md). New diagrams are also received as actions
- **Views** render the model to virtual DOM nodes using [Snabbdom](https://github.com/snabbdom/snabbdom)

There are two actions which change the content of the diagram.
`UpdateModelAction` contains a complete new diagram, and `IncrementalUpdateAction` only contains individual changed fields, which is used for [predictions](./diagram-to-text.md#prediction).

## Structure

| Directory                                                                                         | Contents                                                                                          |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [`model`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/model)               | One class per element type, prefixed with `S`. Adds behavior to the plain data sent by the server |
| [`views`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/views)               | One view per element type                                                                         |
| [`features`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features)         | Interaction features, one directory per feature                                                   |
| [`base`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/base)                 | Extended versions of Sprotty base classes, and shared helpers                                     |
| [`di.config.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/di.config.ts) | `createContainer`, which creates the dependency injection container                               |

The most important features are:

| Feature                                                                                                                            | Purpose                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [`move`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features/move)                                         | Generic drag operation which results in a transaction   |
| [`canvas-content-move-edit`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features/canvas-content-move-edit) | Moving, resizing and rotating elements                  |
| [`toolbox`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features/toolbox)                                   | The toolbox, the available tools, and adding elements   |
| [`create-connection`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features/create-connection)               | Drawing connections                                     |
| [`snap`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features/snap)                                         | Snapping to other elements and to the grid              |
| [`update`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-ui/src/features/update)                                     | Applying diagrams and predictions, including animations |

## Dependency injection

Sprotty uses [Inversify](https://inversify.io) for dependency injection.
Each feature has a `di.config.ts`, which exports a `ContainerModule`:

```ts
export const selectModule = new ContainerModule(({ bind, rebind }) => {
  bind(SelectMouseListener).toSelf().inSingletonScope();
  rebind(SprottySelectMouseListener).toService(SelectMouseListener);
  bind(BoxSelectMouseListener).toSelf().inSingletonScope();
  bind(TYPES.MouseListener).toService(BoxSelectMouseListener);
});
```

This shows the two most common cases: replacing something provided by Sprotty using `rebind`, and adding another listener by binding it to one of the [`TYPES`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/features/types.ts).
A new module has to be loaded in `createContainer`.

::: warning Extending a class with injected fields
Injections are not inherited automatically.
If the base class has `@inject` fields, the subclass needs `@injectFromBase()` in addition to `@injectable()`:

```ts
@injectFromBase()
@injectable()
export class MyMouseListener extends MouseListener {}
```

A missing decorator is neither reported by the compiler nor when the container is created.
The inherited fields are `undefined` at runtime.
:::

## Listeners and tools

Whether a mouse listener is allowed to react depends on the active tool.
Extend the [`MouseListener`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/base/mouseListener.ts) of this package instead of the one of Sprotty, which provides the necessary helpers, for example `isRegularInteractionTool`.
A listener for graphical edits should also check that the diagram is currently valid, as otherwise the positions in the source code do not match the displayed diagram.

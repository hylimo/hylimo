---
outline: deep
---

# From diagram to text

Graphical edits, such as moving an element, are translated into modifications of the source code.
This page describes this translation using the following example:

```hyl
classDiagram {
    class("Movie")

    class("Actor") layout {
        pos = apos(0, 150)
    }
}
```

After moving both classes by 40 to the right and by 20 down, the source code is:

```hyl
classDiagram {
    class("Movie") layout {
        pos = apos(40, 20)
    }

    class("Actor") layout {
        pos = apos(40, 170)
    }
}
```

For `Actor`, the existing coordinates are replaced.
`Movie` has no coordinates yet, so a whole `layout` block is added.
The user interface sends the same kind of message in both cases.
The text modification is already defined when the diagram is interpreted.

## Edit definitions

Every element has an `edits` object, which maps the type of an edit to a description of the necessary text change.
It is filled while the source code is interpreted, as both the value and [its source expression](./text-to-diagram.md#source-tracking) are available at this point.

For example, assigning the x coordinate of an absolute point also defines the edit for moving it horizontally, see [`AbsolutePointLayoutConfig`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/elements/canvas/absolutePointLayoutConfig.ts):

```hyl
args.self._x = it
args.self.edits["update/move/x"] = createAdditiveEdit(it, "dx")
```

`createAdditiveEdit` creates the edit based on the source expression of `it`.
Results for moving an element by 5:

| Expression  | After the edit | Reason                                                   |
| ----------- | -------------- | -------------------------------------------------------- |
| `10`        | `15`           | A number is replaced                                     |
| `width + 3` | `width + 8`    | A number which is added at the end is replaced           |
| `width`     | `width + 5`    | Anything else is kept, and the difference is added to it |

If the element was created without a position, there is no expression to modify.
In this case, [`registerCanvasElement`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/content/base/canvasContent.ts) defines the edit, which appends a `layout` block using `createAppendScopeEdit`.

These functions are defined in [`editModule`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/base/editModule.ts):

| Function                | Effect on the text                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `createReplaceEdit`     | Replaces an expression                                                               |
| `createAdditiveEdit`    | Adds a difference to a numeric expression                                            |
| `createAddEdit`         | Adds a new line to the body of a function, for example a `width` to a `layout` block |
| `createAddArgEdit`      | Adds a missing argument to a function call                                           |
| `createAppendEdit`      | Appends code after an expression                                                     |
| `createAppendScopeEdit` | Appends a block such as `layout { ... }` after an expression                         |

The new text is not a fixed string, but a [JSONata](https://jsonata.org) expression which is evaluated with the values of the edit, for example `dx`.
If the target cannot be edited, for example because it is part of a library function, the result is `null`, and the graphical editor does not offer the interaction.

When the [layout tree is built](./text-to-diagram.md#layout-tree), the expressions are replaced by their ranges in the source code.
The layouted diagram thus contains the supported edits of each element, including the affected source code ranges.

## Transactions

A drag operation is a _transaction_: a sequence of messages with the same transaction id, each of which describes the total movement since the start.
As the messages are not relative to each other, the server can skip intermediate ones.

```hylimo static
sequenceDiagram {
    ui = participant("Graphical editor")
    server = participant("Language server", margin = 260)
    engine = participant("DiagramEngine")
    editor = participant("Text editor")

    message = {
        (from, to, content, position) = args
        delay(20)
        from -->> to with {
            label(content, position, 22)
        }
    }
    answer = {
        (from, to, content) = args
        delay(20)
        from ..>> to with {
            label(content, 0.5, -22)
        }
    }

    activate(ui)
    message(ui, server, "TransactionalAction", 0.5)
    activate(server)
    answer(server, ui, "IncrementalUpdateAction")
    message(server, editor, "workspace/applyEdit", 0.25)
    deactivate(server, after = 5)
    activate(editor)

    frame("loop", subtext = "until rendered", left = ui, right = server, after = 10) {
        message(ui, server, "TransactionalAction", 0.5)
        answer(server, ui, "IncrementalUpdateAction")
    }

    delay(20)
    editor -->> server with {
        label("textDocument/didChange", 0.77, -22)
    }
    deactivate(editor, after = 5)
    activate(server)
    message(server, engine, "render", 0.5)
    activate(engine)
    answer(engine, server, "new diagram")
    deactivate(engine, after = 5)
    answer(server, ui, "UpdateModelAction")
    message(server, editor, "next applyEdit", 0.25)
    deactivate(server, after = 5)
    deactivate(ui, after = 10)
}
```

### Edit request

[`MoveEditCanvasContentMouseListener`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/features/canvas-content-move-edit/moveEditCanvasContentMouseListener.ts) reacts to the mouse button.
Depending on what is below the cursor, it creates a [`MoveHandler`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/features/move/moveHandler.ts) for moving, resizing or rotating.
On every mouse movement, the handler creates a [`TransactionalAction`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-protocol/src/diagram/transaction), which is sent to the server:

```json
{
  "kind": "transactionalAction",
  "transactionId": "...",
  "sequenceNumber": 3,
  "committed": false,
  "edits": [
    {
      "types": ["update/move/x", "update/move/y"],
      "values": { "dx": 43, "dy": 53 },
      "elements": ["<id of the point>"]
    }
  ]
}
```

The message does not refer to the source code.
`committed` is set in the last message, when the mouse button is released.

### Prediction

Rendering a large diagram can take longer than a frame.
The server therefore predicts the result of the edit instead of waiting for the rendered diagram.
The [`TransactionManager`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/edit/transactionManager.ts) asks the [`EditHandler`](https://github.com/hylimo/hylimo/blob/main/packages/language-server/src/edit/handlers/editHandler.ts) of the edit type for the changed fields of the affected elements, for example the `x` coordinate of a moved point.
The result is sent back as `IncrementalUpdateAction` and applied immediately.

Predictions only affect the displayed diagram, and are replaced by the rendered diagram as soon as it is available.
Some edits, such as creating an element, do not support predictions.

### Text edit

With the first message, a [`TransactionalEdit`](https://github.com/hylimo/hylimo/tree/main/packages/language-server/src/edit/edit) is created from the `edits` of the elements.
It evaluates the templates, and the server asks the text editor to apply the resulting text edit.

There is at most one pending text edit.
Until the diagram has been rendered again, further messages only result in predictions, and only the most recent message is stored.

### Re-rendering

The text editor applies the edit, and reports the change to the server using the regular `textDocument/didChange` notification.
The whole diagram is then rendered again.
During an active transaction, the server additionally handles the following:

- The source code ranges of the edits are updated based on the text change
- If newer messages have been received, their prediction is applied to the new diagram before it is sent to the user interface

Afterwards, the next text edit is applied, using the most recent message.
The transaction ends after the committed message has been applied.

::: details Undo
Each text edit would normally be a separate undo step.
[`HylimoEditor.vue`](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/components/HylimoEditor.vue) merges all text edits which belong to the same transaction, so that a drag can be undone in one step.
:::

## Edit types

All graphical edits use this mechanism, and only differ in their types and values:

| Interaction                | Edit type                                                                  |
| -------------------------- | -------------------------------------------------------------------------- |
| Move, resize, rotate       | `update/move/x`, `update/resize/width`, `update/rotate`, ...               |
| Move a label along a line  | `update/move-lpos/pos`, `update/move-lpos/dist`                            |
| Bend or split a connection | `update/axis-aligned-segment/pos`, `update/split-canvas-line-segment`, ... |
| Add an element via toolbox | `toolbox/<group>/<name>`, for example `toolbox/Comment/Comment`            |
| Draw a connection          | `connection/<operator>`, for example `connection/-->`                      |

The `update` types are defined in [`DefaultEditTypes`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/model/elements/defaultEditTypes.ts).
Toolbox and connection edits belong to the root element, and are defined by the content modules of the diagram type.
The user interface creates the toolbox from the edits it finds, so a new entry does not require any change to `diagram-ui`.

Double-clicking an element to navigate to its definition is not an edit, but is also based on source tracking.

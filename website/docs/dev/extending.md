---
outline: deep
---

# Extending HyLiMo

This page contains step-by-step instructions for the most common extensions.
Most of them only require changes to the package [`diagram`](https://github.com/hylimo/hylimo/tree/main/packages/diagram).

## Extension types

```hylimo static
activityDiagram {
    dx = 350
    dy = 160

    question = {
        (text, row) = args
        decision(text) layout {
            pos = apos(0, row * dy)
            width = 310
            height = 120
        }
    }
    answer = {
        (text, row) = args
        action(text) layout {
            pos = apos(dx, row * dy)
            width = 220
        }
    }

    notation = question("Only for one diagram?", 0)
    existing = question("Combines existing elements?", 1)
    interaction = question("New kind of interaction?", 2)

    snippet = answer("Function in the diagram", 0)
    content = answer("New content module", 1)
    edit = answer("New edit type", 2)
    element = action("New element type") layout {
        pos = apos(0, 3 * dy)
        width = 220
    }

    yes = {
        (from, to) = args
        from --> to with {
            over = start(0).line(end(0.5))
            label("[yes]", 0.4, 22)
        }
    }
    no = {
        (from, to) = args
        from --> to with {
            over = start(0.25).line(end(0.75))
            label("[no]", 0.5, 25)
        }
    }

    yes(notation, snippet)
    yes(existing, content)
    yes(interaction, edit)
    no(notation, existing)
    no(existing, interaction)
    no(interaction, element)
}
```

A new UML element is nearly always a content module.
A new element type is only necessary if the element cannot be composed of [shapes](../shapes.md), text and containers, and requires changes in multiple packages.

::: tip Prototyping in SyncScript
Content modules are mostly SyncScript code.
New elements can be prototyped as a function in a regular diagram, and moved to a module afterwards.
:::

## Adding a diagram element

This example adds a `badge`, a small rounded label.
The existing [`comment`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/content/uml/comment.ts) is similar and shows some additional features.

### Content module

Create `packages/diagram/src/module/diagrams/content/uml/badge.ts`:

<!-- prettier-ignore -->
```ts
import { assign, fun, id, stringType } from "@hylimo/core";
import {
  createToolboxEditExpression,
  SCOPE
} from "../../../base/dslModule.js";
import { ContentModule } from "../contentModule.js";

/**
 * Module providing the badge element
 */
export const badgeModule = ContentModule.create(
  "uml/badge",
  ["common/defaultShapes"],
  [],
  [
    assign(
      "_badge",
      fun(`
        (content) = args
        canvasElement(class = list("badge-element")) {
          shape(shape = scope.defaultShapes.rect, cornerRounding = 10) {
            text {
              span(text = content)
            }
          }
        }
      `)
    ),
    id(SCOPE).assignField(
      "badge",
      fun(
        `
          (content) = args
          element = _badge(content)
          scope.internal.registerCanvasElement(element, args, args.self)
        `,
        {
          docs: "Creates a badge.",
          params: [[0, "the text of the badge", stringType]],
          snippet: `("$1")`,
          returns: "The created badge"
        }
      )
    ),
    `
      scope.styles {
        cls("badge-element") {
          vAlign = "center"
          hAlign = "center"

          type("text") {
            margin = 5
          }
        }
      }
    `,
    createToolboxEditExpression("Badge/Badge", 'badge("New")')
  ]
);
```

The module consists of four parts:

- `_badge` creates the element. It is an internal helper, so it is not added to the scope
- `scope.badge` is the function available in diagrams. `registerCanvasElement` adds the element to the canvas, and makes it movable, resizable and rotatable. Its second argument, `args`, provides the [source](./text-to-diagram.md#source-tracking) of the element. `docs`, `params` and `snippet` are used for validation and completion
- The default styles, which refer to the classes assigned to the element. Styles are preferable to fixed values, because users can override them
- The toolbox entry, consisting of group, name, and the code to insert

The second and third argument of `ContentModule.create` are the names of modules which have to be evaluated before this one, and of modules which are only needed once the function is called.
Dependencies are added automatically, a diagram type does not have to list them.

### Registration

1. Add it to the list in [`contents.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/content/contents.ts), so that it can be found as dependency
2. Add it to the diagram types which should offer it, for example [`classDiagramModule.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/classDiagramModule.ts) and [`umlDiagramModule.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/umlDiagramModule.ts)

### Verification

Run `npm run build:packages`, and use the element in the editor.
The following should work without any further changes:

- The element is offered by the completion, including its documentation
- It is part of the toolbox
- Dragging it for the first time adds a `layout` block, dragging it again only changes the numbers

Finally, describe it on the page of the diagram type in [`website/docs`](https://github.com/hylimo/hylimo/tree/main/website/docs).

::: tip Elements with a title and compartments
For anything similar to a class, use `scope.internal.createClassifier` and `registerClassifier` instead.
[`class.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/content/uml/class.ts) is a short example.
Titles, keywords, sections, ports and nesting are added by listing the respective content handlers.
:::

## Adding a configuration property

Configuration properties are the named arguments of a diagram function, such as `classDiagram(abstractAsProperty = true)`.
They are declared by the content module which uses them, as last argument of `ContentModule.create`:

```ts
[["badgePrefix", "Text in front of each badge", stringType, str("")]];
```

The value is available as `scope.internal.config.badgePrefix`.
All diagram types which include the module automatically support the property.
If a diagram type needs a different default value, pass it as `configDefaults` to `createDiagramModule`.

## Adding a diagram type

1. Add a name to [`DiagramModuleNames`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagramModuleNames.ts)
2. Create a module next to the [existing ones](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/module/diagrams), which passes the name of the function, its documentation, and the list of content modules to `createDiagramModule`
3. Add it to the default modules in [`diagramModules.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagramModules.ts), and export it in [`index.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/index.ts)
4. Add an example to [`website/examples`](https://github.com/hylimo/hylimo/tree/main/website/examples) and [`examples.ts`](https://github.com/hylimo/hylimo/blob/main/website/.vitepress/examples.ts), and a page to the documentation

## Adding an element type

An element type is a new primitive of the layout engine, next to `shape`, `text` or `canvasElement`.
The necessary changes depend on whether it is part of the layouted diagram.

If it is not, a new [`LayoutConfig`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/layoutElement.ts) registered in [`layouts.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/layouts.ts) is sufficient, and its function in the DSL is created automatically.
[`ContainerLayoutConfig`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/elements/containerLayoutConfig.ts), which only arranges its children, is an example.

If it is, it also has to be rendered:

1. Define its model in [`diagram-common`](https://github.com/hylimo/hylimo/tree/main/packages/diagram-common/src/model/elements)
2. Create and register the `LayoutConfig`, which returns this model from `layout`
3. Create a model class and a view in `diagram-ui`, and register both with `configureModelElement` in [`di.config.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-ui/src/di.config.ts)
4. Support it in [`SimplifiedDiagramVisitor`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/model/simplified/simplifiedDiagramVisitor.ts), and in the SVG and PDF renderers

## Adding an edit type

An edit type is a new way to modify a diagram graphically, see [From diagram to text](./diagram-to-text.md) for the concept.

1. Add the type to [`DefaultEditTypes`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/model/elements/defaultEditTypes.ts), and its values to [`defaultEditTypes.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-protocol/src/diagram/transaction/defaultEditTypes.ts) in `diagram-protocol`
2. Assign the edit to the `edits` of the affected elements, either in the prototype of a `LayoutConfig` or in a content module, using the functions of [`editModule`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/base/editModule.ts)
3. Implement an [`EditHandler`](https://github.com/hylimo/hylimo/tree/main/packages/language-server/src/edit/handlers) and add it to `defaultEditRegistry`. It rounds the values, and predicts the result. Predictions are optional: if no updates are returned, the diagram is only updated after it has been rendered
4. Create the `TransactionalAction` in `diagram-ui`, usually with a new `MoveHandler`. Only offer the interaction if the element has the edit, which can be checked with [`EditSpecification`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/model/elements/editSpecification.ts)

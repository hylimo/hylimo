---
outline: deep
---

# From text to diagram

This page describes how source code is transformed into a layouted diagram.
This is implemented in the packages `core` and `diagram`, and coordinated by [`DiagramEngine.render`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/diagramEngine.ts).

## Overview

Rectangles represent data, rounded rectangles represent processing steps:

```hylimo static
activityDiagram {
    dy = 90
    dx = 330

    data = {
        (name, column, row) = args
        object(name) layout {
            pos = apos(column * dx, row * dy)
            width = 240
        }
    }
    step = {
        (name, column, row) = args
        action(name) layout {
            pos = apos(column * dx, row * dy)
            width = 240
        }
    }
    down = {
        (from, to) = args
        from --> to with {
            over = start(0.25).line(end(0.75))
        }
    }
    up = {
        (from, to) = args
        from --> to with {
            over = start(0.75).line(end(0.25))
        }
    }

    source = data("Source code", 0, 0)
    parser = step("Parser", 0, 1)
    ast = data("AST", 0, 2)
    transformer = step("RuntimeAstTransformer", 0, 3)
    executable = data("Executable AST", 0, 4)
    interpreter = step("Interpreter", 0, 5)

    objects = data("Runtime objects", 1, 5)
    create = step("Layout.create", 1, 4)
    tree = data("Layout tree", 1, 3)
    engine = step("LayoutEngine.layout", 1, 2)
    root = data("Root (diagram)", 1, 1)

    down(source, parser)
    down(parser, ast)
    down(ast, transformer)
    down(transformer, executable)
    down(executable, interpreter)
    interpreter --> objects
    up(objects, create)
    up(create, tree)
    up(tree, engine)
    up(engine, root)
}
```

Errors in the source code do not cause `render` to throw.
They are returned grouped by lexing, parsing, interpretation and layout, and converted to diagnostics by the language server.

## Parsing

[`Parser`](https://github.com/hylimo/hylimo/blob/main/packages/core/src/parser/parser.ts) is based on [Chevrotain](https://chevrotain.io).
It produces a concrete syntax tree, which the [`cstToAstTransformer`](https://github.com/hylimo/hylimo/blob/main/packages/core/src/parser/cstToAstTransformer.ts) converts into the [AST](https://github.com/hylimo/hylimo/tree/main/packages/core/src/ast).
The AST contains only [expressions](https://github.com/hylimo/hylimo/blob/main/packages/core/src/ast/expression.ts), as SyncScript has no statements.

Every expression carries metadata: its range in the source code, and whether it can be edited.
The range is used for error messages and for modifying the source code.

## Interpretation

The [`RuntimeAstTransformer`](https://github.com/hylimo/hylimo/blob/main/packages/core/src/runtime/runtimeAstTransformer.ts) wraps each AST expression in an [executable expression](https://github.com/hylimo/hylimo/tree/main/packages/core/src/runtime/ast), which implements its evaluation.
The [`Interpreter`](https://github.com/hylimo/hylimo/blob/main/packages/core/src/runtime/interpreter/interpreter.ts) then evaluates them one after another.
Each run starts with a fresh context, so no state is carried over between two renderings.
The number of steps is limited, so an endless loop in a diagram results in an error.

### Source tracking

Evaluating an expression results in a [`LabeledValue`](https://github.com/hylimo/hylimo/blob/main/packages/core/src/runtime/objects/labeledValue.ts): the value itself, and the expression which created it.

```hylimo static
classDiagram {
    class("LabeledValue") {
        public {
            value : BaseObject
            source : Expression
        }
    }

    class("Expression") {
        public {
            metadata : ExpressionMetadata
        }
    } layout {
        pos = apos(420, 0)
    }

    class("ExpressionMetadata") {
        public {
            range : Range
            isEditable : boolean
        }
    } layout {
        pos = apos(420, 200)
    }

    class("BaseObject", abstract = true) layout {
        pos = apos(0, 200)
    }

    class("FullObject", keywords = list("lists, scopes, elements")) layout {
        pos = apos(-140, 400)
    }

    class("SimpleObject", abstract = true, keywords = list("numbers, strings, functions")) layout {
        pos = apos(200, 400)
    }

    LabeledValue --> BaseObject with {
        over = start(0.25).line(end(0.75))
    }
    LabeledValue --> Expression
    Expression --> ExpressionMetadata with {
        over = start(0.25).line(end(0.75))
    }
    FullObject extends BaseObject with {
        over = start(0.75).axisAligned(-0.5, end(0.25))
    }
    SimpleObject extends BaseObject with {
        over = start(0.75).axisAligned(-0.5, end(0.25))
    }
}
```

Graphical editing is based on this information.
For an element placed with `apos(10, 20)`, the source of the x coordinate is the literal `10`, including its range in the source code.
Moving the element replaces this literal.
Expressions which are part of HyLiMo itself are marked as not editable, and are therefore never modified.

### Modules

The interpreter only evaluates expressions.
All functions and values available in a diagram are defined by an [`InterpreterModule`](https://github.com/hylimo/hylimo/blob/main/packages/core/src/runtime/interpreter/interpreterModule.ts), which has a name, dependencies, and a list of expressions.
Before the source code is evaluated, the interpreter sorts all modules by their dependencies and evaluates their expressions.

| Module                                                                                                          | Provides                                                                                                  |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [Standard library](https://github.com/hylimo/hylimo/tree/main/packages/core/src/stdlib/modules)                 | Operators, control flow, lists, math, ...                                                                 |
| [`DiagramModule`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/base/diagramModule.ts) | One function per element type (`shape`, `text`, `canvasElement`, ...), styles, fonts, and `createDiagram` |
| [`dslModule`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/base/dslModule.ts)         | `generateDiagram`, on which all diagram functions are based                                               |
| [`editModule`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/base/editModule.ts)       | Functions to define [edits](./diagram-to-text.md#edit-definitions)                                        |
| [Diagram types](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/module/diagrams)                | `classDiagram`, `sequenceDiagram`, ...                                                                    |

Modules can mix TypeScript and SyncScript.
`jsFun` defines a function implemented in TypeScript, while `fun` takes SyncScript code as a string.
Most of the diagram DSL is written in SyncScript, as source tracking then requires no additional code.

### Diagram functions

A diagram type is a list of [content modules](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/module/diagrams/content/contentModule.ts), each of which adds something to the scope of the diagram: the `class` function, the `-->` operator, default styles, and so on.
A diagram function such as `classDiagram` evaluates them for each diagram, and then executes the provided callback:

```hylimo static
sequenceDiagram {
    entry = participant("classDiagram")
    generator = participant("generateDiagram")
    modules = participant("Content modules")
    code = participant("Callback")
    engine = participant("LayoutEngine")

    activate(entry)
    entry -->> generator with {
        label("callback", 0.5, 22)
    }
    activate(generator)
    delay(30)
    generator -->> modules with {
        label("add functions to scope", 0.5, 22)
    }
    activate(modules)
    deactivate(modules, after = 20)
    delay(30)
    generator -->> code with {
        label("execute in scope", 0.25, 22)
    }
    activate(code)
    deactivate(code, after = 20)
    delay(30)
    generator -->> engine with {
        label("createDiagram", 0.17, 22)
    }
    activate(engine)
    deactivate(engine, after = 20)
    deactivate(generator, after = 10)
    deactivate(entry, after = 10)
}
```

Inside of the callback, `class("Movie")` creates nested objects using the generic element functions.
The result is a `canvasElement` which contains a `shape` which contains a `text`, and so on.
There is no element type `class`: UML-specific concepts only exist in the DSL, not in the layout engine or the user interface.
The element is then added to the `contents` of the current canvas with `registerCanvasElement`, which also makes it movable, resizable and rotatable.

After the callback, `generateDiagram` puts the collected contents into the root `canvas`, and passes it to `createDiagram`.
The value of the whole source file has to be the result of this call.

## Layout

The layout engine converts the runtime objects into the layouted diagram, which contains the positions and sizes of all elements.

```hylimo static
classDiagram {
    class("LayoutEngine") {
        public {
            createLayout(root, styles, fonts)
            layout(layout)
        }
    }

    class("Layout") {
        public {
            create(element, parent)
            measure(element, constraints)
            layout(element, position, size)
        }
    } layout {
        pos = apos(0, 210)
    }

    class("LayoutElement") {
        public {
            id : string
            element : FullObject
            styles
            children : List
        }
    } layout {
        pos = apos(0, 450)
    }

    interface("LayoutConfig") {
        public {
            type : string
            attributes
            styleAttributes
            getChildren(element)
            measure(element, constraints)
            layout(element, position, size)
        }
    } layout {
        pos = apos(430, 450)
    }

    class("TextLayoutConfig") layout {
        pos = apos(310, 210)
        width = 210
    }

    class("CanvasLayoutConfig") layout {
        pos = apos(550, 210)
        width = 210
    }

    LayoutEngine ..> Layout with {
        over = start(0.25).line(end(0.75))
        label("creates", 0.5, 40)
    }
    Layout *--> LayoutElement with {
        over = start(0.25).line(end(0.75))
    }
    LayoutElement --> LayoutConfig
    TextLayoutConfig implements LayoutConfig with {
        over = start(0.25).axisAligned(-0.5, end(0.75))
    }
    CanvasLayoutConfig implements LayoutConfig with {
        over = start(0.25).axisAligned(-0.5, end(0.75))
    }
}
```

There is one [`LayoutConfig`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/layoutElement.ts) for each of the [element types](../elements.md), all of them registered in [`layouts.ts`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/layouts.ts).
It defines which attributes, styles and children an element supports, and how it is measured and placed.

### Layout tree

[`Layout.create`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/engine/layout.ts) recursively visits the runtime objects, starting with the root canvas.
For each of them, it

1. looks up the `LayoutConfig` based on the `type` of the object, and validates its attributes
2. assigns an id, which is derived from the id of the parent and the position among its siblings. The ids are therefore stable as long as the structure of the diagram does not change
3. finds the matching [style rules](../diagram.md#styles) and computes the styles
4. converts its `edits` into a description which refers to ranges in the source code
5. continues with its children

### Measure and layout passes

[`LayoutEngine.layout`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/engine/layoutEngine.ts) first loads the fonts, and then performs two passes over the tree:

- **Measure**: each element gets constraints (minimum and maximum size), measures its children, and returns the size it needs
- **Layout**: each element gets its final position and size, places its children, and returns the elements of the layouted diagram

Text is measured using the font files in [`layout/font`](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/layout/font), independently of the browser.
Parametric [shapes](../shapes.md) are evaluated in [`layout/shape`](https://github.com/hylimo/hylimo/tree/main/packages/diagram/src/layout/shape), which determines how large a shape has to be so that its contents fit inside.
The results of both are cached between renderings using a [`LayoutCache`](https://github.com/hylimo/hylimo/blob/main/packages/diagram/src/layout/engine/layoutCache.ts).

## Layouted diagram

The result is a tree of [plain objects](https://github.com/hylimo/hylimo/tree/main/packages/diagram-common/src/model/elements) with a `Root` at the top.
It contains fewer element types than the DSL: containers and spans are removed, and shapes are converted to paths.

Positions on a canvas are not resolved.
A `canvasElement` refers to its position by id, and a relative point refers to its target.
This allows the graphical editor to move an element, and everything which depends on it, without rendering the whole diagram again.
The final coordinates are computed by the [`CanvasLayoutEngine`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/canvas/canvasLayoutEngine.ts), which is shared by all consumers.

The SVG and PDF renderers extend [`SimplifiedDiagramVisitor`](https://github.com/hylimo/hylimo/blob/main/packages/diagram-common/src/model/simplified/simplifiedDiagramVisitor.ts), which replaces points by coordinates and connections by paths beforehand.

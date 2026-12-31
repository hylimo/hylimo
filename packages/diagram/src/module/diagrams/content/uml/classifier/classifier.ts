import type { BaseObject, InterpreterContext, LabeledValue } from "@hylimo/core";
import {
    assertObject,
    assertString,
    ExecutableConstExpression,
    fun,
    id,
    isFunction,
    jsFun,
    SemanticFieldNames
} from "@hylimo/core";
import { createToolboxEdit, SCOPE } from "../../../../base/dslModule.js";
import { ContentModule } from "../../contentModule.js";

/**
 * Module providing a helper function to create a DSL construct used for e.g. classes and components
 */
export const classifierModule = ContentModule.create(
    "uml/classifier/classifier",
    ["common/defaultShapes"],
    [],
    [
        id(SCOPE)
            .field("internal")
            .assignField(
                "createClassifier",
                fun(
                    `
                        (type, contentHandlers) = args
                        classifierShape = args.shape ?? scope.defaultShapes.rect
                        {
                            classifierArgs = args
                            canvasScope = classifierArgs.args.self
                            (name, optionalCallback) = args
                            callback = optionalCallback ?? {}
                            result = []

                            classifierContents = list()
                            renderedClassifier = shape(
                                shape = classifierShape,
                                class = list("classifier", type),
                                contents = classifierContents
                            )
                            if(classifierArgs.abstract == true) {
                                renderedClassifier.class += "abstract"
                            }
                            classifierElement = canvasElement(
                                contents = list(renderedClassifier),
                                class = list("classifier-element", type + "-element")
                            )
                            contentHandlers.forEach {
                                it[0](
                                    callScope = result,
                                    args = classifierArgs,
                                    element = classifierElement,
                                    contents = classifierContents,
                                    canvasScope = canvasScope
                                )
                            }

                            scope.internal.registerCanvasElement(
                                classifierElement,
                                classifierArgs.args,
                                canvasScope
                            )
                            if(isString(name)) {
                                scope.internal.registerInDiagramScope(name, classifierElement)
                            }

                            callback.callWithScope(result)

                            contentHandlers.forEach {
                                it[1](
                                    callScope = result,
                                    args = classifierArgs,
                                    element = classifierElement,
                                    contents = classifierContents,
                                    canvasScope = classifierArgs.self
                                )
                            }

                            classifierElement
                        }
                    `,
                    {
                        docs: `
                            Creates a function that creates a classifier, e.g. a class or component.
                            The resulting function always takes one or two positional arguments:
                            The name of the classifier, and a function that is immediately called (if provided).
                            The function usually provides the content of the classifier, e.g. properties and methods.
                            The classifier is customizable by providing content handlers to this function.
                            Each content handler is a tuple of two functions: the first is provided with the scope
                            of the content function, and can enhance it, e.g. with additional functions.
                            The second function is called after the content function has executed, and creates
                            the actual content of the classifier. Note that this function is called even
                            if the content function is not provided.
                        `,
                        params: [
                            [0, "The type of the classifier, e.g. class"],
                            [1, "The content handlers, e.g. for properties and methods"],
                            ["shape", "The shape the classifier is rendered with, defaults to a rectangle"]
                        ],
                        returns: "A function that creates a classifier."
                    }
                )
            ),
        id(SCOPE)
            .field("internal")
            .assignField(
                "registerClassifier",
                jsFun(
                    (args, context) => {
                        const name = args.getLocalFieldOrUndefined(0)?.value;
                        const classifierFunction = args.getLocalFieldOrUndefined(1);
                        const toolboxEdits = args.getLocalFieldOrUndefined(2)?.value;
                        const scope = context.getField(SCOPE);
                        scope.setLocalField(assertString(name!), classifierFunction!, context);
                        registerClassifierToolboxEdits(scope, toolboxEdits!, true, context);
                        return context.null;
                    },
                    {
                        docs: "Registers a classifier function",
                        params: [
                            [0, "The name of the classifier function"],
                            [1, "The classifier function itself"],
                            [2, "The toolbox edits to register"]
                        ],
                        returns: "null"
                    }
                )
            ),
        `
            scope.styles {
                cls("classifier-element") {
                    vAlign = "center"
                    hAlign = "center"
                    minWidth = 300

                    cls("classifier") {
                        layout = "vbox"
                        padding = 5
                    }
                    cls("separator") {
                        marginTop = 5
                        marginBottom = 5
                    }
                    cls("abstract") {
                        cls("title") {
                            cls("title") {
                                fontStyle = "italic"
                            }
                        }
                    }
                    cls("title") {
                        hAlign = "center"
                        cls("title") {
                            fontWeight = "bold"
                        }
                    }
                    cls("keyword") {
                        hAlign = "center"
                    }
                    cls("classifier-canvas") {
                        margin = var("subcanvasMargin")
                    }
                }
            }
        `
    ]
);

/**
 * Builds the labeled value for a classifier toolbox edit entry (either a static string or a dynamic generator function).
 *
 * @param value - The raw toolbox edit entry value from the classifier definition
 * @param enableDragging - Whether the element should be draggable
 * @param context - The interpreter context used for creating new string values and evaluating native functions
 * @returns The labeled value wrapping the toolbox edit string or generator function
 */
function createClassifierToolboxEditValue(
    value: LabeledValue,
    enableDragging: boolean,
    context: InterpreterContext
): LabeledValue {
    if (isFunction(value.value)) {
        const editFunction = value.value;
        return jsFun((args, ctx) => {
            const scopeArg = { value: new ExecutableConstExpression(args.getField(0, ctx)) };
            const generatedCode = assertString(editFunction.invoke([scopeArg], ctx, undefined, undefined).value);
            return ctx.newString(createToolboxEdit(generatedCode, enableDragging));
        }).evaluate(context);
    }
    const edit = createToolboxEdit(assertString(value.value), enableDragging);
    return { value: context.newString(edit), source: undefined };
}

/**
 * Registers toolbox edits for a classifier by iterating through the provided toolbox edits
 * and adding them to the canvas add edits under the 'toolbox/' namespace.
 *
 * @param scope - The base object scope that contains the internal canvas add edits
 * @param toolboxEdits - An object containing toolbox edit definitions where keys are edit names and values contain the edit content
 * @param draggable - Whether the toolbox edits should be draggable (currently unused in implementation)
 * @param context - The interpreter context used for creating new string values and field operations
 */
export function registerClassifierToolboxEdits(
    scope: BaseObject,
    toolboxEdits: BaseObject,
    draggable: boolean,
    context: InterpreterContext
): void {
    assertObject(toolboxEdits!);
    const canvasAddEdits = scope.getFieldValue("internal", context).getFieldValue("canvasAddEdits", context);
    for (const [key, value] of toolboxEdits!.fields.entries()) {
        if (typeof key !== "string" || key === SemanticFieldNames.PROTO) {
            continue;
        }
        const editValue = createClassifierToolboxEditValue(value, true, context);
        canvasAddEdits.setLocalField(`toolbox/${key}`, editValue, context);
    }
}

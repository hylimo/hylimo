import { bool, booleanType, fun, functionType, id, listType, object, optional, or, str } from "@hylimo/core";
import {
    createDynamicToolboxEdit,
    PREDICTION_STYLE_CLASS_ASSIGNMENT_EXPRESSION,
    SCOPE
} from "../../../base/dslModule.js";
import { ContentModule } from "../contentModule.js";
import { stringOrSpanListType } from "../../../base/types.js";

/**
 * Module providing the component element
 */
export const componentModule = ContentModule.create(
    "uml/component",
    [
        "uml/classifier/classifier",
        "uml/classifier/componentTitle",
        "uml/classifier/sections",
        "uml/classifier/propertiesAndMethods",
        "uml/classifier/content",
        "uml/classifier/ports",
        "uml/classifier/providesAndRequires"
    ],
    [],
    [
        `
            _component = scope.internal.createClassifier(
                "component",
                list(
                    scope.internal.componentTitleContentHandler,
                    scope.internal.sectionsContentHandler,
                    scope.internal.propertiesAndMethodsContentHandler,
                    scope.internal.contentContentHandler,
                    scope.internal.portsContentHandler,
                    scope.internal.providesRequiresContentHandler
                )
            )
        `,
        id(SCOPE)
            .field("internal")
            .callField(
                "registerClassifier",
                str("component"),
                fun(
                    `
                        (name, callback) = args
                        keywords = scope.internal.resolveKeywords(
                            if(scope.internal.config.showComponentKeyword) { "component" } { null },
                            args
                        )
                        _component(name, callback, title = name, keywords = keywords, abstract = args.abstract, args = args)
                    `,
                    {
                        docs: "Creates a component.",
                        params: [
                            [0, "the name of the component", stringOrSpanListType],
                            [1, "the function defining the component content", optional(functionType)],
                            [
                                "keyword",
                                "replaces the «component» keyword, false hides it",
                                optional(or(stringOrSpanListType, booleanType))
                            ],
                            [
                                "keywords",
                                "the additional keywords of the component",
                                optional(listType(stringOrSpanListType))
                            ],
                            ["abstract", "whether the component is abstract", optional(booleanType)]
                        ],
                        snippet: `("$1") {\n    $2\n}`,
                        returns: "The created component"
                    }
                ),
                object([
                    {
                        name: "Component/Component",
                        value: createDynamicToolboxEdit((name) => `component("${name("Example")}")`)
                    },
                    {
                        name: "Component/Abstract component",
                        value: createDynamicToolboxEdit((name) => `component("${name("Example")}", abstract = true)`)
                    },
                    {
                        name: "Component/Nested component",
                        value: createDynamicToolboxEdit(
                            (name) => `
                                component("${name("Example")}") {
                                    component("${name("Inner")}")
                                }
                            `
                        )
                    },
                    {
                        name: "Component/Component with provided interface",
                        value: createDynamicToolboxEdit(
                            (name) => `
                                component("${name("Example")}") {
                                    provides("${name("API")}")' & ${PREDICTION_STYLE_CLASS_ASSIGNMENT_EXPRESSION} & '
                                }
                            `
                        )
                    },
                    {
                        name: "Component/Component with required interface",
                        value: createDynamicToolboxEdit(
                            (name) => `
                                component("${name("Example")}") {
                                    requires("${name("API")}")' & ${PREDICTION_STYLE_CLASS_ASSIGNMENT_EXPRESSION} & '
                                }
                            `
                        )
                    }
                ])
            )
    ],
    [["showComponentKeyword", "Whether to show the component keyword", booleanType, bool(true)]]
);

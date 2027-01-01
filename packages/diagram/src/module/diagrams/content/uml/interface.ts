import { booleanType, fun, functionType, id, listType, object, optional, or, str } from "@hylimo/core";
import { createDynamicToolboxEdit, SCOPE } from "../../../base/dslModule.js";
import { ContentModule } from "../contentModule.js";
import { stringOrSpanListType } from "../../../base/types.js";

/**
 * Module providing the interface element
 */
export const interfaceModule = ContentModule.create(
    "uml/interface",
    [
        "uml/classifier/classifier",
        "uml/classifier/defaultTitle",
        "uml/classifier/sections",
        "uml/classifier/propertiesAndMethods"
    ],
    [],
    [
        `
            _interface = scope.internal.createClassifier(
                "interface",
                list(
                    scope.internal.defaultTitleContentHandler,
                    scope.internal.sectionsContentHandler,
                    scope.internal.propertiesAndMethodsContentHandler
                )
            )
        `,
        id(SCOPE)
            .field("internal")
            .callField(
                "registerClassifier",
                str("interface"),
                fun(
                    `
                        (name, callback) = args
                        keywords = scope.internal.resolveKeywords("interface", args)
                        _interface(name, callback, title = name, keywords = keywords, abstract = args.abstract, args = args)
                    `,
                    {
                        docs: "Creates an interface.",
                        params: [
                            [0, "the name of the interface", stringOrSpanListType],
                            [1, "the callback function for the interface", optional(functionType)],
                            [
                                "keyword",
                                "replaces the «interface» keyword, false hides it",
                                optional(or(stringOrSpanListType, booleanType))
                            ],
                            [
                                "keywords",
                                "the additional keywords of the interface",
                                optional(listType(stringOrSpanListType))
                            ],
                            ["abstract", "whether the interface is abstract", optional(booleanType)]
                        ],
                        snippet: `("$1") {\n    $2\n}`,
                        returns: "The created interface"
                    }
                ),
                object([
                    {
                        name: "Interface/Interface",
                        value: createDynamicToolboxEdit((name) => `interface("${name("Example")}")`)
                    },
                    {
                        name: "Interface/Interface with properties",
                        value: createDynamicToolboxEdit(
                            (name) => `
                                interface("${name("Example")}") {
                                    public {
                                        name : string
                                    }
                                    private {
                                        test() : void
                                    }
                                }
                            `
                        )
                    }
                ])
            )
    ]
);

import { fun, functionType, id, listType, object, optional, or, str } from "@hylimo/core";
import { createDynamicToolboxEdit, SCOPE } from "../../../base/dslModule.js";
import { ContentModule } from "../contentModule.js";
import { stringOrSpanListType } from "../../../base/types.js";

/**
 * Module providing the UML 'instance' function for object/sequence diagrams
 */
export const instanceModule = ContentModule.create(
    "uml/instance",
    [
        "uml/classifier/classifier",
        "uml/classifier/defaultTitle",
        "uml/classifier/sections",
        "uml/classifier/values",
        "uml/classifier/content"
    ],
    [],
    [
        `
            scope.internal.createInstance = scope.internal.createClassifier(
                "instance",
                list(
                    scope.internal.defaultTitleContentHandler,
                    scope.internal.sectionsContentHandler,
                    scope.internal.valuesContentHandler,
                    scope.internal.contentContentHandler
                )
            )

            scope.internal.parseInstanceArgs = {
                (name, class, callback) = args[0]
                this.title = name ?? ""
                name = name ?? class
                if(class != null) {
                    if(isString(class) || isObject(class)) {
                        title = if(isString(title) && isString(class)) {
                            title + ":" + class
                        } {
                            this.contents = list()
                            if(isString(title)) {
                                contents += span(text = title, class = list("title"))
                            } {
                                contents.addAll(title)
                            }
                            contents += span(text = ":", class = list("title"))
                            if(isString(class)) {
                                contents += span(text = class, class = list("title"))
                            } {
                                contents.addAll(class)
                            }
                            contents
                        }
                    } {
                        if(callback != null) {
                            error("Both the class name and body of instance '\${name}' are set to functions which is not allowed. Either provide a class name string as second argument, or pass at most two arguments")
                        }
                        callback = class
                    }
                }
                [name, title, callback]
            }

            // the underline of an instance specification is marked on the title spans themselves,
            // not on the element: a classifier nested in an instance is not an instance by that fact,
            // so a rule on the element would wrongly reach its title as well
            scope.internal.instanceTitle = {
                (title) = args
                if(isString(title)) {
                    list(span(text = title, class = list("title", "instance-title")))
                } {
                    title.forEach {
                        if(it.class == null) {
                            it.class = list("instance-title")
                        } {
                            it.class += "instance-title"
                        }
                    }
                    title
                }
            }
        `,
        id(SCOPE)
            .field("internal")
            .callField(
                "registerClassifier",
                str("instance"),
                fun(
                    `
                        (name, title, callback) = scope.internal.parseInstanceArgs(args)
                        scope.internal.createInstance(
                            name,
                            callback,
                            title = scope.internal.instanceTitle(title),
                            keywords = args.keywords,
                            args = args
                        )
                    `,
                    {
                        docs: "Creates an instance.",
                        params: [
                            [
                                0,
                                "the optional name of the instance, if not given, the second parameter must be provided",
                                optional(stringOrSpanListType)
                            ],
                            [
                                1,
                                "the optional class name of this instance",
                                optional(or(stringOrSpanListType, functionType))
                            ],
                            [2, "the callback function of this instance", optional(functionType)],
                            ["keywords", "the keywords of the instance", optional(listType(stringOrSpanListType))]
                        ],
                        snippet: `("$1") {\n    $2\n}`,
                        returns: "The created instance"
                    }
                ),
                object([
                    {
                        name: "Instance/Instance",
                        value: createDynamicToolboxEdit((name) => `instance("${name("Example")}")`)
                    },
                    {
                        name: "Instance/Instance with name",
                        value: createDynamicToolboxEdit((name) => `instance("${name("example")}", "Example")`)
                    },
                    {
                        name: "Instance/Instance with values",
                        value: createDynamicToolboxEdit(
                            (name) => `
                                instance("${name("example")}", "Example") {
                                    values {
                                        hello = "World"
                                        number = 42
                                    }
                                }
                            `
                        )
                    }
                ])
            ),
        `
            scope.styles {
                cls("instance-title") {
                    underline = true
                }
            }
        `
    ]
);

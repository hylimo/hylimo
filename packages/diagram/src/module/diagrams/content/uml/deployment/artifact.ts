import { bool, booleanType, fun, functionType, id, listType, object, optional, or, str } from "@hylimo/core";
import { createDynamicToolboxEdit, SCOPE } from "../../../../base/dslModule.js";
import { ContentModule } from "../../contentModule.js";
import { stringOrSpanListType } from "../../../../base/types.js";

/**
 * Module providing the artifact element.
 *
 * An artifact is an ordinary rectangular classifier which is marked as one by the «artifact» keyword,
 * the icon in its upper right corner, or both - UML permits any of the three, so both markers are
 * configurable on their own. Like a deployment target it can be written as an instance specification,
 * which is what the second argument turns it into.
 */
export const artifactModule = ContentModule.create(
    "uml/deployment/artifact",
    [
        "uml/classifier/classifier",
        "uml/classifier/artifactTitle",
        "uml/classifier/sections",
        "uml/classifier/propertiesAndMethods",
        "uml/classifier/values",
        "uml/classifier/content",
        "uml/instance"
    ],
    [],
    [
        `
            _artifact = scope.internal.createClassifier(
                "artifact",
                list(
                    scope.internal.artifactTitleContentHandler,
                    scope.internal.sectionsContentHandler,
                    scope.internal.propertiesAndMethodsContentHandler,
                    scope.internal.valuesContentHandler,
                    scope.internal.contentContentHandler
                )
            )
        `,
        id(SCOPE)
            .field("internal")
            .callField(
                "registerClassifier",
                str("artifact"),
                fun(
                    `
                        (name, title, callback) = scope.internal.parseInstanceArgs(args)
                        this.keywords = scope.internal.resolveKeywords(
                            if(scope.internal.config.showArtifactKeyword) { "artifact" } { null },
                            args
                        )
                        if((args[1] != null) && (isString(args[1]) || isObject(args[1]))) {
                            title = scope.internal.instanceTitle(title)
                        }
                        _artifact(name, callback, title = title, keywords = keywords, args = args)
                    `,
                    {
                        docs: "Creates an artifact, a physical piece of information such as a file.",
                        params: [
                            [
                                0,
                                "the optional name of the artifact, if not given, the second parameter must be provided",
                                optional(stringOrSpanListType)
                            ],
                            [
                                1,
                                "the optional type of this artifact, making it an instance specification",
                                optional(or(stringOrSpanListType, functionType))
                            ],
                            [2, "the function defining the artifact content", optional(functionType)],
                            [
                                "keyword",
                                "replaces the «artifact» keyword, false hides it",
                                optional(or(stringOrSpanListType, booleanType))
                            ],
                            [
                                "keywords",
                                "the additional keywords of the artifact",
                                optional(listType(stringOrSpanListType))
                            ]
                        ],
                        snippet: `("$1")`,
                        returns: "The created artifact"
                    }
                ),
                object([
                    {
                        name: "Artifact/Artifact",
                        value: createDynamicToolboxEdit((name) => `artifact("${name("example.jar")}")`)
                    },
                    {
                        name: "Artifact/Artifact instance",
                        value: createDynamicToolboxEdit((name) => `artifact("${name("example.jar")}", "Example")`)
                    }
                ])
            )
    ],
    [["showArtifactKeyword", "Whether to show the artifact keyword", booleanType, bool(true)]]
);

import type { Type } from "@hylimo/core";
import { Expression, optional, stringType, wrapperObjectType } from "@hylimo/core";
import type { LayoutClassification } from "@hylimo/diagram-common";
import { layoutClassificationType } from "../../../module/base/types.js";
import type { Layout } from "../../engine/layout.js";
import type { AttributeConfig, ContentCardinality, LayoutElement } from "../../layoutElement.js";
import { CanvasContentLayoutConfig } from "./canvasContentLayoutConfig.js";
import { extractLayoutClassification } from "./extractLayoutClassification.js";

/**
 * Base layout config for CanvasElementLayoutConfig and CanvasConnectionLayoutConfig
 */
export abstract class EditableCanvasContentLayoutConfig extends CanvasContentLayoutConfig {
    /**
     * Creates a EditableCanvasContentLayoutConfig
     *
     * @param additionalAttributes additional non-style attributes
     * @param styleAttributes the supported style attributes
     * @param contentType the type of the contents attribute
     * @param contentCardinality the cardinality of the contents attribute
     */
    constructor(
        additionalAttributes: AttributeConfig[],
        styleAttributes: AttributeConfig[],
        contentType: Type,
        contentCardinality: ContentCardinality
    ) {
        super(
            [
                {
                    name: "source",
                    description: "the CanvasContent itself, used for the metadata",
                    type: optional(wrapperObjectType("Expression", (value) => value.wrapped instanceof Expression))
                },
                {
                    name: "editExpression",
                    description: "an expression which can be used by edits to obtain this element in an edit",
                    type: optional(stringType)
                },
                {
                    name: "_layoutClassification",
                    description: "optional internal layout classification metadata",
                    type: optional(layoutClassificationType)
                },
                ...additionalAttributes
            ],
            styleAttributes,
            contentType,
            contentCardinality
        );
    }

    /**
     * Extracts optional internal layout classification metadata for this element.
     *
     * @param layout the active layout instance
     * @param element the layout element being rendered
     * @returns the extracted classification, if any
     */
    protected extractLayoutClassification(layout: Layout, element: LayoutElement): LayoutClassification | undefined {
        return extractLayoutClassification(layout, element);
    }
}

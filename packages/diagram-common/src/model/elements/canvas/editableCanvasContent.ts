import type { Element } from "../base/element.js";
import type { LayoutClassification } from "../../../layout/layoutClassification.js";

/**
 * Shared interface for CanvasElements and CanvasConnections
 */
export interface EditableCanvasContent extends Element {
    /**
     * An expression which can be used by edits to obtain this element in an edit
     */
    editExpression?: string;
    /**
     * Optional internal layout classification metadata
     */
    layoutClassification?: LayoutClassification;
}

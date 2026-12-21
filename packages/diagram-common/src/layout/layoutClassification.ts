/**
 * Allowed placements for an attached element relative to its owner's outline.
 */
export const LAYOUT_ATTACHMENT_PLACEMENTS = ["border", "outside"] as const;

/**
 * Where an attached element (such as a port or pin) sits relative to its owner's outline.
 */
export type LayoutAttachmentPlacement = (typeof LAYOUT_ATTACHMENT_PLACEMENTS)[number];

/**
 * Allowed kinds for an interface connection stub.
 */
export const LAYOUT_INTERFACE_KINDS = ["provided", "required"] as const;

/**
 * Whether an interface connection represents a provided or required interface.
 */
export type LayoutInterfaceKind = (typeof LAYOUT_INTERFACE_KINDS)[number];

/**
 * Base type for diagram-independent internal layout classifications carried on canvas elements and connections.
 * Follows the same open `type`-discriminated pattern as {@link Element} so new classification subtypes can be added
 * without changing existing ones.
 */
export interface LayoutClassification {
    /**
     * Discriminator identifying the classification subtype.
     */
    type: string;
}

/**
 * Classification for an element attached to an owner's outline (e.g. port or activity pin).
 */
export interface AttachmentClassification extends LayoutClassification {
    type: typeof AttachmentClassification.TYPE;
    /**
     * ID of the owning element, if explicitly specified.
     */
    owner?: string;
    /**
     * Placement relative to the owner's outline.
     */
    placement: LayoutAttachmentPlacement;
}

export namespace AttachmentClassification {
    export const TYPE = "attachment";

    export function is(value: LayoutClassification | undefined): value is AttachmentClassification {
        return value?.type === TYPE;
    }
}

/**
 * Classification for a label annotating another element or connection.
 */
export interface LabelClassification extends LayoutClassification {
    type: typeof LabelClassification.TYPE;
    /**
     * ID of the annotated element or connection, if explicitly specified.
     */
    owner?: string;
}

export namespace LabelClassification {
    export const TYPE = "label";

    export function is(value: LayoutClassification | undefined): value is LabelClassification {
        return value?.type === TYPE;
    }
}

/**
 * Classification for an interface connection stub (provided or required interface).
 */
export interface InterfaceClassification extends LayoutClassification {
    type: typeof InterfaceClassification.TYPE;
    /**
     * Whether this connection represents a provided or required interface.
     */
    kind: LayoutInterfaceKind;
}

export namespace InterfaceClassification {
    export const TYPE = "interface";

    export function is(value: LayoutClassification | undefined): value is InterfaceClassification {
        return value?.type === TYPE;
    }
}

/**
 * Classification for decorative or structural helper geometry (e.g. lifelines, swimlane or fragment dividers)
 * that should be excluded from graph layout and edge routing.
 */
export interface DecorativeClassification extends LayoutClassification {
    type: typeof DecorativeClassification.TYPE;
}

export namespace DecorativeClassification {
    export const TYPE = "decorative";

    export function is(value: LayoutClassification | undefined): value is DecorativeClassification {
        return value?.type === TYPE;
    }
}

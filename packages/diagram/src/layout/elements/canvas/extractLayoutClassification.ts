import { assertString } from "@hylimo/core";
import type { FullObject } from "@hylimo/core";
import {
    AttachmentClassification,
    DecorativeClassification,
    InterfaceClassification,
    LAYOUT_ATTACHMENT_PLACEMENTS,
    LAYOUT_INTERFACE_KINDS,
    LabelClassification
} from "@hylimo/diagram-common";
import type { LayoutAttachmentPlacement, LayoutClassification, LayoutInterfaceKind } from "@hylimo/diagram-common";
import type { Layout } from "../../engine/layout.js";
import type { LayoutElement } from "../../layoutElement.js";

/**
 * Extracts optional internal layout classification metadata from a SyncScript canvas element or connection
 * and resolves element object references to stable element IDs.
 */
export function extractLayoutClassification(layout: Layout, element: LayoutElement): LayoutClassification | undefined {
    const raw = element.element.getLocalFieldOrUndefined("_layoutClassification")?.value as FullObject | undefined;
    if (raw == undefined) {
        return undefined;
    }

    const typeRaw = raw.getLocalFieldOrUndefined("type")?.value;
    if (typeRaw == undefined) {
        throw new Error("layoutClassification.type must be defined");
    }
    const type = assertString(typeRaw, "layoutClassification.type");

    switch (type) {
        case AttachmentClassification.TYPE: {
            const placementRaw = raw.getLocalFieldOrUndefined("placement")?.value;
            if (placementRaw == undefined) {
                throw new Error("layoutClassification.placement must be defined for attachment classification");
            }
            const placement = assertString(placementRaw, "layoutClassification.placement");
            if (!isAttachmentPlacement(placement)) {
                throw new Error(`Unknown attachment placement: ${placement}`);
            }
            const ownerObj = raw.getLocalFieldOrUndefined("owner")?.value as FullObject | undefined;
            const result: AttachmentClassification = {
                type: AttachmentClassification.TYPE,
                placement,
                ...(ownerObj != undefined ? { owner: layout.getElementId(ownerObj) } : {})
            };
            return result;
        }
        case LabelClassification.TYPE: {
            const ownerObj = raw.getLocalFieldOrUndefined("owner")?.value as FullObject | undefined;
            const result: LabelClassification = {
                type: LabelClassification.TYPE,
                ...(ownerObj != undefined ? { owner: layout.getElementId(ownerObj) } : {})
            };
            return result;
        }
        case InterfaceClassification.TYPE: {
            const kindRaw = raw.getLocalFieldOrUndefined("kind")?.value;
            if (kindRaw == undefined) {
                throw new Error("layoutClassification.kind must be defined for interface classification");
            }
            const kind = assertString(kindRaw, "layoutClassification.kind");
            if (!isInterfaceKind(kind)) {
                throw new Error(`Unknown interface kind: ${kind}`);
            }
            const result: InterfaceClassification = {
                type: InterfaceClassification.TYPE,
                kind
            };
            return result;
        }
        case DecorativeClassification.TYPE: {
            const result: DecorativeClassification = {
                type: DecorativeClassification.TYPE
            };
            return result;
        }
        default:
            throw new Error(`Unknown layoutClassification type: ${type}`);
    }
}

function isAttachmentPlacement(value: string): value is LayoutAttachmentPlacement {
    return (LAYOUT_ATTACHMENT_PLACEMENTS as readonly string[]).includes(value);
}

function isInterfaceKind(value: string): value is LayoutInterfaceKind {
    return (LAYOUT_INTERFACE_KINDS as readonly string[]).includes(value);
}

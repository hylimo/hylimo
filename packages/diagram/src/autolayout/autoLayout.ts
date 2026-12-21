import type { BaseLayoutedDiagram, CanvasConnectionSegment, Element, Point } from "@hylimo/diagram-common";
import {
    AttachmentClassification,
    Canvas,
    CanvasConnection,
    CanvasElement,
    CanvasLayoutEngine,
    DecorativeClassification,
    InterfaceClassification,
    LabelClassification,
    LineEngine,
    LinePoint,
    RelativePoint
} from "@hylimo/diagram-common";
import { compose, rotateDEG, translate } from "transformation-matrix";
import type {
    LayoutAttachment,
    LayoutEdge,
    LayoutGraph,
    LayoutInterfaceConnection,
    LayoutLabel,
    LayoutNode
} from "./types.js";

export * from "./algorithms/dagreLayout.js";
export * from "./algorithms/elkLayout.js";
export * from "./algorithms/graphvizLayout.js";
export * from "./algorithms/webcolaLayout.js";
export * from "./postProcess.js";
export * from "./registry.js";
export * from "./types.js";

class DiagramCanvasLayoutEngine extends CanvasLayoutEngine {
    private readonly parentLookup = new Map<string, string>();

    constructor(private readonly diagram: BaseLayoutedDiagram) {
        super();
        const stack: Element[] = [diagram.rootElement];
        while (stack.length > 0) {
            const current = stack.pop()!;
            for (const child of current.children) {
                this.parentLookup.set(child.id, current.id);
                stack.push(child);
            }
        }
    }

    override getElement(id: string): Element {
        return this.diagram.elementLookup[id];
    }

    override getParentElement(element: string): string {
        return this.parentLookup.get(element)!;
    }
}

interface ResolvedEndpoint {
    nodeId?: string;
    attachmentId?: string;
    connectionId?: string;
}

/**
 * Extracts an algorithm-independent LayoutGraph from a rendered HyLiMo diagram.
 */
export function extractLayoutGraph(
    diagram: BaseLayoutedDiagram,
    selectedElementIds?: ReadonlySet<string>
): LayoutGraph {
    const rootCanvasId = diagram.rootElement.id;
    const nodes: LayoutNode[] = [];
    const nodeIds = new Set<string>();
    const attachments: LayoutAttachment[] = [];
    const attachmentOwners = new Map<string, string>();
    const labels: LayoutLabel[] = [];
    const connections: { connection: CanvasConnection; canvasId: string }[] = [];
    const layoutEngine = new DiagramCanvasLayoutEngine(diagram);

    const resolvePosition = (element: CanvasElement): Point => {
        try {
            const resolved = layoutEngine.layoutElement(element);
            return { x: resolved.x + element.dx, y: resolved.y + element.dy };
        } catch {
            return { x: element.dx, y: element.dy };
        }
    };

    const visit = (element: Element, parentId: string | undefined, canvasId: string): void => {
        let nextParentId = parentId;
        let nextCanvasId = canvasId;
        if (Canvas.isCanvas(element)) {
            nextCanvasId = element.id;
        } else if (CanvasElement.isCanvasElement(element)) {
            const classification = element.layoutClassification;
            if (DecorativeClassification.is(classification)) {
                return;
            }
            if (LabelClassification.is(classification)) {
                const ownerId = classification.owner ?? inferDirectOwnerId(element.pos, diagram.elementLookup);
                labels.push({
                    id: element.id,
                    ...(ownerId != undefined ? { ownerId } : {}),
                    ...resolvePosition(element),
                    width: element.width,
                    height: element.height,
                    canvasId
                });
                return;
            }
            if (AttachmentClassification.is(classification)) {
                const ownerId = classification.owner ?? inferDirectOwnerId(element.pos, diagram.elementLookup);
                if (ownerId != undefined) {
                    attachments.push({
                        id: element.id,
                        ownerId,
                        placement: classification.placement,
                        ...resolvePosition(element),
                        width: element.width,
                        height: element.height,
                        canvasId,
                        classification
                    });
                    attachmentOwners.set(element.id, ownerId);
                }
                return;
            }
            const pinned = selectedElementIds != undefined ? !selectedElementIds.has(element.id) : false;
            nodes.push({
                id: element.id,
                ...resolvePosition(element),
                width: element.width,
                height: element.height,
                canvasId,
                parentId,
                pinned,
                ...(classification != undefined ? { classification } : {})
            });
            nodeIds.add(element.id);
            nextParentId = element.id;
        } else if (CanvasConnection.isCanvasConnection(element)) {
            if (!DecorativeClassification.is(element.layoutClassification)) {
                connections.push({ connection: element, canvasId });
            }
            return;
        }
        for (const child of element.children) {
            visit(child, nextParentId, nextCanvasId);
        }
    };

    visit(diagram.rootElement, undefined, rootCanvasId);

    const containerIds = new Set(nodes.map((node) => node.parentId).filter((id): id is string => id != undefined));
    for (const node of nodes) {
        node.isContainer = containerIds.has(node.id);
    }

    const edges: LayoutEdge[] = [];
    const interfaces: LayoutInterfaceConnection[] = [];
    for (const { connection: conn, canvasId } of connections) {
        const lastSegment = conn.children.filter((c): c is CanvasConnectionSegment => "end" in c).at(-1);
        if (lastSegment == undefined) {
            continue;
        }
        const classification = conn.layoutClassification;
        const startEndpoint = resolveEndpoint(conn.start, diagram.elementLookup, nodeIds, attachmentOwners);
        const endEndpoint = resolveEndpoint(lastSegment.end, diagram.elementLookup, nodeIds, attachmentOwners);

        if (InterfaceClassification.is(classification)) {
            if (startEndpoint?.nodeId != undefined) {
                const targetNodeId =
                    endEndpoint?.nodeId != undefined && endEndpoint.nodeId !== startEndpoint.nodeId
                        ? endEndpoint.nodeId
                        : undefined;
                interfaces.push({
                    id: conn.id,
                    kind: classification.kind,
                    ownerId: startEndpoint.nodeId,
                    ...(startEndpoint.attachmentId != undefined
                        ? { ownerAttachmentId: startEndpoint.attachmentId }
                        : {}),
                    ...(targetNodeId != undefined ? { targetNodeId } : {}),
                    ...(endEndpoint?.attachmentId != undefined ? { targetAttachmentId: endEndpoint.attachmentId } : {}),
                    ...(endEndpoint?.connectionId != undefined ? { targetConnectionId: endEndpoint.connectionId } : {}),
                    canvasId
                });
            }
            continue;
        }

        if (startEndpoint?.nodeId != undefined && endEndpoint?.nodeId != undefined) {
            edges.push({
                id: conn.id,
                sourceId: startEndpoint.nodeId,
                targetId: endEndpoint.nodeId,
                canvasId,
                ...(startEndpoint.attachmentId != undefined ? { sourceAttachmentId: startEndpoint.attachmentId } : {}),
                ...(endEndpoint.attachmentId != undefined ? { targetAttachmentId: endEndpoint.attachmentId } : {}),
                ...(classification != undefined ? { classification } : {})
            });
        }
    }

    return { rootCanvasId, nodes, edges, attachments, labels, interfaces };
}

function inferDirectOwnerId(posId: string | undefined, lookup: Record<string, Element>): string | undefined {
    if (posId == undefined) {
        return undefined;
    }
    const pos = lookup[posId];
    if (pos == undefined) {
        return undefined;
    }
    if (LinePoint.isLinePoint(pos)) {
        return pos.lineProvider;
    }
    if (RelativePoint.isRelativePoint(pos)) {
        return pos.targetX;
    }
    return undefined;
}

function resolveEndpoint(
    pointId: string,
    lookup: Record<string, Element>,
    nodeIds: Set<string>,
    attachmentOwners: Map<string, string>
): ResolvedEndpoint | undefined {
    const visited = new Set<string>();
    let currentId: string | undefined = pointId;
    while (currentId != undefined && !visited.has(currentId)) {
        visited.add(currentId);
        const ownerId = attachmentOwners.get(currentId);
        if (ownerId != undefined) {
            return { nodeId: ownerId, attachmentId: currentId };
        }
        if (nodeIds.has(currentId)) {
            return { nodeId: currentId };
        }
        const el: Element | undefined = lookup[currentId];
        if (el == undefined) {
            return undefined;
        }
        if (CanvasConnection.isCanvasConnection(el) && InterfaceClassification.is(el.layoutClassification)) {
            return { connectionId: el.id };
        }
        currentId = LinePoint.isLinePoint(el)
            ? el.lineProvider
            : RelativePoint.isRelativePoint(el)
              ? el.targetX
              : undefined;
    }
    return undefined;
}

/**
 * Projects a point onto a CanvasElement's outline (with the element positioned at `elementTopLeft`)
 * and returns the normalized outline position in `[0, 1)`.
 */
export function projectPointOntoElementOutline(point: Point, element: CanvasElement, elementTopLeft: Point): number {
    const transform = compose(
        translate(elementTopLeft.x - element.dx, elementTopLeft.y - element.dy),
        rotateDEG(element.rotation)
    );
    const pos = LineEngine.DEFAULT.projectPoint(point, { line: element.outline, transform }, 0).pos;
    return (Math.round(pos * 1000) / 1000) % 1;
}

/**
 * Formats waypoints into a HyLiMo `over` path expression using the source/target element outlines.
 */
export function formatConnectionPath(
    waypoints: Point[],
    source: CanvasElement,
    sourceTopLeft: Point,
    target: CanvasElement,
    targetTopLeft: Point,
    roundCoord: (value: number) => number = Math.round
): string | undefined {
    if (waypoints.length < 2) {
        return undefined;
    }
    const startPos = projectPointOntoElementOutline(waypoints[0], source, sourceTopLeft);
    const endPos = projectPointOntoElementOutline(waypoints[waypoints.length - 1], target, targetTopLeft);
    const bends = waypoints
        .slice(1, -1)
        .map((p) => `.line(apos(${roundCoord(p.x)}, ${roundCoord(p.y)}))`)
        .join("");
    return `start(${startPos})${bends}.line(end(${endPos}))`;
}

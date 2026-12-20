import type { BaseLayoutedDiagram, CanvasConnectionSegment, Element, Point } from "@hylimo/diagram-common";
import {
    CanvasConnection,
    CanvasElement,
    CanvasLayoutEngine,
    LineEngine,
    LinePoint,
    RelativePoint
} from "@hylimo/diagram-common";
import { compose, rotateDEG, translate } from "transformation-matrix";
import type { LayoutEdge, LayoutGraph, LayoutNode } from "./types.js";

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

/**
 * Extracts an algorithm-independent LayoutGraph from a rendered HyLiMo diagram.
 */
export function extractLayoutGraph(
    diagram: BaseLayoutedDiagram,
    selectedElementIds?: ReadonlySet<string>
): LayoutGraph {
    const nodes: LayoutNode[] = [];
    const nodeIds = new Set<string>();
    const connections: CanvasConnection[] = [];
    const layoutEngine = new DiagramCanvasLayoutEngine(diagram);

    const visit = (element: Element, parentId?: string): void => {
        let nextParentId = parentId;
        if (CanvasElement.isCanvasElement(element)) {
            const posEl = element.pos != undefined ? diagram.elementLookup[element.pos] : undefined;
            if (posEl != undefined && LinePoint.isLinePoint(posEl)) {
                return;
            }
            let pos = { x: element.dx, y: element.dy };
            try {
                const resolved = layoutEngine.layoutElement(element);
                pos = { x: resolved.x + element.dx, y: resolved.y + element.dy };
            } catch {
                // Fall back to element offset if layout resolution fails
            }
            const pinned = selectedElementIds != undefined ? !selectedElementIds.has(element.id) : false;
            nodes.push({ id: element.id, ...pos, width: element.width, height: element.height, parentId, pinned });
            nodeIds.add(element.id);
            nextParentId = element.id;
        } else if (CanvasConnection.isCanvasConnection(element)) {
            connections.push(element);
            return;
        }
        for (const child of element.children) {
            visit(child, nextParentId);
        }
    };

    visit(diagram.rootElement);

    const containerIds = new Set(nodes.map((node) => node.parentId).filter((id): id is string => id != undefined));
    for (const node of nodes) {
        node.isContainer = containerIds.has(node.id);
    }

    const edges: LayoutEdge[] = [];
    for (const conn of connections) {
        const lastSegment = conn.children.filter((c): c is CanvasConnectionSegment => "end" in c).at(-1);
        if (lastSegment == undefined) {
            continue;
        }
        const sourceId = resolveEndpointNodeId(conn.start, diagram.elementLookup, nodeIds);
        const targetId = resolveEndpointNodeId(lastSegment.end, diagram.elementLookup, nodeIds);
        if (sourceId != undefined && targetId != undefined) {
            edges.push({ id: conn.id, sourceId, targetId });
        }
    }

    return { nodes, edges };
}

function resolveEndpointNodeId(
    pointId: string,
    lookup: Record<string, Element>,
    nodeIds: Set<string>
): string | undefined {
    const visited = new Set<string>();
    let currentId: string | undefined = pointId;
    while (currentId != undefined && !visited.has(currentId)) {
        visited.add(currentId);
        if (nodeIds.has(currentId)) {
            return currentId;
        }
        const el: Element | undefined = lookup[currentId];
        currentId =
            el == undefined
                ? undefined
                : LinePoint.isLinePoint(el)
                  ? el.lineProvider
                  : RelativePoint.isRelativePoint(el)
                    ? el.targetX
                    : undefined;
    }
    return undefined;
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
    const project = (point: Point, el: CanvasElement, topLeft: Point): number => {
        const transform = compose(translate(topLeft.x - el.dx, topLeft.y - el.dy), rotateDEG(el.rotation));
        const pos = LineEngine.DEFAULT.projectPoint(point, { line: el.outline, transform }, 0).pos;
        return (Math.round(pos * 1000) / 1000) % 1;
    };
    const startPos = project(waypoints[0], source, sourceTopLeft);
    const endPos = project(waypoints[waypoints.length - 1], target, targetTopLeft);
    const bends = waypoints
        .slice(1, -1)
        .map((p) => `.line(apos(${roundCoord(p.x)}, ${roundCoord(p.y)}))`)
        .join("");
    return `start(${startPos})${bends}.line(end(${endPos}))`;
}

import {
    ConnectionToolboxEdit,
    extractLayoutGraph,
    formatConnectionPath,
    getLayoutAlgorithm,
    type LayoutNode
} from "@hylimo/diagram";
import {
    AbsolutePoint,
    type BaseLayoutedDiagram,
    CanvasElement,
    DefaultEditTypes,
    Point,
    RelativePoint
} from "@hylimo/diagram-common";
import { type AutoLayoutOptions, type Edit, type MoveEdit, SharedSettings } from "@hylimo/diagram-protocol";

/**
 * Runs the configured layout algorithm and converts the result into HyLiMo transactional edits.
 */
export async function computeAutoLayoutEdits(
    diagram: BaseLayoutedDiagram,
    options: AutoLayoutOptions | undefined,
    settings: SharedSettings,
    elementIds?: string[]
): Promise<Edit[]> {
    const targetIds = elementIds != undefined ? new Set(elementIds) : undefined;
    const graph = extractLayoutGraph(diagram, targetIds);
    if (graph.nodes.length === 0) {
        return [];
    }
    const algorithm = getLayoutAlgorithm(options?.algorithm);
    const routeEdges = options?.routeEdges ?? algorithm.descriptor.supportsEdgeRouting ?? true;
    const { nodePositions, edgeWaypoints } = await algorithm.layout(graph, options?.params, {
        diagram,
        routeEdges
    });
    const round = (v: number): number => SharedSettings.roundToTranslationPrecision(settings, v);

    const plannedMoves: { nodeId: string; editTargetId: string; netDx: number; netDy: number }[] = [];
    const plannedById = new Map<string, { netDx: number; netDy: number }>();
    const usedRanges = new Set<string>();

    for (const node of graph.nodes) {
        if (targetIds != undefined && !targetIds.has(node.id)) {
            continue;
        }
        const targetPos = nodePositions.get(node.id);
        const element = diagram.elementLookup[node.id];
        if (targetPos == undefined || element == undefined || !CanvasElement.isCanvasElement(element)) {
            continue;
        }
        const posEl = element.pos != undefined ? diagram.elementLookup[element.pos] : undefined;
        const editTarget =
            posEl != undefined && (AbsolutePoint.isAbsolutePoint(posEl) || RelativePoint.isRelativePoint(posEl))
                ? posEl
                : element;
        const moveXSpec = editTarget.edits[DefaultEditTypes.MOVE_X];
        const moveYSpec = editTarget.edits[DefaultEditTypes.MOVE_Y];
        if (moveXSpec == undefined || moveYSpec == undefined || plannedById.has(editTarget.id)) {
            continue;
        }
        const rangeKey = `${moveXSpec.range[0]}:${moveXSpec.range[1]}`;
        if (usedRanges.has(rangeKey)) {
            continue;
        }
        usedRanges.add(rangeKey);
        const planned = {
            nodeId: node.id,
            editTargetId: editTarget.id,
            netDx: round(targetPos.x - node.x),
            netDy: round(targetPos.y - node.y)
        };
        plannedMoves.push(planned);
        plannedById.set(node.id, planned);
        plannedById.set(editTarget.id, planned);
    }

    const effectiveDeltas = new Map<string, Point>();
    const getEffectiveDelta = (id: string, visiting: Set<string>): Point => {
        const cached = effectiveDeltas.get(id) ?? plannedById.get(id);
        if (cached != undefined) {
            return { x: "netDx" in cached ? cached.netDx : cached.x, y: "netDy" in cached ? cached.netDy : cached.y };
        }
        if (visiting.has(id)) {
            return Point.ORIGIN;
        }
        const next = new Set(visiting).add(id);
        const el = diagram.elementLookup[id];
        const delta =
            el == undefined
                ? Point.ORIGIN
                : CanvasElement.isCanvasElement(el) && el.pos != undefined
                  ? getEffectiveDelta(el.pos, next)
                  : RelativePoint.isRelativePoint(el)
                    ? { x: getEffectiveDelta(el.targetX, next).x, y: getEffectiveDelta(el.targetY, next).y }
                    : Point.ORIGIN;
        effectiveDeltas.set(id, delta);
        return delta;
    };

    const edits: Edit[] = [];
    for (const { nodeId, editTargetId, netDx, netDy } of plannedMoves) {
        const editTarget = diagram.elementLookup[editTargetId];
        const ref =
            editTarget != undefined && RelativePoint.isRelativePoint(editTarget)
                ? {
                      x: getEffectiveDelta(editTarget.targetX, new Set([nodeId, editTarget.id])).x,
                      y: getEffectiveDelta(editTarget.targetY, new Set([nodeId, editTarget.id])).y
                  }
                : Point.ORIGIN;
        const dx = round(netDx - ref.x);
        const dy = round(netDy - ref.y);
        if (dx !== 0 || dy !== 0) {
            edits.push({
                types: [DefaultEditTypes.MOVE_X, DefaultEditTypes.MOVE_Y],
                elements: [editTargetId],
                values: { dx, dy }
            } satisfies MoveEdit);
        }
    }

    if (routeEdges && edgeWaypoints != undefined) {
        const nodeMap = new Map<string, LayoutNode>(graph.nodes.map((n) => [n.id, n]));
        const absPosCache = new Map<string, Point>();
        const getAbsPos = (id: string, visiting = new Set<string>()): Point => {
            const cached = absPosCache.get(id);
            if (cached != undefined) {
                return cached;
            }
            const node = nodeMap.get(id);
            if (node == undefined || visiting.has(id)) {
                return Point.ORIGIN;
            }
            const pos = nodePositions.get(id) ?? node;
            const parentPos =
                node.parentId != undefined ? getAbsPos(node.parentId, new Set(visiting).add(id)) : Point.ORIGIN;
            const abs = { x: pos.x + parentPos.x, y: pos.y + parentPos.y };
            absPosCache.set(id, abs);
            return abs;
        };

        const usedEdgeRanges = new Set<string>();
        for (const edge of graph.edges) {
            if (targetIds != undefined && !targetIds.has(edge.sourceId) && !targetIds.has(edge.targetId)) {
                continue;
            }
            const waypoints = edgeWaypoints.get(edge.id);
            const sourceNode = nodeMap.get(edge.sourceId);
            const targetNode = nodeMap.get(edge.targetId);
            const sourceEl = diagram.elementLookup[edge.sourceId];
            const targetEl = diagram.elementLookup[edge.targetId];
            const setPathSpec = diagram.elementLookup[edge.id]?.edits[ConnectionToolboxEdit.SET_PATH];
            if (
                waypoints == undefined ||
                sourceNode == undefined ||
                targetNode == undefined ||
                sourceEl == undefined ||
                targetEl == undefined ||
                !CanvasElement.isCanvasElement(sourceEl) ||
                !CanvasElement.isCanvasElement(targetEl) ||
                setPathSpec == undefined
            ) {
                continue;
            }
            const rangeKey = `${setPathSpec.range[0]}:${setPathSpec.range[1]}`;
            if (usedEdgeRanges.has(rangeKey)) {
                continue;
            }
            const lca =
                sourceNode.parentId != undefined && sourceNode.parentId === targetNode.parentId
                    ? getAbsPos(sourceNode.parentId)
                    : Point.ORIGIN;
            const sourceAbs = getAbsPos(sourceNode.id);
            const targetAbs = getAbsPos(targetNode.id);
            const path = formatConnectionPath(
                waypoints,
                sourceEl,
                { x: sourceAbs.x - lca.x, y: sourceAbs.y - lca.y },
                targetEl,
                { x: targetAbs.x - lca.x, y: targetAbs.y - lca.y },
                round
            );
            if (path != undefined) {
                usedEdgeRanges.add(rangeKey);
                edits.push({ types: [ConnectionToolboxEdit.SET_PATH], elements: [edge.id], values: { path } });
            }
        }
    }

    return edits;
}

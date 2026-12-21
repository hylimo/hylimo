import {
    computeGlobalNodePositions,
    ConnectionToolboxEdit,
    extractLayoutGraph,
    formatConnectionPath,
    getLayoutAlgorithm,
    type LayoutAttachment,
    type LayoutNode,
    projectPointOntoElementOutline
} from "@hylimo/diagram";
import {
    AbsolutePoint,
    type BaseLayoutedDiagram,
    CanvasElement,
    DefaultEditTypes,
    LinePoint,
    Point,
    RelativePoint
} from "@hylimo/diagram-common";
import {
    type AutoLayoutOptions,
    type Edit,
    type MoveEdit,
    type MoveLposEdit,
    SharedSettings
} from "@hylimo/diagram-protocol";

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
    const { nodePositions, attachmentPositions, edgeWaypoints } = await algorithm.layout(graph, options?.params, {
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

    const attachmentMap = new Map<string, LayoutAttachment>((graph.attachments ?? []).map((att) => [att.id, att]));
    if (attachmentPositions != undefined) {
        const usedLposRanges = new Set<string>();
        for (const attachment of graph.attachments ?? []) {
            if (targetIds != undefined && !targetIds.has(attachment.id) && !targetIds.has(attachment.ownerId)) {
                continue;
            }
            const relPos = attachmentPositions.get(attachment.id);
            const attachmentEl = diagram.elementLookup[attachment.id];
            const ownerEl = diagram.elementLookup[attachment.ownerId];
            if (
                relPos == undefined ||
                attachmentEl == undefined ||
                ownerEl == undefined ||
                !CanvasElement.isCanvasElement(attachmentEl) ||
                !CanvasElement.isCanvasElement(ownerEl) ||
                attachmentEl.pos == undefined
            ) {
                continue;
            }
            const posEl = diagram.elementLookup[attachmentEl.pos];
            if (posEl == undefined || !LinePoint.isLinePoint(posEl)) {
                continue;
            }
            const movePosSpec = posEl.edits[DefaultEditTypes.MOVE_LPOS_POS];
            if (movePosSpec == undefined) {
                continue;
            }
            const rangeKey = `${movePosSpec.range[0]}:${movePosSpec.range[1]}`;
            if (usedLposRanges.has(rangeKey)) {
                continue;
            }
            const center: Point = { x: relPos.x + attachment.width / 2, y: relPos.y + attachment.height / 2 };
            const rawPos = projectPointOntoElementOutline(center, ownerEl, Point.ORIGIN);
            const newPos = SharedSettings.roundToLinePointPosPrecision(settings, rawPos) % 1;
            if (posEl.segment != undefined || Math.abs(newPos - posEl.pos) > 1e-4) {
                usedLposRanges.add(rangeKey);
                edits.push({
                    types: [DefaultEditTypes.MOVE_LPOS_POS],
                    elements: [posEl.id],
                    values: { pos: newPos, dist: posEl.distance ?? 0 }
                } satisfies MoveLposEdit);
            }
        }
    }

    if (routeEdges && edgeWaypoints != undefined) {
        const nodeMap = new Map<string, LayoutNode>(graph.nodes.map((n) => [n.id, n]));
        const absPositions = computeGlobalNodePositions(graph, nodePositions);

        const resolveEndpoint = (
            nodeId: string,
            attachmentId: string | undefined
        ): { element: CanvasElement; absPos: Point } | undefined => {
            const ownerAbs = absPositions.get(nodeId) ?? Point.ORIGIN;
            if (attachmentId != undefined) {
                const attachment = attachmentMap.get(attachmentId);
                const attEl = diagram.elementLookup[attachmentId];
                const ownerNode = nodeMap.get(nodeId);
                if (attachment != undefined && attEl != undefined && CanvasElement.isCanvasElement(attEl)) {
                    const relPos = attachmentPositions?.get(attachmentId);
                    const absPos =
                        relPos != undefined
                            ? { x: ownerAbs.x + relPos.x, y: ownerAbs.y + relPos.y }
                            : ownerNode != undefined
                              ? {
                                    x: ownerAbs.x + (attachment.x - ownerNode.x),
                                    y: ownerAbs.y + (attachment.y - ownerNode.y)
                                }
                              : ownerAbs;
                    return { element: attEl, absPos };
                }
            }
            const nodeEl = diagram.elementLookup[nodeId];
            if (nodeEl != undefined && CanvasElement.isCanvasElement(nodeEl)) {
                return { element: nodeEl, absPos: ownerAbs };
            }
            return undefined;
        };

        const usedEdgeRanges = new Set<string>();
        for (const edge of graph.edges) {
            if (
                targetIds != undefined &&
                !targetIds.has(edge.sourceId) &&
                !targetIds.has(edge.targetId) &&
                (edge.sourceAttachmentId == undefined || !targetIds.has(edge.sourceAttachmentId)) &&
                (edge.targetAttachmentId == undefined || !targetIds.has(edge.targetAttachmentId))
            ) {
                continue;
            }
            const waypoints = edgeWaypoints.get(edge.id);
            const sourceNode = nodeMap.get(edge.sourceId);
            const targetNode = nodeMap.get(edge.targetId);
            const sourceResolved = resolveEndpoint(edge.sourceId, edge.sourceAttachmentId);
            const targetResolved = resolveEndpoint(edge.targetId, edge.targetAttachmentId);
            const setPathSpec = diagram.elementLookup[edge.id]?.edits[ConnectionToolboxEdit.SET_PATH];
            if (
                waypoints == undefined ||
                sourceNode == undefined ||
                targetNode == undefined ||
                sourceResolved == undefined ||
                targetResolved == undefined ||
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
                    ? (absPositions.get(sourceNode.parentId) ?? Point.ORIGIN)
                    : Point.ORIGIN;
            const path = formatConnectionPath(
                waypoints,
                sourceResolved.element,
                { x: sourceResolved.absPos.x - lca.x, y: sourceResolved.absPos.y - lca.y },
                targetResolved.element,
                { x: targetResolved.absPos.x - lca.x, y: targetResolved.absPos.y - lca.y },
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

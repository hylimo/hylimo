import type { LayoutGraph, LayoutResult } from "./types.js";

/**
 * Converts global (root-relative) node positions and intra-container edge waypoints into parent-relative coordinates.
 */
export function toParentRelativeCoordinates(graph: LayoutGraph, result: LayoutResult): void {
    const globalPositions = new Map(result.nodePositions);
    for (const node of graph.nodes) {
        if (node.parentId == undefined) {
            continue;
        }
        const pos = globalPositions.get(node.id);
        const parentPos = globalPositions.get(node.parentId);
        if (pos != undefined && parentPos != undefined) {
            result.nodePositions.set(node.id, { x: pos.x - parentPos.x, y: pos.y - parentPos.y });
        }
    }
    if (result.edgeWaypoints != undefined) {
        const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
        for (const edge of graph.edges) {
            const source = nodeMap.get(edge.sourceId);
            const target = nodeMap.get(edge.targetId);
            if (source?.parentId == undefined || source.parentId !== target?.parentId) {
                continue;
            }
            const parentPos = globalPositions.get(source.parentId);
            const waypoints = result.edgeWaypoints.get(edge.id);
            if (parentPos != undefined && waypoints != undefined) {
                result.edgeWaypoints.set(
                    edge.id,
                    waypoints.map((p) => ({ x: p.x - parentPos.x, y: p.y - parentPos.y }))
                );
            }
        }
    }
}

/**
 * Centers top-level nodes and non-intra-container edge waypoints around the origin (0, 0).
 */
export function centerLayoutResultAroundOrigin(
    graph: LayoutGraph,
    result: LayoutResult,
    nodeSizes?: ReadonlyMap<string, { width: number; height: number }>
): void {
    const topLevelNodes = graph.nodes.filter((node) => node.parentId == undefined);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of topLevelNodes) {
        const pos = result.nodePositions.get(node.id);
        if (pos != undefined) {
            const size = nodeSizes?.get(node.id) ?? node;
            minX = Math.min(minX, pos.x);
            minY = Math.min(minY, pos.y);
            maxX = Math.max(maxX, pos.x + size.width);
            maxY = Math.max(maxY, pos.y + size.height);
        }
    }
    if (!Number.isFinite(minX)) {
        return;
    }
    const offsetX = -(minX + maxX) / 2;
    const offsetY = -(minY + maxY) / 2;
    for (const node of topLevelNodes) {
        const pos = result.nodePositions.get(node.id);
        if (pos != undefined) {
            result.nodePositions.set(node.id, { x: pos.x + offsetX, y: pos.y + offsetY });
        }
    }
    if (result.edgeWaypoints != undefined) {
        const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
        for (const edge of graph.edges) {
            const source = nodeMap.get(edge.sourceId);
            const target = nodeMap.get(edge.targetId);
            if (source?.parentId != undefined && source.parentId === target?.parentId) {
                continue;
            }
            const waypoints = result.edgeWaypoints.get(edge.id);
            if (waypoints != undefined) {
                result.edgeWaypoints.set(
                    edge.id,
                    waypoints.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }))
                );
            }
        }
    }
}

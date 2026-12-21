import type { Point } from "@hylimo/diagram-common";
import type { LayoutAttachment, LayoutGraph, LayoutNode, LayoutResult } from "./types.js";

/**
 * Computes global (root-relative) top-left positions for all nodes in a parent-relative layout graph.
 * When `positions` is provided, overrides node coordinates for any node IDs present in that map.
 */
export function computeGlobalNodePositions(
    graph: LayoutGraph,
    positions?: ReadonlyMap<string, Point>
): Map<string, Point> {
    const nodeMap = new Map<string, LayoutNode>(graph.nodes.map((node) => [node.id, node]));
    const cache = new Map<string, Point>();
    const resolve = (id: string, visiting: Set<string>): Point => {
        const cached = cache.get(id);
        if (cached != undefined) {
            return cached;
        }
        const node = nodeMap.get(id);
        if (node == undefined || visiting.has(id)) {
            return { x: 0, y: 0 };
        }
        const nextVisiting = new Set(visiting).add(id);
        const pos = positions?.get(id) ?? node;
        const parentPos = node.parentId != undefined ? resolve(node.parentId, nextVisiting) : { x: 0, y: 0 };
        const globalPos = { x: pos.x + parentPos.x, y: pos.y + parentPos.y };
        cache.set(id, globalPos);
        return globalPos;
    };
    for (const node of graph.nodes) {
        resolve(node.id, new Set());
    }
    return cache;
}

const DEFAULT_CONTAINER_PADDING = { top: 40, left: 20, right: 20, bottom: 20 };

/**
 * Computes fallback global bounds bottom-up for container nodes that have no laid-out bounds yet.
 */
export function fillMissingContainerBounds(
    graph: LayoutGraph,
    nodePositions: Map<string, Point>,
    layoutedSizes: Map<string, { width: number; height: number }>,
    padding: { top: number; left: number; right: number; bottom: number } = DEFAULT_CONTAINER_PADDING
): void {
    const nodeMap = new Map<string, LayoutNode>(graph.nodes.map((node) => [node.id, node]));
    const childrenByParent = new Map<string, LayoutNode[]>();
    for (const node of graph.nodes) {
        if (node.parentId != undefined && nodeMap.has(node.parentId)) {
            const list = childrenByParent.get(node.parentId) ?? [];
            list.push(node);
            childrenByParent.set(node.parentId, list);
        }
    }

    const getDepth = (node: LayoutNode): number => {
        let depth = 0;
        let current = node.parentId;
        const visited = new Set<string>();
        while (current != undefined && !visited.has(current)) {
            visited.add(current);
            depth++;
            current = nodeMap.get(current)?.parentId;
        }
        return depth;
    };

    const containers = graph.nodes.filter((node) => node.isContainer).sort((a, b) => getDepth(b) - getDepth(a));
    for (const container of containers) {
        if (nodePositions.has(container.id)) {
            continue;
        }
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const child of childrenByParent.get(container.id) ?? []) {
            const pos = nodePositions.get(child.id);
            if (pos != undefined) {
                const size = layoutedSizes.get(child.id) ?? child;
                minX = Math.min(minX, pos.x);
                minY = Math.min(minY, pos.y);
                maxX = Math.max(maxX, pos.x + size.width);
                maxY = Math.max(maxY, pos.y + size.height);
            }
        }
        if (Number.isFinite(minX)) {
            const x = minX - padding.left;
            const y = minY - padding.top;
            const width = maxX - minX + padding.left + padding.right;
            const height = maxY - minY + padding.top + padding.bottom;
            nodePositions.set(container.id, { x, y });
            layoutedSizes.set(container.id, { width, height });
        }
    }
}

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
    if (graph.nodes.some((node) => node.pinned)) {
        return;
    }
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

type AttachmentSide = "NORTH" | "SOUTH" | "EAST" | "WEST";

/**
 * Computes fallback owner-relative top-left positions for connected attachments that were not
 * positioned by the layout engine (e.g. Dagre, Graphviz, WebCola, or non-port ELK algorithms).
 * Multiple attachments on the same side of an owner are sorted by neighbor coordinate and evenly spaced.
 */
export function computeFallbackAttachmentPositions(
    graph: LayoutGraph,
    result: LayoutResult,
    nodeSizes?: ReadonlyMap<string, { width: number; height: number }>
): void {
    const attachments = graph.attachments;
    if (attachments == undefined || attachments.length === 0) {
        return;
    }

    const existing = result.attachmentPositions;
    const pending = attachments.filter((att) => existing == undefined || !existing.has(att.id));
    if (pending.length === 0) {
        return;
    }

    const nodeMap = new Map<string, LayoutNode>(graph.nodes.map((node) => [node.id, node]));
    const globalPositions = computeGlobalNodePositions(graph, result.nodePositions);
    const getNodeCenter = (nodeId: string): Point | undefined => {
        const node = nodeMap.get(nodeId);
        const pos = globalPositions.get(nodeId);
        if (node == undefined || pos == undefined) {
            return undefined;
        }
        const size = nodeSizes?.get(nodeId) ?? node;
        return { x: pos.x + size.width / 2, y: pos.y + size.height / 2 };
    };

    const neighborCentersByAttachment = new Map<string, Point[]>();
    for (const edge of graph.edges) {
        if (edge.sourceAttachmentId != undefined) {
            const targetCenter = getNodeCenter(edge.targetId);
            if (targetCenter != undefined) {
                const list = neighborCentersByAttachment.get(edge.sourceAttachmentId) ?? [];
                list.push(targetCenter);
                neighborCentersByAttachment.set(edge.sourceAttachmentId, list);
            }
        }
        if (edge.targetAttachmentId != undefined) {
            const sourceCenter = getNodeCenter(edge.sourceId);
            if (sourceCenter != undefined) {
                const list = neighborCentersByAttachment.get(edge.targetAttachmentId) ?? [];
                list.push(sourceCenter);
                neighborCentersByAttachment.set(edge.targetAttachmentId, list);
            }
        }
    }

    const sideGroups = new Map<string, { attachment: LayoutAttachment; sortKey: number; order: number }[]>();
    pending.forEach((attachment, order) => {
        const owner = nodeMap.get(attachment.ownerId);
        const ownerCenter = getNodeCenter(attachment.ownerId);
        const neighbors = neighborCentersByAttachment.get(attachment.id);
        if (owner == undefined || ownerCenter == undefined || neighbors == undefined || neighbors.length === 0) {
            return;
        }
        const ownerSize = nodeSizes?.get(owner.id) ?? owner;
        const avgX = neighbors.reduce((sum, p) => sum + p.x, 0) / neighbors.length;
        const avgY = neighbors.reduce((sum, p) => sum + p.y, 0) / neighbors.length;
        const dx = avgX - ownerCenter.x;
        const dy = avgY - ownerCenter.y;
        const horizontal = Math.abs(dx) / Math.max(ownerSize.width, 1) >= Math.abs(dy) / Math.max(ownerSize.height, 1);
        const side: AttachmentSide = horizontal ? (dx >= 0 ? "EAST" : "WEST") : dy >= 0 ? "SOUTH" : "NORTH";
        const sortKey = horizontal ? avgY : avgX;
        const groupKey = `${attachment.ownerId}:${side}`;
        const list = sideGroups.get(groupKey) ?? [];
        list.push({ attachment, sortKey, order });
        sideGroups.set(groupKey, list);
    });

    if (sideGroups.size === 0) {
        return;
    }

    const attachmentPositions = existing ?? new Map<string, Point>();
    for (const [groupKey, entries] of sideGroups.entries()) {
        const separatorIndex = groupKey.lastIndexOf(":");
        const ownerId = groupKey.slice(0, separatorIndex);
        const side = groupKey.slice(separatorIndex + 1) as AttachmentSide;
        const owner = nodeMap.get(ownerId);
        if (owner == undefined) {
            continue;
        }
        const ownerSize = nodeSizes?.get(ownerId) ?? owner;
        entries.sort((a, b) => a.sortKey - b.sortKey || a.order - b.order);

        entries.forEach(({ attachment }, idx) => {
            const t = (idx + 1) / (entries.length + 1);
            const outsideOffset =
                attachment.placement === "outside" ? Math.max(attachment.width, attachment.height) / 2 : 0;
            let cx: number;
            let cy: number;
            switch (side) {
                case "EAST":
                    cx = ownerSize.width + outsideOffset;
                    cy = ownerSize.height * t;
                    break;
                case "WEST":
                    cx = -outsideOffset;
                    cy = ownerSize.height * t;
                    break;
                case "SOUTH":
                    cx = ownerSize.width * t;
                    cy = ownerSize.height + outsideOffset;
                    break;
                case "NORTH":
                    cx = ownerSize.width * t;
                    cy = -outsideOffset;
                    break;
            }
            attachmentPositions.set(attachment.id, {
                x: cx - attachment.width / 2,
                y: cy - attachment.height / 2
            });
        });
    }
    result.attachmentPositions = attachmentPositions;
}

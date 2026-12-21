import type {
    AutoLayoutAlgorithmDescriptor,
    AutoLayoutOptionDefinition,
    AutoLayoutParams,
    AutoLayoutSelectChoice,
    Point
} from "@hylimo/diagram-common";
import {
    centerLayoutResultAroundOrigin,
    computeFallbackAttachmentPositions,
    computeGlobalNodePositions,
    fillMissingContainerBounds,
    toParentRelativeCoordinates
} from "../postProcess.js";
import type { LayoutAlgorithm, LayoutContext, LayoutGraph, LayoutNode, LayoutResult } from "../types.js";

type FlowDirection = "NONE" | "TB" | "LR";

interface ColaNode {
    index?: number;
    x: number;
    y: number;
    width: number;
    height: number;
    fixed?: number;
    px?: number;
    py?: number;
    bounds?: ColaBounds;
    innerBounds?: ColaBounds;
}

interface ColaLink {
    source: number;
    target: number;
}

interface ColaBounds {
    x: number;
    X: number;
    y: number;
    Y: number;
}

interface ColaGroup {
    leaves: number[];
    groups: number[];
    padding: number;
    bounds?: ColaBounds;
}

interface ColaLayout {
    nodes(nodes: ColaNode[]): this;
    links(links: ColaLink[]): this;
    groups(groups: ColaGroup[]): this;
    avoidOverlaps(enabled: boolean): this;
    linkDistance(distance: number): this;
    flowLayout(axis: "x" | "y", minSeparation: number): this;
    start(
        initialUnconstrainedIterations?: number,
        initialUserConstraintIterations?: number,
        initialAllConstraintsIterations?: number
    ): this;
    prepareEdgeRouting(nodeMargin?: number): void;
    routeEdge(
        edge: { source: ColaNode; target: ColaNode },
        arrowHeight?: number
    ): (Point | null | undefined)[] | undefined;
}

interface WebColaModule {
    Layout: new () => ColaLayout;
    Rectangle: new (x: number, X: number, y: number, Y: number) => ColaBounds;
}

const FLOW_DIRECTION_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "NONE", label: "None (Free)" },
    { value: "TB", label: "Down" },
    { value: "LR", label: "Right" }
];

const WEBCOLA_OPTIONS: AutoLayoutOptionDefinition[] = [
    {
        key: "flowDirection",
        label: "Flow Direction",
        type: "select",
        defaultValue: "NONE",
        choices: FLOW_DIRECTION_CHOICES
    },
    {
        key: "linkDistance",
        label: "Link Distance",
        type: "number",
        defaultValue: 120,
        min: 10,
        step: 10
    },
    {
        key: "nodePadding",
        label: "Node Padding",
        type: "number",
        defaultValue: 20,
        min: 0,
        step: 5
    },
    {
        key: "avoidOverlaps",
        label: "Avoid Overlaps",
        type: "boolean",
        defaultValue: true
    }
];

let sharedWebColaPromise: Promise<WebColaModule> | undefined;

async function loadWebCola(): Promise<WebColaModule> {
    const mod = (await import("webcola")) as unknown as WebColaModule | { default?: WebColaModule };
    if ("Layout" in mod && typeof mod.Layout === "function") {
        return mod;
    }
    if ("default" in mod && mod.default != undefined && typeof mod.default.Layout === "function") {
        return mod.default;
    }
    throw new Error("Failed to load webcola Layout constructor.");
}

/**
 * Constraint-based layout algorithm backed by WebCola (`webcola`).
 */
export class WebColaLayoutAlgorithm implements LayoutAlgorithm {
    readonly descriptor: AutoLayoutAlgorithmDescriptor = {
        id: "webcola/constraint",
        label: "Constraint",
        group: "WebCola",
        supportsEdgeRouting: true,
        options: WEBCOLA_OPTIONS
    };

    async layout(graph: LayoutGraph, params?: AutoLayoutParams, context?: LayoutContext): Promise<LayoutResult> {
        const cola = await (sharedWebColaPromise ??= loadWebCola());

        const flowDirection = parseFlowDirection(params?.flowDirection);
        const linkDistance =
            typeof params?.linkDistance === "number" && Number.isFinite(params.linkDistance) && params.linkDistance > 0
                ? params.linkDistance
                : 120;
        const nodePadding =
            typeof params?.nodePadding === "number" && Number.isFinite(params.nodePadding) && params.nodePadding >= 0
                ? params.nodePadding
                : 20;
        const avoidOverlaps = typeof params?.avoidOverlaps === "boolean" ? params.avoidOverlaps : true;

        const globalPositions = computeGlobalNodePositions(graph);
        const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
        const childrenByParent = new Map<string | undefined, LayoutNode[]>();
        for (const node of graph.nodes) {
            const parentKey = node.parentId != undefined && nodeMap.has(node.parentId) ? node.parentId : undefined;
            const siblings = childrenByParent.get(parentKey) ?? [];
            siblings.push(node);
            childrenByParent.set(parentKey, siblings);
        }

        const leafNodes = graph.nodes.filter((node) => !node.isContainer);
        if (leafNodes.length === 0) {
            return { nodePositions: new Map() };
        }
        const containerNodes = graph.nodes.filter((node) => node.isContainer);
        const leafIdToIndex = new Map(leafNodes.map((node, index) => [node.id, index]));
        const containerIdToIndex = new Map(containerNodes.map((node, index) => [node.id, index]));

        const occupiedCenters = new Set<string>();
        const colaNodes: ColaNode[] = leafNodes.map((node, index) => {
            const gpos = globalPositions.get(node.id) ?? { x: node.x, y: node.y };
            const width = Math.max(node.width, 1);
            const height = Math.max(node.height, 1);
            let cx = gpos.x + width / 2;
            let cy = gpos.y + height / 2;

            // Break identical initial centers deterministically for unpinned nodes to avoid zero-distance singularities
            if (!node.pinned) {
                const key = `${Math.round(cx)}:${Math.round(cy)}`;
                if (occupiedCenters.has(key)) {
                    const angle = index * 2.39996;
                    const radius = 1 + index * 0.5;
                    cx += Math.cos(angle) * radius;
                    cy += Math.sin(angle) * radius;
                }
            }
            occupiedCenters.add(`${Math.round(cx)}:${Math.round(cy)}`);

            const colaNode: ColaNode = {
                x: cx,
                y: cy,
                width: width + (avoidOverlaps ? nodePadding : 0),
                height: height + (avoidOverlaps ? nodePadding : 0)
            };
            if (node.pinned) {
                colaNode.fixed = 1;
                colaNode.px = cx;
                colaNode.py = cy;
            }
            return colaNode;
        });

        const groupPadding = Math.max(nodePadding, 20);
        const colaGroups: ColaGroup[] = containerNodes.map((container) => {
            const leaves: number[] = [];
            const groups: number[] = [];
            for (const child of childrenByParent.get(container.id) ?? []) {
                if (child.isContainer) {
                    const childGroupIndex = containerIdToIndex.get(child.id);
                    if (childGroupIndex != undefined) {
                        groups.push(childGroupIndex);
                    }
                } else {
                    const childLeafIndex = leafIdToIndex.get(child.id);
                    if (childLeafIndex != undefined) {
                        leaves.push(childLeafIndex);
                    }
                }
            }
            return { leaves, groups, padding: groupPadding };
        });

        const leafCache = new Map<string, string | undefined>();
        const findRepresentativeLeaf = (nodeId: string): string | undefined => {
            if (leafCache.has(nodeId)) {
                return leafCache.get(nodeId);
            }
            const node = nodeMap.get(nodeId);
            let found: string | undefined;
            if (node != undefined) {
                if (!node.isContainer) {
                    found = node.id;
                } else {
                    for (const child of childrenByParent.get(node.id) ?? []) {
                        const candidate = findRepresentativeLeaf(child.id);
                        if (candidate != undefined) {
                            found = candidate;
                            break;
                        }
                    }
                }
            }
            leafCache.set(nodeId, found);
            return found;
        };

        const isAncestor = (ancestorId: string, nodeId: string): boolean => {
            let current = nodeMap.get(nodeId)?.parentId;
            const visited = new Set<string>();
            while (current != undefined && !visited.has(current)) {
                if (current === ancestorId) {
                    return true;
                }
                visited.add(current);
                current = nodeMap.get(current)?.parentId;
            }
            return false;
        };

        const colaLinks: ColaLink[] = [];
        const routableEdges: { edgeId: string; srcIdx: number; tgtIdx: number }[] = [];
        const seenLinkPairs = new Set<string>();
        for (const edge of graph.edges) {
            const source = nodeMap.get(edge.sourceId);
            const target = nodeMap.get(edge.targetId);
            if (
                source == undefined ||
                target == undefined ||
                isAncestor(source.id, target.id) ||
                isAncestor(target.id, source.id)
            ) {
                continue;
            }
            const srcLeaf = source.isContainer ? findRepresentativeLeaf(source.id) : source.id;
            const tgtLeaf = target.isContainer ? findRepresentativeLeaf(target.id) : target.id;
            if (srcLeaf == undefined || tgtLeaf == undefined || srcLeaf === tgtLeaf) {
                continue;
            }
            const srcIdx = leafIdToIndex.get(srcLeaf);
            const tgtIdx = leafIdToIndex.get(tgtLeaf);
            if (srcIdx == undefined || tgtIdx == undefined) {
                continue;
            }
            routableEdges.push({ edgeId: edge.id, srcIdx, tgtIdx });
            const pairKey = `${srcIdx}:${tgtIdx}`;
            if (seenLinkPairs.has(pairKey)) {
                continue;
            }
            seenLinkPairs.add(pairKey);
            colaLinks.push({ source: srcIdx, target: tgtIdx });
        }

        const layout = new cola.Layout()
            .nodes(colaNodes)
            .links(colaLinks)
            .avoidOverlaps(avoidOverlaps)
            .linkDistance(linkDistance);
        if (colaGroups.length > 0) {
            layout.groups(colaGroups);
        }
        if (flowDirection === "TB") {
            layout.flowLayout("y", linkDistance);
        } else if (flowDirection === "LR") {
            layout.flowLayout("x", linkDistance);
        }
        layout.start(30, 20, 30);

        const nodePositions = new Map<string, Point>();
        const layoutedSizes = new Map<string, { width: number; height: number }>();

        for (let i = 0; i < leafNodes.length; i++) {
            const node = leafNodes[i];
            const width = Math.max(node.width, 1);
            const height = Math.max(node.height, 1);
            layoutedSizes.set(node.id, { width, height });
            if (node.pinned) {
                const gpos = globalPositions.get(node.id) ?? { x: node.x, y: node.y };
                nodePositions.set(node.id, { x: gpos.x, y: gpos.y });
                continue;
            }
            const cn = colaNodes[i];
            if (Number.isFinite(cn.x) && Number.isFinite(cn.y)) {
                nodePositions.set(node.id, { x: cn.x - width / 2, y: cn.y - height / 2 });
            }
        }

        for (let i = 0; i < containerNodes.length; i++) {
            const container = containerNodes[i];
            const bounds = colaGroups[i].bounds;
            if (
                bounds != undefined &&
                Number.isFinite(bounds.x) &&
                Number.isFinite(bounds.X) &&
                Number.isFinite(bounds.y) &&
                Number.isFinite(bounds.Y)
            ) {
                nodePositions.set(container.id, { x: bounds.x, y: bounds.y });
                layoutedSizes.set(container.id, { width: bounds.X - bounds.x, height: bounds.Y - bounds.y });
            }
        }

        fillMissingContainerBounds(graph, nodePositions, layoutedSizes);

        const routeEdges = context?.routeEdges ?? true;
        const edgeWaypoints = routeEdges ? new Map<string, Point[]>() : undefined;
        if (edgeWaypoints != undefined && routableEdges.length > 0) {
            const clearance = Math.max(4, Math.min(nodePadding / 2, 10));
            for (let i = 0; i < leafNodes.length; i++) {
                const node = leafNodes[i];
                const pos = nodePositions.get(node.id);
                const size = layoutedSizes.get(node.id);
                if (pos != undefined && size != undefined) {
                    colaNodes[i].index = i;
                    colaNodes[i].x = pos.x + size.width / 2;
                    colaNodes[i].y = pos.y + size.height / 2;
                    colaNodes[i].innerBounds = new cola.Rectangle(
                        pos.x,
                        pos.x + size.width,
                        pos.y,
                        pos.y + size.height
                    );
                    colaNodes[i].bounds = new cola.Rectangle(
                        pos.x - clearance,
                        pos.x + size.width + clearance,
                        pos.y - clearance,
                        pos.y + size.height + clearance
                    );
                }
            }
            try {
                layout.prepareEdgeRouting(0);
                for (const { edgeId, srcIdx, tgtIdx } of routableEdges) {
                    try {
                        const rawPoints = layout.routeEdge({ source: colaNodes[srcIdx], target: colaNodes[tgtIdx] }, 0);
                        if (
                            rawPoints != undefined &&
                            rawPoints.length >= 2 &&
                            rawPoints.every(
                                (p): p is Point => p != undefined && Number.isFinite(p.x) && Number.isFinite(p.y)
                            )
                        ) {
                            edgeWaypoints.set(
                                edgeId,
                                rawPoints.map((p) => ({ x: p.x, y: p.y }))
                            );
                        }
                    } catch {
                        // Skip individual edges if visibility-graph routing fails
                    }
                }
            } catch {
                // Skip edge routing if visibility-graph construction fails
            }
        }

        const result: LayoutResult = { nodePositions, edgeWaypoints };
        toParentRelativeCoordinates(graph, result);
        centerLayoutResultAroundOrigin(graph, result, layoutedSizes);
        computeFallbackAttachmentPositions(graph, result, layoutedSizes);
        return result;
    }
}

function parseFlowDirection(value: unknown): FlowDirection {
    if (value === "TB" || value === "LR") {
        return value;
    }
    return "NONE";
}

/**
 * Creates all WebCola-backed layout algorithm instances with their descriptors.
 */
export function createWebColaLayoutAlgorithms(): LayoutAlgorithm[] {
    return [new WebColaLayoutAlgorithm()];
}

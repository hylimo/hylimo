import type { Point } from "@hylimo/diagram-common";
import type { ELK, ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api.js";

type ElkConstructor = new () => ELK;

export interface LayoutNode {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    parentId?: string;
}

export interface LayoutEdge {
    id: string;
    sourceId: string;
    targetId: string;
}

export interface LayoutGraph {
    nodes: LayoutNode[];
    edges: LayoutEdge[];
}

export interface LayoutOptions {
    algorithm?: string;
    direction?: "DOWN" | "RIGHT" | "UP" | "LEFT";
    nodeSpacing?: number;
    layerSpacing?: number;
}

export interface LayoutResult {
    nodePositions: Map<string, Point>;
    edgeWaypoints?: Map<string, Point[]>;
}

export interface LayoutAlgorithm {
    layout(graph: LayoutGraph, options?: LayoutOptions): Promise<LayoutResult>;
}

/**
 * Layout algorithm backed by the Eclipse Layout Kernel (ELK).
 */
export class ElkLayoutAlgorithm implements LayoutAlgorithm {
    private elkPromise?: Promise<ELK>;

    async layout(graph: LayoutGraph, options?: LayoutOptions): Promise<LayoutResult> {
        const elk = await (this.elkPromise ??= loadElkInstance());
        const root = this.toElkGraph(graph, options);
        const layouted = await elk.layout(root, { layoutOptions: root.layoutOptions });

        const nodePositions = new Map<string, Point>();
        const edgeWaypoints = new Map<string, Point[]>();
        this.collectResults(layouted, nodePositions, edgeWaypoints);
        this.centerTopLevelAroundOrigin(layouted, graph, nodePositions, edgeWaypoints);
        return { nodePositions, edgeWaypoints };
    }

    private toElkGraph(graph: LayoutGraph, options?: LayoutOptions): ElkNode {
        const elkNodes = new Map<string, ElkNode>(
            graph.nodes.map((node) => [
                node.id,
                {
                    id: node.id,
                    x: node.x,
                    y: node.y,
                    width: Math.max(node.width, 1),
                    height: Math.max(node.height, 1),
                    children: []
                }
            ])
        );
        const children: ElkNode[] = [];
        for (const node of graph.nodes) {
            const elkNode = elkNodes.get(node.id)!;
            const parent = node.parentId != undefined ? elkNodes.get(node.parentId) : undefined;
            (parent?.children ?? children).push(elkNode);
        }
        const edges: ElkExtendedEdge[] = graph.edges.map((edge) => ({
            id: edge.id,
            sources: [edge.sourceId],
            targets: [edge.targetId]
        }));
        const nodeSpacing = options?.nodeSpacing ?? 60;
        const layerSpacing = options?.layerSpacing ?? 80;
        return {
            id: "root",
            layoutOptions: {
                "elk.algorithm": (options?.algorithm ?? "layered").replace(/^elk-/, ""),
                "elk.direction": options?.direction ?? "DOWN",
                "elk.hierarchyHandling": "INCLUDE_CHILDREN",
                "elk.spacing.nodeNode": String(nodeSpacing),
                "elk.layered.spacing.nodeNodeBetweenLayers": String(layerSpacing),
                "elk.stress.desiredEdgeLength": String(nodeSpacing + layerSpacing),
                "elk.padding": "[top=40,left=20,bottom=20,right=20]"
            },
            children,
            edges
        };
    }

    private collectResults(
        elkNode: ElkNode,
        nodePositions: Map<string, Point>,
        edgeWaypoints: Map<string, Point[]>
    ): void {
        if (elkNode.id !== "root" && elkNode.x != undefined && elkNode.y != undefined) {
            nodePositions.set(elkNode.id, { x: elkNode.x, y: elkNode.y });
        }
        for (const edge of elkNode.edges ?? []) {
            const section = edge.sections?.[0];
            if (section != undefined) {
                edgeWaypoints.set(edge.id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
            }
        }
        for (const child of elkNode.children ?? []) {
            this.collectResults(child, nodePositions, edgeWaypoints);
        }
    }

    private centerTopLevelAroundOrigin(
        layoutedRoot: ElkNode,
        graph: LayoutGraph,
        nodePositions: Map<string, Point>,
        edgeWaypoints: Map<string, Point[]>
    ): void {
        const topLevel = layoutedRoot.children ?? [];
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const child of topLevel) {
            const pos = nodePositions.get(child.id);
            if (pos != undefined) {
                minX = Math.min(minX, pos.x);
                minY = Math.min(minY, pos.y);
                maxX = Math.max(maxX, pos.x + (child.width ?? 0));
                maxY = Math.max(maxY, pos.y + (child.height ?? 0));
            }
        }
        if (!Number.isFinite(minX)) {
            return;
        }
        const offsetX = -(minX + maxX) / 2;
        const offsetY = -(minY + maxY) / 2;
        for (const child of topLevel) {
            const pos = nodePositions.get(child.id);
            if (pos != undefined) {
                nodePositions.set(child.id, { x: pos.x + offsetX, y: pos.y + offsetY });
            }
        }
        const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
        for (const edge of graph.edges) {
            const source = nodeMap.get(edge.sourceId);
            const target = nodeMap.get(edge.targetId);
            if (source?.parentId != undefined && source.parentId === target?.parentId) {
                continue;
            }
            const waypoints = edgeWaypoints.get(edge.id);
            if (waypoints != undefined) {
                edgeWaypoints.set(
                    edge.id,
                    waypoints.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }))
                );
            }
        }
    }
}

const elkAlgorithm = new ElkLayoutAlgorithm();

export const layoutAlgorithms: Record<string, LayoutAlgorithm> = {
    layered: elkAlgorithm,
    stress: elkAlgorithm,
    mrtree: elkAlgorithm,
    force: elkAlgorithm,
    radial: elkAlgorithm
};

export function getLayoutAlgorithm(name?: string): LayoutAlgorithm {
    const key = (name ?? "layered").replace(/^elk-/, "");
    const algorithm = layoutAlgorithms[key];
    if (algorithm == undefined) {
        throw new Error(`Unknown layout algorithm: "${name}"`);
    }
    return algorithm;
}

/**
 * Dynamically loads elkjs while preserving globalThis.onmessage (which elk.bundled.js overwrites in Web Workers).
 */
async function loadElkInstance(): Promise<ELK> {
    const g = globalThis as unknown as { onmessage?: unknown };
    const previousOnMessage = g.onmessage;
    const hasOwnOnMessage = Object.prototype.hasOwnProperty.call(g, "onmessage");
    try {
        const mod = (await import("elkjs/lib/elk.bundled.js")) as unknown as
            ElkConstructor | { default: ElkConstructor };
        const Constructor = typeof mod === "function" ? mod : mod.default;
        return new Constructor();
    } finally {
        if (hasOwnOnMessage) {
            g.onmessage = previousOnMessage;
        } else {
            delete g.onmessage;
        }
    }
}

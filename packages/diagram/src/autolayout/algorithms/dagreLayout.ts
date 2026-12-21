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
    toParentRelativeCoordinates
} from "../postProcess.js";
import type { LayoutAlgorithm, LayoutContext, LayoutEdge, LayoutGraph, LayoutResult } from "../types.js";

type RankDir = "TB" | "BT" | "LR" | "RL";
type Ranker = "network-simplex" | "tight-tree" | "longest-path";
type Align = "UL" | "UR" | "DL" | "DR";

interface DagreGraphLabel {
    rankdir?: RankDir;
    ranker?: Ranker;
    align?: Align;
    nodesep?: number;
    ranksep?: number;
    edgesep?: number;
}

interface DagreNodeLabel {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
}

interface DagreEdgeLabel {
    points?: Point[];
}

interface DagreGraph {
    setGraph(label: DagreGraphLabel): void;
    setDefaultEdgeLabel(callback: () => DagreEdgeLabel): void;
    setNode(id: string, label: DagreNodeLabel): void;
    setParent(childId: string, parentId: string): void;
    setEdge(sourceId: string, targetId: string, label: DagreEdgeLabel, name?: string): void;
    node(id: string): DagreNodeLabel | undefined;
    edge(sourceId: string, targetId: string, name?: string): DagreEdgeLabel | undefined;
}

interface DagreModule {
    graphlib: {
        Graph: new (opts?: { compound?: boolean; multigraph?: boolean }) => DagreGraph;
    };
    layout(graph: DagreGraph): void;
}

const DIRECTION_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "TB", label: "Down" },
    { value: "LR", label: "Right" },
    { value: "BT", label: "Up" },
    { value: "RL", label: "Left" }
];

const RANKER_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "network-simplex", label: "Network Simplex" },
    { value: "tight-tree", label: "Tight Tree" },
    { value: "longest-path", label: "Longest Path" }
];

const ALIGN_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "NONE", label: "Center" },
    { value: "UL", label: "Up-Left" },
    { value: "UR", label: "Up-Right" },
    { value: "DL", label: "Down-Left" },
    { value: "DR", label: "Down-Right" }
];

function spacingOption(key: string, label: string, defaultValue: number): AutoLayoutOptionDefinition {
    return {
        key,
        label,
        type: "number",
        defaultValue,
        min: 0,
        step: 5
    };
}

const DAGRE_OPTIONS: AutoLayoutOptionDefinition[] = [
    {
        key: "direction",
        label: "Direction",
        type: "select",
        defaultValue: "TB",
        choices: DIRECTION_CHOICES
    },
    {
        key: "ranker",
        label: "Ranker",
        type: "select",
        defaultValue: "network-simplex",
        choices: RANKER_CHOICES
    },
    {
        key: "align",
        label: "Alignment",
        type: "select",
        defaultValue: "NONE",
        choices: ALIGN_CHOICES
    },
    spacingOption("nodeSpacing", "Node Spacing", 60),
    spacingOption("rankSpacing", "Rank Spacing", 80),
    spacingOption("edgeSpacing", "Edge Spacing", 20)
];

let sharedDagrePromise: Promise<DagreModule> | undefined;

async function loadDagre(): Promise<DagreModule> {
    const mod = (await import("@dagrejs/dagre")) as unknown as DagreModule | { default?: DagreModule };
    return "default" in mod && mod.default != undefined ? mod.default : (mod as DagreModule);
}

/**
 * Layout algorithm backed by Dagre (`@dagrejs/dagre`).
 */
export class DagreLayoutAlgorithm implements LayoutAlgorithm {
    readonly descriptor: AutoLayoutAlgorithmDescriptor = {
        id: "dagre/layered",
        label: "Layered",
        group: "Dagre",
        supportsEdgeRouting: true,
        options: DAGRE_OPTIONS
    };

    async layout(graph: LayoutGraph, params?: AutoLayoutParams, context?: LayoutContext): Promise<LayoutResult> {
        const dagre = await (sharedDagrePromise ??= loadDagre());

        const dagreGraph = new dagre.graphlib.Graph({
            compound: true,
            multigraph: true
        });
        dagreGraph.setGraph(buildGraphLabel(params));
        dagreGraph.setDefaultEdgeLabel(() => ({}));

        const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
        for (const node of graph.nodes) {
            if (node.isContainer) {
                dagreGraph.setNode(node.id, {});
            } else {
                dagreGraph.setNode(node.id, {
                    width: Math.max(node.width, 1),
                    height: Math.max(node.height, 1)
                });
            }
        }
        for (const node of graph.nodes) {
            if (node.parentId != undefined && nodeMap.has(node.parentId)) {
                dagreGraph.setParent(node.id, node.parentId);
            }
        }

        // Skip edges attached to container nodes to avoid Dagre compound layout crashes
        const addedEdges: LayoutEdge[] = [];
        for (const edge of graph.edges) {
            const source = nodeMap.get(edge.sourceId);
            const target = nodeMap.get(edge.targetId);
            if (source == undefined || target == undefined || source.isContainer || target.isContainer) {
                continue;
            }
            dagreGraph.setEdge(edge.sourceId, edge.targetId, {}, edge.id);
            addedEdges.push(edge);
        }

        dagre.layout(dagreGraph);

        const nodePositions = new Map<string, Point>();
        const layoutedSizes = new Map<string, { width: number; height: number }>();
        for (const node of graph.nodes) {
            const laidOut = dagreGraph.node(node.id);
            if (
                laidOut != undefined &&
                laidOut.x != undefined &&
                laidOut.y != undefined &&
                Number.isFinite(laidOut.x) &&
                Number.isFinite(laidOut.y)
            ) {
                const width = laidOut.width != undefined && Number.isFinite(laidOut.width) ? laidOut.width : node.width;
                const height =
                    laidOut.height != undefined && Number.isFinite(laidOut.height) ? laidOut.height : node.height;
                nodePositions.set(node.id, { x: laidOut.x - width / 2, y: laidOut.y - height / 2 });
                layoutedSizes.set(node.id, { width, height });
            }
        }

        const routeEdges = context?.routeEdges ?? true;
        const edgeWaypoints = routeEdges ? new Map<string, Point[]>() : undefined;
        if (edgeWaypoints != undefined) {
            for (const edge of addedEdges) {
                const laidOutEdge = dagreGraph.edge(edge.sourceId, edge.targetId, edge.id);
                const points = laidOutEdge?.points;
                if (
                    points != undefined &&
                    points.length >= 2 &&
                    points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
                ) {
                    edgeWaypoints.set(
                        edge.id,
                        points.map((p) => ({ x: p.x, y: p.y }))
                    );
                }
            }
        }

        const result: LayoutResult = { nodePositions, edgeWaypoints };
        toParentRelativeCoordinates(graph, result);
        centerLayoutResultAroundOrigin(graph, result, layoutedSizes);
        computeFallbackAttachmentPositions(graph, result, layoutedSizes);
        return result;
    }
}

function buildGraphLabel(params?: AutoLayoutParams): DagreGraphLabel {
    const rankdir = typeof params?.direction === "string" ? (params.direction as RankDir) : "TB";
    const ranker = typeof params?.ranker === "string" ? (params.ranker as Ranker) : "network-simplex";
    const align = typeof params?.align === "string" ? params.align : "NONE";
    const nodesep = typeof params?.nodeSpacing === "number" ? params.nodeSpacing : 60;
    const ranksep = typeof params?.rankSpacing === "number" ? params.rankSpacing : 80;
    const edgesep = typeof params?.edgeSpacing === "number" ? params.edgeSpacing : 20;
    return {
        rankdir,
        ranker,
        nodesep,
        ranksep,
        edgesep,
        ...(align !== "NONE" ? { align: align as Align } : {})
    };
}

/**
 * Creates all Dagre-backed layout algorithm instances with their descriptors.
 */
export function createDagreLayoutAlgorithms(): LayoutAlgorithm[] {
    return [new DagreLayoutAlgorithm()];
}

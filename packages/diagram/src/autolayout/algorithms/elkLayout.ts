import type {
    AutoLayoutAlgorithmDescriptor,
    AutoLayoutOptionDefinition,
    AutoLayoutParams,
    AutoLayoutSelectChoice,
    Point
} from "@hylimo/diagram-common";
import type { ELK, ElkExtendedEdge, ElkNode, ElkPort } from "elkjs/lib/elk-api.js";
import { centerLayoutResultAroundOrigin, computeFallbackAttachmentPositions } from "../postProcess.js";
import type { LayoutAlgorithm, LayoutContext, LayoutGraph, LayoutResult } from "../types.js";

type ElkConstructor = new () => ELK;

const DIRECTION_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "DOWN", label: "Down" },
    { value: "RIGHT", label: "Right" },
    { value: "UP", label: "Up" },
    { value: "LEFT", label: "Left" }
];

const DIRECTION_OPTION: AutoLayoutOptionDefinition = {
    key: "direction",
    label: "Direction",
    type: "select",
    defaultValue: "DOWN",
    choices: DIRECTION_CHOICES
};

const MRTREE_EDGE_ROUTING_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "MIDDLE_TO_MIDDLE", label: "Direct" },
    { value: "AVOID_OVERLAP", label: "Avoid Overlap" }
];

const MRTREE_EDGE_ROUTING_OPTION: AutoLayoutOptionDefinition = {
    key: "edgeRoutingMode",
    label: "Edge Routing",
    type: "select",
    defaultValue: "MIDDLE_TO_MIDDLE",
    choices: MRTREE_EDGE_ROUTING_CHOICES
};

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

const NODE_SPACING_OPTION = spacingOption("nodeSpacing", "Node Spacing", 60);
const LAYER_SPACING_OPTION = spacingOption("layerSpacing", "Layer Spacing", 80);

function elkAlgorithm(elkName: string, label: string, options: AutoLayoutOptionDefinition[]): ElkLayoutAlgorithm {
    return new ElkLayoutAlgorithm(
        {
            id: `elk/${elkName}`,
            label,
            group: "ELK",
            supportsEdgeRouting: true,
            options
        },
        elkName
    );
}

let sharedElkPromise: Promise<ELK> | undefined;

/**
 * Layout algorithm backed by the Eclipse Layout Kernel (ELK).
 */
export class ElkLayoutAlgorithm implements LayoutAlgorithm {
    constructor(
        readonly descriptor: AutoLayoutAlgorithmDescriptor,
        private readonly elkAlgorithmName: string
    ) {}

    async layout(graph: LayoutGraph, params?: AutoLayoutParams, context?: LayoutContext): Promise<LayoutResult> {
        const elk = await (sharedElkPromise ??= loadElkInstance());
        const root = this.toElkGraph(graph, params);
        const layouted = await elk.layout(root, { layoutOptions: root.layoutOptions });

        const nodePositions = new Map<string, Point>();
        const attachmentPositions = new Map<string, Point>();
        const layoutedSizes = new Map<string, { width: number; height: number }>();
        const routeEdges = context?.routeEdges ?? true;
        const edgeWaypoints = routeEdges ? new Map<string, Point[]>() : undefined;

        this.collectResults(layouted, nodePositions, attachmentPositions, layoutedSizes, edgeWaypoints);
        const result: LayoutResult = {
            nodePositions,
            ...(attachmentPositions.size > 0 ? { attachmentPositions } : {}),
            edgeWaypoints
        };
        centerLayoutResultAroundOrigin(graph, result, layoutedSizes);
        computeFallbackAttachmentPositions(graph, result, layoutedSizes);
        return result;
    }

    private toElkGraph(graph: LayoutGraph, params?: AutoLayoutParams): ElkNode {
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
        const validPortIds = new Set<string>();
        if (this.elkAlgorithmName === "layered") {
            for (const attachment of graph.attachments ?? []) {
                const ownerElkNode = elkNodes.get(attachment.ownerId);
                if (ownerElkNode == undefined) {
                    continue;
                }
                const portWidth = Math.max(attachment.width, 1);
                const portHeight = Math.max(attachment.height, 1);
                const port: ElkPort = {
                    id: attachment.id,
                    width: portWidth,
                    height: portHeight,
                    ...(attachment.placement === "border"
                        ? { layoutOptions: { "elk.port.borderOffset": String(-Math.min(portWidth, portHeight) / 2) } }
                        : {})
                };
                (ownerElkNode.ports ??= []).push(port);
                ownerElkNode.layoutOptions = {
                    ...ownerElkNode.layoutOptions,
                    "elk.portConstraints": "FREE"
                };
                validPortIds.add(attachment.id);
            }
        }
        const edges: ElkExtendedEdge[] = graph.edges.map((edge) => ({
            id: edge.id,
            sources: [
                edge.sourceAttachmentId != undefined && validPortIds.has(edge.sourceAttachmentId)
                    ? edge.sourceAttachmentId
                    : edge.sourceId
            ],
            targets: [
                edge.targetAttachmentId != undefined && validPortIds.has(edge.targetAttachmentId)
                    ? edge.targetAttachmentId
                    : edge.targetId
            ]
        }));
        const direction = typeof params?.direction === "string" ? params.direction : "DOWN";
        const nodeSpacing = typeof params?.nodeSpacing === "number" ? params.nodeSpacing : 60;
        const layerSpacing = typeof params?.layerSpacing === "number" ? params.layerSpacing : 80;
        const layoutOptions: Record<string, string> = {
            "elk.algorithm": this.elkAlgorithmName,
            "elk.direction": direction,
            "elk.hierarchyHandling": "INCLUDE_CHILDREN",
            "elk.spacing.nodeNode": String(nodeSpacing),
            "elk.layered.spacing.nodeNodeBetweenLayers": String(layerSpacing),
            "elk.stress.desiredEdgeLength": String(nodeSpacing + layerSpacing),
            "elk.padding": "[top=40,left=20,bottom=20,right=20]"
        };
        if (this.elkAlgorithmName === "mrtree") {
            layoutOptions["elk.mrtree.edgeRoutingMode"] =
                typeof params?.edgeRoutingMode === "string" ? params.edgeRoutingMode : "MIDDLE_TO_MIDDLE";
        }
        return {
            id: "root",
            layoutOptions,
            children,
            edges
        };
    }

    private collectResults(
        elkNode: ElkNode,
        nodePositions: Map<string, Point>,
        attachmentPositions: Map<string, Point>,
        layoutedSizes: Map<string, { width: number; height: number }>,
        edgeWaypoints?: Map<string, Point[]>
    ): void {
        if (elkNode.id !== "root" && elkNode.x != undefined && elkNode.y != undefined) {
            nodePositions.set(elkNode.id, { x: elkNode.x, y: elkNode.y });
            if (elkNode.width != undefined && elkNode.height != undefined) {
                layoutedSizes.set(elkNode.id, { width: elkNode.width, height: elkNode.height });
            }
            for (const port of elkNode.ports ?? []) {
                if (port.x != undefined && port.y != undefined && Number.isFinite(port.x) && Number.isFinite(port.y)) {
                    attachmentPositions.set(port.id, { x: port.x, y: port.y });
                }
            }
        }
        if (edgeWaypoints != undefined) {
            for (const edge of elkNode.edges ?? []) {
                const section = edge.sections?.[0];
                if (section != undefined) {
                    const rawPoints = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
                    const waypoints: Point[] = [];
                    for (const point of rawPoints) {
                        const prev = waypoints[waypoints.length - 1];
                        if (prev == undefined || Math.hypot(point.x - prev.x, point.y - prev.y) > 1e-6) {
                            waypoints.push(point);
                        }
                    }
                    if (waypoints.length < 2) {
                        waypoints.push(section.endPoint);
                    }
                    edgeWaypoints.set(edge.id, waypoints);
                }
            }
        }
        for (const child of elkNode.children ?? []) {
            this.collectResults(child, nodePositions, attachmentPositions, layoutedSizes, edgeWaypoints);
        }
    }
}

/**
 * Creates all ELK-backed layout algorithm instances with their descriptors.
 */
export function createElkLayoutAlgorithms(): LayoutAlgorithm[] {
    return [
        elkAlgorithm("layered", "Layered", [DIRECTION_OPTION, NODE_SPACING_OPTION, LAYER_SPACING_OPTION]),
        elkAlgorithm("stress", "Stress", [NODE_SPACING_OPTION, LAYER_SPACING_OPTION]),
        elkAlgorithm("mrtree", "Tree (mrtree)", [
            DIRECTION_OPTION,
            MRTREE_EDGE_ROUTING_OPTION,
            NODE_SPACING_OPTION,
            LAYER_SPACING_OPTION
        ]),
        elkAlgorithm("force", "Force", [NODE_SPACING_OPTION]),
        elkAlgorithm("radial", "Radial", [NODE_SPACING_OPTION])
    ];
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

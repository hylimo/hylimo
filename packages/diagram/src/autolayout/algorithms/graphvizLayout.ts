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

type GraphvizEngine = "dot" | "neato" | "fdp" | "circo" | "twopi";
type GraphvizSplines = "polyline" | "ortho" | "spline" | "line";

interface GraphvizInstance {
    layout(dotSource: string, outputFormat?: string, engine?: GraphvizEngine): string;
}

interface GraphvizModule {
    Graphviz: {
        load(): Promise<GraphvizInstance>;
    };
}

interface GraphvizJsonObject {
    name?: string;
    pos?: string;
    bb?: string;
    width?: string | number;
    height?: string | number;
}

interface GraphvizJsonEdge {
    id?: string;
    pos?: string;
}

interface GraphvizJsonOutput {
    objects?: GraphvizJsonObject[];
    edges?: GraphvizJsonEdge[];
}

interface DotBuildResult {
    dot: string;
    dotToNodeId: Map<string, string>;
    dotToContainerId: Map<string, string>;
    dotToEdgeId: Map<string, string>;
}

const POINTS_PER_INCH = 72;

const DIRECTION_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "TB", label: "Down" },
    { value: "LR", label: "Right" },
    { value: "BT", label: "Up" },
    { value: "RL", label: "Left" }
];

const SPLINES_CHOICES: AutoLayoutSelectChoice[] = [
    { value: "polyline", label: "Polyline" },
    { value: "ortho", label: "Orthogonal" },
    { value: "spline", label: "Spline" },
    { value: "line", label: "Straight" }
];

const DIRECTION_OPTION: AutoLayoutOptionDefinition = {
    key: "direction",
    label: "Direction",
    type: "select",
    defaultValue: "TB",
    choices: DIRECTION_CHOICES
};

const SPLINES_OPTION: AutoLayoutOptionDefinition = {
    key: "splines",
    label: "Edge Routing",
    type: "select",
    defaultValue: "polyline",
    choices: SPLINES_CHOICES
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
const RANK_SPACING_OPTION = spacingOption("rankSpacing", "Rank Spacing", 80);

let sharedGraphvizPromise: Promise<GraphvizInstance> | undefined;

async function loadGraphvizInstance(): Promise<GraphvizInstance> {
    const mod = (await import("@hpcc-js/wasm-graphviz")) as unknown as GraphvizModule;
    return mod.Graphviz.load();
}

/**
 * Layout algorithm backed by Graphviz compiled to WebAssembly (`@hpcc-js/wasm-graphviz`).
 */
export class GraphvizLayoutAlgorithm implements LayoutAlgorithm {
    constructor(
        readonly descriptor: AutoLayoutAlgorithmDescriptor,
        private readonly engine: GraphvizEngine
    ) {}

    async layout(graph: LayoutGraph, params?: AutoLayoutParams, context?: LayoutContext): Promise<LayoutResult> {
        const graphviz = await (sharedGraphvizPromise ??= loadGraphvizInstance());
        const routeEdges = context?.routeEdges ?? true;
        const requestedSplines = parseSplines(params?.splines);
        const supportsPinning = this.engine === "neato" || this.engine === "fdp";
        const globalPositions = computeGlobalNodePositions(graph);
        const pinnedLeafIds = supportsPinning
            ? graph.nodes.filter((node) => !node.isContainer && node.pinned).map((node) => node.id)
            : [];

        let built = buildDotGraph(
            graph,
            this.engine,
            params,
            routeEdges,
            requestedSplines,
            globalPositions,
            pinnedLeafIds.length > 0
        );
        let parsed = runGraphvizJson(graphviz, built.dot, this.engine);

        if (parsed == undefined && routeEdges && requestedSplines === "ortho") {
            built = buildDotGraph(
                graph,
                this.engine,
                params,
                routeEdges,
                "polyline",
                globalPositions,
                pinnedLeafIds.length > 0
            );
            parsed = runGraphvizJson(graphviz, built.dot, this.engine);
        }
        if (parsed == undefined) {
            throw new Error(`Graphviz layout (${this.engine}) failed to produce valid JSON output.`);
        }

        const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
        const nodePositions = new Map<string, Point>();
        const layoutedSizes = new Map<string, { width: number; height: number }>();

        for (const obj of parsed.objects ?? []) {
            if (obj.name == undefined) {
                continue;
            }
            const leafId = built.dotToNodeId.get(obj.name);
            if (leafId != undefined) {
                const node = nodeMap.get(leafId);
                const center = parsePoint(obj.pos);
                if (node != undefined && center != undefined) {
                    const width = parseInchesToPoints(obj.width, node.width);
                    const height = parseInchesToPoints(obj.height, node.height);
                    nodePositions.set(leafId, { x: center.x - width / 2, y: -(center.y + height / 2) });
                    layoutedSizes.set(leafId, { width, height });
                }
                continue;
            }
            const containerId = built.dotToContainerId.get(obj.name);
            if (containerId != undefined) {
                const bb = parseBoundingBox(obj.bb);
                if (bb != undefined) {
                    const width = bb.urx - bb.llx;
                    const height = bb.ury - bb.lly;
                    nodePositions.set(containerId, { x: bb.llx, y: -bb.ury });
                    layoutedSizes.set(containerId, { width, height });
                }
            }
        }

        fillMissingContainerBounds(graph, nodePositions, layoutedSizes);

        const edgeWaypoints = routeEdges ? new Map<string, Point[]>() : undefined;
        if (edgeWaypoints != undefined) {
            for (const edge of parsed.edges ?? []) {
                if (edge.id == undefined || edge.pos == undefined) {
                    continue;
                }
                const edgeId = built.dotToEdgeId.get(edge.id);
                if (edgeId == undefined) {
                    continue;
                }
                const waypoints = parseGraphvizSpline(edge.pos);
                if (waypoints != undefined && waypoints.length >= 2) {
                    edgeWaypoints.set(edgeId, waypoints);
                }
            }
        }

        // Compensate for Graphviz shifting the layout bounding box so pinned nodes stay at their original positions
        if (supportsPinning && pinnedLeafIds.length > 0) {
            const refId = pinnedLeafIds.find((id) => nodePositions.has(id) && globalPositions.has(id));
            if (refId != undefined) {
                const refGlobal = globalPositions.get(refId)!;
                const refLaidOut = nodePositions.get(refId)!;
                const dx = refGlobal.x - refLaidOut.x;
                const dy = refGlobal.y - refLaidOut.y;
                for (const [id, pos] of nodePositions.entries()) {
                    nodePositions.set(id, { x: pos.x + dx, y: pos.y + dy });
                }
                if (edgeWaypoints != undefined) {
                    for (const [edgeId, pts] of edgeWaypoints.entries()) {
                        edgeWaypoints.set(
                            edgeId,
                            pts.map((p) => ({ x: p.x + dx, y: p.y + dy }))
                        );
                    }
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

function runGraphvizJson(
    graphviz: GraphvizInstance,
    dot: string,
    engine: GraphvizEngine
): GraphvizJsonOutput | undefined {
    try {
        const raw = graphviz.layout(dot, "json", engine);
        const parsed = JSON.parse(raw) as unknown;
        if (parsed != null && typeof parsed === "object") {
            return parsed as GraphvizJsonOutput;
        }
        return undefined;
    } catch {
        return undefined;
    }
}

function parseSplines(value: unknown): GraphvizSplines {
    if (value === "polyline" || value === "ortho" || value === "spline" || value === "line") {
        return value;
    }
    return "polyline";
}

function buildDotGraph(
    graph: LayoutGraph,
    engine: GraphvizEngine,
    params: AutoLayoutParams | undefined,
    routeEdges: boolean,
    splines: GraphvizSplines,
    globalPositions: Map<string, Point>,
    hasPinnedLeaves: boolean
): DotBuildResult {
    const supportsClusters = engine === "dot" || engine === "fdp";
    const supportsPinning = engine === "neato" || engine === "fdp";
    const direction = typeof params?.direction === "string" ? params.direction : "TB";
    const nodeSpacing = typeof params?.nodeSpacing === "number" ? params.nodeSpacing : 60;
    const rankSpacing = typeof params?.rankSpacing === "number" ? params.rankSpacing : 80;

    const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
    const childrenByParent = new Map<string | undefined, LayoutNode[]>();
    for (const node of graph.nodes) {
        const parentKey = node.parentId != undefined && nodeMap.has(node.parentId) ? node.parentId : undefined;
        const siblings = childrenByParent.get(parentKey) ?? [];
        siblings.push(node);
        childrenByParent.set(parentKey, siblings);
    }

    const nodeToDotId = new Map<string, string>();
    const dotToNodeId = new Map<string, string>();
    const containerToDotId = new Map<string, string>();
    const dotToContainerId = new Map<string, string>();
    const dotToEdgeId = new Map<string, string>();

    let leafCounter = 0;
    let clusterCounter = 0;
    for (const node of graph.nodes) {
        if (node.isContainer) {
            const clusterId = `cluster_c${clusterCounter++}`;
            containerToDotId.set(node.id, clusterId);
            dotToContainerId.set(clusterId, node.id);
        } else {
            const dotId = `n${leafCounter++}`;
            nodeToDotId.set(node.id, dotId);
            dotToNodeId.set(dotId, node.id);
        }
    }

    const lines: string[] = ["digraph G {"];
    const graphAttrs: string[] = [
        "pad=0",
        "margin=0",
        `splines=${routeEdges ? splines : "false"}`,
        `nodesep=${toInches(nodeSpacing)}`
    ];
    if (engine === "dot") {
        graphAttrs.push(`rankdir=${direction}`);
        graphAttrs.push(`ranksep=${toInches(rankSpacing)}`);
    } else if (engine === "twopi") {
        graphAttrs.push(`ranksep=${toInches(rankSpacing)}`);
    }
    if (supportsClusters) {
        graphAttrs.push("compound=true");
    }
    if (engine !== "dot" && !(supportsPinning && hasPinnedLeaves)) {
        graphAttrs.push('overlap="scale"');
    }
    lines.push(`    graph [${graphAttrs.join(", ")}];`);
    lines.push('    node [shape=box, fixedsize=true, label=""];');

    const emitLeaf = (node: LayoutNode, indent: string): void => {
        const dotId = nodeToDotId.get(node.id)!;
        const w = Math.max(node.width, 1);
        const h = Math.max(node.height, 1);
        const attrs = [`width=${toInches(w)}`, `height=${toInches(h)}`];
        if (supportsPinning && node.pinned) {
            const gpos = globalPositions.get(node.id) ?? { x: node.x, y: node.y };
            const cx = gpos.x + w / 2;
            const cy = -(gpos.y + h / 2);
            attrs.push(`pos="${toInches(cx)},${toInches(cy)}!"`);
            attrs.push("pin=true");
        }
        lines.push(`${indent}${dotId} [${attrs.join(", ")}];`);
    };

    if (supportsClusters) {
        const emitSubtree = (parentKey: string | undefined, indent: string): void => {
            for (const node of childrenByParent.get(parentKey) ?? []) {
                if (node.isContainer) {
                    const clusterId = containerToDotId.get(node.id)!;
                    lines.push(`${indent}subgraph ${clusterId} {`);
                    lines.push(`${indent}    margin=20;`);
                    emitSubtree(node.id, `${indent}    `);
                    lines.push(`${indent}}`);
                } else {
                    emitLeaf(node, indent);
                }
            }
        };
        emitSubtree(undefined, "    ");
    } else {
        for (const node of graph.nodes) {
            if (!node.isContainer) {
                emitLeaf(node, "    ");
            }
        }
    }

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

    let edgeCounter = 0;
    for (const edge of graph.edges) {
        const source = nodeMap.get(edge.sourceId);
        const target = nodeMap.get(edge.targetId);
        if (
            source == undefined ||
            target == undefined ||
            isAncestor(source.id, target.id) ||
            isAncestor(target.id, source.id) ||
            (source.id === target.id && source.isContainer)
        ) {
            continue;
        }
        const srcLeaf = source.isContainer ? findRepresentativeLeaf(source.id) : source.id;
        const tgtLeaf = target.isContainer ? findRepresentativeLeaf(target.id) : target.id;
        if (srcLeaf == undefined || tgtLeaf == undefined) {
            continue;
        }
        const srcDot = nodeToDotId.get(srcLeaf);
        const tgtDot = nodeToDotId.get(tgtLeaf);
        if (srcDot == undefined || tgtDot == undefined) {
            continue;
        }
        const dotEdgeId = `e${edgeCounter++}`;
        dotToEdgeId.set(dotEdgeId, edge.id);
        const edgeAttrs: string[] = [`id="${dotEdgeId}"`];
        if (supportsClusters && source.isContainer) {
            const clusterId = containerToDotId.get(source.id);
            if (clusterId != undefined) {
                edgeAttrs.push(`ltail="${clusterId}"`);
            }
        }
        if (supportsClusters && target.isContainer) {
            const clusterId = containerToDotId.get(target.id);
            if (clusterId != undefined) {
                edgeAttrs.push(`lhead="${clusterId}"`);
            }
        }
        lines.push(`    ${srcDot} -> ${tgtDot} [${edgeAttrs.join(", ")}];`);
    }

    lines.push("}");
    return {
        dot: lines.join("\n"),
        dotToNodeId,
        dotToContainerId,
        dotToEdgeId
    };
}

function toInches(points: number): string {
    return (points / POINTS_PER_INCH).toFixed(4);
}

function parseInchesToPoints(value: string | number | undefined, fallback: number): number {
    if (value == undefined) {
        return fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed * POINTS_PER_INCH : fallback;
}

function parsePoint(raw: string | undefined): Point | undefined {
    if (raw == undefined) {
        return undefined;
    }
    const parts = raw.split(",");
    if (parts.length !== 2) {
        return undefined;
    }
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
}

function parseBoundingBox(raw: string | undefined): { llx: number; lly: number; urx: number; ury: number } | undefined {
    if (raw == undefined) {
        return undefined;
    }
    const parts = raw.split(",").map(Number);
    if (parts.length !== 4 || !parts.every(Number.isFinite)) {
        return undefined;
    }
    const [llx, lly, urx, ury] = parts;
    return { llx, lly, urx, ury };
}

function parseGraphvizSpline(raw: string): Point[] | undefined {
    const firstSpline = raw
        .split(";")
        .map((segment) => segment.trim())
        .find((segment) => segment.length > 0);
    if (firstSpline == undefined) {
        return undefined;
    }

    let startPoint: Point | undefined;
    let endPoint: Point | undefined;
    const controlPoints: Point[] = [];
    for (const token of firstSpline.split(/\s+/)) {
        if (token.startsWith("s,")) {
            startPoint = parsePoint(token.slice(2));
        } else if (token.startsWith("e,")) {
            endPoint = parsePoint(token.slice(2));
        } else {
            const pt = parsePoint(token);
            if (pt != undefined) {
                controlPoints.push(pt);
            }
        }
    }

    const waypoints: Point[] = [];
    if (startPoint != undefined) {
        waypoints.push(startPoint);
    }
    for (let i = 0; i < controlPoints.length; i += 3) {
        pushIfDistinct(waypoints, controlPoints[i]);
    }
    if (controlPoints.length > 0 && (controlPoints.length - 1) % 3 !== 0) {
        pushIfDistinct(waypoints, controlPoints[controlPoints.length - 1]);
    }
    if (endPoint != undefined) {
        pushIfDistinct(waypoints, endPoint);
    }

    if (waypoints.length < 2) {
        return undefined;
    }
    return waypoints.map((p) => ({ x: p.x, y: -p.y }));
}

function pushIfDistinct(target: Point[], point: Point): void {
    const prev = target[target.length - 1];
    if (prev == undefined || Math.hypot(point.x - prev.x, point.y - prev.y) > 1e-6) {
        target.push(point);
    }
}

function graphvizAlgorithm(
    engine: GraphvizEngine,
    label: string,
    options: AutoLayoutOptionDefinition[]
): GraphvizLayoutAlgorithm {
    return new GraphvizLayoutAlgorithm(
        {
            id: `graphviz/${engine}`,
            label,
            group: "Graphviz",
            supportsEdgeRouting: true,
            options
        },
        engine
    );
}

/**
 * Creates all Graphviz-backed layout algorithm instances with their descriptors.
 */
export function createGraphvizLayoutAlgorithms(): LayoutAlgorithm[] {
    return [
        graphvizAlgorithm("dot", "Dot (Layered)", [
            DIRECTION_OPTION,
            SPLINES_OPTION,
            NODE_SPACING_OPTION,
            RANK_SPACING_OPTION
        ]),
        graphvizAlgorithm("neato", "Neato (Stress)", [SPLINES_OPTION, NODE_SPACING_OPTION]),
        graphvizAlgorithm("fdp", "FDP (Force)", [SPLINES_OPTION, NODE_SPACING_OPTION]),
        graphvizAlgorithm("circo", "Circo (Circular)", [SPLINES_OPTION, NODE_SPACING_OPTION]),
        graphvizAlgorithm("twopi", "Twopi (Radial)", [SPLINES_OPTION, NODE_SPACING_OPTION, RANK_SPACING_OPTION])
    ];
}

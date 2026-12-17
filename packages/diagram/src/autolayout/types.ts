import type {
    AutoLayoutAlgorithmDescriptor,
    AutoLayoutParams,
    BaseLayoutedDiagram,
    Point
} from "@hylimo/diagram-common";

export interface LayoutNode {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    parentId?: string;
    pinned?: boolean;
    isContainer?: boolean;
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

export interface LayoutResult {
    nodePositions: Map<string, Point>;
    edgeWaypoints?: Map<string, Point[]>;
}

export interface LayoutContext {
    diagram?: BaseLayoutedDiagram;
    routeEdges: boolean;
}

export interface LayoutAlgorithm {
    readonly descriptor: AutoLayoutAlgorithmDescriptor;
    layout(graph: LayoutGraph, params?: AutoLayoutParams, context?: LayoutContext): Promise<LayoutResult>;
}

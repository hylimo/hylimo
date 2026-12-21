import type {
    AutoLayoutAlgorithmDescriptor,
    AutoLayoutParams,
    BaseLayoutedDiagram,
    LayoutAttachmentPlacement,
    LayoutClassification,
    Point
} from "@hylimo/diagram-common";

export interface LayoutNode {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    canvasId?: string;
    parentId?: string;
    pinned?: boolean;
    isContainer?: boolean;
    classification?: LayoutClassification;
}

export interface LayoutAttachment {
    id: string;
    ownerId: string;
    placement: LayoutAttachmentPlacement;
    x: number;
    y: number;
    width: number;
    height: number;
    canvasId?: string;
    classification?: LayoutClassification;
}

export interface LayoutLabel {
    id: string;
    ownerId?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    canvasId?: string;
}

export interface LayoutInterfaceConnection {
    id: string;
    kind: "provided" | "required";
    ownerId: string;
    ownerAttachmentId?: string;
    targetNodeId?: string;
    targetAttachmentId?: string;
    targetConnectionId?: string;
    canvasId?: string;
}

export interface LayoutEdge {
    id: string;
    sourceId: string;
    targetId: string;
    canvasId?: string;
    sourceAttachmentId?: string;
    targetAttachmentId?: string;
    classification?: LayoutClassification;
}

export interface LayoutGraph {
    rootCanvasId?: string;
    nodes: LayoutNode[];
    edges: LayoutEdge[];
    attachments?: LayoutAttachment[];
    labels?: LayoutLabel[];
    interfaces?: LayoutInterfaceConnection[];
}

export interface LayoutResult {
    nodePositions: Map<string, Point>;
    /**
     * Optional laid-out top-left positions for attachments, relative to their owner node's top-left corner.
     */
    attachmentPositions?: Map<string, Point>;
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

export type AutoLayoutParamValue = string | number | boolean;

export type AutoLayoutParams = Record<string, AutoLayoutParamValue>;

export interface AutoLayoutOptionBase {
    key: string;
    label: string;
    description?: string;
}

export interface AutoLayoutSelectChoice {
    value: string;
    label: string;
}

export interface AutoLayoutSelectOption extends AutoLayoutOptionBase {
    type: "select";
    defaultValue: string;
    choices: AutoLayoutSelectChoice[];
}

export interface AutoLayoutNumberOption extends AutoLayoutOptionBase {
    type: "number";
    defaultValue: number;
    min?: number;
    max?: number;
    step?: number;
}

export interface AutoLayoutBooleanOption extends AutoLayoutOptionBase {
    type: "boolean";
    defaultValue: boolean;
}

export type AutoLayoutOptionDefinition = AutoLayoutSelectOption | AutoLayoutNumberOption | AutoLayoutBooleanOption;

export interface AutoLayoutAlgorithmDescriptor {
    id: string;
    label: string;
    group: string;
    description?: string;
    supportsEdgeRouting?: boolean;
    options: AutoLayoutOptionDefinition[];
}

export interface AutoLayoutOptions {
    algorithm: string;
    params?: AutoLayoutParams;
    routeEdges?: boolean;
}

import type { Action } from "sprotty-protocol";

/**
 * Options for configuring an auto-layout run
 */
export interface AutoLayoutOptions {
    algorithm?: string;
    direction?: "DOWN" | "RIGHT" | "UP" | "LEFT";
    nodeSpacing?: number;
    layerSpacing?: number;
}

/**
 * Action to trigger automatic layouting and write positions back to code
 */
export interface AutoLayoutAction extends Action {
    kind: typeof AutoLayoutAction.KIND;
    options?: AutoLayoutOptions;
    elementIds?: string[];
}

export namespace AutoLayoutAction {
    export const KIND = "autoLayoutAction";

    export function is(action: Action): action is AutoLayoutAction {
        return action.kind === KIND;
    }
}

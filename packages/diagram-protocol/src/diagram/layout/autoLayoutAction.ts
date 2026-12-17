import type { AutoLayoutOptions } from "@hylimo/diagram-common";
import type { Action } from "sprotty-protocol";

export type { AutoLayoutOptions } from "@hylimo/diagram-common";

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

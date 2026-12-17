import type { Action, RequestAction } from "sprotty-protocol";
import type { AutoLayoutAlgorithmsResponseAction } from "./autoLayoutAlgorithmsResponseAction.js";

/**
 * Action to request the list of available auto-layout algorithms and their option descriptors
 */
export interface AutoLayoutAlgorithmsRequestAction extends RequestAction<AutoLayoutAlgorithmsResponseAction> {
    kind: typeof AutoLayoutAlgorithmsRequestAction.KIND;
}

export namespace AutoLayoutAlgorithmsRequestAction {
    /**
     * Kind of AutoLayoutAlgorithmsRequestActions
     */
    export const KIND = "autoLayoutAlgorithmsRequestAction";

    /**
     * Checks if the action is an AutoLayoutAlgorithmsRequestAction
     *
     * @param action the action to check
     * @returns true if it is an AutoLayoutAlgorithmsRequestAction
     */
    export function is(action: Action): action is AutoLayoutAlgorithmsRequestAction {
        return action.kind === KIND;
    }
}

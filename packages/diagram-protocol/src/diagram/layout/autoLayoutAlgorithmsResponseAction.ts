import type { AutoLayoutAlgorithmDescriptor } from "@hylimo/diagram-common";
import type { ResponseAction } from "sprotty-protocol";

/**
 * Response for AutoLayoutAlgorithmsRequestAction containing all registered layout algorithm descriptors
 */
export interface AutoLayoutAlgorithmsResponseAction extends ResponseAction {
    kind: typeof AutoLayoutAlgorithmsResponseAction.KIND;
    /**
     * Available layout algorithm descriptors
     */
    algorithms: AutoLayoutAlgorithmDescriptor[];
    /**
     * Default algorithm ID
     */
    defaultAlgorithm: string;
}

export namespace AutoLayoutAlgorithmsResponseAction {
    /**
     * Kind of AutoLayoutAlgorithmsResponseActions
     */
    export const KIND = "autoLayoutAlgorithmsResponseAction";

    /**
     * Checks if the action is an AutoLayoutAlgorithmsResponseAction
     *
     * @param action the action to check
     * @returns true if it is an AutoLayoutAlgorithmsResponseAction
     */
    export function is(action: ResponseAction): action is AutoLayoutAlgorithmsResponseAction {
        return action.kind === KIND;
    }
}

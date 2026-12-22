import { inject, injectable, injectFromBase } from "inversify";
import type {
    CommandExecutionContext,
    CommandReturn,
    IActionDispatcher,
    MatchResult,
    SModelElementImpl,
    ModelIndexImpl
} from "sprotty";
import {
    Animation,
    CompoundAnimation,
    forEachMatch,
    isSelectable,
    SModelRootImpl,
    UpdateModelCommand as BaseUpdateModelCommand,
    ViewportRootElementImpl
} from "sprotty";
import { SRoot } from "../../model/sRoot.js";
import type { ElmentLinearInterpolationAnimation } from "../animation/linearInterpolationAnimation.js";
import { LinearInterpolationAnimation } from "../animation/linearInterpolationAnimation.js";
import {
    computeCommonAnimatableFields,
    computeCommonPathAnimatableFields,
    isLinearAnimatable,
    isPathAnimatable
} from "../animation/model.js";
import type { PathInterpolation } from "../animation/pathInterpolation.js";
import { buildPathInterpolation } from "../animation/pathInterpolation.js";
import { createFitToScreenAction } from "../viewport/fitToScreenAction.js";
import { TYPES } from "../types.js";
import type { TransactionStateProvider } from "../transaction/transactionStateProvider.js";
import { SCanvasConnection } from "../../model/canvas/sCanvasConnection.js";

/**
 * Custom UpdateModelCommand which handles linear interpolation animations
 */
@injectFromBase()
@injectable()
export class UpdateModelCommand extends BaseUpdateModelCommand {
    /**
     * The action dispatcher to dispatch
     */
    @inject(TYPES.IActionDispatcher) private readonly dispatcher!: IActionDispatcher;

    /**
     * The transaction state provider
     */
    @inject(TYPES.TransactionStateProvider) private readonly transactionStateProvider!: TransactionStateProvider;

    protected override computeAnimation(
        newRoot: SModelRootImpl,
        matchResult: MatchResult,
        context: CommandExecutionContext
    ): SModelRootImpl | Animation {
        const remainingMatchResult: MatchResult = {};
        const elementAnimations: ElmentLinearInterpolationAnimation[] = [];
        forEachMatch(matchResult, (id, match) => {
            if (match.left !== undefined && match.right !== undefined) {
                const animation = this._updateElement(
                    match.left as SModelElementImpl,
                    match.right as SModelElementImpl
                );
                if (animation !== undefined) {
                    elementAnimations.push(animation);
                }
            } else {
                remainingMatchResult[id] = match;
            }
        });
        const animations: Animation[] = [];
        if (elementAnimations.length > 0) {
            animations.push(new LinearInterpolationAnimation(newRoot, elementAnimations, context));
        }
        const fadeAnimation = super.computeAnimation(newRoot, remainingMatchResult, context);
        if (fadeAnimation instanceof Animation) {
            animations.push(fadeAnimation);
        }
        const { distance } = calculateLevenshteinDistance(this.oldRoot.index, newRoot.index);
        if (
            distance > 0 ||
            animations.length === 0 ||
            (this.transactionStateProvider.isInTransaction && (this.oldRoot as SRoot).incrementalUpdateCount < 3)
        ) {
            return newRoot;
        } else if (animations.length > 1) {
            return new CompoundAnimation(newRoot, context, animations);
        } else {
            return animations[0];
        }
    }

    /**
     * Updates an element, computes linear interpolation animations if possible
     *
     * @param left the old element
     * @param right the new element
     * @returns an ElementLinearInterpolationAnimation or undefined
     */
    private _updateElement(
        left: SModelElementImpl,
        right: SModelElementImpl
    ): ElmentLinearInterpolationAnimation | undefined {
        if (isSelectable(left) && isSelectable(right)) {
            right.selected = left.selected;
        }
        if (left instanceof SModelRootImpl && right instanceof SModelRootImpl) {
            right.canvasBounds = left.canvasBounds;
        }
        if (left instanceof ViewportRootElementImpl && right instanceof ViewportRootElementImpl) {
            right.scroll = left.scroll;
            right.zoom = left.zoom;
        }
        if (left instanceof SRoot && right instanceof SRoot) {
            right.createConnectionHoverData = left.createConnectionHoverData;
        }
        if (left instanceof SCanvasConnection && right instanceof SCanvasConnection) {
            left.splitPreviewDataProvider = right.splitPreviewDataProvider;
        }
        const interpolations = new Map<string, [number, number]>();
        if (isLinearAnimatable(left) && isLinearAnimatable(right)) {
            for (const field of computeCommonAnimatableFields(left, right)) {
                const leftValue = (left as any)[field] as number;
                const rightValue = (right as any)[field] as number;
                if (leftValue != rightValue) {
                    interpolations.set(field, [leftValue, rightValue]);
                }
            }
        }
        const pathInterpolations = this._computePathInterpolations(left, right);
        if (interpolations.size > 0 || pathInterpolations !== undefined) {
            return {
                element: right,
                interpolations,
                pathInterpolations
            };
        }
        return undefined;
    }

    /**
     * Computes path morph interpolations for the animatable path fields shared by two elements.
     * Only fields whose value differs and whose old/new paths are structurally compatible (same
     * command sequence) are morphed; the rest snap to their new value as before.
     *
     * @param left the old element
     * @param right the new element
     * @returns a map of field name to path interpolation, or undefined if there is nothing to morph
     */
    private _computePathInterpolations(
        left: SModelElementImpl,
        right: SModelElementImpl
    ): Map<string, PathInterpolation> | undefined {
        if (!isPathAnimatable(left) || !isPathAnimatable(right)) {
            return undefined;
        }
        const pathInterpolations = new Map<string, PathInterpolation>();
        for (const field of computeCommonPathAnimatableFields(left, right)) {
            const leftValue = (left as any)[field] as string | undefined;
            const rightValue = (right as any)[field] as string | undefined;
            if (leftValue == undefined || rightValue == undefined || leftValue === rightValue) {
                continue;
            }
            const interpolation = buildPathInterpolation(leftValue, rightValue);
            if (interpolation !== undefined) {
                pathInterpolations.set(field, interpolation);
            }
        }
        return pathInterpolations.size > 0 ? pathInterpolations : undefined;
    }

    protected override performUpdate(
        oldRoot: SModelRootImpl,
        newRoot: SModelRootImpl,
        context: CommandExecutionContext
    ): CommandReturn {
        (newRoot as SRoot).changeRevision = (oldRoot as SRoot).changeRevision + 1;
        (newRoot as SRoot).sequenceNumber = (oldRoot as SRoot).sequenceNumber;
        if (!this.transactionStateProvider.isInTransaction) {
            layoutViewportIfNecessary(oldRoot.index, newRoot.index, this.dispatcher);
        }
        return super.performUpdate(oldRoot, newRoot, context);
    }
}

/**
 * Fits the viewport to the new diagram size if too many changes occurred (i.e. the user pasted half a diagram into the editor).
 *
 * @param newElements the index storing all new model elements
 * @param oldElements the index storing all current model elements
 * @param dispatcher the dispatcher to dispatch the 'fit to screen' action
 */
function layoutViewportIfNecessary(
    oldElements: ModelIndexImpl,
    newElements: ModelIndexImpl,
    dispatcher: IActionDispatcher
) {
    const { ratioOfDivergence } = calculateLevenshteinDistance(oldElements, newElements);
    if (ratioOfDivergence >= 0.5) {
        void dispatcher.dispatch(createFitToScreenAction());
    }
}

/**
 * Calculates the Levenshtein distance and ratio of divergence on two sets of elements instead of two strings.
 *
 * The typical rules apply: each deletion and insertion is counted as one additional distance, and replacement/movement can be ignored in our usecase.
 * Elements are considered equal if their id and type are equal.
 * The divergence ratio is limited to the interval [0, 1] where 0 means completely equal and 1 means completely different.
 *
 *
 * @param newElements the index storing all new model elements
 * @param oldElements the index storing all current model elements
 * @return the number of deviations for the given inputs and ratio of divergence
 */
function calculateLevenshteinDistance(
    oldElements: ModelIndexImpl,
    newElements: ModelIndexImpl
): {
    distance: number;
    ratioOfDivergence: number;
} {
    let distance = 0;
    let distinctCount = 0;

    oldElements.all().forEach((oldElement) => {
        const newElement = newElements.getById(oldElement.id);
        if (newElement == undefined || oldElement.type !== newElement.type) {
            distance++;
        }
        distinctCount++;
    });
    newElements.all().forEach((newElement) => {
        const oldElement = oldElements.getById(newElement.id);
        if (oldElement == undefined || newElement.type !== oldElement.type) {
            distance++;
            distinctCount++;
        }
    });

    return {
        distance,
        ratioOfDivergence: distance / distinctCount
    };
}

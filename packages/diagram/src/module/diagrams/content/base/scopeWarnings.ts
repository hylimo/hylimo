import type { BaseObject, Expression, InterpreterContext, Range } from "@hylimo/core";
import { isWrapperObject, MissingArgumentSource } from "@hylimo/core";
import { CanvasConnection, CanvasElement } from "@hylimo/diagram-common";
import { addRenderWarning } from "../../../base/diagramModule.js";
import { DiagramModuleNames } from "../../../diagramModuleNames.js";

/**
 * Module-value key used to store scope registration tracking state during an interpreter run
 */
const SCOPE_REGISTRATIONS_KEY = "scopeRegistrations";

/**
 * Entry recording a scope registration issue to check after edit expressions are assigned
 */
interface ScopeWarningCandidate {
    /**
     * Kind of potential warning
     */
    kind: "exactDuplicate" | "trimmedCollision" | "whitespace";
    /**
     * The name under which registration was attempted
     */
    name: string | number;
    /**
     * The element being registered
     */
    element: BaseObject;
    /**
     * Whether the existing entry in scope is itself a canvas element or connection
     */
    collidesWithElement: boolean;
    /**
     * The previously registered name that collided after trimming
     */
    existingName?: string;
    /**
     * Optional source range of the name expression
     */
    nameRange?: Range;
}

/**
 * Per-execution state tracking registered trimmed names and warning candidates
 */
interface ScopeRegistrationState {
    /**
     * Maps trimmed non-empty string names to the first exact name registered with that trimmed value
     */
    trimmedNames: Map<string, string>;
    /**
     * Warning candidates collected during diagram execution
     */
    candidates: ScopeWarningCandidate[];
}

/**
 * Retrieves or initializes the per-execution scope registration state.
 *
 * @param context the interpreter context
 * @returns the scope registration state for the current run
 */
function getScopeRegistrationState(context: InterpreterContext): ScopeRegistrationState {
    let state = context.getModuleValue(DiagramModuleNames.DSL, SCOPE_REGISTRATIONS_KEY) as
        ScopeRegistrationState | undefined;
    if (state == undefined) {
        state = {
            trimmedNames: new Map(),
            candidates: []
        };
        context.setModuleValue(DiagramModuleNames.DSL, SCOPE_REGISTRATIONS_KEY, state);
    }
    return state;
}

/**
 * Checks whether a name is a string with leading or trailing whitespace.
 *
 * @param name the name to check
 * @returns true if `name` is a string with leading or trailing whitespace
 */
function hasEdgeWhitespace(name: string | number): boolean {
    return typeof name === "string" && name.trim() !== name;
}

/**
 * Checks whether a runtime value is a canvas element or canvas connection.
 *
 * @param value the value to check
 * @param context the interpreter context
 * @returns true if the value is a canvas element or canvas connection
 */
function isCanvasContent(value: BaseObject, context: InterpreterContext): boolean {
    if (value.isNull) {
        return false;
    }
    const type = value.getFieldValue("type", context).toNative();
    return type === CanvasElement.TYPE || type === CanvasConnection.TYPE;
}

/**
 * Extracts a source range from a labeled value's source, ignoring missing arguments.
 *
 * @param source the AST expression or missing-argument source
 * @returns the source range if available
 */
function extractExpressionRange(source: Expression | MissingArgumentSource | undefined): Range | undefined {
    if (source != undefined && !(source instanceof MissingArgumentSource)) {
        return source.range;
    }
    return undefined;
}

/**
 * Extracts the source range of a canvas element or connection from its reflected `source` field.
 *
 * @param element the canvas element or connection
 * @param context the interpreter context
 * @returns the source range of the element declaration if available
 */
function extractElementRange(element: BaseObject, context: InterpreterContext): Range | undefined {
    const sourceWrapper = element.getFieldValue("source", context);
    if (isWrapperObject(sourceWrapper) && sourceWrapper.wrapped != undefined && "range" in sourceWrapper.wrapped) {
        return sourceWrapper.wrapped.range as Range;
    }
    return undefined;
}

/**
 * Chooses the most accurate source range for a scope warning.
 * Prefers the name argument range when it falls inside the element declaration,
 * otherwise falls back to the element declaration itself (e.g. when the name came from a variable).
 *
 * @param nameRange the source range of the name argument
 * @param element the canvas element or connection
 * @param context the interpreter context
 * @returns the resolved warning range if available
 */
function resolveWarningRange(
    nameRange: Range | undefined,
    element: BaseObject,
    context: InterpreterContext
): Range | undefined {
    const elementRange = extractElementRange(element, context);
    if (nameRange != undefined) {
        if (elementRange == undefined) {
            return nameRange;
        }
        if (nameRange[0] >= elementRange[0] && nameRange[1] <= elementRange[1]) {
            return nameRange;
        }
    }
    return elementRange;
}

/**
 * Formats a user-facing warning message for a scope registration issue.
 *
 * @param entry the scope warning candidate entry
 * @returns the warning message
 */
function formatScopeWarning(entry: ScopeWarningCandidate): string {
    if (entry.kind === "exactDuplicate") {
        if (entry.collidesWithElement) {
            return `Duplicate element name "${entry.name}": another element with this name is already registered in the diagram scope. Rename it or assign it to a variable to reference or connect it.`;
        }
        return `Name "${entry.name}" is already taken in the diagram scope. Rename this element or assign it to a variable to reference or connect it.`;
    }
    if (entry.kind === "trimmedCollision") {
        if (hasEdgeWhitespace(entry.name)) {
            return `Element name "${entry.name}" has leading or trailing whitespace and collides with existing element "${entry.existingName}" after trimming.`;
        }
        return `Element name "${entry.name}" collides with existing element "${entry.existingName}" after trimming whitespace.`;
    }
    return `Element name "${entry.name}" has leading or trailing whitespace.`;
}

/**
 * Records a duplicate registration attempt so warnings can be emitted after edit expressions are assigned.
 *
 * @param name the colliding name
 * @param element the element that could not be registered
 * @param existing the existing value already stored in scope
 * @param nameSource the source expression of the name argument
 * @param context the interpreter context
 */
export function recordDuplicateRegistration(
    name: string | number,
    element: BaseObject,
    existing: BaseObject,
    nameSource: Expression | MissingArgumentSource | undefined,
    context: InterpreterContext
): void {
    getScopeRegistrationState(context).candidates.push({
        kind: "exactDuplicate",
        name,
        element,
        collidesWithElement: isCanvasContent(existing, context),
        nameRange: extractExpressionRange(nameSource)
    });
}

/**
 * Tracks a newly registered scope name to detect leading/trailing whitespace and trimmed-name collisions.
 *
 * @param name the registered name
 * @param element the registered element
 * @param nameSource the source expression of the name argument
 * @param context the interpreter context
 */
export function recordNewRegistration(
    name: string | number,
    element: BaseObject,
    nameSource: Expression | MissingArgumentSource | undefined,
    context: InterpreterContext
): void {
    if (typeof name !== "string") {
        return;
    }
    const trimmed = name.trim();
    const edgeWhitespace = trimmed !== name;
    const state = getScopeRegistrationState(context);
    const nameRange = extractExpressionRange(nameSource);
    if (trimmed.length > 0) {
        const existingName = state.trimmedNames.get(trimmed);
        if (existingName != undefined) {
            state.candidates.push({
                kind: "trimmedCollision",
                name,
                element,
                collidesWithElement: true,
                existingName,
                nameRange
            });
        } else {
            state.trimmedNames.set(trimmed, name);
            if (edgeWhitespace) {
                state.candidates.push({
                    kind: "whitespace",
                    name,
                    element,
                    collidesWithElement: false,
                    nameRange
                });
            }
        }
    } else if (edgeWhitespace) {
        state.candidates.push({
            kind: "whitespace",
            name,
            element,
            collidesWithElement: false,
            nameRange
        });
    }
}

/**
 * Emits warnings for recorded scope registration issues.
 * Exact duplicates are suppressed when the element was bound to a separate variable (and thus has an `editExpression`),
 * while leading/trailing whitespace and trimmed-name collisions are still reported.
 *
 * @param context the interpreter context
 */
export function emitScopeRegistrationWarnings(context: InterpreterContext): void {
    const state = context.getModuleValue(DiagramModuleNames.DSL, SCOPE_REGISTRATIONS_KEY) as
        ScopeRegistrationState | undefined;
    if (state == undefined || state.candidates.length === 0) {
        return;
    }
    const candidates = state.candidates;
    state.candidates = [];
    state.trimmedNames.clear();
    for (const entry of candidates) {
        if (entry.kind === "exactDuplicate" && !entry.element.getFieldValue("editExpression", context).isNull) {
            if (hasEdgeWhitespace(entry.name)) {
                addRenderWarning(context, {
                    message: `Element name "${entry.name}" has leading or trailing whitespace.`,
                    range: resolveWarningRange(entry.nameRange, entry.element, context)
                });
            }
            continue;
        }
        addRenderWarning(context, {
            message: formatScopeWarning(entry),
            range: resolveWarningRange(entry.nameRange, entry.element, context)
        });
    }
}

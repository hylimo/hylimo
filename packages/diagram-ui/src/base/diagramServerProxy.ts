import {
    NavigateToSourceAction,
    TransactionalAction,
    RemoteUndoAction,
    RemoteRedoAction,
    UpdateEditorConfigAction,
    ToolboxEditPredictionRequestAction
} from "@hylimo/diagram-protocol";
import type { Container, Newable } from "inversify";
import { injectable, injectFromBase } from "inversify";
import type { ActionHandlerRegistry } from "sprotty";
import { DiagramServerProxy as SprottyDiagramServerProxy } from "sprotty";
import type { Action } from "sprotty-protocol";
import { TYPES } from "../features/types.js";

/**
 * DiagramServerProxy which handles additional commands
 */
@injectFromBase()
@injectable()
export abstract class DiagramServerProxy extends SprottyDiagramServerProxy {
    /**
     * Whether the server is currently in a transaction
     */
    private inTransaction = false;

    override initialize(registry: ActionHandlerRegistry): void {
        super.initialize(registry);

        registry.register(TransactionalAction.KIND, this);
        registry.register(NavigateToSourceAction.KIND, this);
        registry.register(RemoteUndoAction.KIND, this);
        registry.register(RemoteRedoAction.KIND, this);
        registry.register(UpdateEditorConfigAction.KIND, this);
        registry.register(ToolboxEditPredictionRequestAction.KIND, this);
    }

    protected override handleLocally(action: Action): boolean {
        if (RemoteUndoAction.isRemoteUndoAction(action)) {
            this.handleUndo();
            return false;
        }
        if (RemoteRedoAction.isRemoteRedoAction(action)) {
            this.handleRedo();
            return false;
        }
        if (TransactionalAction.isTransactionalAction(action)) {
            if (action.committed) {
                this.handleTransactionCommit();
                this.inTransaction = false;
            } else if (!this.inTransaction) {
                this.handleTransactionStart();
                this.inTransaction = true;
            }
            return true;
        }
        return super.handleLocally(action);
    }

    /**
     * Handles an undo action
     */
    protected abstract handleUndo(): void;

    /**
     * Handles a redo action
     */
    protected abstract handleRedo(): void;

    /**
     * Handles the start of a transaction
     */
    protected abstract handleTransactionStart(): void;

    /**
     * Handles the end of a transaction
     */
    protected abstract handleTransactionCommit(): void;
}

/**
 * Binds a concrete DiagramServerProxy as the model source of a container.
 * Applies the injection decorators to the class, as inversify does not inherit injection metadata from base classes.
 * Thus, the class must not be decorated by the caller, and can only be bound once.
 *
 * @param container the container created by createContainer
 * @param diagramServer the class to use as model source
 */
export function bindDiagramServerProxy(container: Container, diagramServer: Newable<DiagramServerProxy>): void {
    injectable()(diagramServer);
    injectFromBase()(diagramServer);
    container.bind(diagramServer).toSelf().inSingletonScope();
    container.bind(TYPES.ModelSource).toService(diagramServer);
}

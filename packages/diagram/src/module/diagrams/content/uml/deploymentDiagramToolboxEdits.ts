import { createToolboxEditExpression } from "../../../base/dslModule.js";
import { ContentModule } from "../contentModule.js";

/**
 * Module providing toolbox edits specific for UML deployment diagrams
 */
export const deploymentDiagramToolboxEditsModule = ContentModule.create(
    "uml/deploymentDiagramToolboxEdits",
    [],
    [],
    [
        createToolboxEditExpression(
            "Node/Device with deployed artifact",
            (name) => `
                device("${name("Example")}") {
                    executionEnvironment("${name("Example environment")}") {
                        artifact("${name("example.jar")}")
                    }
                }
            `
        ),
        createToolboxEditExpression(
            "Node/Node with deployed component",
            (name) => `
                node("${name("Example")}") {
                    component("${name("Examplecomponent")}")
                }
            `
        )
    ]
);

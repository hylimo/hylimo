import { createToolboxEditExpression } from "../../../base/dslModule.js";
import { ContentModule } from "../contentModule.js";

/**
 * Module providing toolbox edits specific for UML component diagrams
 */
export const componentDiagramToolboxEditsModule = ContentModule.create(
    "uml/componentDiagramToolboxEdits",
    [],
    [],
    [
        createToolboxEditExpression(
            "Package/Package with component",
            (name) => `
                package("${name("Example")}") {
                    component("${name("Examplecomponent")}")
                }
            `
        )
    ]
);

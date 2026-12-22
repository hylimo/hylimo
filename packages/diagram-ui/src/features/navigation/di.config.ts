import { ContainerModule } from "inversify";
import { TYPES } from "../types.js";
import { NavigationMouseListener } from "./navigationMouseListener.js";

/**
 * Navigation module for navigating from canvas elements to the code
 */
export const navigationModule = new ContainerModule(({ bind }) => {
    bind(NavigationMouseListener).toSelf().inSingletonScope();
    bind(TYPES.MouseListener).toService(NavigationMouseListener);
});

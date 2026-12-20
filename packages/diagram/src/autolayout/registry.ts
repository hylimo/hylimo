import type { AutoLayoutAlgorithmDescriptor } from "@hylimo/diagram-common";
import { createDagreLayoutAlgorithms } from "./algorithms/dagreLayout.js";
import { createElkLayoutAlgorithms } from "./algorithms/elkLayout.js";
import { createGraphvizLayoutAlgorithms } from "./algorithms/graphvizLayout.js";
import { createWebColaLayoutAlgorithms } from "./algorithms/webcolaLayout.js";
import type { LayoutAlgorithm } from "./types.js";

export const DEFAULT_LAYOUT_ALGORITHM_ID = "elk/layered";

/**
 * Registry for available auto-layout algorithms.
 */
export class LayoutAlgorithmRegistry {
    private readonly algorithms = new Map<string, LayoutAlgorithm>();

    constructor(private readonly defaultId: string = DEFAULT_LAYOUT_ALGORITHM_ID) {}

    register(algorithm: LayoutAlgorithm): void {
        this.algorithms.set(algorithm.descriptor.id, algorithm);
    }

    registerAll(algorithms: Iterable<LayoutAlgorithm>): void {
        for (const algorithm of algorithms) {
            this.register(algorithm);
        }
    }

    get(id?: string): LayoutAlgorithm {
        const requested = id ?? this.defaultId;
        const direct = this.algorithms.get(requested);
        if (direct != undefined) {
            return direct;
        }
        // Support shorthand/legacy ELK IDs (e.g. "layered", "elk-layered")
        const legacyElk = this.algorithms.get(`elk/${requested.replace(/^elk-/, "")}`);
        if (legacyElk != undefined) {
            return legacyElk;
        }
        throw new Error(`Unknown layout algorithm: "${requested}"`);
    }

    getDescriptors(): AutoLayoutAlgorithmDescriptor[] {
        return [...this.algorithms.values()].map((alg) => alg.descriptor);
    }
}

export const defaultLayoutAlgorithmRegistry = new LayoutAlgorithmRegistry(DEFAULT_LAYOUT_ALGORITHM_ID);
defaultLayoutAlgorithmRegistry.registerAll(createElkLayoutAlgorithms());
defaultLayoutAlgorithmRegistry.registerAll(createDagreLayoutAlgorithms());
defaultLayoutAlgorithmRegistry.registerAll(createGraphvizLayoutAlgorithms());
defaultLayoutAlgorithmRegistry.registerAll(createWebColaLayoutAlgorithms());

export function registerLayoutAlgorithm(algorithm: LayoutAlgorithm): void {
    defaultLayoutAlgorithmRegistry.register(algorithm);
}

export function getLayoutAlgorithm(id?: string): LayoutAlgorithm {
    return defaultLayoutAlgorithmRegistry.get(id);
}

export function getLayoutAlgorithmDescriptors(): AutoLayoutAlgorithmDescriptor[] {
    return defaultLayoutAlgorithmRegistry.getDescriptors();
}

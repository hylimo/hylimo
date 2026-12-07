import type { AutoLayoutOptions } from "@hylimo/diagram-protocol";
import type { VNode } from "snabbdom";
import { h } from "snabbdom";
import type { Toolbox } from "../toolbox.js";

const ALGORITHMS = ["layered", "stress", "mrtree", "force", "radial"] as const;
const DIRECTIONS: NonNullable<AutoLayoutOptions["direction"]>[] = ["DOWN", "RIGHT", "UP", "LEFT"];

/**
 * Generates the toolbox details UI for the auto-layout tool.
 */
export function generateToolboxAutolayoutDetails(context: Toolbox): VNode[] {
    const options = context.autoLayoutOptions;
    const algorithm = (options.algorithm ?? "layered").replace(/^elk-/, "");
    const direction = options.direction ?? "DOWN";

    return [
        h(
            "div.autolayout-panel",
            {
                style: {
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    padding: "8px",
                    minWidth: "210px",
                    fontSize: "12px"
                }
            },
            [
                h("div", { style: { fontWeight: "600" } }, "Auto Layout (ELK)"),
                selectRow("Algorithm", algorithm, ALGORITHMS, (val) => {
                    options.algorithm = val;
                    context.update();
                }),
                selectRow("Direction", direction, DIRECTIONS, (val) => {
                    options.direction = val;
                    context.update();
                }),
                numberRow("Node Spacing", options.nodeSpacing ?? 60, (val) => {
                    options.nodeSpacing = val;
                }),
                numberRow("Layer Spacing", options.layerSpacing ?? 80, (val) => {
                    options.layerSpacing = val;
                }),
                h(
                    "button",
                    {
                        style: { marginTop: "4px", padding: "6px 10px", cursor: "pointer", fontWeight: "600" },
                        on: { click: () => context.triggerAutoLayout() }
                    },
                    "Apply Auto Layout"
                )
            ]
        )
    ];
}

function selectRow<T extends string>(
    label: string,
    value: string,
    items: readonly T[],
    onChange: (value: T) => void
): VNode {
    return h(
        "label",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
        [
            h("span", label),
            h(
                "select",
                {
                    style: { width: "105px" },
                    props: { value },
                    on: { change: (event: Event) => onChange((event.target as HTMLSelectElement).value as T) }
                },
                items.map((item) => h("option", { props: { value: item, selected: item === value } }, item))
            )
        ]
    );
}

function numberRow(label: string, value: number, onChange: (value: number) => void): VNode {
    return h(
        "label",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
        [
            h("span", label),
            h("input", {
                style: { width: "64px" },
                props: { type: "number", min: "0", step: "5", value: String(value) },
                on: {
                    change: (event: Event) => {
                        const parsed = Number((event.target as HTMLInputElement).value);
                        if (Number.isFinite(parsed) && parsed >= 0) {
                            onChange(parsed);
                        }
                    }
                }
            })
        ]
    );
}

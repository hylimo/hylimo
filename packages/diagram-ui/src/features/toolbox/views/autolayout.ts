import type {
    AutoLayoutAlgorithmDescriptor,
    AutoLayoutNumberOption,
    AutoLayoutOptionDefinition,
    AutoLayoutParams,
    AutoLayoutSelectChoice
} from "@hylimo/diagram-common";
import type { VNode } from "snabbdom";
import { h } from "snabbdom";
import type { Toolbox } from "../toolbox.js";

/**
 * Generates the toolbox details UI for the auto-layout tool.
 */
export function generateToolboxAutolayoutDetails(context: Toolbox): VNode[] {
    const algorithms = context.autoLayoutAlgorithms;
    if (algorithms == undefined) {
        context.ensureAutoLayoutAlgorithmsLoaded();
        return [panelWrapper([titleNode(), h("div", "Loading algorithms...")])];
    }

    const active = context.getSelectedAutoLayoutDescriptor();
    if (active == undefined) {
        return [panelWrapper([titleNode(), h("div", "No layout algorithms available.")])];
    }

    const params = context.getAutoLayoutParams(active);
    const children: VNode[] = [
        titleNode(),
        algorithmSelectRow(algorithms, active.id, (id) => {
            context.selectedAutoLayoutAlgorithm = id;
            context.update();
        }),
        ...active.options.map((option) => renderOptionRow(option, params, () => context.update()))
    ];

    if (active.supportsEdgeRouting) {
        children.push(
            checkboxRow("Route Edges", context.autoLayoutRouteEdges, (checked) => {
                context.autoLayoutRouteEdges = checked;
                context.update();
            })
        );
    }

    children.push(
        h(
            "button",
            {
                style: { marginTop: "4px", padding: "6px 10px", cursor: "pointer", fontWeight: "600" },
                on: { click: () => context.triggerAutoLayout() }
            },
            "Apply Auto Layout"
        )
    );

    return [panelWrapper(children)];
}

function panelWrapper(children: VNode[]): VNode {
    return h(
        "div.autolayout-panel",
        {
            style: {
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: "8px",
                minWidth: "220px",
                fontSize: "12px"
            }
        },
        children
    );
}

function titleNode(): VNode {
    return h("div", { style: { fontWeight: "600" } }, "Auto Layout");
}

function optionRow(label: string, control: VNode): VNode {
    return h(
        "label",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
        [h("span", label), control]
    );
}

function optionNode(value: string, label: string, selected: boolean): VNode {
    return h("option", { props: { value, selected } }, label);
}

function selectControl(value: string, options: VNode[], onChange: (value: string) => void): VNode {
    return h(
        "select",
        {
            style: { width: "115px" },
            props: { value },
            on: { change: (event: Event) => onChange((event.target as HTMLSelectElement).value) }
        },
        options
    );
}

function algorithmSelectRow(
    algorithms: AutoLayoutAlgorithmDescriptor[],
    selectedId: string,
    onChange: (id: string) => void
): VNode {
    const groups = new Map<string, AutoLayoutAlgorithmDescriptor[]>();
    for (const alg of algorithms) {
        const list = groups.get(alg.group) ?? [];
        list.push(alg);
        groups.set(alg.group, list);
    }

    const optionsOrGroups: VNode[] =
        groups.size <= 1
            ? algorithms.map((alg) => optionNode(alg.id, alg.label, alg.id === selectedId))
            : [...groups.entries()].map(([groupName, groupAlgorithms]) =>
                  h(
                      "optgroup",
                      { attrs: { label: groupName } },
                      groupAlgorithms.map((alg) => optionNode(alg.id, alg.label, alg.id === selectedId))
                  )
              );

    return optionRow("Algorithm", selectControl(selectedId, optionsOrGroups, onChange));
}

function renderOptionRow(option: AutoLayoutOptionDefinition, params: AutoLayoutParams, onUpdate: () => void): VNode {
    const current = params[option.key];
    if (option.type === "select") {
        const value = typeof current === "string" ? current : option.defaultValue;
        return selectRow(option.label, value, option.choices, (val) => {
            params[option.key] = val;
            onUpdate();
        });
    }
    if (option.type === "number") {
        const value = typeof current === "number" ? current : option.defaultValue;
        return numberRow(option.label, value, option, (val) => {
            params[option.key] = val;
        });
    }
    const checked = typeof current === "boolean" ? current : option.defaultValue;
    return checkboxRow(option.label, checked, (val) => {
        params[option.key] = val;
        onUpdate();
    });
}

function selectRow(
    label: string,
    value: string,
    choices: AutoLayoutSelectChoice[],
    onChange: (value: string) => void
): VNode {
    return optionRow(
        label,
        selectControl(
            value,
            choices.map((choice) => optionNode(choice.value, choice.label, choice.value === value)),
            onChange
        )
    );
}

function numberRow(
    label: string,
    value: number,
    option: Pick<AutoLayoutNumberOption, "min" | "max" | "step">,
    onChange: (value: number) => void
): VNode {
    return optionRow(
        label,
        h("input", {
            style: { width: "64px" },
            props: {
                type: "number",
                min: option.min != undefined ? String(option.min) : undefined,
                max: option.max != undefined ? String(option.max) : undefined,
                step: option.step != undefined ? String(option.step) : "1",
                value: String(value)
            },
            on: {
                change: (event: Event) => {
                    const parsed = Number((event.target as HTMLInputElement).value);
                    if (
                        Number.isFinite(parsed) &&
                        (option.min == undefined || parsed >= option.min) &&
                        (option.max == undefined || parsed <= option.max)
                    ) {
                        onChange(parsed);
                    }
                }
            }
        })
    );
}

function checkboxRow(label: string, checked: boolean, onChange: (checked: boolean) => void): VNode {
    return optionRow(
        label,
        h("input", {
            props: { type: "checkbox", checked },
            on: { change: (event: Event) => onChange((event.target as HTMLInputElement).checked) }
        })
    );
}

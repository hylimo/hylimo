import type {
    AutoLayoutAlgorithmDescriptor,
    AutoLayoutNumberOption,
    AutoLayoutOptionDefinition,
    AutoLayoutParams,
    AutoLayoutSelectChoice
} from "@hylimo/diagram-common";
import type { VNode } from "snabbdom";
import { h } from "snabbdom";
import { Check, ChevronDown, WandSparkles } from "lucide";
import type { Toolbox } from "../toolbox.js";
import { generateIcon } from "./icon.js";
import { generateScrollView } from "./scrollView.js";

const ALGORITHM_SELECT_KEY = "__algorithm__";

/**
 * Generates the toolbox details UI for the auto-layout tool using HyLiMo's native toolbox styling.
 */
export function generateToolboxAutolayoutDetails(context: Toolbox): VNode[] {
    const algorithms = context.autoLayoutAlgorithms;
    if (algorithms == undefined) {
        context.ensureAutoLayoutAlgorithmsLoaded();
        return [
            h("div.toolbox-details-header.autolayout-header", [h("div.autolayout-status", "Loading algorithms...")])
        ];
    }

    const active = context.getSelectedAutoLayoutDescriptor();
    if (active == undefined) {
        return [
            h("div.toolbox-details-header.autolayout-header", [
                h("div.autolayout-status", "No layout algorithms available.")
            ])
        ];
    }

    const isAlgorithmOpen = context.openAutoLayoutSelectKey === ALGORITHM_SELECT_KEY;
    const header = h("div.toolbox-details-header.autolayout-header", [
        algorithmTrigger(context, active, isAlgorithmOpen)
    ]);

    if (isAlgorithmOpen) {
        return [
            header,
            generateScrollView(
                context.detailsScrollArea,
                "div.items.autolayout-algorithm-list",
                algorithmGroups(context, algorithms, active.id)
            )
        ];
    }

    const params = context.getAutoLayoutParams(active);
    const optionNodes: VNode[] = active.options.map((option) => renderOption(context, option, params));

    if (active.supportsEdgeRouting) {
        optionNodes.push(
            renderSwitchRow("Route Edges", context.autoLayoutRouteEdges, (checked) => {
                context.autoLayoutRouteEdges = checked;
                context.update();
            })
        );
    }

    const selectionCount = context.selectedElementCount;
    const applyLabel = selectionCount > 0 ? `Apply to Selection (${selectionCount})` : "Apply Auto Layout";
    const footer = h("div.autolayout-footer", [
        h(
            "button.autolayout-apply-button",
            {
                attrs: {
                    type: "button",
                    disabled: !context.isValid
                },
                on: {
                    click: () => context.triggerAutoLayout()
                }
            },
            applyLabel
        )
    ]);

    return [
        header,
        ...(optionNodes.length > 0
            ? [generateScrollView(context.detailsScrollArea, "div.items.autolayout-options", optionNodes)]
            : []),
        footer
    ];
}

function algorithmTrigger(context: Toolbox, active: AutoLayoutAlgorithmDescriptor, isOpen: boolean): VNode {
    return h(
        "button.selectable-input.autolayout-select-trigger",
        {
            attrs: {
                type: "button",
                "aria-expanded": String(isOpen),
                title: active.description ?? `${active.group} - ${active.label}`
            },
            class: {
                open: isOpen
            },
            on: {
                click: () => {
                    context.openAutoLayoutSelectKey = isOpen ? undefined : ALGORITHM_SELECT_KEY;
                    context.update();
                },
                keydown: (event: KeyboardEvent) => {
                    if (event.key === "Escape" && isOpen) {
                        context.openAutoLayoutSelectKey = undefined;
                        context.update();
                    }
                }
            }
        },
        [
            generateIcon(WandSparkles),
            h("span.autolayout-algorithm-label", active.label),
            h("span.autolayout-algorithm-group", active.group),
            generateIcon(ChevronDown, isOpen ? ["chevron", "open"] : ["chevron"])
        ]
    );
}

function algorithmGroups(context: Toolbox, algorithms: AutoLayoutAlgorithmDescriptor[], selectedId: string): VNode[] {
    const groups = new Map<string, AutoLayoutAlgorithmDescriptor[]>();
    for (const alg of algorithms) {
        const list = groups.get(alg.group) ?? [];
        list.push(alg);
        groups.set(alg.group, list);
    }

    return [...groups.entries()].map(([groupName, groupAlgorithms]) =>
        h("div.group", [
            h("div.group-header", groupName),
            ...groupAlgorithms.map((alg) => {
                const selected = alg.id === selectedId;
                return h(
                    "button.item.autolayout-choice-item",
                    {
                        attrs: {
                            type: "button",
                            ...(alg.description != undefined ? { title: alg.description } : {})
                        },
                        class: {
                            selected
                        },
                        on: {
                            click: () => {
                                context.selectedAutoLayoutAlgorithm = alg.id;
                                context.openAutoLayoutSelectKey = undefined;
                                context.update();
                            }
                        }
                    },
                    [h("span", alg.label), ...(selected ? [generateIcon(Check, ["check-icon"])] : [])]
                );
            })
        ])
    );
}

function renderOption(context: Toolbox, option: AutoLayoutOptionDefinition, params: AutoLayoutParams): VNode {
    const current = params[option.key];
    if (option.type === "select") {
        const value = typeof current === "string" ? current : option.defaultValue;
        return renderSelectOption(
            context,
            option.key,
            option.label,
            value,
            option.choices,
            option.description,
            (val) => {
                params[option.key] = val;
                context.openAutoLayoutSelectKey = undefined;
                context.update();
            }
        );
    }
    if (option.type === "number") {
        const value = typeof current === "number" ? current : option.defaultValue;
        return renderNumberRow(option.label, value, option, option.description, (val) => {
            params[option.key] = val;
        });
    }
    const checked = typeof current === "boolean" ? current : option.defaultValue;
    return renderSwitchRow(
        option.label,
        checked,
        (val) => {
            params[option.key] = val;
            context.update();
        },
        option.description
    );
}

function renderSelectOption(
    context: Toolbox,
    optionKey: string,
    label: string,
    value: string,
    choices: AutoLayoutSelectChoice[],
    description: string | undefined,
    onSelect: (value: string) => void
): VNode {
    const isOpen = context.openAutoLayoutSelectKey === optionKey;
    const selectedChoice = choices.find((choice) => choice.value === value);
    const trigger = h(
        "button.selectable-input.autolayout-select-trigger.autolayout-option-select",
        {
            attrs: {
                type: "button",
                "aria-expanded": String(isOpen)
            },
            class: {
                open: isOpen
            },
            on: {
                click: () => {
                    context.openAutoLayoutSelectKey = isOpen ? undefined : optionKey;
                    context.update();
                },
                keydown: (event: KeyboardEvent) => {
                    if (event.key === "Escape" && isOpen) {
                        context.openAutoLayoutSelectKey = undefined;
                        context.update();
                    }
                }
            }
        },
        [
            h("span", selectedChoice?.label ?? value),
            generateIcon(ChevronDown, isOpen ? ["chevron", "open"] : ["chevron"])
        ]
    );

    const children: VNode[] = [
        h("div.autolayout-row", [h("span.autolayout-option-label", titleAttr(description), label), trigger])
    ];

    if (isOpen) {
        children.push(
            h(
                "div.autolayout-select-list",
                choices.map((choice) => {
                    const selected = choice.value === value;
                    return h(
                        "button.item.autolayout-choice-item",
                        {
                            attrs: {
                                type: "button"
                            },
                            class: {
                                selected
                            },
                            on: {
                                click: () => onSelect(choice.value)
                            }
                        },
                        [h("span", choice.label), ...(selected ? [generateIcon(Check, ["check-icon"])] : [])]
                    );
                })
            )
        );
    }

    return h("div.autolayout-option-block", children);
}

function renderNumberRow(
    label: string,
    value: number,
    option: Pick<AutoLayoutNumberOption, "min" | "max" | "step">,
    description: string | undefined,
    onChange: (value: number) => void
): VNode {
    const handleValue = (event: Event): void => {
        const parsed = Number((event.target as HTMLInputElement).value);
        if (
            Number.isFinite(parsed) &&
            (option.min == undefined || parsed >= option.min) &&
            (option.max == undefined || parsed <= option.max)
        ) {
            onChange(parsed);
        }
    };
    return h("label.autolayout-row", [
        h("span.autolayout-option-label", titleAttr(description), label),
        h("div.selectable-input.autolayout-number-wrapper", [
            h("input.autolayout-number-input", {
                props: {
                    type: "number",
                    min: option.min != undefined ? String(option.min) : undefined,
                    max: option.max != undefined ? String(option.max) : undefined,
                    step: option.step != undefined ? String(option.step) : "1",
                    value: String(value)
                },
                on: {
                    input: handleValue,
                    change: handleValue
                }
            })
        ])
    ]);
}

function titleAttr(description: string | undefined): { attrs?: { title: string } } {
    return description != undefined ? { attrs: { title: description } } : {};
}

function renderSwitchRow(
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    description?: string
): VNode {
    return h("div.autolayout-row", [
        h("span.autolayout-option-label", titleAttr(description), label),
        h(
            "button.autolayout-switch",
            {
                attrs: {
                    type: "button",
                    role: "switch",
                    "aria-checked": String(checked)
                },
                class: {
                    checked
                },
                on: {
                    click: () => onChange(!checked)
                }
            },
            [h("span.autolayout-switch-thumb")]
        )
    ]);
}

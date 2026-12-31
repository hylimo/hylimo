import type { Plugin, Ref } from "vue";
import { computed, ref, shallowRef, toRaw, watch } from "vue";
import type {
    NotificationHandler,
    NotificationType,
    RequestType,
    RequestParam,
    Disposable
} from "vscode-languageserver-protocol/browser";
import {
    BrowserMessageReader,
    BrowserMessageWriter,
    createProtocolConnection
} from "vscode-languageserver-protocol/browser";
import { MonacoLanguageClient } from "monaco-languageclient";
import { CloseAction, ErrorAction } from "vscode-languageclient";
import type { DynamicLanguageServerConfig, EditorConfig, SharedSettings } from "@hylimo/diagram-protocol";
import {
    ConfigNotification,
    UpdateEditorConfigNotification,
    RemoteNotification,
    RemoteRequest,
    SetLanguageServerIdNotification
} from "@hylimo/diagram-protocol";
import * as monaco from "monaco-editor";
import {
    customDarkTheme,
    customLightTheme,
    languageConfiguration,
    monarchTokenProvider
} from "@hylimo/monaco-editor-support";
import { useData } from "vitepress";
import { useLocalStorage, watchThrottled } from "@vueuse/core";
import { languageServerConfigKey, languageClientKey, diagramIdProviderKey } from "./injectionKeys";
import { LogLevel } from "@codingame/monaco-vscode-api";
import { registerThemingParticipant } from "@codingame/monaco-vscode-api/vscode/vs/platform/theme/common/themeService";
import {
    asCssVariableName,
    getSizeRegistry,
    sizeValueToCss
} from "@codingame/monaco-vscode-api/vscode/vs/platform/theme/common/sizeUtils";
import "@codingame/monaco-vscode-api/vscode/vs/platform/theme/common/sizes/baseSizes";
import {
    getEnhancedMonacoEnvironment,
    MonacoVscodeApiWrapper,
    type MonacoVscodeApiConfig
} from "monaco-languageclient/vscodeApiWrapper";
import { defaultDiagramConfig, defaultEditorConfig, defaultSharedSettings } from "./defaultSettings";
import { language } from "./language";

/**
 * Config for the diagram
 */
export interface DiagramConfig {
    /**
     * Primary color for light theme
     */
    lightPrimaryColor: string;
    /**
     * Background color for light theme
     */
    lightBackgroundColor: string;
    /**
     * Primary color for dark theme
     */
    darkPrimaryColor: string;
    /**
     * Background color for dark theme
     */
    darkBackgroundColor: string;
    /**
     * Whether to enable font subsetting
     */
    enableFontSubsetting: boolean;
    /**
     * Whether to enable external fonts
     */
    enableExternalFonts: boolean;
}

/**
 * Config for the Hylimo language server.
 */
export interface LanguageServerConfig {
    /**
     * Settings, primarily for graphical interaction
     */
    settings: Ref<SharedSettings>;
    /**
     * Diagram configuration
     */
    diagramConfig: Ref<DiagramConfig>;
    /**
     * Graphical editor configuration
     */
    editorConfig: Ref<EditorConfig>;
}

/**
 * A plugin that provides a language client for the SyncScript language.
 * In particular, it configures the monaco editor (globally) and sets up the language client.
 * The language client is provided under the `languageClientKey` injection key.
 */
export const lspPlugin: Plugin = {
    install(app) {
        const sharedSettings = useLocalStorage<SharedSettings>("sharedSettings", defaultSharedSettings, {
            mergeDefaults: true
        });
        const diagramConfig = useLocalStorage<DiagramConfig>("diagramConfig", defaultDiagramConfig, {
            mergeDefaults: true
        });
        const editorConfig = useLocalStorage<EditorConfig>("editorConfig", defaultEditorConfig, {
            mergeDefaults: true
        });
        app.provide(languageServerConfigKey, {
            settings: sharedSettings,
            diagramConfig,
            editorConfig
        });
        const languageServerConfig = computed<DynamicLanguageServerConfig>(() => {
            return {
                diagramConfig: {
                    theme: isDark.value ? "dark" : "light",
                    primaryColor: isDark.value
                        ? diagramConfig.value.darkPrimaryColor
                        : diagramConfig.value.lightPrimaryColor,
                    backgroundColor: isDark.value
                        ? diagramConfig.value.darkBackgroundColor
                        : diagramConfig.value.lightBackgroundColor,
                    enableFontSubsetting: diagramConfig.value.enableFontSubsetting,
                    enableExternalFonts: diagramConfig.value.enableExternalFonts
                },
                settings: sharedSettings.value,
                editorConfig: editorConfig.value
            };
        });
        const isDark = app.runWithContext(() => {
            const data = useData();
            return data.isDark;
        });

        const client = setupLanguageClient(isDark.value);
        const idCounter = ref(1);
        app.provide(languageClientKey, shallowRef(client));
        app.provide(diagramIdProviderKey, () => idCounter.value++);

        void client.then((value) => {
            value.onNotification(UpdateEditorConfigNotification.type, (config) => {
                editorConfig.value = config;
            });
            watch(isDark, (value) => {
                monaco.editor.setTheme(value ? "custom-dark" : "custom-light");
            });
            watchThrottled(
                languageServerConfig,
                () => {
                    const configValue = languageServerConfig.value;
                    if (value) {
                        void value.sendNotification(ConfigNotification.type, {
                            diagramConfig: toRaw(configValue.diagramConfig),
                            settings: toRaw(configValue.settings),
                            editorConfig: toRaw(configValue.editorConfig)
                        });
                    }
                },
                { deep: true, immediate: true, leading: true, trailing: true, throttle: 500 }
            );
        });
    }
};

/**
 * Adds the CSS variables for all sizes known to Monaco (e.g. border widths and corner radii) to its theme.
 * Monaco widgets rely on these, but the standalone theme service only defines the variables for colors.
 */
function registerSizeVariables(): void {
    registerThemingParticipant((theme, collector) => {
        const registry = getSizeRegistry();
        const variables = registry.getSizes().flatMap(({ id }) => {
            const size = registry.resolveDefaultSize(id, theme);
            return size ? [`${asCssVariableName(id)}: ${sizeValueToCss(size)};`] : [];
        });
        collector.addRule(`.monaco-editor, .monaco-component { ${variables.join(" ")} }`);
    });
}

/**
 * Sets up the language client for the SyncScript language.
 *
 * @param isDark whether the theme is dark
 * @returns a promise that resolves to a proxy for the language client
 */
async function setupLanguageClient(isDark: boolean) {
    const [worker, secondaryWorker] = [0, 1].map(
        () => new Worker(new URL("../util/languageServer.ts", import.meta.url), { type: "module" })
    );
    const secondaryConnection = createProtocolConnection(
        new BrowserMessageReader(secondaryWorker),
        new BrowserMessageWriter(secondaryWorker)
    );
    secondaryConnection.listen();

    const reader = new BrowserMessageReader(worker);
    const writer = new BrowserMessageWriter(worker);

    const vscodeApiConfig: MonacoVscodeApiConfig = {
        $type: "classic",
        viewsConfig: {
            $type: "EditorService"
        },
        logLevel: LogLevel.Warning,
        monacoWorkerFactory: () => {
            const envEnhanced = getEnhancedMonacoEnvironment();
            envEnhanced.getWorker = (workerId, label) => {
                if (label === "editorWorkerService") {
                    return new Worker(
                        new URL("@codingame/monaco-vscode-editor-api/esm/vs/editor/editor.worker.js", import.meta.url),
                        { type: "module" }
                    );
                } else {
                    throw new Error(`Unknown worker label: ${label}`);
                }
            };
        }
    };
    registerSizeVariables();
    const vscodeApi = new MonacoVscodeApiWrapper(vscodeApiConfig);
    await vscodeApi.start();

    monaco.languages.register({ id: language });
    monaco.languages.setLanguageConfiguration(language, languageConfiguration);
    monaco.languages.setMonarchTokensProvider(language, monarchTokenProvider);
    monaco.editor.defineTheme("custom-light", customLightTheme);
    monaco.editor.defineTheme("custom-dark", customDarkTheme);
    monaco.editor.setTheme(isDark ? "custom-dark" : "custom-light");

    const client = new MonacoLanguageClient({
        name: "SyncScript Language Client",
        clientOptions: {
            documentSelector: [{ language }],
            errorHandler: {
                error: () => ({ action: ErrorAction.Continue }),
                closed: () => ({ action: CloseAction.DoNotRestart })
            }
        },
        messageTransports: { reader, writer }
    });
    await client.start();

    client.onNotification(RemoteNotification.type, (message) => {
        void secondaryConnection.sendNotification(RemoteNotification.type, message);
    });
    secondaryConnection.onNotification(RemoteNotification.type, (message) => {
        void client.sendNotification(RemoteNotification.type, message);
    });
    client.onRequest(RemoteRequest.type, async (request) => {
        return secondaryConnection.sendRequest(RemoteRequest.type, request);
    });
    secondaryConnection.onRequest(RemoteRequest.type, (request) => {
        return client.sendRequest(RemoteRequest.type, request);
    });
    await secondaryConnection.sendNotification(SetLanguageServerIdNotification.type, 1);

    return new LanguageClientProxy(client);
}

/**
 * A proxy for the language client that allows for multiple subscriptions to the same notification type.
 */
export class LanguageClientProxy {
    /**
     * A map of notification handlers for each method.
     */
    private readonly handlers: Map<string, Set<NotificationHandler<any>>> = new Map();

    /**
     * Creates a new LanguageClientProxy with the given client.
     *
     * @param client the language client to proxy to
     */
    constructor(private readonly client: MonacoLanguageClient) {}

    /**
     * @see MonacoLanguageClient.onNotification
     */
    onNotification<P>(type: NotificationType<P>, handler: NotificationHandler<P>): Disposable {
        if (!this.handlers.has(type.method)) {
            this.handlers.set(type.method, new Set());
            this.client.onNotification(type, (params) => {
                this.handlers.get(type.method)?.forEach((handler) => handler(params));
            });
        }
        this.handlers.get(type.method)?.add(handler);
        return {
            dispose: () => {
                this.handlers.get(type.method)?.delete(handler);
            }
        };
    }

    /**
     * @see MonacoLanguageClient.sendNotification
     */
    sendNotification<P>(type: NotificationType<P>, params?: RequestParam<P>): Promise<void> {
        return this.client.sendNotification(type, params);
    }

    /**
     * @see MonacoLanguageClient.sendRequest
     */
    sendRequest<P, R>(type: RequestType<P, R, any>, params: RequestParam<P>): Promise<R> {
        return this.client.sendRequest(type, params);
    }
}

import * as vscode from 'vscode';
import * as path from 'path';
import * as crypto from 'crypto';
import * as fs from 'fs';

interface HistoryItem {
    text: string;
    images: Array<{ path: string, dataUri?: string }>;
}

interface SnippetItem {
    text: string;
    showInSelector?: boolean;
}

interface SendTextOptions {
    execute?: boolean;
    focusTerminal?: boolean;
    attachFile?: boolean;
}

interface ModelOption {
    id: string;
    label: string;
    launchCommand: string;
}

interface UiStrings {
    htmlLang: string;
    reloadAction: string;
    updatedMessage: (version: string) => string;
    saveImageFailed: string;
    copyImageFailed: string;
    imageFilterLabel: string;
    historyTitle: string;
    snippetsTitle: string;
    inputPlaceholder: string;
    addImageTooltip: string;
    attachFileTooltip: string;
    saveSnippetTooltip: string;
    addSnippetToSelectorTooltip: string;
    removeSnippetFromSelectorTooltip: string;
    reorderSnippetTooltip: string;
    deleteSnippetTooltip: string;
    insertSnippetTooltip: string;
    sendDisabledTooltip: string;
    sendReadyTooltip: string;
    imageOnlyHistory: string;
    sending: string;
    sendFailed: string;
    terminalClosed: string;
    deleteHistoryTooltip: string;
    removeImageTooltip: string;
    gitignorePromptMessage: string;
    gitignoreAddAction: string;
    gitignoreSkipAction: string;
    aiSelectorTooltip: string;
    aiSelectorDefaultLabel: string;
    snippetSelectorTooltip: string;
    snippetSelectorDefaultLabel: string;
}

function getUiStrings(): UiStrings {
    const isJapanese = vscode.env.language.toLowerCase().startsWith('ja');
    const isMac = process.platform === 'darwin';
    const cmdKey = isMac ? 'Cmd' : 'Ctrl';
    return {
        htmlLang: isJapanese ? 'ja' : 'en',
        reloadAction: isJapanese ? 'リロードして反映' : 'Reload to apply',
        updatedMessage: (version: string) => isJapanese
            ? `Terminal Input Helper が v${version} に更新されました。`
            : `Terminal Input Helper was updated to v${version}.`,
        saveImageFailed: isJapanese ? '画像の保存に失敗しました。' : 'Failed to save the image.',
        copyImageFailed: isJapanese ? '画像のコピーに失敗しました。' : 'Failed to copy the image.',
        imageFilterLabel: isJapanese ? '画像' : 'Images',
        historyTitle: isJapanese ? '履歴' : 'History',
        snippetsTitle: isJapanese ? '定型文' : 'Snippets',
        inputPlaceholder: isJapanese
            ? `ターミナルへ送信... (${cmdKey}+Vで画像をペースト)`
            : `Send to terminal... (paste an image with ${cmdKey}+V)`,
        addImageTooltip: isJapanese ? `画像を添付 <span class="kbd-badge">${cmdKey}+V</span>` : `Attach image <span class="kbd-badge">${cmdKey}+V</span>`,
        attachFileTooltip: isJapanese ? '現在開いているファイルのパスを含める' : 'Include current file path',
        saveSnippetTooltip: isJapanese ? '入力内容を定型文として保存' : 'Save input as snippet',
        addSnippetToSelectorTooltip: isJapanese ? '定型文セレクタに追加' : 'Add to snippet selector',
        removeSnippetFromSelectorTooltip: isJapanese ? '定型文セレクタから外す' : 'Remove from snippet selector',
        reorderSnippetTooltip: isJapanese ? 'ドラッグして並び替え' : 'Drag to reorder',
        deleteSnippetTooltip: isJapanese ? '定型文を削除' : 'Delete snippet',
        insertSnippetTooltip: isJapanese ? '挿入' : 'Insert',
        sendDisabledTooltip: isJapanese
            ? '入力または画像添付で送信できます'
            : 'Enter text or attach an image to send',
        sendReadyTooltip: isJapanese ? `送信 <span class="kbd-badge">Enter</span>` : `Send <span class="kbd-badge">Enter</span>`,
        imageOnlyHistory: isJapanese ? '[画像]' : '[Image]',
        sending: isJapanese ? '送信中' : 'Sending',
        sendFailed: isJapanese ? '送信に失敗・入力を残しています' : 'Send failed. Your input has been kept',
        terminalClosed: isJapanese ? '送信先のターミナルが閉じられました' : 'The target terminal was closed',
        deleteHistoryTooltip: isJapanese ? '履歴を削除' : 'Delete history item',
        removeImageTooltip: isJapanese ? '画像を削除' : 'Remove image',
        gitignorePromptMessage: isJapanese
            ? '画像添付用ファイルは、ワークスペース内の .terminal-input-helper/ フォルダに最大30件保存されます。Git に含めないよう、このフォルダを .gitignore に追加しますか？'
            : 'Attached image files are stored in the workspace .terminal-input-helper/ folder, up to 30 files. Add this folder to .gitignore so it is not committed to Git?',
        gitignoreAddAction: isJapanese ? '追加する' : 'Add to .gitignore',
        gitignoreSkipAction: isJapanese ? '追加しない' : 'Not now',
        aiSelectorTooltip: isJapanese ? '起動コマンドを送信' : 'Send activation command',
        aiSelectorDefaultLabel: isJapanese ? 'モデル' : 'Model',
        snippetSelectorTooltip: isJapanese ? '選択した定型文を送信' : 'Send the selected snippet',
        snippetSelectorDefaultLabel: isJapanese ? '定型文' : 'Snippet'
    };
}

function getModelOptions(): ModelOption[] {
    return [
        {
            id: 'aider',
            label: 'aider',
            launchCommand: 'aider'
        },
        {
            id: 'antigravity',
            label: 'Antigravity',
            launchCommand: 'agy'
        },
        {
            id: 'claude',
            label: 'Claude',
            launchCommand: 'claude'
        },
        {
            id: 'codex',
            label: 'Codex',
            launchCommand: 'codex'
        },
        {
            id: 'continue',
            label: 'Continue',
            launchCommand: 'cn'
        },
        {
            id: 'gemini',
            label: 'Gemini',
            launchCommand: 'gemini'
        }
    ];
}

export function activate(context: vscode.ExtensionContext) {
    const currentVersion = context.extension.packageJSON.version;
    const lastVersion = context.globalState.get<string>('lastInstalledVersion');
    const strings = getUiStrings();
    
    if (lastVersion && lastVersion !== currentVersion) {
        // Automatically handled without reload prompt
    }
    context.globalState.update('lastInstalledVersion', currentVersion);

    const provider = new InputViewProvider(context.extensionUri, context);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(InputViewProvider.viewType, provider)
    );
}

class InputViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'terminalInputHelper.inputView';
    private static readonly maxStoredImages = 30;
    private _view?: vscode.WebviewView;
    private _sendQueue: Promise<void> = Promise.resolve();
    private readonly _strings = getUiStrings();
    private readonly _modelOptions = getModelOptions();

    constructor(
        private readonly _extensionUri: vscode.Uri,
        private readonly _context: vscode.ExtensionContext
    ) {}

    private async _getStorageUri(): Promise<vscode.Uri> {
        if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
            const root = vscode.workspace.workspaceFolders[0].uri;
            const storagePath = vscode.Uri.joinPath(root, '.terminal-input-helper');
            if (!fs.existsSync(storagePath.fsPath)) {
                fs.mkdirSync(storagePath.fsPath, { recursive: true });
            }
            await this._maybePromptGitignore(root);
            return storagePath;
        }
        if (!fs.existsSync(this._context.globalStorageUri.fsPath)) {
            fs.mkdirSync(this._context.globalStorageUri.fsPath, { recursive: true });
        }
        return this._context.globalStorageUri;
    }

    private async _maybePromptGitignore(root: vscode.Uri): Promise<void> {
        const workspaceKey = `gitignoreHandled:${root.toString()}`;
        if (this._context.workspaceState.get<boolean>(workspaceKey)) {
            return;
        }

        const gitignorePath = path.join(root.fsPath, '.gitignore');
        const ignoreEntry = '.terminal-input-helper/';
        if (fs.existsSync(gitignorePath)) {
            const existing = fs.readFileSync(gitignorePath, 'utf8');
            if (existing.split(/\r?\n/).some(line => line.trim() === ignoreEntry)) {
                await this._context.workspaceState.update(workspaceKey, true);
                return;
            }
        }

        const selection = await vscode.window.showInformationMessage(
            this._strings.gitignorePromptMessage,
            this._strings.gitignoreAddAction,
            this._strings.gitignoreSkipAction
        );

        if (selection === this._strings.gitignoreAddAction) {
            const existing = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
            const separator = existing.length === 0 || existing.endsWith('\n') ? '' : '\n';
            fs.writeFileSync(gitignorePath, `${existing}${separator}${ignoreEntry}\n`, 'utf8');

            try {
                const geminiDir = path.join(root.fsPath, '.gemini');
                if (!fs.existsSync(geminiDir)) {
                    fs.mkdirSync(geminiDir, { recursive: true });
                }

                const geminiSettingsPath = path.join(geminiDir, 'settings.json');
                let settings: any = {};
                if (fs.existsSync(geminiSettingsPath)) {
                    try {
                        settings = JSON.parse(fs.readFileSync(geminiSettingsPath, 'utf8'));
                    } catch (e) {
                        // ignore parsing error
                    }
                }
                
                settings.context = settings.context || {};
                settings.context.fileFiltering = settings.context.fileFiltering || {};
                settings.context.fileFiltering.respectGitIgnore = false;
                
                fs.writeFileSync(geminiSettingsPath, JSON.stringify(settings, null, 2), 'utf8');

                const geminiIgnorePath = path.join(root.fsPath, '.geminiignore');
                if (!fs.existsSync(geminiIgnorePath)) {
                    fs.writeFileSync(geminiIgnorePath, 'node_modules/\nout/\n.DS_Store\n*.vsix\n', 'utf8');
                }
            } catch (err) {
                console.error('Failed to write .gemini settings:', err);
            }
        }

        await this._context.workspaceState.update(workspaceKey, true);
    }

    private _cleanupStoredImages(storagePath: string) {
        if (!fs.existsSync(storagePath)) {
            return;
        }

        const files = fs.readdirSync(storagePath)
            .map(name => path.join(storagePath, name))
            .filter(filePath => {
                try {
                    return fs.statSync(filePath).isFile();
                } catch {
                    return false;
                }
            })
            .map(filePath => ({
                filePath,
                mtimeMs: fs.statSync(filePath).mtimeMs
            }))
            .sort((a, b) => b.mtimeMs - a.mtimeMs);

        for (const entry of files.slice(InputViewProvider.maxStoredImages)) {
            try {
                fs.unlinkSync(entry.filePath);
            } catch {
                // Ignore cleanup failures and keep the latest save flow uninterrupted.
            }
        }
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                this._extensionUri,
                this._context.globalStorageUri,
                ...(vscode.workspace.workspaceFolders?.map(f => f.uri) || [])
            ]
        };

        this._updateHtml();

        webviewView.webview.onDidReceiveMessage(data => {
            try {
                switch (data.type) {
                    case 'updateUnsent':
                        this._context.globalState.update('unsentText', data.text || '');
                        this._context.globalState.update('unsentImages', Array.isArray(data.images) ? data.images.map((img: any) => ({ path: img.path })) : []);
                        this._context.globalState.update('unsentHeight', data.height || '60px');
                        this._context.globalState.update('unsentAttachFile', !!data.attachFile);
                        this._context.globalState.update('unsentSelectedAi', data.selectedAi || this._strings.aiSelectorDefaultLabel);
                        this._context.globalState.update('unsentSelectedAiId', data.selectedAiId || '');
                        this._context.globalState.update('unsentSelectedSnippet', data.selectedSnippet || '');
                        break;
                    case 'sendText':
                        this._queueSendText(data);
                        break;
                    case 'updateHistory':
                        if (Array.isArray(data.history)) {
                            const leanHistory = data.history.map((item: any) => ({
                                text: item.text || '',
                                images: Array.isArray(item.images) ? item.images.map((img: any) => ({ path: img.path })) : []
                            }));
                            this._context.globalState.update('inputHistory', leanHistory);
                        }
                        break;
                    case 'updateSnippets':
                        if (Array.isArray(data.snippets)) {
                            const leanSnippets = data.snippets.map((item: any) => ({
                                text: item.text || '',
                                showInSelector: !!item.showInSelector
                            }));
                            this._context.globalState.update('inputSnippets', leanSnippets);
                        }
                        break;
                    case 'requestPreviews':
                        this._handleRequestPreviews(data.text || '');
                        break;
                    case 'saveImage':
                        this._handleSaveImage(data.base64, data.ext);
                        break;
                    case 'selectImage':
                        this._handleSelectImage();
                        break;
                }
            } catch (err) {
                console.error('Error handling webview message:', err);
            }
        });
    }

    private _queueSendText(data: any) {
        const webview = this._view?.webview;
        const report = (success: boolean) => {
            if (data.requestId) {
                try {
                    void webview?.postMessage({ type: 'sendResult', requestId: data.requestId, success });
                } catch (error) {
                    console.error('送信結果を表示できませんでした:', error);
                }
            }
        };
        try {
            // クリック時の送信先と添付ファイルを保持し、待機中のタブ切り替えに影響されないようにする。
            const terminal = vscode.window.activeTerminal
                || vscode.window.terminals.find(t => t.name.toLowerCase().includes('gemini'))
                || vscode.window.terminals[0] || vscode.window.createTerminal('Terminal');
            const request = { ...data, attachedFilePath: data.attachFile ? vscode.window.activeTextEditor?.document.uri.fsPath : undefined };
            this._sendQueue = this._sendQueue.then(async () => {
                try {
                    await this._handleSendText(request, terminal);
                    report(true);
                } catch (error) {
                    report(false);
                    console.error('ターミナルへの送信に失敗:', error);
                    void vscode.window.showErrorMessage(this._strings.sendFailed);
                }
            });
        } catch (error) {
            report(false);
            console.error('送信先を準備できませんでした:', error);
            void vscode.window.showErrorMessage(this._strings.sendFailed);
        }
    }

    private async _handleSendText(data: any, terminal: vscode.Terminal) {
        const text = data.text || '';
        const images = data.images || [];
        const options = data;

        const paths: string[] = [...images.map((p: string) => `"${p}"`)];

        // attach current file if enabled
        if (options.attachFile && options.attachedFilePath) {
            paths.push(`"${options.attachedFilePath}"`);
        }

        let resolvedValue = text;
        if (paths.length > 0) {
            const pathsStr = paths.join('\n');
            if (resolvedValue.trim() !== '') {
                const sep = resolvedValue.endsWith('\n') ? '\n' : '\n\n';
                resolvedValue += `${sep}${pathsStr}`;
            } else {
                resolvedValue = pathsStr;
            }
        }
        resolvedValue = this._normalizeTerminalText(resolvedValue);

        const execute = options.execute ?? true;
        const focusTerminal = options.focusTerminal ?? true;
        const ensureTargetOpen = () => {
            if (!vscode.window.terminals.includes(terminal) || terminal.exitStatus !== undefined) {
                throw new Error(this._strings.terminalClosed);
            }
        };
        ensureTargetOpen();
        terminal.show(!focusTerminal && !execute);

        if (focusTerminal || execute) {
            await vscode.commands.executeCommand('workbench.action.terminal.focus');
        }

        ensureTargetOpen();
        const usesBracketedPaste = resolvedValue.includes('\n');
        const pasteStart = '\x1b[200~';
        const pasteEnd = '\x1b[201~';
        const terminalPayload = `${usesBracketedPaste ? pasteStart : ''}${resolvedValue}${usesBracketedPaste ? pasteEnd : ''}`;

        if (execute) {
            terminal.sendText(terminalPayload, false);
            await new Promise(resolve => setTimeout(resolve, 80));
            ensureTargetOpen();
            terminal.sendText('\r', false);
            return;
        }

        terminal.sendText(terminalPayload, false);
    }

    private _normalizeTerminalText(value: string) {
        return value
            .replace(/\r\n/g, '\n')
            .replace(/\r/g, '\n')
            .replace(/\t/g, '    ');
    }

    private _handleRequestPreviews(text: string) {
        const regexes = [
            /"([^"]+\.(?:png|jpe?g|gif|webp|bmp))"/gi,
            /'([^']+\.(?:png|jpe?g|gif|webp|bmp))'/gi,
            /(?:^|\s)([a-zA-Z]:\\[^\s"<>|?*]+\.(?:png|jpe?g|gif|webp|bmp))/gi,
            /(?:^|\s)((?:\/[^\s"<>|?*]+)+\.(?:png|jpe?g|gif|webp|bmp))/gi
        ];
        const extractedPaths = new Set<string>();
        for (const regex of regexes) {
            let match;
            while ((match = regex.exec(text)) !== null) {
                extractedPaths.add(match[1]);
            }
        }
        const previews: any[] = [];
        for (const p of extractedPaths) {
            try {
                if (fs.existsSync(p)) {
                    const buffer = fs.readFileSync(p);
                    const ext = path.extname(p).toLowerCase().substring(1) || 'png';
                    previews.push({ path: p, dataUri: `data:image/${ext};base64,${buffer.toString('base64')}` });
                }
            } catch (e) {}
        }
        this._view?.webview.postMessage({ type: 'updatePreviews', previews });
    }

    private async _handleSaveImage(base64: string, ext: string) {
        const timestamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
        const rand = crypto.randomBytes(4).toString('hex');
        const fileName = `capture_${timestamp}_${rand}.${ext === 'jpeg' ? 'jpg' : (ext || 'png')}`;
        const storageUri = await this._getStorageUri();
        const filePath = path.join(storageUri.fsPath, fileName);

        try {
            fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
            this._cleanupStoredImages(storageUri.fsPath);
            this._view?.webview.postMessage({ 
                type: 'imageSaved', 
                path: filePath, 
                dataUri: `data:image/${ext || 'png'};base64,${base64}` 
            });
        } catch (e) {
            vscode.window.showErrorMessage(this._strings.saveImageFailed);
        }
    }

    private _handleSelectImage() {
        vscode.window.showOpenDialog({
            canSelectMany: false,
            filters: { [this._strings.imageFilterLabel]: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }
        }).then(async uris => {
            if (uris && uris[0]) {
                const p = uris[0].fsPath;
                const buffer = fs.readFileSync(p);
                const ext = path.extname(p).toLowerCase().substring(1) || 'png';
                const timestamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
                const rand = crypto.randomBytes(4).toString('hex');
                const storageUri = await this._getStorageUri();
                const destPath = path.join(storageUri.fsPath, `select_${timestamp}_${rand}.${ext}`);

                try {
                    fs.copyFileSync(p, destPath);
                    this._cleanupStoredImages(storageUri.fsPath);
                    this._view?.webview.postMessage({ 
                        type: 'imageSaved', 
                        path: destPath, 
                        dataUri: `data:image/${ext};base64,${buffer.toString('base64')}` 
                    });
                } catch (e) {
                    vscode.window.showErrorMessage(this._strings.copyImageFailed);
                }
            }
        });
    }

    private _updateHtml() {
        if (!this._view) return;
        const rawHistory = this._context.globalState.get<any[]>('inputHistory', []) || [];
        const rawSnippets = this._context.globalState.get<any[]>('inputSnippets', []) || [];
        const unsentText = this._context.globalState.get<string>('unsentText', '') || '';
        const rawUnsentImages = this._context.globalState.get<any[]>('unsentImages', []) || [];
        const unsentHeight = this._context.globalState.get<string>('unsentHeight', '60px') || '60px';
        const unsentAttachFile = this._context.globalState.get<boolean>('unsentAttachFile', false);
        const unsentSelectedAi = this._context.globalState.get<string>('unsentSelectedAi', this._strings.aiSelectorDefaultLabel) || this._strings.aiSelectorDefaultLabel;
        const unsentSelectedAiId = this._context.globalState.get<string>('unsentSelectedAiId', '') || '';
        const unsentSelectedSnippet = this._context.globalState.get<string>('unsentSelectedSnippet', '') || '';

        const prepareImages = (imgs: any[]) => {
            if (!Array.isArray(imgs)) return [];
            return imgs.map(img => {
                const p = img.path || '';
                let dataUri = '';
                if (p && fs.existsSync(p)) {
                    const buffer = fs.readFileSync(p);
                    const ext = path.extname(p).toLowerCase().substring(1) || 'png';
                    dataUri = `data:image/${ext};base64,${buffer.toString('base64')}`;
                }
                return { path: p, dataUri: dataUri };
            }).filter(img => img.dataUri);
        };

        const initialHistory = rawHistory.map(item => ({
            text: item.text || '',
            images: prepareImages(item.images || [])
        }));
        const unsentImages = prepareImages(rawUnsentImages);
        this._view.webview.html = this._getHtmlForWebview(initialHistory, rawSnippets, unsentText, unsentImages, unsentHeight, unsentAttachFile, unsentSelectedAi, unsentSelectedAiId, unsentSelectedSnippet);
    }

    private _getHtmlForWebview(initialHistory: HistoryItem[], initialSnippets: SnippetItem[], unsentText: string, unsentImages: any[], unsentHeight: string, unsentAttachFile: boolean, unsentSelectedAi: string, unsentSelectedAiId: string, unsentSelectedSnippet: string) {
        const nonce = crypto.randomBytes(16).toString('base64');
        const webview = this._view!.webview;
        const strings = this._strings;
        const modelOptions = this._modelOptions;
        const escapeForScript = (obj: any) => JSON.stringify(obj).replace(/`/g, '\\`').replace(/\$/g, '\\$').replace(/</g, '\\u003c');
        const historyJson = escapeForScript(initialHistory);
        const snippetsJson = escapeForScript(initialSnippets);
        const unsentTextJson = escapeForScript(unsentText);
        const unsentImagesJson = escapeForScript(unsentImages);
        const unsentHeightJson = escapeForScript(unsentHeight);
        const unsentAttachFileJson = escapeForScript(unsentAttachFile);
        const unsentSelectedAiJson = escapeForScript(unsentSelectedAi);
        const unsentSelectedAiIdJson = escapeForScript(unsentSelectedAiId);
        const unsentSelectedSnippetJson = escapeForScript(unsentSelectedSnippet);
        const modelOptionsJson = escapeForScript(modelOptions);
        const stringsJson = escapeForScript(strings);
        const csp = `default-src 'none'; img-src ${webview.cspSource} https: data:; script-src 'nonce-${nonce}'; style-src ${webview.cspSource} 'unsafe-inline';`;

        return `<!DOCTYPE html>
            <html lang="${strings.htmlLang}">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta http-equiv="Content-Security-Policy" content="${csp}">
                <style nonce="${nonce}">
                    html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; }
                    body { display: flex; flex-direction: column; color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: 13px; position: relative; }
                    
                    ::-webkit-scrollbar { width: 10px; background: transparent !important; }
                    ::-webkit-scrollbar-track { background: transparent !important; border: none !important; }
                    ::-webkit-scrollbar-thumb { background: var(--vscode-scrollbarSlider-background); border-radius: 5px; border: 3px solid transparent; background-clip: padding-box; }
                    ::-webkit-scrollbar-thumb:hover { background: var(--vscode-scrollbarSlider-hoverBackground); background-clip: padding-box; }

                    textarea::-webkit-scrollbar { width: 10px; background-color: transparent !important; }
                    textarea::-webkit-scrollbar-track,
                    textarea::-webkit-scrollbar-track-piece,
                    textarea::-webkit-scrollbar-button,
                    textarea::-webkit-scrollbar-corner {
                        background-color: transparent !important;
                        border: none !important;
                        box-shadow: none !important;
                    }
                    textarea::-webkit-scrollbar-thumb { border: 3px solid transparent; }
                    textarea:focus::placeholder { color: transparent !important; }

                    .history-container { flex-grow: 1; display: flex; flex-direction: column; overflow: hidden; padding: 8px 8px 0 8px; }
                    
                    .tabs { display: flex; border-bottom: 1px solid var(--vscode-panel-border); margin-bottom: 4px; padding: 0 4px; }
                    .tab { font-size: 0.85em; color: var(--vscode-descriptionForeground, var(--vscode-foreground)); padding: 4px 12px; cursor: pointer; opacity: 0.6; user-select: none; }
                    .tab:hover { opacity: 0.9; }
                    .tab.active { opacity: 1; border-bottom: 1px solid var(--vscode-foreground); color: var(--vscode-foreground); font-weight: bold; margin-bottom: -1px; }

                    .history-list { flex-grow: 1; font-size: 12px; overflow-y: auto; }
                    .history-item-wrapper { display: flex; flex-direction: column; border-radius: 6px; margin-bottom: 2px; border: 1px solid transparent; }
                    .history-item-wrapper:hover { background: var(--vscode-list-hoverBackground); }
                    .history-item-wrapper.dragging { opacity: 0.45; }
                    .history-item-wrapper.drag-over { border-color: var(--vscode-textLink-foreground, #3794ff); background: var(--vscode-list-hoverBackground); }
                    .history-item-main { display: flex; align-items: center; gap: 4px; padding: 2px 0; min-width: 0; }
                    .history-item { padding: 4px 8px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1 1 auto; min-width: 0; }
                    .snippet-actions { display: flex; align-items: center; gap: 2px; flex: 0 0 auto; }
                    .delete-history-btn { cursor: pointer; opacity: 0.4; padding: 2px 10px; font-size: 1.5em; line-height: 1; transition: color 0.2s, opacity 0.2s; }
                    .delete-history-btn:hover { opacity: 1; color: var(--vscode-foreground); }
                    
                    .input-container { display: flex; flex-direction: column; flex-shrink: 0; padding: 8px 17px; }
                    .chat-input-box { display: flex; flex-direction: column; background: var(--vscode-input-background, #3c3c3c); border: 1px solid var(--vscode-input-border, #4a4a4a); border-radius: 18px; padding: 12px 8px; margin: 0; position: relative; }
                    
                    .preview-container { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px 0; min-height: 0; }
                    .preview-container:empty { display: none; }
                    .preview-item { position: relative; width: 50px; height: 50px; border-radius: 6px; overflow: hidden; border: 1px solid var(--vscode-panel-border); background-color: var(--vscode-editor-background); cursor: zoom-in; }
                    .preview-item img { width: 100%; height: 100%; object-fit: cover; }
                    
                    .delete-preview-btn { position: absolute; top: 2px; right: 2px; background: rgba(220, 220, 220, 0.9); color: #111; width: 20px; height: 20px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: bold; cursor: pointer; z-index: 10; transition: background-color 0.2s; box-shadow: 0 0 4px rgba(0,0,0,0.3); padding: 0; line-height: 1; }
                    .delete-preview-btn span { transform: translateY(-1px); }
                    .delete-preview-btn:hover { background: #fff; }
                    
                    textarea { flex-grow: 1; width: 100%; height: 60px; min-height: 60px; max-height: 380px; background: transparent; color: var(--vscode-input-foreground, #ffffff); border: none; padding: 0 4px; margin: 0 0 10px 0; box-sizing: border-box; resize: none; overflow-y: auto; word-wrap: break-word; word-break: break-all; white-space: pre-wrap; font-family: inherit; font-size: 13px; line-height: 1.5; outline: none !important; scrollbar-color: var(--vscode-scrollbarSlider-background) transparent; }
                    
                    .chat-input-actions { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 0; }
                    .actions-left { display: flex; align-items: center; gap: 4px; flex: 1 1 auto; min-width: 0; }
                    .icon-btn { background: transparent; border: none; color: var(--vscode-icon-foreground); cursor: pointer; display: flex; align-items: center; justify-content: center; border-radius: 50%; opacity: 0.8; transition: all 0.2s; padding: 0; margin: 0; width: 32px; height: 32px; box-sizing: border-box; }
                    .icon-btn:hover { background: var(--vscode-toolbar-hoverBackground); opacity: 1; }
                    .icon-btn svg { width: 18px; height: 18px; pointer-events: none; }
                    .icon-btn svg.icon-balanced { transform: scale(0.82); transform-origin: center; }
                    
                    .icon-btn.active-toggle { color: var(--vscode-textLink-foreground, #3794ff); opacity: 1; }
                    .icon-btn.active-toggle::after { content: ''; position: absolute; width: 4px; height: 4px; border-radius: 50%; background: currentColor; bottom: 2px; }
                    
                    .send-btn { background: #a9a9a9 !important; color: #454545 !important; width: 30px !important; height: 30px !important; flex: 0 0 auto; opacity: 1 !important; }
                    .send-btn:not(:disabled):hover { background: #b4b4b4 !important; }
                    .send-btn svg { width: 22px; height: 22px; pointer-events: none; }
                    .send-btn:disabled { opacity: 0.35 !important; cursor: default !important; }
                    
                    .modal { display: none; position: fixed; z-index: 1000; left: 0; top: 0; width: 100%; height: 100%; background-color: rgba(0,0,0,0.8); justify-content: center; align-items: center; cursor: zoom-out; }
                    .modal.show { display: flex; }
                    .modal img { max-width: 90%; max-height: 90%; object-fit: contain; border-radius: 4px; }
                    
                    .custom-tooltip { position: fixed; background: #252526; color: #cccccc; border: 1px solid #454545; padding: 4px 8px; border-radius: 6px; font-size: 12px; white-space: nowrap; pointer-events: none; z-index: 9999; opacity: 0; visibility: hidden; transition: opacity 0.1s ease-in-out, transform 0.1s ease-in-out; transform: translateY(4px); box-shadow: 0 4px 12px rgba(0,0,0,0.4); display: flex; align-items: center; gap: 6px; }
                    .custom-tooltip.show { opacity: 1; visibility: visible; transform: translateY(0); }
                    .kbd-badge { background: #007acc; color: #ffffff; padding: 2px 5px; border-radius: 4px; font-size: 10px; font-family: var(--vscode-editor-font-family); line-height: 1; }

                    .selector-group { display: flex; align-items: center; gap: 4px; margin-left: auto; min-width: 0; flex: 0 1 auto; }
                    .selector-container { position: relative; display: flex; align-items: center; min-width: 0; flex: 0 1 auto; }
                    .selector-pill { background: transparent; border: 1px solid transparent; color: var(--vscode-icon-foreground, var(--vscode-foreground)); border-radius: 50%; width: 32px; min-width: 32px; max-width: 32px; height: 32px; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.2s; opacity: 0.8; }
                    .selector-pill:hover { background: var(--vscode-toolbar-hoverBackground); border-color: var(--vscode-panel-border); opacity: 1; }
                    .selector-pill-label,
                    .selector-pill .chevron-icon { display: none; }
                    .selector-mode-icon { display: block; width: 18px; height: 18px; flex: 0 0 auto; }
                    .chevron-icon { width: 12px; height: 12px; opacity: 0.6; }
                    .selector-dropdown { position: absolute; bottom: 100%; left: 0; margin-bottom: 8px; background: var(--vscode-menu-background); color: var(--vscode-menu-foreground); border: 1px solid var(--vscode-menu-border); border-radius: 6px; box-shadow: 0 4px 12px rgba(0,0,0,0.4); display: none; flex-direction: column; width: auto; min-width: 120px; max-width: calc(100vw - 16px); z-index: 10000; overflow: hidden; padding: 4px 0; box-sizing: border-box; }
                    .selector-dropdown.show { display: flex; }
                    .selector-dropdown-item { display: block; width: calc(100% - 8px); max-width: calc(100% - 8px); min-width: 0; box-sizing: border-box; padding: 4px 8px; margin: 0 4px; cursor: pointer; font-size: 12px; transition: background 0.2s; border-radius: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                    .selector-dropdown-item:hover { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-foreground); }
                    .snippet-icon-btn { background: transparent; border: none; color: var(--vscode-descriptionForeground, var(--vscode-foreground)); width: 28px; height: 28px; padding: 0; margin: 0; display: flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0.75; transition: color 0.2s, opacity 0.2s, background 0.2s; border-radius: 6px; }
                    .snippet-icon-btn:hover { opacity: 1; color: var(--vscode-foreground); background: var(--vscode-toolbar-hoverBackground); }
                    .snippet-icon-btn.active { opacity: 1; color: var(--vscode-textLink-foreground, #3794ff); }
                    .snippet-icon-btn svg { width: 16px; height: 16px; display: block; }
                    .snippet-drag-handle { cursor: grab; }
                    .snippet-drag-handle:active { cursor: grabbing; }
                    .send-status { padding: 4px 12px; font-size: 12px; color: var(--vscode-descriptionForeground); }
                    .send-status.error { color: var(--vscode-errorForeground); }
                </style>
            </head>
            <body>
                <div class="history-container">
                    <div class="tabs">
                        <div class="tab active" id="tabHistory">${strings.historyTitle}</div>
                        <div class="tab" id="tabSnippets">${strings.snippetsTitle}</div>
                    </div>
                    <div id="historyList" class="history-list"></div>
                    <div id="snippetList" class="history-list" style="display: none;"></div>
                </div>
                <div class="input-container">
                    <div id="sendStatus" class="send-status" role="status" hidden></div>

                    <div class="chat-input-box">
                        <div id="previewContainer" class="preview-container"></div>
                        <textarea id="input" placeholder="${strings.inputPlaceholder}"></textarea>
                        <div class="chat-input-actions">
                            <div class="actions-left">
                                <button id="addBtn" class="icon-btn" data-tooltip='${strings.addImageTooltip}'>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                                        <path d="M12 5v14"></path>
                                        <path d="M5 12h14"></path>
                                    </svg>
                                </button>
                                <button id="attachFileBtn" class="icon-btn" style="position:relative;" data-tooltip='${strings.attachFileTooltip}'>
                                    <svg class="icon-balanced" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path>
                                        <polyline points="13 2 13 9 20 9"></polyline>
                                    </svg>
                                </button>
                                <button id="saveSnippetBtn" class="icon-btn" data-tooltip='${strings.saveSnippetTooltip}'>
                                    <svg class="icon-balanced" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                                    </svg>
                                </button>
                                <div class="selector-group">
                                    <div class="selector-container">
                                        <button id="aiSelectorBtn" class="selector-pill" data-tooltip='${strings.aiSelectorTooltip}'>
                                            <svg class="selector-mode-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                                <path d="M4 6h16v12H4z"></path>
                                                <path d="M8 10l2 2-2 2"></path>
                                                <path d="M12.5 14H16"></path>
                                            </svg>
                                            <span id="currentAiLabel" class="selector-pill-label">${unsentSelectedAi}</span>
                                            <svg class="chevron-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                                <polyline points="6 9 12 15 18 9"></polyline>
                                            </svg>
                                        </button>
                                        <div id="aiDropdown" class="selector-dropdown"></div>
                                    </div>
                                    <div id="snippetSelectorContainer" class="selector-container" style="display:none;">
                                        <button id="snippetSelectorBtn" class="selector-pill" data-tooltip='${strings.snippetSelectorTooltip}'>
                                            <svg class="selector-mode-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                                                <path d="M9 7h10"></path>
                                                <path d="M9 12h10"></path>
                                                <path d="M9 17h10"></path>
                                                <path d="M5 7h.01"></path>
                                                <path d="M5 12h.01"></path>
                                                <path d="M5 17h.01"></path>
                                            </svg>
                                            <span id="currentSnippetLabel" class="selector-pill-label">${strings.snippetSelectorDefaultLabel}</span>
                                            <svg class="chevron-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                                <polyline points="6 9 12 15 18 9"></polyline>
                                            </svg>
                                        </button>
                                        <div id="snippetDropdown" class="selector-dropdown"></div>
                                    </div>
                                </div>
                            </div>
                            <button id="sendBtn" class="icon-btn send-btn" data-tooltip='${strings.sendDisabledTooltip}' disabled>
                                <svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round">
                                    <line x1="12" y1="18" x2="12" y2="5.5"></line>
                                    <polyline points="6.5 10.5 12 5.5 17.5 10.5"></polyline>
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>
                <div id="imageModal" class="modal"><img id="modalImage" src="" /></div>
                <script nonce="${nonce}">
                    const customTooltip = document.createElement('div');
                    customTooltip.className = 'custom-tooltip';
                    document.body.appendChild(customTooltip);

                    const hideTooltip = () => {
                        customTooltip.classList.remove('show');
                        customTooltip.style.display = 'none';
                        customTooltip.innerHTML = '';
                    };

                    document.addEventListener('mouseover', e => {
                        const target = e.target.closest('[data-tooltip]');
                        if (target) {
                            customTooltip.style.display = 'flex';
                            customTooltip.innerHTML = target.getAttribute('data-tooltip');
                            const rect = target.getBoundingClientRect();
                            const ttRect = customTooltip.getBoundingClientRect();
                            let left = rect.left + (rect.width / 2) - (ttRect.width / 2);
                            if (left < 8) left = 8;
                            if (left + ttRect.width > window.innerWidth - 8) left = window.innerWidth - ttRect.width - 8;
                            let top = rect.top - ttRect.height - 8;
                            if (top < 8) top = rect.bottom + 8;
                            customTooltip.style.left = left + 'px';
                            customTooltip.style.top = top + 'px';
                            customTooltip.classList.add('show');
                        }
                    });
                    document.addEventListener('mouseout', () => hideTooltip());
                    document.addEventListener('mousedown', () => hideTooltip());
                    document.addEventListener('mouseup', () => hideTooltip());

                    const vscode = acquireVsCodeApi();
                    const input = document.getElementById('input');
                    const sendBtn = document.getElementById('sendBtn');
                    const sendStatus = document.getElementById('sendStatus');
                    let pendingSend = null;
                    let sendRequestId = 0;
                    const addBtn = document.getElementById('addBtn');
                    const attachFileBtn = document.getElementById('attachFileBtn');
                    const saveSnippetBtn = document.getElementById('saveSnippetBtn');
                    const historyList = document.getElementById('historyList');
                    const snippetList = document.getElementById('snippetList');
                    const tabHistory = document.getElementById('tabHistory');
                    const tabSnippets = document.getElementById('tabSnippets');
                    const previewContainer = document.getElementById('previewContainer');
                    const imageModal = document.getElementById('imageModal');
                    const modalImage = document.getElementById('modalImage');
                    const chatInputActions = document.querySelector('.chat-input-actions');
                    const aiSelectorBtn = document.getElementById('aiSelectorBtn');
                    const aiDropdown = document.getElementById('aiDropdown');
                    const currentAiLabel = document.getElementById('currentAiLabel');
                    const snippetSelectorContainer = document.getElementById('snippetSelectorContainer');
                    const snippetSelectorBtn = document.getElementById('snippetSelectorBtn');
                    const snippetDropdown = document.getElementById('snippetDropdown');
                    const currentSnippetLabel = document.getElementById('currentSnippetLabel');
                    const modelOptions = ${modelOptionsJson};
                    const modelOptionsById = new Map(modelOptions.map(option => [option.id, option]));

                    const previousState = vscode.getState() || { text: ${unsentTextJson}, pastedImages: ${unsentImagesJson}, height: ${unsentHeightJson}, attachFile: ${unsentAttachFileJson}, selectedAi: ${unsentSelectedAiJson}, selectedAiId: ${unsentSelectedAiIdJson}, selectedSnippet: ${unsentSelectedSnippetJson} };
                    const strings = ${stringsJson};
                    let history = ${historyJson};
                    let snippets = ${snippetsJson};
                    let pastedImages = previousState.pastedImages || [];
                    let isAttachFileEnabled = previousState.attachFile || false;
                    let selectedAi = previousState.selectedAi || strings.aiSelectorDefaultLabel;
                    let selectedAiId = previousState.selectedAiId || '';
                    let selectedSnippet = previousState.selectedSnippet || '';
                    let textPreviews = [];
                    let previewTimer = null;
                    let isImeComposing = false;
                    let draggedSnippetIndex = null;

                    input.value = previousState.text || '';
                    input.style.height = previousState.height || '60px';

                    function getSnippetLabel(text) {
                        const normalized = (text || '').replace(/\\s+/g, ' ').trim();
                        if (!normalized) {
                            return strings.snippetSelectorDefaultLabel;
                        }

                        const maxLength = 24;
                        return normalized.length > maxLength
                            ? normalized.slice(0, maxLength - 1) + '…'
                            : normalized;
                    }

                    function closeDropdowns() {
                        aiDropdown.classList.remove('show');
                        snippetDropdown.classList.remove('show');
                    }

                    function updateSelectorCompactMode() {
                        if (!chatInputActions) {
                            return;
                        }

                        document.body.classList.remove('compact-selectors');
                        const controls = [addBtn, attachFileBtn, saveSnippetBtn, aiSelectorBtn];
                        if (snippetSelectorContainer.style.display !== 'none') {
                            controls.push(snippetSelectorBtn);
                        }

                        const controlWidth = controls.reduce((sum, control) => sum + control.getBoundingClientRect().width, 0);
                        const controlGap = Math.max(controls.length - 1, 0) * 4;
                        const rowGap = 8;
                        const requiredWidth = controlWidth + sendBtn.getBoundingClientRect().width + controlGap + rowGap + 8;
                        const availableWidth = chatInputActions.clientWidth;
                        document.body.classList.toggle('compact-selectors', requiredWidth > availableWidth);
                    }

                    function positionDropdown(dropdown) {
                        const viewportPadding = 8;
                        dropdown.style.left = '0px';
                        dropdown.style.right = 'auto';

                        const rect = dropdown.getBoundingClientRect();
                        let offsetLeft = 0;

                        if (rect.right > window.innerWidth - viewportPadding) {
                            offsetLeft -= rect.right - (window.innerWidth - viewportPadding);
                        }

                        if (rect.left + offsetLeft < viewportPadding) {
                            offsetLeft += viewportPadding - (rect.left + offsetLeft);
                        }

                        dropdown.style.left = String(offsetLeft) + 'px';
                    }

                    function toggleDropdown(dropdown, otherDropdown) {
                        const shouldShow = !dropdown.classList.contains('show');
                        otherDropdown.classList.remove('show');
                        if (!shouldShow) {
                            dropdown.classList.remove('show');
                            return;
                        }

                        dropdown.classList.add('show');
                        requestAnimationFrame(() => positionDropdown(dropdown));
                    }

                    function renderModelDropdown() {
                        aiDropdown.innerHTML = modelOptions.map(option => \`
                            <div class="selector-dropdown-item" data-model-id="\${option.id}">\${option.label}</div>
                        \`).join('');
                    }

                    function renderSnippetDropdown() {
                        const selectorSnippets = snippets.filter(item => item.showInSelector);

                        if (selectorSnippets.length === 0) {
                            snippetSelectorContainer.style.display = 'none';
                            snippetDropdown.innerHTML = '';
                            currentSnippetLabel.textContent = strings.snippetSelectorDefaultLabel;
                            updateSelectorCompactMode();
                            return;
                        }

                        snippetSelectorContainer.style.display = 'flex';
                        currentSnippetLabel.textContent = strings.snippetSelectorDefaultLabel;
                        snippetDropdown.innerHTML = selectorSnippets.map(item => \`
                            <div class="selector-dropdown-item" data-snippet-text="\${encodeURIComponent(item.text)}">\${getSnippetLabel(item.text)}</div>
                        \`).join('');
                        updateSelectorCompactMode();
                    }

                    function updateModelSelectorUI() {
                        currentAiLabel.textContent = selectedAi;
                        renderSnippetDropdown();
                        updateSelectorCompactMode();
                    }

                    function insertSnippetText(text) {
                        const current = input.value;
                        input.value = current ? current + (current.endsWith(' ') || current.endsWith('\\n') ? '' : '\\n') + text : text;
                        updateTextareaHeight();
                        triggerPreviewUpdate();
                        saveState();
                        input.focus();
                    }

                    function selectSnippet(text, insertIntoInput = false) {
                        selectedSnippet = text || '';
                        renderSnippetDropdown();
                        saveState();

                        if (insertIntoInput && text) {
                            insertSnippetText(text);
                        }
                    }

                    aiSelectorBtn.onclick = (e) => {
                        e.stopPropagation();
                        toggleDropdown(aiDropdown, snippetDropdown);
                    };

                    snippetSelectorBtn.onclick = (e) => {
                        e.stopPropagation();
                        toggleDropdown(snippetDropdown, aiDropdown);
                    };

                    aiDropdown.addEventListener('click', (e) => {
                        const item = e.target.closest('[data-model-id]');
                        if (!item) return;

                        const selectedModel = modelOptionsById.get(item.getAttribute('data-model-id'));
                        if (!selectedModel) return;

                        selectedAi = selectedModel.label;
                        selectedAiId = selectedModel.id;
                        updateModelSelectorUI();
                        closeDropdowns();
                        saveState();

                        vscode.postMessage({
                            type: 'sendText',
                            text: selectedModel.launchCommand,
                            execute: true,
                            focusTerminal: true
                        });
                    });

                    snippetDropdown.addEventListener('click', (e) => {
                        const item = e.target.closest('[data-snippet-text]');
                        if (!item) return;

                        const snippetText = decodeURIComponent(item.getAttribute('data-snippet-text'));
                        const snippet = snippets.find(entry => entry.text === snippetText);
                        if (!snippet) return;

                        closeDropdowns();
                        selectedSnippet = '';
                        renderSnippetDropdown();
                        saveState();
                        vscode.postMessage({
                            type: 'sendText',
                            text: snippet.text,
                            execute: true,
                            focusTerminal: true
                        });
                    });

                    window.addEventListener('click', () => {
                        closeDropdowns();
                    });

                    window.addEventListener('resize', () => {
                        updateSelectorCompactMode();
                        if (aiDropdown.classList.contains('show')) {
                            positionDropdown(aiDropdown);
                        }
                        if (snippetDropdown.classList.contains('show')) {
                            positionDropdown(snippetDropdown);
                        }
                    });

                    imageModal.onclick = () => imageModal.classList.remove('show');

                    tabHistory.onclick = () => {
                        tabHistory.classList.add('active'); tabSnippets.classList.remove('active');
                        historyList.style.display = 'block'; snippetList.style.display = 'none';
                    };
                    tabSnippets.onclick = () => {
                        tabSnippets.classList.add('active'); tabHistory.classList.remove('active');
                        snippetList.style.display = 'block'; historyList.style.display = 'none';
                    };

                    function updateAttachFileUI() {
                        if (isAttachFileEnabled) {
                            attachFileBtn.classList.add('active-toggle');
                        } else {
                            attachFileBtn.classList.remove('active-toggle');
                        }
                    }
                    updateAttachFileUI();
                    updateSelectorCompactMode();

                    attachFileBtn.onclick = () => {
                        isAttachFileEnabled = !isAttachFileEnabled;
                        updateAttachFileUI();
                        saveState();
                    };

                    function saveState() {
                        const state = { text: input.value, pastedImages, height: input.style.height, attachFile: isAttachFileEnabled, selectedAi, selectedAiId, selectedSnippet };
                        vscode.setState(state);
                        vscode.postMessage({ type: 'updateUnsent', text: state.text, images: state.pastedImages, height: state.height, attachFile: state.attachFile, selectedAi, selectedAiId, selectedSnippet });
                        updateSendButton();
                    }
                    function updateSendButton() { 
                        const canSend = input.value.trim().length > 0 || pastedImages.length > 0 || isAttachFileEnabled;
                        sendBtn.disabled = !canSend || !!pendingSend;
                        const tooltipText = canSend ? strings.sendReadyTooltip : strings.sendDisabledTooltip;
                        sendBtn.setAttribute('data-tooltip', tooltipText);
                        sendBtn.title = tooltipText;
                    }
                    function triggerPreviewUpdate() {
                        if (previewTimer) clearTimeout(previewTimer);
                        previewTimer = setTimeout(() => vscode.postMessage({ type: 'requestPreviews', text: input.value }), 300);
                    }
                    function updateHistoryUI() {
                        historyList.innerHTML = '';
                        history.forEach((item, index) => {
                            const wrapper = document.createElement('div');
                            wrapper.className = 'history-item-wrapper';
                            const main = document.createElement('div');
                            main.className = 'history-item-main';
                            const content = document.createElement('div');
                            content.className = 'history-item';
                            content.textContent = item.text || (item.images?.length ? strings.imageOnlyHistory : '');
                            content.onclick = () => {
                                input.value = item.text || '';
                                pastedImages = JSON.parse(JSON.stringify(item.images || []));
                                updateTextareaHeight();
                                renderPreviews();
                                saveState();
                                input.focus();
                            };
                            const delBtn = document.createElement('div');
                            delBtn.className = 'delete-history-btn';
                            delBtn.setAttribute('data-tooltip', strings.deleteHistoryTooltip);
                            delBtn.innerHTML = '&times;';
                            delBtn.onclick = (e) => {
                                e.stopPropagation();
                                history.splice(index, 1);
                                updateHistoryUI();
                                vscode.postMessage({ type: 'updateHistory', history });
                            };
                            main.appendChild(content); main.appendChild(delBtn);
                            wrapper.appendChild(main);
                            historyList.appendChild(wrapper);
                        });
                    }

                    function updateSnippetUI() {
                        snippetList.innerHTML = '';
                        snippets.forEach((item, index) => {
                            const wrapper = document.createElement('div');
                            wrapper.className = 'history-item-wrapper';
                            wrapper.draggable = true;
                            const main = document.createElement('div');
                            main.className = 'history-item-main';
                            
                            const content = document.createElement('div');
                            content.className = 'history-item';
                            content.textContent = item.text;
                            content.setAttribute('data-tooltip', strings.insertSnippetTooltip);
                            content.onclick = () => {
                                selectSnippet(item.text, true);
                            };
                            
                            const dragBtn = document.createElement('button');
                            dragBtn.className = 'snippet-icon-btn snippet-drag-handle';
                            dragBtn.setAttribute('data-tooltip', strings.reorderSnippetTooltip);
                            dragBtn.type = 'button';
                            dragBtn.tabIndex = -1;
                            dragBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 6h.01"></path><path d="M9 12h.01"></path><path d="M9 18h.01"></path><path d="M15 6h.01"></path><path d="M15 12h.01"></path><path d="M15 18h.01"></path></svg>';
                            const delBtn = document.createElement('button');
                            delBtn.className = 'snippet-icon-btn';
                            delBtn.setAttribute('data-tooltip', strings.deleteSnippetTooltip);
                            delBtn.type = 'button';
                            delBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12"></path><path d="M18 6L6 18"></path></svg>';
                            const selectorBtn = document.createElement('button');
                            selectorBtn.className = 'snippet-icon-btn';
                            selectorBtn.setAttribute('data-tooltip', item.showInSelector ? strings.removeSnippetFromSelectorTooltip : strings.addSnippetToSelectorTooltip);
                            selectorBtn.type = 'button';
                            selectorBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7h10"></path><path d="M9 12h10"></path><path d="M9 17h10"></path><path d="M5 7h.01"></path><path d="M5 12h.01"></path><path d="M5 17h.01"></path></svg>';
                            if (item.showInSelector) {
                                selectorBtn.classList.add('active');
                            }
                            selectorBtn.onclick = (e) => {
                                e.stopPropagation();
                                item.showInSelector = !item.showInSelector;
                                if (!item.showInSelector && selectedSnippet === item.text) {
                                    selectedSnippet = '';
                                }
                                updateSnippetUI();
                                saveState();
                                vscode.postMessage({ type: 'updateSnippets', snippets });
                            };
                            delBtn.onclick = (e) => {
                                e.stopPropagation();
                                snippets.splice(index, 1);
                                if (selectedSnippet === item.text) {
                                    selectedSnippet = '';
                                }
                                updateSnippetUI();
                                vscode.postMessage({ type: 'updateSnippets', snippets });
                            };
                            
                            const actions = document.createElement('div');
                            actions.className = 'snippet-actions';
                            actions.appendChild(dragBtn);
                            actions.appendChild(selectorBtn);
                            actions.appendChild(delBtn);
                            main.appendChild(content);
                            main.appendChild(actions);
                            wrapper.appendChild(main);
                            wrapper.addEventListener('dragstart', (e) => {
                                draggedSnippetIndex = index;
                                wrapper.classList.add('dragging');
                                if (e.dataTransfer) {
                                    e.dataTransfer.effectAllowed = 'move';
                                    e.dataTransfer.setData('text/plain', String(index));
                                }
                            });
                            wrapper.addEventListener('dragenter', (e) => {
                                e.preventDefault();
                                if (draggedSnippetIndex !== null && draggedSnippetIndex !== index) {
                                    wrapper.classList.add('drag-over');
                                }
                            });
                            wrapper.addEventListener('dragover', (e) => {
                                e.preventDefault();
                                if (e.dataTransfer) {
                                    e.dataTransfer.dropEffect = 'move';
                                }
                                if (draggedSnippetIndex !== null && draggedSnippetIndex !== index) {
                                    wrapper.classList.add('drag-over');
                                }
                            });
                            wrapper.addEventListener('dragleave', (e) => {
                                if (!wrapper.contains(e.relatedTarget)) {
                                    wrapper.classList.remove('drag-over');
                                }
                            });
                            wrapper.addEventListener('drop', (e) => {
                                e.preventDefault();
                                wrapper.classList.remove('drag-over');
                                if (draggedSnippetIndex === null || draggedSnippetIndex === index) {
                                    return;
                                }
                                const [movedSnippet] = snippets.splice(draggedSnippetIndex, 1);
                                snippets.splice(index, 0, movedSnippet);
                                draggedSnippetIndex = null;
                                updateSnippetUI();
                                saveState();
                                vscode.postMessage({ type: 'updateSnippets', snippets });
                            });
                            wrapper.addEventListener('dragend', () => {
                                draggedSnippetIndex = null;
                                document.querySelectorAll('.history-item-wrapper.dragging, .history-item-wrapper.drag-over').forEach(el => {
                                    el.classList.remove('dragging', 'drag-over');
                                });
                            });
                            snippetList.appendChild(wrapper);
                        });
                        renderSnippetDropdown();
                    }

                    saveSnippetBtn.onclick = () => {
                        const text = input.value.trim();
                        if (text && !snippets.find(s => s.text === text)) {
                            snippets.unshift({ text, showInSelector: false });
                            updateSnippetUI();
                            saveState();
                            vscode.postMessage({ type: 'updateSnippets', snippets });
                            tabSnippets.click();
                        }
                    };

                    function renderPreviews() {
                        hideTooltip();
                        previewContainer.innerHTML = '';
                        const all = [...textPreviews.map(p => ({...p, isPasted: false})), ...pastedImages.map((p, i) => ({...p, isPasted: true, index: i}))];
                        all.forEach(p => {
                            const item = document.createElement('div');
                            item.className = 'preview-item';
                            const img = document.createElement('img');
                            img.src = p.dataUri;
                            img.onclick = (e) => { 
                                e.stopPropagation();
                                modalImage.src = p.dataUri; 
                                imageModal.classList.add('show'); 
                            };
                            item.appendChild(img);
                            if (p.isPasted) {
                                const del = document.createElement('div');
                                del.className = 'delete-preview-btn'; 
                                del.setAttribute('data-tooltip', strings.removeImageTooltip);
                                del.innerHTML = '<span>×</span>';
                                del.onclick = (e) => { e.stopPropagation(); pastedImages.splice(p.index, 1); saveState(); renderPreviews(); };
                                item.appendChild(del);
                            }
                            previewContainer.appendChild(item);
                        });
                        updateSendButton();
                    }
                    function updateTextareaHeight() {
                        input.style.height = 'auto';
                        const newHeight = Math.max(60, Math.min(input.scrollHeight, 380)) + 'px';
                        input.style.height = newHeight;
                        saveState();
                    }
                    input.oninput = () => { updateTextareaHeight(); triggerPreviewUpdate(); saveState(); };

                    function canSendCurrentValue() {
                        return input.value.trim().length > 0 || pastedImages.length > 0 || isAttachFileEnabled;
                    }

                    function isPlainEnter(e) {
                        const isEnterKey = e.key === 'Enter' || e.code === 'Enter' || e.keyCode === 13;
                        return isEnterKey && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
                    }

                    input.addEventListener('compositionstart', () => { isImeComposing = true; });
                    input.addEventListener('compositionend', () => { isImeComposing = false; });

                    input.addEventListener('keydown', (e) => {
                        if (!isPlainEnter(e)) return;
                        if (isImeComposing || e.isComposing || e.keyCode === 229) return;
                        if (!canSendCurrentValue()) {
                            e.preventDefault(); e.stopPropagation();
                            return;
                        }
                        e.preventDefault(); e.stopPropagation();
                        send({ execute: true, focusTerminal: true });
                    });

                    function currentDraft() {
                        return JSON.stringify({ text: input.value, images: pastedImages, attachFile: isAttachFileEnabled });
                    }
                    function send(options = { execute: true, focusTerminal: true }) {
                        if (pendingSend || !canSendCurrentValue()) return;
                        const requestId = String(++sendRequestId);
                        pendingSend = { requestId, text: input.value, images: JSON.parse(JSON.stringify(pastedImages)), draft: currentDraft() };
                        sendStatus.hidden = false;
                        sendStatus.classList.remove('error');
                        sendStatus.textContent = strings.sending;
                        updateSendButton();
                        vscode.postMessage({
                            type: 'sendText', requestId,
                            text: pendingSend.text,
                            images: pendingSend.images.map(p => p.path),
                            execute: options.execute,
                            focusTerminal: options.focusTerminal,
                            attachFile: isAttachFileEnabled
                        });
                    }
                    window.onmessage = (e) => {
                        const m = e.data;
                        if (m.type === 'updatePreviews') { textPreviews = m.previews; renderPreviews(); }
                        else if (m.type === 'imageSaved') { pastedImages.push({ path: m.path, dataUri: m.dataUri }); renderPreviews(); saveState(); }
                        else if (m.type === 'sendResult' && pendingSend && m.requestId === pendingSend.requestId) {
                            const sent = pendingSend;
                            pendingSend = null;
                            if (m.success) {
                                const newItem = { text: sent.text, images: sent.images };
                                if (!history[0] || history[0].text !== sent.text || JSON.stringify(history[0].images) !== JSON.stringify(newItem.images)) {
                                    history.unshift(newItem);
                                    if (history.length > 30) history.pop();
                                    updateHistoryUI();
                                    vscode.postMessage({ type: 'updateHistory', history });
                                }
                                // 待機中に編集された内容や追加画像は消さない。
                                if (currentDraft() === sent.draft) {
                                    input.value = ''; input.style.height = '60px'; pastedImages = [];
                                    isAttachFileEnabled = false;
                                    updateAttachFileUI();
                                }
                                sendStatus.hidden = true;
                            } else {
                                sendStatus.hidden = false;
                                sendStatus.classList.add('error');
                                sendStatus.textContent = strings.sendFailed;
                            }
                            renderPreviews(); saveState(); triggerPreviewUpdate();
                        }
                    };
                    input.onpaste = (e) => {
                        const items = (e.clipboardData || window.clipboardData).items;
                        for (const item of items) {
                            if (item.type.indexOf('image') !== -1) {
                                const blob = item.getAsFile();
                                const reader = new FileReader();
                                reader.onload = (ev) => vscode.postMessage({ type: 'saveImage', base64: ev.target.result.split(',')[1], ext: item.type.split('/')[1] });
                                reader.readAsDataURL(blob);
                            }
                        }
                    };
                    
                    sendBtn.onclick = () => send({ execute: true, focusTerminal: true });
                    addBtn.onclick = () => vscode.postMessage({ type: 'selectImage' });
                    renderModelDropdown();
                    updateModelSelectorUI();
                    updateHistoryUI(); updateSnippetUI(); renderPreviews(); updateTextareaHeight(); triggerPreviewUpdate(); input.focus();
                </script>
            </body>
            </html>`;
    }
}

export function deactivate() {}

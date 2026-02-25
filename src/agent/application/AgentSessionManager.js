"use strict";
/**
 * AgentSessionManager - Orchestrates agent session lifecycle
 *
 * Integrates core components:
 * - Workspace instruction loading
 * - Tool registry (custom tools)
 * - Tracing instrumentation
 * - Event coordination
 *
 * @example
 * ```typescript
 * const manager = new AgentSessionManager(
 *   copilotClient,
 *   toolRegistry,
 *   workspaceInstructionLoader,
 *   toolExecutor,
 *   logger,
 *   tracer,
 *   eventBus,
 *   workspaceRoot,
 *   instructionFiles,
 *   skillDirectories,
 *   excludedTools
 * );
 *
 * await manager.initialize({ model: 'gpt-4' });
 * await manager.start();
 * const response = await manager.sendMessage('Hello');
 * await manager.stop();
 * ```
 */
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentSessionManager = void 0;
var SessionId_js_1 = require("../domain/value-objects/SessionId.js");
var ConversationHistory_js_1 = require("../domain/value-objects/ConversationHistory.js");
var SessionTranscript_js_1 = require("../domain/value-objects/SessionTranscript.js");
var Result_js_1 = require("../../core/types/Result.js");
var SessionError_js_1 = require("../../core/errors/SessionError.js");
var ToolExecutionError_js_1 = require("../../core/errors/ToolExecutionError.js");
var fs = require("fs/promises");
var path = require("path");
/**
 /**
 * Agent session manager implementation
 *
 * Orchestrates initialization, startup, and shutdown of agent session
 * with all Phase 1 components.
 */
var AgentSessionManager = /** @class */ (function () {
    function AgentSessionManager(copilotClient, toolRegistry, workspaceInstructionLoader, toolExecutor, logger, tracer, eventBus, workspaceRoot, instructionFiles, skillDirectories, excludedTools, mcpServers, messageBroker) {
        this.copilotClient = copilotClient;
        this.toolRegistry = toolRegistry;
        this.workspaceInstructionLoader = workspaceInstructionLoader;
        this.toolExecutor = toolExecutor;
        this.logger = logger;
        this.tracer = tracer;
        this.eventBus = eventBus;
        this.workspaceRoot = workspaceRoot;
        this.instructionFiles = instructionFiles;
        this.skillDirectories = skillDirectories;
        this.excludedTools = excludedTools;
        this.mcpServers = mcpServers;
        this.messageBroker = messageBroker;
        this.running = false;
        this.initialized = false;
        this.asyncResponseCallbacks = [];
        this.processingLock = false;
        this.hasRealtimeTranscript = false; // True when SDK callback handles transcript
        this.messageQueue = [];
        this.pendingBrokerMessages = [];
        this.copilotSessionId = null;
        this.sessionId = SessionId_js_1.SessionId.create();
        this.history = ConversationHistory_js_1.ConversationHistory.empty();
        this.transcript = SessionTranscript_js_1.SessionTranscript.empty();
        this.logger.debug('AgentSessionManager constructed');
        // Self-register with MessageBroker if available at construction time
        this.setupMessageBrokerSubscription();
    }
    /**
     * Set (or replace) the MessageBroker and subscribe for incoming messages.
     * Called by composition when the communication layer is registered after
     * the session manager.
     */
    AgentSessionManager.prototype.setMessageBroker = function (broker) {
        this.messageBroker = broker;
        this.setupMessageBrokerSubscription();
        this.logger.info('MessageBroker subscription set up for main agent');
    };
    /**
   * Subscribe to MessageBroker as 'main' agent.
   * Any message sent to 'main' (sub-agent completions, external events, etc.)
   * will be injected into this session as a new agent turn.
   */
    AgentSessionManager.prototype.setupMessageBrokerSubscription = function () {
        var _this = this;
        if (!this.messageBroker)
            return;
        this.messageBroker.subscribe('main', function (message) {
            _this.logger.info('MessageBroker message received', {
                from: message.from,
                type: message.type,
                processingLock: _this.processingLock,
            });
            if (_this.processingLock) {
                // Agent is busy (in tool loop) — queue for delivery after tools return
                _this.pendingBrokerMessages.push(message);
                _this.logger.debug('MessageBroker message queued (agent busy)', {
                    from: message.from,
                    type: message.type,
                    queueSize: _this.pendingBrokerMessages.length,
                });
            }
            else {
                // Agent is idle — wake it up with injected message
                var source_1 = message.from || 'unknown';
                var label = message.type === 'completion' ? '✅' : message.type === 'notification' ? '🔔' : '📨';
                var content = "".concat(label, " ").concat(message.content);
                _this.injectMessage(content, source_1).catch(function (err) {
                    _this.logger.warn('Failed to inject message from MessageBroker', {
                        source: source_1,
                        type: message.type,
                        error: err.message,
                    });
                });
            }
        });
        this.logger.debug('Subscribed to MessageBroker as main agent');
    };
    /**
     * Drain pending broker messages (called after tool execution in the tool loop).
     */
    AgentSessionManager.prototype.drainPendingMessages = function () {
        if (this.pendingBrokerMessages.length === 0)
            return [];
        var messages = __spreadArray([], this.pendingBrokerMessages, true);
        this.pendingBrokerMessages = [];
        return messages;
    };
    /**
     * Initialize agent session with workspace instructions
     *
     * Orchestrates:
     * 1. Workspace instruction loading
     * 2. Tool registry inspection
     * 3. System message preparation
     */
    AgentSessionManager.prototype.initialize = function (config) {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.tracer.span('AgentSessionManager.initialize', function (span) { return __awaiter(_this, void 0, void 0, function () {
                            var error, workspaceInstructions, systemPrompt, toolsResult, customToolCount, error_1;
                            var _a, _b, _c, _d, _e;
                            return __generator(this, function (_f) {
                                switch (_f.label) {
                                    case 0:
                                        _f.trys.push([0, 5, , 7]);
                                        if (this.initialized) {
                                            error = new Error('Agent session already initialized');
                                            this.logger.warn('Attempted to initialize already-initialized session');
                                            span.setStatus('error', error.message);
                                            return [2 /*return*/, Result_js_1.Result.fail(error)];
                                        }
                                        this.config = config;
                                        span.setAttribute('agent.model', config.model);
                                        span.setAttribute('agent.tracing.enabled', (_a = config.enableTracing) !== null && _a !== void 0 ? _a : false);
                                        this.logger.info('Initializing agent session', {
                                            model: config.model,
                                            tracing: config.enableTracing,
                                        });
                                        // Publish initializing event
                                        return [4 /*yield*/, this.eventBus.publish({
                                                eventName: 'agent.initializing',
                                                occurredAt: new Date(),
                                                payload: {
                                                    model: config.model,
                                                },
                                            })];
                                    case 1:
                                        // Publish initializing event
                                        _f.sent();
                                        return [4 /*yield*/, this.workspaceInstructionLoader.loadInstructions(this.workspaceRoot, this.instructionFiles)];
                                    case 2:
                                        workspaceInstructions = _f.sent();
                                        systemPrompt = config.systemPrompt
                                            ? [config.systemPrompt, workspaceInstructions].filter(Boolean).join('\n\n')
                                            : workspaceInstructions;
                                        if (!this.config.systemPrompt) {
                                            this.config.systemPrompt = systemPrompt;
                                        }
                                        else if (workspaceInstructions) {
                                            this.config.systemPrompt = [this.config.systemPrompt, workspaceInstructions]
                                                .filter(Boolean)
                                                .join('\n\n');
                                        }
                                        span.setAttribute('system_prompt.length', (_c = (_b = this.config.systemPrompt) === null || _b === void 0 ? void 0 : _b.length) !== null && _c !== void 0 ? _c : 0);
                                        this.logger.info('Workspace instructions loaded', {
                                            length: (_e = (_d = this.config.systemPrompt) === null || _d === void 0 ? void 0 : _d.length) !== null && _e !== void 0 ? _e : 0,
                                        });
                                        return [4 /*yield*/, this.toolRegistry.list()];
                                    case 3:
                                        toolsResult = _f.sent();
                                        customToolCount = toolsResult.isSuccess() ? toolsResult.getValue().length : 0;
                                        span.setAttribute('tools.custom.count', customToolCount);
                                        // Mark as initialized
                                        this.initialized = true;
                                        return [4 /*yield*/, this.eventBus.publish({
                                                eventName: 'agent.initialized',
                                                occurredAt: new Date(),
                                                payload: {
                                                    tools: customToolCount,
                                                },
                                            })];
                                    case 4:
                                        _f.sent();
                                        span.setStatus('ok');
                                        this.logger.info('Agent session initialized successfully', {
                                            tools: customToolCount,
                                        });
                                        return [2 /*return*/, Result_js_1.Result.ok(undefined)];
                                    case 5:
                                        error_1 = _f.sent();
                                        this.logger.error('Agent session initialization failed', error_1);
                                        return [4 /*yield*/, this.eventBus.publish({
                                                eventName: 'agent.init_failed',
                                                occurredAt: new Date(),
                                                payload: {
                                                    reason: 'unexpected_error',
                                                    error: error_1.message,
                                                },
                                            })];
                                    case 6:
                                        _f.sent();
                                        span.setStatus('error', error_1.message);
                                        return [2 /*return*/, Result_js_1.Result.fail(error_1)];
                                    case 7: return [2 /*return*/];
                                }
                            });
                        }); })];
                    case 1: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * Start agent session (begin accepting requests)
     *
     * Creates underlying Copilot SDK session with built system prompt.
     */
    AgentSessionManager.prototype.start = function () {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.tracer.span('AgentSessionManager.start', function (span) { return __awaiter(_this, void 0, void 0, function () {
                            var error, skillDirectories, excludedTools, sessionConfig, persistedSessionId, result, error_2;
                            var _this = this;
                            return __generator(this, function (_a) {
                                switch (_a.label) {
                                    case 0:
                                        _a.trys.push([0, 8, , 9]);
                                        if (this.running) {
                                            span.addEvent('already_running');
                                            this.logger.warn('Agent session already running');
                                            return [2 /*return*/, Result_js_1.Result.ok(undefined)];
                                        }
                                        if (!this.initialized) {
                                            error = new Error('Agent session not initialized. Call initialize() first.');
                                            span.setStatus('error', error.message);
                                            this.logger.error('Attempted to start uninitialized session', error);
                                            return [2 /*return*/, Result_js_1.Result.fail(error)];
                                        }
                                        this.logger.info('Starting agent session', {
                                            sessionId: this.sessionId.toString(),
                                            model: this.config.model,
                                        });
                                        skillDirectories = __spreadArray([
                                            this.resolveWorkspaceSkillsDir()
                                        ], this.skillDirectories, true).filter(Boolean);
                                        excludedTools = Array.from(new Set(__spreadArray(['bash'], this.excludedTools, true)));
                                        sessionConfig = {
                                            model: this.config.model,
                                            temperature: this.config.temperature,
                                            maxTokens: this.config.maxTokens,
                                            messageTimeout: 180000,
                                            systemPrompt: this.config.systemPrompt,
                                            workingDirectory: this.workspaceRoot,
                                            skillDirectories: skillDirectories,
                                            excludedTools: excludedTools,
                                            mcpServers: this.buildMcpServersConfig(),
                                            infiniteSessions: {
                                                enabled: true,
                                                backgroundCompactionThreshold: 0.8,
                                                bufferExhaustionThreshold: 0.95,
                                            },
                                        };
                                        return [4 /*yield*/, this.loadPersistedSessionId()];
                                    case 1:
                                        persistedSessionId = _a.sent();
                                        result = void 0;
                                        if (!persistedSessionId) return [3 /*break*/, 3];
                                        this.logger.info('Attempting to resume previous session', {
                                            persistedSessionId: persistedSessionId,
                                        });
                                        return [4 /*yield*/, this.copilotClient.resumeSession(persistedSessionId, sessionConfig)];
                                    case 2:
                                        result = _a.sent();
                                        if (result.isFailure()) {
                                            this.logger.warn('Failed to resume previous session, creating new', {
                                                error: result.getError().message,
                                            });
                                        }
                                        _a.label = 3;
                                    case 3:
                                        if (!(!result || result.isFailure())) return [3 /*break*/, 5];
                                        return [4 /*yield*/, this.copilotClient.createSession(sessionConfig)];
                                    case 4:
                                        result = _a.sent();
                                        _a.label = 5;
                                    case 5:
                                        if (result.isFailure()) {
                                            this.logger.error('Failed to create Copilot session', result.getError(), {
                                                sessionId: this.sessionId.toString(),
                                            });
                                            span.setStatus('error', result.getError().message);
                                            return [2 /*return*/, Result_js_1.Result.fail(result.getError())];
                                        }
                                        this.copilotSessionId = result.getValue();
                                        this.running = true;
                                        return [4 /*yield*/, this.persistSessionId(this.copilotSessionId)];
                                    case 6:
                                        _a.sent();
                                        if (typeof this.copilotClient.registerTranscriptCallback === 'function') {
                                            this.copilotClient.registerTranscriptCallback(this.copilotSessionId, function (event) {
                                                _this.transcript = _this.transcript.append(event);
                                                _this.logger.debug('Transcript event captured via SDK callback', {
                                                    type: event.type,
                                                    transcriptLength: _this.transcript.length,
                                                });
                                            });
                                            this.logger.info('Real-time transcript callback registered', {
                                                copilotSessionId: this.copilotSessionId,
                                            });
                                            this.hasRealtimeTranscript = true;
                                        }
                                        return [4 /*yield*/, this.eventBus.publish({
                                                eventName: 'agent.started',
                                                occurredAt: new Date(),
                                                payload: {
                                                    model: this.config.model,
                                                },
                                            })];
                                    case 7:
                                        _a.sent();
                                        span.setAttribute('copilotSessionId', this.copilotSessionId);
                                        span.addEvent('agent.started');
                                        span.setStatus('ok');
                                        this.logger.info('Agent session started successfully', {
                                            sessionId: this.sessionId.toString(),
                                            copilotSessionId: this.copilotSessionId,
                                        });
                                        return [2 /*return*/, Result_js_1.Result.ok(undefined)];
                                    case 8:
                                        error_2 = _a.sent();
                                        this.running = false;
                                        this.logger.error('Failed to start agent session', error_2);
                                        span.setStatus('error', error_2.message);
                                        return [2 /*return*/, Result_js_1.Result.fail(error_2)];
                                    case 9: return [2 /*return*/];
                                }
                            });
                        }); })];
                    case 1: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * Execute a tool
     *
     * @param toolName - Tool name
     * @param args - Tool arguments
     * @returns Tool execution result
     */
    AgentSessionManager.prototype.executeTool = function (toolName, args) {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.tracer.span('AgentSessionManager.executeTool', function (span) { return __awaiter(_this, void 0, void 0, function () {
                            var error, result, executionResult, error_3;
                            return __generator(this, function (_a) {
                                switch (_a.label) {
                                    case 0:
                                        _a.trys.push([0, 2, , 3]);
                                        span.setAttribute('tool.name', toolName);
                                        if (!this.running) {
                                            error = new SessionError_js_1.SessionError('unknown', 'Cannot execute tool: agent session not running');
                                            span.setStatus('error', error.message);
                                            return [2 /*return*/, Result_js_1.Result.fail(error)];
                                        }
                                        return [4 /*yield*/, this.toolExecutor.execute(toolName, args)];
                                    case 1:
                                        result = _a.sent();
                                        if (result.isSuccess()) {
                                            executionResult = result.getValue();
                                            span.setAttribute('tool.success', executionResult.success);
                                            span.setAttribute('tool.duration_ms', executionResult.durationMs);
                                            return [2 /*return*/, Result_js_1.Result.ok(executionResult.output)];
                                        }
                                        else {
                                            return [2 /*return*/, Result_js_1.Result.fail(result.getError())];
                                        }
                                        return [3 /*break*/, 3];
                                    case 2:
                                        error_3 = _a.sent();
                                        span.setStatus('error', error_3.message);
                                        return [2 /*return*/, Result_js_1.Result.fail(new ToolExecutionError_js_1.ToolExecutionError(toolName, args, error_3.message, error_3))];
                                    case 3: return [2 /*return*/];
                                }
                            });
                        }); })];
                    case 1: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * Get available tools
     */
    AgentSessionManager.prototype.getAvailableTools = function () {
        return __awaiter(this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.toolExecutor.getAvailableTools()];
                    case 1: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * Stop agent session gracefully
     */
    AgentSessionManager.prototype.stop = function () {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.tracer.span('AgentSessionManager.stop', function (span) { return __awaiter(_this, void 0, void 0, function () {
                            var errors, closeResult, error, error_4, error_5, error_6;
                            return __generator(this, function (_a) {
                                switch (_a.label) {
                                    case 0:
                                        _a.trys.push([0, 9, , 10]);
                                        if (!this.running) {
                                            span.addEvent('not_running');
                                            this.logger.debug('Agent session already stopped');
                                            return [2 /*return*/, Result_js_1.Result.ok(undefined)];
                                        }
                                        this.logger.info('Stopping agent session gracefully');
                                        span.addEvent('shutdown.started');
                                        errors = [];
                                        // 1. Mark as stopping (prevent new operations)
                                        this.running = false;
                                        span.addEvent('shutdown.marked_stopped');
                                        // 3. Close Copilot SDK session
                                        span.addEvent('shutdown.closing_copilot_session');
                                        if (!this.copilotSessionId) return [3 /*break*/, 4];
                                        _a.label = 1;
                                    case 1:
                                        _a.trys.push([1, 3, , 4]);
                                        return [4 /*yield*/, this.copilotClient.closeSession(this.copilotSessionId)];
                                    case 2:
                                        closeResult = _a.sent();
                                        if (closeResult.isFailure()) {
                                            error = closeResult.getError();
                                            this.logger.warn('Failed to close Copilot session', { error: error.message });
                                            errors.push(new Error(error.message));
                                        }
                                        else {
                                            this.logger.debug('Copilot session closed', { copilotSessionId: this.copilotSessionId });
                                        }
                                        this.copilotSessionId = null;
                                        return [3 /*break*/, 4];
                                    case 3:
                                        error_4 = _a.sent();
                                        this.logger.warn('Error closing Copilot session', error_4);
                                        errors.push(error_4);
                                        return [3 /*break*/, 4];
                                    case 4:
                                        // 6. Clear agent state
                                        span.addEvent('shutdown.clearing_state');
                                        this.initialized = false;
                                        this.config = undefined;
                                        // 7. Emit stopped event
                                        span.addEvent('shutdown.emitting_event');
                                        _a.label = 5;
                                    case 5:
                                        _a.trys.push([5, 7, , 8]);
                                        return [4 /*yield*/, this.eventBus.publish({
                                                eventName: 'agent.stopped',
                                                occurredAt: new Date(),
                                                payload: {
                                                    errors: errors.length,
                                                },
                                            })];
                                    case 6:
                                        _a.sent();
                                        return [3 /*break*/, 8];
                                    case 7:
                                        error_5 = _a.sent();
                                        this.logger.warn('Failed to emit stopped event', error_5);
                                        return [3 /*break*/, 8];
                                    case 8:
                                        span.setAttribute('shutdown.errors', errors.length);
                                        span.addEvent('shutdown.complete', {
                                            'shutdown.errors': errors.length,
                                        });
                                        if (errors.length > 0) {
                                            this.logger.warn('Agent session stopped with errors', {
                                                errorCount: errors.length,
                                            });
                                            span.setStatus('ok'); // Non-fatal errors
                                        }
                                        else {
                                            this.logger.info('Agent session stopped successfully');
                                            span.setStatus('ok');
                                        }
                                        return [2 /*return*/, Result_js_1.Result.ok(undefined)];
                                    case 9:
                                        error_6 = _a.sent();
                                        this.logger.error('Critical error during shutdown', error_6);
                                        span.setStatus('error', error_6.message);
                                        // Mark as stopped even on error (prevent hanging state)
                                        this.running = false;
                                        return [2 /*return*/, Result_js_1.Result.fail(error_6)];
                                    case 10: return [2 /*return*/];
                                }
                            });
                        }); })];
                    case 1: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * Check if agent session is running
     */
    AgentSessionManager.prototype.isRunning = function () {
        return this.running;
    };
    AgentSessionManager.prototype.getSessionId = function () {
        return this.copilotSessionId;
    };
    /**
     * Send a message to the agent
     */
    AgentSessionManager.prototype.sendMessage = function (message) {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.tracer.span('AgentSessionManager.sendMessage', function (span) { return __awaiter(_this, void 0, void 0, function () {
                            var error, error, userMessage, finalResponse, next, error_7;
                            return __generator(this, function (_a) {
                                switch (_a.label) {
                                    case 0:
                                        _a.trys.push([0, 5, , 6]);
                                        span.setAttribute('message.length', message.length);
                                        if (!this.running) {
                                            error = new Error('Agent session not running');
                                            span.setStatus('error', error.message);
                                            this.logger.warn('Attempted to send message to non-running session');
                                            return [2 /*return*/, Result_js_1.Result.fail(error)];
                                        }
                                        if (!this.copilotSessionId) {
                                            error = new Error('No Copilot session ID (internal error)');
                                            this.logger.error('Missing Copilot session ID', error);
                                            span.setStatus('error', error.message);
                                            return [2 /*return*/, Result_js_1.Result.fail(error)];
                                        }
                                        this.logger.debug('Sending message', {
                                            messageLength: message.length,
                                            copilotSessionId: this.copilotSessionId,
                                        });
                                        userMessage = {
                                            role: 'user',
                                            content: message,
                                        };
                                        // Add to history
                                        this.history = this.history.append(userMessage);
                                        // Add to transcript
                                        this.transcript = this.transcript.append({
                                            type: 'user_message',
                                            content: message,
                                            timestamp: new Date().toISOString()
                                        });
                                        // Send with tool call loop handling
                                        this.processingLock = true;
                                        _a.label = 1;
                                    case 1:
                                        _a.trys.push([1, , 3, 4]);
                                        return [4 /*yield*/, this.sendMessageToCopilot(userMessage, span)];
                                    case 2:
                                        finalResponse = _a.sent();
                                        if (finalResponse.isFailure()) {
                                            return [2 /*return*/, Result_js_1.Result.fail(finalResponse.getError())];
                                        }
                                        span.setAttribute('response.length', finalResponse.getValue().content.length);
                                        span.setStatus('ok');
                                        this.logger.debug('Message sent successfully', {
                                            messageLength: message.length,
                                            responseLength: finalResponse.getValue().content.length,
                                        });
                                        return [2 /*return*/, Result_js_1.Result.ok(finalResponse.getValue().content)];
                                    case 3:
                                        this.processingLock = false;
                                        // Process queued injections
                                        if (this.messageQueue.length > 0) {
                                            next = this.messageQueue.shift();
                                            this.processInjection(next.content, next.source).then(next.resolve);
                                        }
                                        return [7 /*endfinally*/];
                                    case 4: return [3 /*break*/, 6];
                                    case 5:
                                        error_7 = _a.sent();
                                        this.logger.error('Failed to send message', error_7);
                                        span.setStatus('error', error_7.message);
                                        return [2 /*return*/, Result_js_1.Result.fail(error_7)];
                                    case 6: return [2 /*return*/];
                                }
                            });
                        }); })];
                    case 1: return [2 /*return*/, _a.sent()];
                }
            });
        });
    };
    /**
     * Inject a system message and trigger an agent turn.
     *
     * If the session is currently processing another message, the injection
     * is queued and will be processed after the current turn completes.
     */
    AgentSessionManager.prototype.injectMessage = function (content, source) {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                if (!this.running) {
                    return [2 /*return*/, Result_js_1.Result.fail(new Error('Agent session not running'))];
                }
                // If currently processing, queue the injection
                if (this.processingLock) {
                    return [2 /*return*/, new Promise(function (resolve) {
                            _this.messageQueue.push({ content: content, source: source, resolve: resolve });
                            _this.logger.debug('Injection queued (session busy)', { source: source, queueSize: _this.messageQueue.length });
                        })];
                }
                return [2 /*return*/, this.processInjection(content, source)];
            });
        });
    };
    /**
     * Register a callback for async responses from injected messages.
     */
    AgentSessionManager.prototype.onAsyncResponse = function (callback) {
        this.asyncResponseCallbacks.push(callback);
    };
    /**
     * Process an injected message (internal)
     */
    AgentSessionManager.prototype.processInjection = function (content, source) {
        return __awaiter(this, void 0, void 0, function () {
            var label, injectedContent, injectedMessage, result, responseText, _i, _a, cb, next;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        this.processingLock = true;
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, , 3, 4]);
                        label = source ? "[Sub-agent ".concat(source, "]") : '[System]';
                        injectedContent = "".concat(label, " ").concat(content);
                        this.logger.info('Processing injected message', { source: source, contentLength: content.length });
                        injectedMessage = {
                            role: 'user',
                            content: injectedContent,
                        };
                        this.history = this.history.append(injectedMessage);
                        return [4 /*yield*/, this.sendMessageToCopilot(injectedMessage, { setAttribute: function () { }, setStatus: function () { } } // lightweight span
                            )];
                    case 2:
                        result = _b.sent();
                        if (result.isFailure()) {
                            return [2 /*return*/, Result_js_1.Result.fail(result.getError())];
                        }
                        responseText = result.getValue().content;
                        // Notify async response callbacks
                        for (_i = 0, _a = this.asyncResponseCallbacks; _i < _a.length; _i++) {
                            cb = _a[_i];
                            try {
                                cb(responseText, source);
                            }
                            catch (err) {
                                this.logger.warn('Async response callback error', { error: err.message });
                            }
                        }
                        return [2 /*return*/, Result_js_1.Result.ok(responseText)];
                    case 3:
                        this.processingLock = false;
                        // Process queued injections
                        if (this.messageQueue.length > 0) {
                            next = this.messageQueue.shift();
                            this.processInjection(next.content, next.source).then(next.resolve);
                        }
                        return [7 /*endfinally*/];
                    case 4: return [2 /*return*/];
                }
            });
        });
    };
    /**
     * Send a message to Copilot and handle the response.
     *
     * The SDK handles the entire tool loop internally via sendAndWait().
     * CopilotClient.sendMessage() returns only after all tool calls are
     * resolved, so the response always has finishReason='stop'.
     *
     * Real-time transcript events (assistant_message, tool_start, tool_complete,
     * assistant_reasoning) are captured via the transcript callback registered
     * on CopilotClient — not here.
     *
     * This method handles:
     * 1. Sending the message to Copilot
     * 2. Appending the final response to ConversationHistory
     * 3. Draining pending messages (sub-agent completions that arrived during the turn)
     */
    AgentSessionManager.prototype.sendMessageToCopilot = function (message, parentSpan) {
        return __awaiter(this, void 0, void 0, function () {
            var result, response, assistantMessage, pending, pendingContent, pendingMessage;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0: return [4 /*yield*/, this.copilotClient.sendMessage(this.copilotSessionId, message)];
                    case 1:
                        result = _a.sent();
                        if (result.isFailure()) {
                            this.logger.error('Failed to send message to Copilot', result.getError(), {
                                sessionId: this.sessionId.toString(),
                            });
                            parentSpan.setStatus('error', result.getError().message);
                            return [2 /*return*/, Result_js_1.Result.fail(result.getError())];
                        }
                        response = result.getValue();
                        assistantMessage = {
                            role: 'assistant',
                            content: response.content,
                        };
                        this.history = this.history.append(assistantMessage);
                        // Transcript is populated via real-time SDK callback (registerTranscriptCallback).
                        // Fallback for MockCopilotClient in tests (no callback registered):
                        if (!this.hasRealtimeTranscript) {
                            this.transcript = this.transcript.append({
                                type: 'assistant_message',
                                content: response.content,
                                timestamp: new Date().toISOString()
                            });
                            if (response.reasoning) {
                                this.transcript = this.transcript.append({
                                    type: 'assistant_reasoning',
                                    content: response.reasoning,
                                    timestamp: new Date().toISOString()
                                });
                            }
                        }
                        this.logger.debug('Received response', {
                            sessionId: this.sessionId.toString(),
                            finishReason: response.finishReason,
                            responseLength: response.content.length,
                            historyLength: this.history.length,
                        });
                        pending = this.drainPendingMessages();
                        if (pending.length > 0) {
                            pendingContent = pending
                                .map(function (msg) {
                                var label = msg.type === 'completion' ? '✅' : '📨';
                                return "--- Incoming message from ".concat(msg.from, " ---\n").concat(label, " ").concat(msg.content);
                            })
                                .join('\n\n');
                            this.logger.info('Pending messages arrived during turn, sending follow-up', {
                                count: pending.length,
                            });
                            pendingMessage = {
                                role: 'system',
                                content: pendingContent,
                            };
                            this.history = this.history.append(pendingMessage);
                            this.transcript = this.transcript.append({
                                type: 'system_message',
                                content: pendingContent,
                                timestamp: new Date().toISOString()
                            });
                            // Recursively process pending messages
                            return [2 /*return*/, this.sendMessageToCopilot(pendingMessage, parentSpan)];
                        }
                        parentSpan.setAttribute('finishReason', response.finishReason);
                        parentSpan.setAttribute('historyLength', this.history.length);
                        return [2 /*return*/, Result_js_1.Result.ok(response)];
                }
            });
        });
    };
    /**
     * Get conversation history
     */
    AgentSessionManager.prototype.getHistory = function () {
        return __awaiter(this, void 0, void 0, function () {
            var _this = this;
            return __generator(this, function (_a) {
                return [2 /*return*/, this.tracer.span('AgentSessionManager.getHistory', function (span) { return __awaiter(_this, void 0, void 0, function () {
                        var messages;
                        return __generator(this, function (_a) {
                            span.setAttribute('sessionId', this.sessionId.toString());
                            span.setAttribute('historyLength', this.history.length);
                            messages = this.history.toMessages();
                            this.logger.debug('Retrieved conversation history', {
                                sessionId: this.sessionId.toString(),
                                messageCount: messages.length,
                            });
                            span.setStatus('ok');
                            return [2 /*return*/, Result_js_1.Result.ok(messages)];
                        });
                    }); })];
            });
        });
    };
    /**
     * Get session transcript (rich session events)
     */
    AgentSessionManager.prototype.getTranscript = function () {
        return this.transcript;
    };
    AgentSessionManager.prototype.resolveWorkspaceSkillsDir = function () {
        return path.join(this.workspaceRoot, 'skills');
    };
    AgentSessionManager.prototype.buildMcpServersConfig = function () {
        var _a;
        if (!this.mcpServers || Object.keys(this.mcpServers).length === 0) {
            return undefined;
        }
        var mapped = {};
        for (var _i = 0, _b = Object.entries(this.mcpServers); _i < _b.length; _i++) {
            var _c = _b[_i], name_1 = _c[0], server = _c[1];
            var tools = server.tools && server.tools.length > 0 ? server.tools : ['*'];
            if (server.transport === 'stdio') {
                if (!server.command) {
                    this.logger.warn('Skipping MCP server missing command', { name: name_1 });
                    continue;
                }
                mapped[name_1] = {
                    type: 'local',
                    command: server.command,
                    args: (_a = server.args) !== null && _a !== void 0 ? _a : [],
                    env: server.env,
                    cwd: server.cwd,
                    timeout: server.timeout,
                    tools: tools,
                };
            }
            else {
                if (!server.url) {
                    this.logger.warn('Skipping MCP server missing url', { name: name_1 });
                    continue;
                }
                mapped[name_1] = {
                    type: 'http',
                    url: server.url,
                    headers: server.headers,
                    timeout: server.timeout,
                    tools: tools,
                };
            }
        }
        return Object.keys(mapped).length > 0 ? mapped : undefined;
    };
    AgentSessionManager.prototype.getSessionMetadataPath = function () {
        return path.join(this.workspaceRoot, '.openclaw', 'session.json');
    };
    AgentSessionManager.prototype.loadPersistedSessionId = function () {
        return __awaiter(this, void 0, void 0, function () {
            var metadataPath, content, parsed, error_8;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        _a.trys.push([0, 2, , 3]);
                        metadataPath = this.getSessionMetadataPath();
                        return [4 /*yield*/, fs.readFile(metadataPath, 'utf-8')];
                    case 1:
                        content = _a.sent();
                        parsed = JSON.parse(content);
                        return [2 /*return*/, parsed.sessionId || null];
                    case 2:
                        error_8 = _a.sent();
                        if (error_8.code !== 'ENOENT') {
                            this.logger.debug('Failed to read session metadata', { error: error_8.message });
                        }
                        return [2 /*return*/, null];
                    case 3: return [2 /*return*/];
                }
            });
        });
    };
    AgentSessionManager.prototype.persistSessionId = function (sessionId) {
        return __awaiter(this, void 0, void 0, function () {
            var metadataPath;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        metadataPath = this.getSessionMetadataPath();
                        return [4 /*yield*/, fs.mkdir(path.dirname(metadataPath), { recursive: true })];
                    case 1:
                        _a.sent();
                        return [4 /*yield*/, fs.writeFile(metadataPath, JSON.stringify({ sessionId: sessionId }, null, 2), 'utf-8')];
                    case 2:
                        _a.sent();
                        return [2 /*return*/];
                }
            });
        });
    };
    return AgentSessionManager;
}());
exports.AgentSessionManager = AgentSessionManager;

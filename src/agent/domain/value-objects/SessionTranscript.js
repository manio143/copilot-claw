"use strict";
/**
 * SessionTranscript value object
 *
 * Immutable, append-only rich transcript that captures typed session events
 * beyond just user/assistant messages. Records tool calls, reasoning steps,
 * system events, and other session interactions for comprehensive session history.
 *
 * @example
 * ```typescript
 * let transcript = SessionTranscript.empty();
 * transcript = transcript.append({
 *   type: 'user_message',
 *   content: 'Hello',
 *   timestamp: new Date().toISOString()
 * });
 * transcript = transcript.append({
 *   type: 'assistant_message',
 *   content: 'Hi there!',
 *   timestamp: new Date().toISOString()
 * });
 *
 * console.log(transcript.toMessages()); // Convert back to Message[] format
 * console.log(transcript.forContext()); // Get entries for fork context
 * ```
 */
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
exports.SessionTranscript = void 0;
var SessionTranscript = /** @class */ (function () {
    function SessionTranscript(entries) {
        this.entries = entries;
    }
    /**
     * Create an empty session transcript
     *
     * @returns Empty SessionTranscript
     */
    SessionTranscript.empty = function () {
        return new SessionTranscript([]);
    };
    /**
     * Create transcript from existing entries
     *
     * @param entries - Array of transcript entries
     * @returns SessionTranscript with the provided entries
     */
    SessionTranscript.from = function (entries) {
        return new SessionTranscript(__spreadArray([], entries, true));
    };
    /**
     * Append an entry to the transcript (immutable)
     *
     * Returns a new SessionTranscript with the entry added.
     * Does not modify the original.
     *
     * @param entry - Transcript entry to append
     * @returns New SessionTranscript with entry added
     */
    SessionTranscript.prototype.append = function (entry) {
        return new SessionTranscript(__spreadArray(__spreadArray([], this.entries, true), [entry], false));
    };
    /**
     * Get all entries as an array
     *
     * @returns Array of transcript entries (defensive copy)
     */
    SessionTranscript.prototype.getEntries = function () {
        return __spreadArray([], this.entries, true);
    };
    Object.defineProperty(SessionTranscript.prototype, "length", {
        /**
         * Get the number of entries in the transcript
         *
         * @returns Entry count
         */
        get: function () {
            return this.entries.length;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Check if transcript is empty
     *
     * @returns true if no entries
     */
    SessionTranscript.prototype.isEmpty = function () {
        return this.entries.length === 0;
    };
    /**
     * Convert transcript back to flat Message[] format for backward compatibility
     *
     * Conversion rules:
     * - user_message → user role
     * - assistant_message → assistant role
     * - tool results + system_message → system role
     * - assistant_reasoning → skip (not included in messages)
     * - tool_start → skip (tool calls without results)
     *
     * @returns Array of messages compatible with ICopilotClient
     */
    SessionTranscript.prototype.toMessages = function () {
        var messages = [];
        for (var _i = 0, _a = this.entries; _i < _a.length; _i++) {
            var entry = _a[_i];
            switch (entry.type) {
                case 'user_message':
                    messages.push({
                        role: 'user',
                        content: entry.content
                    });
                    break;
                case 'assistant_message':
                    messages.push({
                        role: 'assistant',
                        content: entry.content
                    });
                    break;
                case 'system_message':
                    messages.push({
                        role: 'system',
                        content: entry.content
                    });
                    break;
                case 'tool_complete':
                    // Only include successful tool completions as system messages
                    if (entry.success && entry.result) {
                        messages.push({
                            role: 'system',
                            content: "Tool execution result: ".concat(entry.result)
                        });
                    }
                    break;
                // Skip reasoning and tool_start entries for message conversion
                case 'assistant_reasoning':
                case 'tool_start':
                default:
                    break;
            }
        }
        return messages;
    };
    /**
     * Get entries relevant for fork context
     *
     * Returns entries that should be included when forking sessions:
     * - user_message: Essential for understanding user requests
     * - assistant_message: Essential for understanding assistant responses
     * - assistant_reasoning: Provides insight into thought process
     * - tool_start: Shows what tools were called (but not results)
     * - system_message: Important system-level context
     *
     * Excludes:
     * - tool_complete: Tool calls without results prevent confusion
     *
     * @returns Array of relevant transcript entries for context
     */
    SessionTranscript.prototype.forContext = function () {
        return this.entries.filter(function (entry) {
            return entry.type === 'user_message' ||
                entry.type === 'assistant_message' ||
                entry.type === 'assistant_reasoning' ||
                entry.type === 'tool_start' ||
                entry.type === 'system_message';
        });
    };
    return SessionTranscript;
}());
exports.SessionTranscript = SessionTranscript;

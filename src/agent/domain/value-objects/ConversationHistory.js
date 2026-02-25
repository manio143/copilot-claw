"use strict";
/**
 * ConversationHistory value object
 *
 * Immutable conversation history that tracks messages exchanged between
 * user and assistant. Provides methods for appending, truncating, and
 * token count estimation.
 *
 * @example
 * ```typescript
 * let history = ConversationHistory.empty();
 * history = history.append({ role: 'user', content: 'Hello' });
 * history = history.append({ role: 'assistant', content: 'Hi there!' });
 *
 * console.log(history.toMessages()); // [userMsg, assistantMsg]
 * console.log(history.getTokenCount()); // ~8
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
exports.ConversationHistory = void 0;
/**
 * Token count estimation heuristic
 * Rough approximation: ~4 characters per token
 */
var CHARS_PER_TOKEN = 4;
var ConversationHistory = /** @class */ (function () {
    function ConversationHistory(messages) {
        this.messages = messages;
    }
    /**
     * Create an empty conversation history
     *
     * @returns Empty ConversationHistory
     */
    ConversationHistory.empty = function () {
        return new ConversationHistory([]);
    };
    /**
     * Create history from existing messages
     *
     * @param messages - Array of messages
     * @returns ConversationHistory with the provided messages
     */
    ConversationHistory.from = function (messages) {
        return new ConversationHistory(__spreadArray([], messages, true));
    };
    /**
     * Append a message to the history (immutable)
     *
     * Returns a new ConversationHistory with the message added.
     * Does not modify the original.
     *
     * @param message - Message to append
     * @returns New ConversationHistory with message added
     */
    ConversationHistory.prototype.append = function (message) {
        return new ConversationHistory(__spreadArray(__spreadArray([], this.messages, true), [message], false));
    };
    /**
     * Truncate history to keep only the last N messages
     *
     * Useful for context window management - keeps recent messages
     * and discards older ones.
     *
     * @param maxMessages - Maximum number of messages to keep
     * @returns New ConversationHistory with truncated messages
     */
    ConversationHistory.prototype.truncate = function (maxMessages) {
        if (maxMessages <= 0) {
            return ConversationHistory.empty();
        }
        if (maxMessages >= this.messages.length) {
            return this; // No truncation needed
        }
        var truncated = this.messages.slice(-maxMessages);
        return new ConversationHistory(truncated);
    };
    /**
     * Get all messages as an array
     *
     * @returns Array of messages (defensive copy)
     */
    ConversationHistory.prototype.toMessages = function () {
        return __spreadArray([], this.messages, true);
    };
    /**
     * Estimate token count for all messages
     *
     * Uses a simple heuristic: ~4 characters per token.
     * This is a rough approximation - actual tokenization depends on the model.
     *
     * @returns Estimated token count
     */
    ConversationHistory.prototype.getTokenCount = function () {
        var totalChars = this.messages.reduce(function (sum, msg) { var _a; return sum + (((_a = msg.content) === null || _a === void 0 ? void 0 : _a.length) || 0); }, 0);
        return Math.ceil(totalChars / CHARS_PER_TOKEN);
    };
    Object.defineProperty(ConversationHistory.prototype, "length", {
        /**
         * Get the number of messages in the history
         *
         * @returns Message count
         */
        get: function () {
            return this.messages.length;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Check if history is empty
     *
     * @returns true if no messages
     */
    ConversationHistory.prototype.isEmpty = function () {
        return this.messages.length === 0;
    };
    return ConversationHistory;
}());
exports.ConversationHistory = ConversationHistory;

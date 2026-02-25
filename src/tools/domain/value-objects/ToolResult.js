"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ToolResult = void 0;
/**
 * ToolResult - Value object representing the result of tool execution
 *
 * Wraps either successful execution data or an error.
 * Similar to Result<T, E> but specialized for tool execution results.
 *
 * @example
 * ```typescript
 * // Success case
 * const result = ToolResult.success({ temperature: 20, condition: 'sunny' });
 * if (result.isSuccess()) {
 *   console.log(result.getData());
 * }
 *
 * // Error case
 * const errorResult = ToolResult.error(new Error('API unavailable'));
 * if (!errorResult.isSuccess()) {
 *   console.error(errorResult.getError());
 * }
 * ```
 */
var ToolResult = /** @class */ (function () {
    function ToolResult(success, data, error) {
        this.success = success;
        this.data = data;
        this.error = error;
    }
    /**
     * Create a successful tool result
     *
     * @param data - The result data from tool execution
     */
    ToolResult.success = function (data) {
        return new ToolResult(true, data, undefined);
    };
    /**
     * Create a failed tool result
     *
     * @param error - The error that occurred during tool execution
     */
    ToolResult.error = function (error) {
        return new ToolResult(false, undefined, error);
    };
    /**
     * Check if the tool execution was successful
     */
    ToolResult.prototype.isSuccess = function () {
        return this.success;
    };
    /**
     * Check if the tool execution failed
     */
    ToolResult.prototype.isError = function () {
        return !this.success;
    };
    /**
     * Get the success data
     *
     * @throws {Error} If called on an error result
     */
    ToolResult.prototype.getData = function () {
        if (!this.success) {
            throw new Error('Cannot get data from error result');
        }
        return this.data;
    };
    /**
     * Get the error
     *
     * @throws {Error} If called on a success result
     */
    ToolResult.prototype.getError = function () {
        if (this.success) {
            throw new Error('Cannot get error from success result');
        }
        return this.error;
    };
    /**
     * Convert to plain object representation
     * Useful for serialization or logging
     */
    ToolResult.prototype.toObject = function () {
        if (this.success) {
            return {
                success: true,
                data: this.data,
            };
        }
        else {
            return {
                success: false,
                error: {
                    name: this.error.name,
                    message: this.error.message,
                },
            };
        }
    };
    /**
     * Get string representation
     */
    ToolResult.prototype.toString = function () {
        if (this.success) {
            return "ToolResult.success(".concat(JSON.stringify(this.data), ")");
        }
        else {
            return "ToolResult.error(".concat(this.error.message, ")");
        }
    };
    return ToolResult;
}());
exports.ToolResult = ToolResult;

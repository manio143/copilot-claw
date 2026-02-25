"use strict";
/**
 * SessionId value object
 *
 * Unique identifier for an agent session. Uses UUIDs for uniqueness.
 * Implements value object semantics (equality by value, immutability).
 *
 * @example
 * ```typescript
 * const id = SessionId.create();
 * console.log(id.toString()); // "550e8400-e29b-41d4-a716-446655440000"
 *
 * const reconstructed = SessionId.from(id.toString());
 * console.log(id.equals(reconstructed)); // true
 * ```
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionId = void 0;
var crypto_1 = require("crypto");
var SessionId = /** @class */ (function () {
    function SessionId(_value) {
        this._value = _value;
    }
    /**
     * Create a new unique session ID
     *
     * @returns New SessionId with a generated UUID
     */
    SessionId.create = function () {
        return new SessionId((0, crypto_1.randomUUID)());
    };
    /**
     * Create a SessionId from an existing value
     *
     * @param value - Existing session ID string (typically a UUID)
     * @returns SessionId with the provided value
     */
    SessionId.from = function (value) {
        return new SessionId(value);
    };
    Object.defineProperty(SessionId.prototype, "value", {
        /**
         * Get the string value of this ID
         *
         * @returns The UUID string
         */
        get: function () {
            return this._value;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Convert to string representation
     *
     * @returns The UUID string
     */
    SessionId.prototype.toString = function () {
        return this._value;
    };
    /**
     * Check equality with another SessionId
     *
     * @param other - SessionId to compare with
     * @returns true if values are equal
     */
    SessionId.prototype.equals = function (other) {
        return this._value === other._value;
    };
    return SessionId;
}());
exports.SessionId = SessionId;

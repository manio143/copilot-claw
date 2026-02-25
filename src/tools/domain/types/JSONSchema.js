"use strict";
/**
 * JSON Schema type definitions for tool parameter validation
 *
 * Simplified JSON Schema types covering the most common validation scenarios.
 * Compatible with ajv (Another JSON Schema Validator).
 *
 * @see https://json-schema.org/
 * @see https://ajv.js.org/
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isJSONSchema = isJSONSchema;
/**
 * Type guard to check if a value is a valid JSON Schema
 */
function isJSONSchema(value) {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    var schema = value;
    return (schema.type === 'object' &&
        typeof schema.properties === 'object' &&
        schema.properties !== null);
}

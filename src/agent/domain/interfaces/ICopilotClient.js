"use strict";
/**
 * Copilot SDK client interface
 *
 * Abstraction over @github/copilot-sdk for dependency inversion.
 * Enables testing without real API calls and allows implementation swapping.
 */
var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.CopilotError = void 0;
/**
 * Error from Copilot SDK operations
 * Extends Error to satisfy Result<T, E extends Error> constraint
 */
var CopilotError = /** @class */ (function (_super) {
    __extends(CopilotError, _super);
    function CopilotError(code, message, statusCode) {
        var _this = _super.call(this, message) || this;
        _this.name = 'CopilotError';
        _this.code = code;
        _this.statusCode = statusCode;
        Error.captureStackTrace(_this, _this.constructor);
        return _this;
    }
    return CopilotError;
}(Error));
exports.CopilotError = CopilotError;

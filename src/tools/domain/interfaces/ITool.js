"use strict";
/**
 * ITool - Interface for tools that can be invoked by agents
 *
 * A tool is a capability that an agent can use to perform actions or retrieve information.
 * Tools have a name, description, parameter schema, and execute method.
 *
 * Tools follow the Dependency Inversion Principle - this interface is the abstraction
 * that both the tool registry and agent session depend on.
 *
 * @example
 * ```typescript
 * class WeatherTool implements ITool {
 *   readonly name = 'get_weather';
 *   readonly description = 'Get current weather for a location';
 *   readonly schema = {
 *     type: 'object',
 *     properties: {
 *       location: { type: 'string', description: 'City name' },
 *     },
 *     required: ['location'],
 *   };
 *
 *   async execute(parameters: unknown): Promise<Result<ToolResult, Error>> {
 *     const { location } = parameters as { location: string };
 *     const weather = await fetchWeather(location);
 *     return Result.ok(ToolResult.success(weather));
 *   }
 * }
 * ```
 */
Object.defineProperty(exports, "__esModule", { value: true });

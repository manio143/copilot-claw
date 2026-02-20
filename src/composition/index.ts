/**
 * Composition root - Dependency injection container and bootstrap.
 * Wires all slices together.
 */

export { Container, Tokens } from './Container';
export { registerCore } from './registerCore';
export { registerTracing } from './registerTracing';
export { registerPlugins } from './registerPlugins';
export { registerAgent } from './registerAgent';
export { registerTools } from './registerTools';
export { bootstrap, shutdown, type BootstrapConfig } from './bootstrap';

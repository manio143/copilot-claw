// Base error
export { DomainError } from './DomainError';

// Existing error types
export { ValidationError } from './ValidationError';
export { NotFoundError } from './NotFoundError';
export { ConfigurationError } from './ConfigurationError';
export { PluginError } from './PluginError';

// New error types (PBI-0.11)
export { 
  ToolExecutionError, 
  ToolParameterError, 
  ToolNotFoundError 
} from './ToolExecutionError';
export { 
  SessionError, 
  SessionCreationError, 
  SessionNotFoundError, 
  ModelUnavailableError 
} from './SessionError';
export { 
  NetworkError, 
  ConnectionError, 
  DNSError 
} from './NetworkError';
export { RateLimitError } from './RateLimitError';
export { TimeoutError } from './TimeoutError';

// Error handling utilities (PBI-0.11)
export { RetryStrategy, RetryConfig, RetryAttempt, CircuitState } from './RetryStrategy';
export { ErrorFormatter, ErrorSeverity, FormattedError } from './ErrorFormatter';
export { ErrorRecovery, DegradationLevel, DegradedResult } from './ErrorRecovery';
export { ErrorEvent, ErrorEventPayload } from './ErrorEvent';
export { ErrorTelemetry } from './ErrorTelemetry';

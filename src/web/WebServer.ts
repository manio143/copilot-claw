/**
 * WebServer - HTTP static server + WebSocket upgrader.
 */

import http, { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import { promises as fs } from 'fs';
import { WebSocketServer } from 'ws';
import { IAgentSessionManager } from '../agent/index.js';
import { ILogger } from '../core/interfaces/ILogger.js';
import { Result } from '../core/types/Result.js';
import { WebSocketHandler } from './WebSocketHandler.js';
import { WebApprovalProvider } from './WebApprovalProvider.js';

export interface WebServerConfig {
  port: number;
  host: string;
  staticDir: string;
  model: string;
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const CSP_HEADER = "default-src 'self' 'unsafe-inline'";

export class WebServer {
  private server?: http.Server;
  private wsServer?: WebSocketServer;
  private readonly handler: WebSocketHandler;

  constructor(
    sessionManager: IAgentSessionManager,
    approvalProvider: WebApprovalProvider,
    private readonly logger: ILogger,
    private readonly config: WebServerConfig
  ) {
    this.handler = new WebSocketHandler(
      sessionManager,
      approvalProvider,
      logger,
      config.model
    );
  }

  async start(): Promise<Result<void, Error>> {
    try {
      if (this.server) {
        return Result.ok(undefined);
      }

      if (this.config.host !== '127.0.0.1') {
        return Result.fail(new Error('WebServer must bind to 127.0.0.1'));
      }

      this.server = http.createServer((req, res) => {
        void this.handleHttpRequest(req, res);
      });

      this.wsServer = new WebSocketServer({ noServer: true });

      this.server.on('upgrade', (request, socket, head) => {
        if (!this.wsServer) {
          socket.destroy();
          return;
        }

        this.wsServer.handleUpgrade(request, socket, head, (ws) => {
          void this.handler.handleConnection(ws);
        });
      });

      await new Promise<void>((resolve, reject) => {
        this.server!.once('error', reject);
        this.server!.listen(this.config.port, this.config.host, () => resolve());
      });

      this.logger.info('Web server started', {
        host: this.config.host,
        port: this.config.port,
      });

      return Result.ok(undefined);
    } catch (error) {
      this.logger.error('Failed to start web server', error as Error);
      return Result.fail(error as Error);
    }
  }

  async stop(): Promise<Result<void, Error>> {
    try {
      if (this.wsServer) {
        this.wsServer.close();
        this.wsServer = undefined;
      }

      if (this.server) {
        await new Promise<void>((resolve, reject) => {
          this.server!.close((err) => (err ? reject(err) : resolve()));
        });
        this.server = undefined;
      }

      this.logger.info('Web server stopped');
      return Result.ok(undefined);
    } catch (error) {
      this.logger.error('Failed to stop web server', error as Error);
      return Result.fail(error as Error);
    }
  }

  private async handleHttpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!req.url) {
      this.writeResponse(res, 400, 'Bad Request');
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      this.writeResponse(res, 405, 'Method Not Allowed');
      return;
    }

    const resolved = this.resolveStaticPath(req.url);
    if (!resolved) {
      this.writeResponse(res, 403, 'Forbidden');
      return;
    }

    try {
      const stat = await fs.stat(resolved);
      const filePath = stat.isDirectory()
        ? path.join(resolved, 'index.html')
        : resolved;

      const content = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream';

      res.statusCode = 200;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Security-Policy', CSP_HEADER);

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      res.end(content);
    } catch (error: unknown) {
      const err = error as NodeJS.ErrnoException | null;
      if (err?.code === 'ENOENT') {
        this.writeResponse(res, 404, 'Not Found');
        return;
      }

      const loggedError = error instanceof Error ? error : new Error(String(error));
      this.logger.error('Failed to serve static file', loggedError, {
        url: req.url,
      });
      this.writeResponse(res, 500, 'Internal Server Error');
    }
  }

  private resolveStaticPath(requestUrl: string): string | null {
    const urlPath = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
    const safePath = urlPath === '/' ? '/index.html' : urlPath;
    const resolved = path.resolve(this.config.staticDir, `.${safePath}`);

    if (!resolved.startsWith(path.resolve(this.config.staticDir))) {
      return null;
    }

    return resolved;
  }

  private writeResponse(res: ServerResponse, status: number, message: string): void {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Security-Policy', CSP_HEADER);
    res.end(message);
  }
}

import { Injectable } from '@nestjs/common';
import type { IncomingMessage } from 'http';
import WebSocket, { Server as WebSocketServer } from 'ws';
import type { IWebSocketSender } from './interfaces/websocket-sender.interface';
import { Logger } from '@nestjs/common';

export type WsConnection = WebSocket & {
  accountId?: number;
  roleCategory?: string;
  isAlive?: boolean;
};

@Injectable()
export class WebSocketService implements IWebSocketSender {
  private readonly logger = new Logger(WebSocketService.name);
  private server: WebSocketServer | null = null;
  private initialized = false;
  private readonly connectedAccounts = new Set<number>();
  private readonly accountSockets = new Map<number, Set<WsConnection>>();
  private readonly messageHandlers: Array<
    (client: WsConnection, payload: Record<string, unknown>) => void | Promise<void>
  > = [];
  private readonly connectionHandlers: Array<(accountId: number) => void | Promise<void>> = [];
  private readonly disconnectHandlers: Array<(accountId: number) => void | Promise<void>> = [];
  private pingInterval: NodeJS.Timeout | null = null;

  /**
   * Initialises native WebSocket transport on top of the Nest HTTP server.
   * Accepts upgrade paths `/` and `/ws` for client compatibility.
   * Connect with: ws://localhost:3000?accountId=123
   * @param httpServer - Node HTTP server
   */
  initialize(httpServer: {
    on(event: 'upgrade', listener: (...args: unknown[]) => void): unknown;
  }): void {
    if (this.initialized) return;
    this.initialized = true;

    this.server = new WebSocketServer({ noServer: true });

    httpServer.on('upgrade', (request: unknown, socket: unknown, head: unknown) => {
      const req = request as IncomingMessage;
      const rawPath = req.url || '/';
      const base = `http://${req.headers.host || 'localhost'}`;
      const parsed = new URL(rawPath, base);
      if (parsed.pathname !== '/' && parsed.pathname !== '/ws') {
        (socket as { destroy?: () => void })?.destroy?.();
        return;
      }
      this.server?.handleUpgrade(
        req,
        socket as Parameters<WebSocketServer['handleUpgrade']>[1],
        head as Parameters<WebSocketServer['handleUpgrade']>[2],
        (ws: WebSocket) => {
          this.server?.emit('connection', ws, req);
        },
      );
    });

    this.server.on('connection', (wsRaw: WebSocket, request: IncomingMessage) => {
      const ws = wsRaw as WsConnection;
      ws.isAlive = true;

      const parsed = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      const accountParam =
        parsed.searchParams.get('accountId') || parsed.searchParams.get('accountid');
      const roleCategory = parsed.searchParams.get('roleCategory') || undefined;
      const accountId = accountParam ? Number(accountParam) : NaN;

      if (!Number.isFinite(accountId) || accountId <= 0) {
        ws.close(1008, 'Invalid accountId');
        return;
      }

      ws.accountId = accountId;
      ws.roleCategory = roleCategory;
      const socketsForAccount = this.accountSockets.get(accountId) ?? new Set<WsConnection>();
      socketsForAccount.add(ws);
      this.accountSockets.set(accountId, socketsForAccount);

      void this.notifyConnected(accountId);

      this.sendRaw(ws, {
        type: 'connectionSuccess',
        message: `Connected — AccountId: ${accountId}`,
      });

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (buffer: Buffer) => {
        try {
          const payload = JSON.parse(String(buffer)) as Record<string, unknown>;
          void this.handleIncomingMessage(ws, payload);
        } catch (error) {
          this.logger.warn(`Invalid websocket payload JSON: ${String(error)}`);
        }
      });

      ws.on('close', () => {
        const tracked = this.accountSockets.get(accountId);
        if (tracked) {
          tracked.delete(ws);
          if (tracked.size === 0) {
            this.accountSockets.delete(accountId);
            void this.notifyDisconnected(accountId);
          }
        }
      });
    });

    // Heartbeat: terminate stale connections every 30 seconds
    this.pingInterval = setInterval(() => {
      if (!this.server) return;
      for (const client of this.server.clients) {
        const ws = client as WsConnection;
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping();
      }
    }, 30000);
    this.pingInterval.unref?.();
  }

  registerMessageHandler(
    handler: (client: WsConnection, payload: Record<string, unknown>) => void | Promise<void>,
  ): void {
    this.messageHandlers.push(handler);
  }

  registerConnectionHandler(handler: (accountId: number) => void | Promise<void>): void {
    this.connectionHandlers.push(handler);
  }

  registerDisconnectHandler(handler: (accountId: number) => void | Promise<void>): void {
    this.disconnectHandlers.push(handler);
  }

  async handleIncomingMessage(
    client: WsConnection,
    payload: Record<string, unknown>,
  ): Promise<void> {
    for (const handler of this.messageHandlers) {
      await handler(client, payload);
    }
  }

  async notifyConnected(accountId: number): Promise<void> {
    this.connectedAccounts.add(accountId);
    for (const handler of this.connectionHandlers) {
      await handler(accountId);
    }
  }

  async notifyDisconnected(accountId: number): Promise<void> {
    this.connectedAccounts.delete(accountId);
    for (const handler of this.disconnectHandlers) {
      await handler(accountId);
    }
  }

  isAccountConnected(accountId: number): boolean {
    return this.connectedAccounts.has(accountId);
  }

  sendToAccount(accountId: number, payload: Record<string, unknown>): void {
    const sockets = this.accountSockets.get(accountId);
    if (!sockets || sockets.size === 0) {
      this.logger.debug(
        `sendToAccount(${accountId}): no connected client(s), skip`,
      );
      return;
    }
    for (const ws of sockets) {
      this.sendRaw(ws, payload);
    }
  }

  private sendRaw(ws: WsConnection, payload: Record<string, unknown>): void {
    if (ws.readyState !== ws.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch (err) {
      this.logger.error(`Failed to send WebSocket message to accountId=${ws.accountId}: ${err}`);
    }
  }
}

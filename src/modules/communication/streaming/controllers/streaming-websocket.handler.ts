import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { WebSocketService } from '../../../../infra/websocket/websocket.service';
import type { IWebSocketSender } from '../../../../infra/websocket/interfaces/websocket-sender.interface';

interface QueuedMeeting {
  createdAt: number;
  payload: Record<string, unknown>;
}

/**
 * WebSocket handler for streaming module.
 *
 * When a provider joins a meeting and the patient is not yet connected via WebSocket,
 * the meetingJoined payload is held in an in-memory queue (TTL: 5 minutes). When the
 * patient connects, the queued payload is flushed immediately — ensuring the incoming
 * call notification is never dropped due to a race condition.
 *
 * A background sweep runs every 30 seconds to evict entries whose TTL has expired
 * without a reconnect, preventing unbounded Map growth in long-running processes.
 *
 * Known limit: queue is process-local. Multi-pod deployments require Redis
 * (SETEX + pub/sub) so any pod can deliver the queued event on reconnect.
 */
@Injectable()
export class StreamingWebsocketHandler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StreamingWebsocketHandler.name);
  private readonly meetingQueue = new Map<number, QueuedMeeting[]>();
  private readonly MEETING_QUEUE_TTL_MS = 5 * 60 * 1000; // 5 minutes
  private readonly TTL_SWEEP_INTERVAL_MS = 30 * 1000;    // 30 seconds
  private sweepInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly webSocketService: WebSocketService,
    @Inject('IWebSocketSender') private readonly wsSender: IWebSocketSender,
  ) {}

  onModuleInit(): void {
    this.webSocketService.registerConnectionHandler(this.processMeetingQueue.bind(this));
    this.sweepInterval = setInterval(() => this.sweepExpiredEntries(), this.TTL_SWEEP_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
  }

  /**
   * Removes all queue entries whose TTL has expired without a reconnect.
   * Runs every 30 seconds to prevent unbounded Map growth.
   */
  private sweepExpiredEntries(): void {
    const now = Date.now();
    let swept = 0;
    for (const [accountId, queue] of this.meetingQueue) {
      const valid = queue.filter((item) => now - item.createdAt < this.MEETING_QUEUE_TTL_MS);
      if (valid.length === 0) {
        this.meetingQueue.delete(accountId);
      } else {
        this.meetingQueue.set(accountId, valid);
      }
      swept += queue.length - valid.length;
    }
    if (swept > 0) {
      this.logger.debug(`TTL sweep: evicted ${swept} expired meeting queue entries`);
    }
  }

  /**
   * Processes meeting queue for account on connection.
   * @param accountId - number
   */
  private processMeetingQueue(accountId: number): void {
    const queue = this.meetingQueue.get(accountId) ?? [];
    const now = Date.now();
    const validQueue = queue.filter((item) => now - item.createdAt < this.MEETING_QUEUE_TTL_MS);
    this.meetingQueue.delete(accountId);
    for (const item of validQueue) {
      this.logger.log(`Processing queued meeting message for accountId=${accountId}`);
      this.wsSender.sendToAccount(accountId, item.payload);
    }
  }

  /**
   * Adds meeting message to queue if recipient is not connected, or sends immediately.
   * @param recipientId - number
   * @param payload - Record<string, unknown>
   */
  addMeetingToQueue(recipientId: number, payload: Record<string, unknown>): void {
    if (this.webSocketService.isAccountConnected(recipientId)) {
      this.wsSender.sendToAccount(recipientId, payload);
      return;
    }
    const queue = this.meetingQueue.get(recipientId) ?? [];
    queue.push({
      createdAt: Date.now(),
      payload,
    });
    this.meetingQueue.set(recipientId, queue);
    this.logger.log(`Queued meeting message for accountId=${recipientId} (not connected)`);
  }
}

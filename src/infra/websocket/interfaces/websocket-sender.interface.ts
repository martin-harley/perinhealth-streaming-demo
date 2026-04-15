/**
 * Sends real-time messages to connected WebSocket clients by accountId.
 * Used by the streaming module to push meetingJoined events to recipients.
 */
export interface IWebSocketSender {
  /**
   * Send a payload to all connected clients for the given accountId.
   * No-op if no clients are connected for that account.
   */
  sendToAccount(accountId: number, payload: Record<string, unknown>): void;
}

import { Module } from '@nestjs/common';
import { WebSocketService } from './websocket.service';

@Module({
  providers: [
    WebSocketService,
    {
      provide: 'IWebSocketSender',
      useExisting: WebSocketService,
    },
  ],
  exports: [WebSocketService, 'IWebSocketSender'],
})
export class WebSocketModule {}

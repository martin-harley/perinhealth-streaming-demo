import 'reflect-metadata';
// Load .env before any module-level code evaluates process.env (e.g. isDemoMode checks)
import * as dotenv from 'dotenv';
dotenv.config();
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { WebSocketService } from './infra/websocket/websocket.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Global validation
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Wire up native WebSocket transport on top of the HTTP server
  const wsService = app.get(WebSocketService);
  const httpServer = app.getHttpServer();
  wsService.initialize(httpServer);

  // Swagger docs at /docs
  const config = new DocumentBuilder()
    .setTitle('PerinHealth Streaming Pipeline')
    .setDescription(
      'Clinical streaming and HealthScribe pipeline — Chime meetings, real-time transcription, and AI-structured clinical notes.',
    )
    .setVersion('1.0')
    .addApiKey({ type: 'apiKey', name: 'Authorization', in: 'header' }, 'API-Key')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`\nPerinHealth Streaming Demo running on http://localhost:${port}`);
  console.log(`Swagger docs:          http://localhost:${port}/docs`);
  console.log(`WebSocket endpoint:    ws://localhost:${port}?accountId=<id>\n`);
}

bootstrap();

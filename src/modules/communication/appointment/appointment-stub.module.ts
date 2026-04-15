import { Module } from '@nestjs/common';
import { AppointmentStubService } from './appointment-stub.service';

/**
 * Provides a stub IAppointmentService for the demo repo.
 * Replaces the full AppointmentModule (which requires DynamoDB + Prisma)
 * with a no-op implementation that satisfies the streaming service's interface contract.
 */
@Module({
  providers: [
    AppointmentStubService,
    {
      provide: 'IAppointmentService',
      useClass: AppointmentStubService,
    },
  ],
  exports: ['IAppointmentService'],
})
export class AppointmentStubModule {}

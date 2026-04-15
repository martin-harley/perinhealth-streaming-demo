import { Injectable } from '@nestjs/common';
import { IAppointmentService } from './interfaces/appointment.service.interface';

/**
 * Stub implementation of IAppointmentService for demo purposes.
 *
 * In production, appointments are stored in DynamoDB and linked to Chime meetings
 * via a meetingId field. This stub replaces that data access layer so the demo
 * repo can run without a real database.
 *
 * The streaming pipeline only calls two methods on this service:
 *   1. getAppointmentById — returns null meetingId, signalling "no existing meeting"
 *      so the service always creates a fresh Chime meeting.
 *   2. setAppointmentActive — no-op; in production this persists the meetingId
 *      back to the appointment record so a reconnecting participant can find
 *      the existing meeting rather than creating a duplicate.
 */
@Injectable()
export class AppointmentStubService implements IAppointmentService {
  async getAppointmentById(
    appointmentId: string,
  ): Promise<{ meetingId?: string; [key: string]: any }> {
    // Return no meetingId — streaming service will create a new Chime meeting
    return { appointmentId, meetingId: undefined };
  }

  async setAppointmentActive(
    appointmentId: string,
    meetingId: string,
  ): Promise<{ meetingId?: string; [key: string]: any }> {
    // No-op — in production this persists meetingId to DynamoDB
    return { appointmentId, meetingId };
  }
}

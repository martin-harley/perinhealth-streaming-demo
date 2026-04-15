/**
 * Minimal IAppointmentService interface — only the methods called by StreamingService.
 */
export interface IAppointmentService {
  getAppointmentById(appointmentId: string): Promise<{ meetingId?: string; [key: string]: any }>;
  setAppointmentActive(
    appointmentId: string,
    meetingId: string,
  ): Promise<{ meetingId?: string; [key: string]: any }>;
}

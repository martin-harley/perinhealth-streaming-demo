import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  Inject,
  UseGuards,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiKeyGuard } from '../../../auth/api-key.guard';
import { IStreamingService } from './interfaces/streaming.service.interface';
import { JoinMeetingDto } from './dto/join-meeting.dto';
import { CreateAttendeeDto } from './dto/create-attendee.dto';
import { TranscriptionDto } from './dto/start-transcription.dto';
import { StartMediaCaptureDto } from './dto/start-media-capture.dto';
import { StartScribeJobDto } from './dto/start-scribe-job.dto';
import { RemoveCallHistoryItemDto } from './dto/remove-call-history-item.dto';
import { MeetingJoinResponseDto } from './dto/meeting-join-response.dto';
import { HealthScribeFilesResponseDto } from './dto/healthscribe-files-response.dto';
import { SuccessMessageResponseDto } from './dto/success-response.dto';

/**
 * REST controller for Streaming (Chime meetings, media capture, HealthScribe).
 */
@ApiTags('Streaming')
@ApiBearerAuth('API-Key')
@Controller('meeting')
@UseGuards(ApiKeyGuard)
export class StreamingController {
  constructor(@Inject('IStreamingService') private readonly streamingService: IStreamingService) {}

  /**
   * Join a meeting (create or get existing, create attendee).
   * Creates a new Chime meeting or retrieves existing one (checks meetingId param or
   * appointment's meetingId). Creates Chime attendee with external user ID, links meeting
   * to appointment if appointmentId provided, adds call history entry, and sends WebSocket
   * meetingJoined notification to recipient. Returns 200 OK if existing meeting, 201 Created if new.
   * @param dto - JoinMeetingDto
   * @param res - Express Response object for setting status code
   * @returns Promise<MeetingJoinResponseDto>
   */
  @Post('join')
  @ApiOperation({ summary: 'Join a meeting' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Join meeting has been successful',
    type: MeetingJoinResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Create meeting has been successful',
    type: MeetingJoinResponseDto,
  })
  async joinMeeting(
    @Body() dto: JoinMeetingDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeetingJoinResponseDto> {
    const serviceResponse = await this.streamingService.joinMeeting(dto);
    const { isExistingMeeting, ...data } = serviceResponse;
    if (isExistingMeeting) {
      res.status(HttpStatus.OK);
      return { code: 200, message: 'Join meeting has been successful', data };
    } else {
      res.status(HttpStatus.CREATED);
      return { code: 201, message: 'Create meeting has been successful', data };
    }
  }

  /**
   * Create a meeting.
   * @returns Promise<SuccessMessageResponseDto & { data: any }>
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a meeting' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Create meeting has been successful',
    type: SuccessMessageResponseDto,
  })
  async createMeeting(): Promise<SuccessMessageResponseDto & { data: any }> {
    const meeting = await this.streamingService.createMeeting();
    return { code: 201, message: 'Create meeting has been successful', data: meeting };
  }

  /**
   * Get a meeting.
   * @param meetingId - Meeting ID from URL path
   * @returns Promise<SuccessMessageResponseDto & { data: any }>
   */
  @Get(':meetingId')
  @ApiOperation({ summary: 'Get a meeting' })
  @ApiParam({ name: 'meetingId', type: String, description: 'Meeting ID', example: 'replace-with-meeting-id' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get meeting has been successful',
    type: SuccessMessageResponseDto,
  })
  async getMeeting(
    @Param('meetingId') meetingId: string,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const meeting = await this.streamingService.getMeeting(meetingId);
    return { code: 200, message: 'Get meeting has been successful', data: meeting };
  }

  /**
   * Delete a meeting.
   * @param meetingId - Meeting ID from URL path
   * @returns Promise<SuccessMessageResponseDto>
   */
  @Delete(':meetingId')
  @ApiOperation({ summary: 'Delete a meeting' })
  @ApiParam({ name: 'meetingId', type: String, description: 'Meeting ID', example: 'replace-with-meeting-id' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Delete meeting has been successful',
    type: SuccessMessageResponseDto,
  })
  async deleteMeeting(@Param('meetingId') meetingId: string): Promise<SuccessMessageResponseDto> {
    await this.streamingService.deleteMeeting(meetingId);
    return { code: 200, message: 'Delete meeting has been successful' };
  }

  /**
   * Create an attendee.
   * @param dto - CreateAttendeeDto
   * @returns Promise<SuccessMessageResponseDto & { data: any }>
   */
  @Post('attendee')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an attendee' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Create attendee has been successful',
    type: SuccessMessageResponseDto,
  })
  async createAttendee(
    @Body() dto: CreateAttendeeDto,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const attendee = await this.streamingService.createAttendee(
      dto.meetingId,
      dto.accountId,
      dto.role,
    );
    return { code: 201, message: 'Create attendee has been successful', data: attendee };
  }

  /**
   * Start transcription.
   * @param dto - TranscriptionDto
   * @returns Promise<SuccessMessageResponseDto>
   */
  @Post('transcription/start')
  @ApiOperation({ summary: 'Start transcription' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Start transcription has been successful',
    type: SuccessMessageResponseDto,
  })
  async startTranscription(@Body() dto: TranscriptionDto): Promise<SuccessMessageResponseDto> {
    await this.streamingService.startTranscription(dto.meetingId);
    return { code: 200, message: 'Start transcription has been successful' };
  }

  /**
   * Stop transcription.
   * @param dto - TranscriptionDto
   * @returns Promise<SuccessMessageResponseDto>
   */
  @Post('transcription/stop')
  @ApiOperation({ summary: 'Stop transcription' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Stop transcription has been successful',
    type: SuccessMessageResponseDto,
  })
  async stopTranscription(@Body() dto: TranscriptionDto): Promise<SuccessMessageResponseDto> {
    await this.streamingService.stopTranscription(dto.meetingId);
    return { code: 200, message: 'Stop transcription has been successful' };
  }

  /**
   * Start media capture.
   * Starts Chime media pipeline to capture meeting audio and begins media concatenation
   * to combine segments. Files are stored in S3 under notes/concatenations/patient_{patientId}_meeting_{meetingId}/.
   * Returns media pipeline and concatenation details. Required before starting HealthScribe job.
   * @param dto - StartMediaCaptureDto
   * @returns Promise<SuccessMessageResponseDto & { data: any }>
   */
  @Post('mediacapture/start')
  @ApiOperation({ summary: 'Start media capture' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Start media capture has been successful',
    type: SuccessMessageResponseDto,
  })
  async startMediaCapture(
    @Body() dto: StartMediaCaptureDto,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const result = await this.streamingService.startMediaCapture(dto);
    return { code: 200, message: 'Start media capture has been successful', data: result };
  }

  /**
   * Start HealthScribe job.
   * Finds concatenated audio file from media capture and starts AWS HealthScribe medical
   * transcription job. Processes audio to generate structured transcript with speaker
   * identification (Clinician/Patient) and clinical document with sections. Job runs
   * asynchronously — use getScribeJob to poll status and getHealthScribeFiles to retrieve results.
   * @param dto - StartScribeJobDto
   * @returns Promise<SuccessMessageResponseDto & { data: any }>
   */
  @Post('healthscribe/start')
  @ApiOperation({ summary: 'Start HealthScribe job' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Health scribe job has been successful',
    type: SuccessMessageResponseDto,
  })
  async startScribeJob(
    @Body() dto: StartScribeJobDto,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const result = await this.streamingService.startScribeJob(dto);
    return { code: 200, message: 'Health scribe job has been successful', data: result };
  }

  /**
   * Get HealthScribe files (transcript and clinical document).
   * Retrieves HealthScribe transcript and clinical document from S3 after job completion.
   * Parses transcript segments with speaker identification (Clinician/Patient) and timestamps.
   * Links clinical document sections to transcript segments with evidence links. Includes
   * presigned URL for audio file. Returns 404 if files are not ready yet (job still processing).
   * @param meetingId - Meeting ID from URL path
   * @param patientId - Patient ID from query parameter
   * @returns Promise<HealthScribeFilesResponseDto>
   */
  @Get('healthscribe/:meetingId')
  @ApiOperation({ summary: 'Get HealthScribe files' })
  @ApiParam({ name: 'meetingId', type: String, description: 'Meeting ID', example: 'replace-with-meeting-id' })
  @ApiQuery({ name: 'patientId', type: Number, description: 'Patient account ID', required: true, example: 202 })
  @ApiResponse({ status: HttpStatus.OK, description: 'Transcript, clinical document, and audio URL', type: HealthScribeFilesResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'HealthScribe files not ready yet — job may still be processing' })
  async getHealthScribeFiles(
    @Param('meetingId') meetingId: string,
    @Query('patientId', ParseIntPipe) patientId: number,
  ): Promise<HealthScribeFilesResponseDto> {
    const data = await this.streamingService.getHealthScribeFiles(meetingId, patientId);
    return { code: 200, message: 'Get healthscribe files have been successful', data };
  }

  /**
   * Get HealthScribe job status.
   * @param meetingId - Meeting ID from URL path
   * @param patientId - Patient ID from query parameter
   * @returns Promise<SuccessMessageResponseDto & { data: any }>
   */
  @Get('healthscribe/job/:meetingId')
  @ApiOperation({ summary: 'Get HealthScribe job status' })
  @ApiParam({ name: 'meetingId', type: String, description: 'Meeting ID', example: 'replace-with-meeting-id' })
  @ApiQuery({ name: 'patientId', type: Number, description: 'Patient account ID', required: true, example: 202 })
  @ApiResponse({ status: HttpStatus.OK, description: 'Job status — IN_PROGRESS, COMPLETED, or FAILED', type: SuccessMessageResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Job not found for this meetingId/patientId' })
  async getScribeJob(
    @Param('meetingId') meetingId: string,
    @Query('patientId', ParseIntPipe) patientId: number,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const result = await this.streamingService.getScribeJob(meetingId, patientId);
    return { code: 200, message: 'Get scribe job has been successful', data: result };
  }

  /**
   * Get transcription audio presigned URL.
   * Finds the latest concatenated audio file from media capture and returns a presigned S3 URL
   * (1-hour expiration) for direct audio playback/download.
   * @param meetingId - Meeting ID from URL path
   * @param patientId - Patient ID from query parameter
   * @returns Promise<SuccessMessageResponseDto & { data: string }>
   */
  @Get('healthscribe/audio/:meetingId')
  @ApiOperation({ summary: 'Get transcription audio URL' })
  @ApiParam({ name: 'meetingId', type: String, description: 'Meeting ID', example: 'replace-with-meeting-id' })
  @ApiQuery({ name: 'patientId', type: Number, description: 'Patient account ID', required: true, example: 202 })
  @ApiResponse({ status: HttpStatus.OK, description: 'Presigned S3 URL (1-hour expiry) for the concatenated audio file', type: SuccessMessageResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No audio files found for this meeting' })
  async getTranscriptionAudio(
    @Param('meetingId') meetingId: string,
    @Query('patientId', ParseIntPipe) patientId: number,
  ): Promise<SuccessMessageResponseDto & { data: string }> {
    const audioUrl = await this.streamingService.getTranscriptionAudio(meetingId, patientId);
    return {
      code: 200,
      message: 'Health scribe Audio has been received successfully',
      data: audioUrl,
    };
  }

  /**
   * Get incoming call history.
   * @param accountId - Account ID from URL path
   * @returns Promise<SuccessMessageResponseDto & { data: any[] }>
   */
  @Get('list/history/:accountId')
  @ApiOperation({ summary: 'Get incoming call history' })
  @ApiParam({ name: 'accountId', type: Number, description: 'Recipient account ID', example: 202 })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'incoming call history returned',
    type: SuccessMessageResponseDto,
  })
  async getIncomingCallHistory(
    @Param('accountId', ParseIntPipe) accountId: number,
  ): Promise<SuccessMessageResponseDto & { data: any[] }> {
    const history = await this.streamingService.getIncomingCallHistory(accountId);
    return { code: 200, message: 'incoming call history returned', data: history };
  }

  /**
   * Analyze a completed visit with Claude.
   * Fetches HealthScribe transcript and clinical document then passes them to the
   * Claude API to extract ICD-10/CPT billing codes, surface documentation gaps,
   * and flag clinical statements requiring provider review.
   * Returns 404 if HealthScribe files are not ready yet (job still processing).
   */
  @Get('healthscribe/analyze/:meetingId')
  @ApiOperation({
    summary: 'Analyze visit with Claude — extract billing codes and documentation gaps',
  })
  @ApiParam({ name: 'meetingId', type: String, description: 'Meeting ID', example: 'replace-with-meeting-id' })
  @ApiQuery({ name: 'patientId', type: Number, description: 'Patient account ID', required: true, example: 202 })
  @ApiResponse({ status: HttpStatus.OK, description: 'ICD-10/CPT billing codes, documentation gaps, and flagged statements', type: SuccessMessageResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'HealthScribe files not ready yet — run POST /meeting/healthscribe/start first' })
  async analyzeVisit(
    @Param('meetingId') meetingId: string,
    @Query('patientId', ParseIntPipe) patientId: number,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const result = await this.streamingService.analyzeVisit(meetingId, patientId);
    return { code: 200, message: 'Clinical analysis complete', data: result };
  }

  /**
   * Remove (soft-delete) a call history item by setting activeForPatient to false.
   * The record is retained for audit purposes — it will no longer appear in
   * the patient's incoming call history list.
   */
  @Post('history/remove')
  @ApiOperation({ summary: 'Remove call history item' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Item inactivated — no longer visible in call history', type: SuccessMessageResponseDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'No call history item found for this accountId + meetingId' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'call history item removed',
    type: SuccessMessageResponseDto,
  })
  async removeCallHistoryItem(
    @Body() dto: RemoveCallHistoryItemDto,
  ): Promise<SuccessMessageResponseDto & { data: any }> {
    const result = await this.streamingService.removeCallHistoryItem(dto);
    return { code: 200, message: 'call history item removed', data: result };
  }
}

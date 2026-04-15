import { Injectable } from '@nestjs/common';
import { IS3Service } from '../s3/interfaces/s3.interface';
import { S3FileItem } from '../s3/interfaces/s3-entities';

/**
 * Realistic HealthScribe transcript fixture.
 * Represents a 4-minute OB/GYN prenatal visit with 6 transcript segments.
 * The ClinicalDocument in summary-fixture.json references these SegmentIds.
 */
const TRANSCRIPT_FIXTURE = {
  Conversation: {
    ConversationId: 'demo-conversation-001',
    ConversationTime: '2024-06-15T14:30:00Z',
    TranscriptSegments: [
      {
        SegmentId: 'seg-001',
        BeginAudioTime: 12,
        EndAudioTime: 28,
        Content: 'Good afternoon. I have been having some lower back pain and occasional swelling in my ankles for the past two weeks.',
        ParticipantDetails: { ParticipantRole: 'PATIENT_0', DisplayName: 'Patient' },
      },
      {
        SegmentId: 'seg-002',
        BeginAudioTime: 30,
        EndAudioTime: 52,
        Content: 'I understand. Can you describe the pain? Is it constant or does it come and go? And how would you rate it on a scale of one to ten?',
        ParticipantDetails: { ParticipantRole: 'CLINICIAN_0', DisplayName: 'Dr. Martinez' },
      },
      {
        SegmentId: 'seg-003',
        BeginAudioTime: 54,
        EndAudioTime: 78,
        Content: 'It comes and goes, mostly in the afternoon. I would say about a four or five out of ten. The swelling is worse by the end of the day.',
        ParticipantDetails: { ParticipantRole: 'PATIENT_0', DisplayName: 'Patient' },
      },
      {
        SegmentId: 'seg-004',
        BeginAudioTime: 80,
        EndAudioTime: 115,
        Content: 'At thirty-two weeks that is very common. Your blood pressure today is one twenty over seventy-eight which is within normal range. I am going to recommend you elevate your legs when resting and reduce sodium intake. I also want to prescribe a low-dose magnesium supplement for the muscle tension.',
        ParticipantDetails: { ParticipantRole: 'CLINICIAN_0', DisplayName: 'Dr. Martinez' },
      },
      {
        SegmentId: 'seg-005',
        BeginAudioTime: 117,
        EndAudioTime: 135,
        Content: 'Should I be worried about preeclampsia? My sister had it during her pregnancy.',
        ParticipantDetails: { ParticipantRole: 'PATIENT_0', DisplayName: 'Patient' },
      },
      {
        SegmentId: 'seg-006',
        BeginAudioTime: 137,
        EndAudioTime: 195,
        Content: 'Your blood pressure is normal and there is no protein in your urine today, so those are reassuring signs. Given your family history I want to see you again in two weeks instead of four. Watch for sudden severe headache, vision changes, or rapid weight gain and contact us immediately if those occur. We will also run a repeat CBC and metabolic panel today.',
        ParticipantDetails: { ParticipantRole: 'CLINICIAN_0', DisplayName: 'Dr. Martinez' },
      },
    ],
  },
};

/**
 * Realistic HealthScribe clinical document fixture.
 * All EvidenceLinks reference SegmentIds from the transcript above.
 */
const SUMMARY_FIXTURE = {
  ClinicalDocumentation: {
    Sections: [
      {
        SectionName: 'CHIEF_COMPLAINT',
        Summary: [
          {
            SummarizedSegment: 'Patient presents at 32 weeks gestation with lower back pain (4-5/10) and ankle swelling for two weeks, worsening in the afternoon and evening.',
            EvidenceLinks: [{ SegmentId: 'seg-001' }, { SegmentId: 'seg-003' }],
          },
        ],
      },
      {
        SectionName: 'HISTORY_OF_PRESENT_ILLNESS',
        Summary: [
          {
            SummarizedSegment: 'Intermittent lower back pain rated 4-5/10, predominantly afternoon onset. Bilateral ankle edema worsening by end of day. Family history significant for preeclampsia (sister).',
            EvidenceLinks: [{ SegmentId: 'seg-003' }, { SegmentId: 'seg-005' }],
          },
        ],
      },
      {
        SectionName: 'ASSESSMENT',
        Summary: [
          {
            SummarizedSegment: 'BP 120/78 mmHg — within normal limits. No proteinuria. Findings reassuring against preeclampsia at this time. Musculoskeletal back pain and dependent edema consistent with third trimester.',
            EvidenceLinks: [{ SegmentId: 'seg-004' }, { SegmentId: 'seg-006' }],
          },
        ],
      },
      {
        SectionName: 'PLAN',
        Summary: [
          {
            SummarizedSegment: 'Elevate legs when resting. Reduce sodium intake. Prescribe low-dose magnesium supplement for muscle tension. Repeat CBC and metabolic panel today.',
            EvidenceLinks: [{ SegmentId: 'seg-004' }],
          },
          {
            SummarizedSegment: 'Follow-up in 2 weeks (earlier than standard 4-week interval) given family history of preeclampsia. Patient instructed to present immediately for sudden severe headache, vision changes, or rapid weight gain.',
            EvidenceLinks: [{ SegmentId: 'seg-006' }],
          },
        ],
      },
    ],
  },
};

/**
 * In-memory stub for IS3Service.
 * - getFile: returns pre-baked HealthScribe fixtures for any healthscribe/ key path
 * - listFiles: returns a fake audio file entry so getTranscriptionAudio works
 * - getSignedUrl: returns a placeholder URL
 * - All write operations are no-ops (in-memory, not persisted)
 */
@Injectable()
export class S3StubService implements IS3Service {
  async getFile(key: string, _bucket?: string): Promise<Buffer> {
    if (key.includes('transcript.json')) {
      return Buffer.from(JSON.stringify(TRANSCRIPT_FIXTURE, null, 2), 'utf-8');
    }
    if (key.includes('summary.json')) {
      return Buffer.from(JSON.stringify(SUMMARY_FIXTURE, null, 2), 'utf-8');
    }
    // Generic fallback for any other file
    return Buffer.from('{}', 'utf-8');
  }

  async listFiles(prefix: string, _bucket?: string): Promise<S3FileItem[]> {
    // Return a fake audio file so getTranscriptionAudio doesn't throw
    return [
      {
        Key: `${prefix}/demo-audio.mp4`,
        LastModified: new Date(),
        Size: 1024 * 1024 * 4, // 4 MB
        ETag: '"demo-etag-001"',
      },
    ];
  }

  async getSignedUrl(key: string, _expiresIn?: number, _bucket?: string): Promise<string> {
    return `https://demo-presigned.s3.amazonaws.com/${key}?X-Amz-Expires=3600&X-Amz-Signature=demo`;
  }

  async uploadFile(_key: string, _file: Buffer, _contentType?: string, _bucket?: string): Promise<void> {
    // no-op
  }

  async uploadFileWithMD5(_key: string, _file: Buffer, _contentType?: string, _bucket?: string): Promise<void> {
    // no-op
  }

  async deleteFile(_key: string, _bucket?: string): Promise<void> {
    // no-op
  }

  async copyFile(_sourceKey: string, _destinationKey: string, _bucket?: string): Promise<void> {
    // no-op
  }

  async getObjectContentType(_key: string, _bucket?: string): Promise<string | undefined> {
    return 'video/mp4';
  }
}

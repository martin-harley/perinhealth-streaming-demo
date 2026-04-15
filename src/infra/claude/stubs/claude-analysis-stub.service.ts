import { Injectable } from '@nestjs/common';
import {
  IClinicalAnalysisService,
  ClinicalAnalysisInput,
  ClinicalAnalysisResult,
} from '../interfaces/claude-analysis.interface';

/**
 * In-memory stub for IClinicalAnalysisService.
 * Returns a realistic pre-baked analysis of the OB/GYN prenatal visit fixture
 * so demo mode works without an Anthropic API key.
 */
@Injectable()
export class ClaudeAnalysisStubService implements IClinicalAnalysisService {
  async analyzeVisit(_input: ClinicalAnalysisInput): Promise<ClinicalAnalysisResult> {
    return {
      BillingCodes: [
        {
          code: '99214',
          type: 'CPT',
          description: 'Office or other outpatient visit, moderate medical decision making',
          confidence: 'high',
          evidenceTime: null,
          evidenceSummary:
            'Visit involves two or more chronic conditions with exacerbation (back pain, edema) and management of preeclampsia risk — consistent with moderate complexity.',
        },
        {
          code: 'Z34.32',
          type: 'ICD-10',
          description: 'Encounter for supervision of normal pregnancy, third trimester',
          confidence: 'high',
          evidenceTime: '1:20',
          evidenceSummary: 'Provider explicitly states patient is at 32 weeks gestation.',
        },
        {
          code: 'O26.719',
          type: 'ICD-10',
          description: 'Subluxation of symphysis pubis in pregnancy, unspecified trimester',
          confidence: 'medium',
          evidenceTime: '0:12',
          evidenceSummary:
            'Lower back pain in third trimester — musculoskeletal etiology documented in assessment.',
        },
        {
          code: 'O12.03',
          type: 'ICD-10',
          description: 'Gestational edema, third trimester',
          confidence: 'high',
          evidenceTime: '0:12',
          evidenceSummary:
            'Bilateral ankle edema worsening by end of day, explicitly documented and assessed.',
        },
        {
          code: 'Z82.49',
          type: 'ICD-10',
          description: 'Family history of ischemic heart disease and other diseases of the circulatory system',
          confidence: 'medium',
          evidenceTime: '1:57',
          evidenceSummary:
            'Family history of preeclampsia (sister) documented — drives earlier follow-up interval.',
        },
        {
          code: '85025',
          type: 'CPT',
          description: 'Complete blood count (CBC) with differential',
          confidence: 'high',
          evidenceTime: '2:17',
          evidenceSummary: 'Provider explicitly orders repeat CBC at end of visit.',
        },
        {
          code: '80053',
          type: 'CPT',
          description: 'Comprehensive metabolic panel',
          confidence: 'high',
          evidenceTime: '2:17',
          evidenceSummary: 'Provider explicitly orders metabolic panel at end of visit.',
        },
      ],
      DocumentationGaps: [
        'Magnesium supplement dosage and frequency not specified — required for accurate prescription documentation and claim support.',
        'Sodium restriction guidance given verbally but target intake (mg/day) not documented.',
        'Gestational age confirmed verbally (32 weeks) but no reference to ultrasound or LMP calculation in the record.',
        'Preeclampsia risk stratification not formally documented — family history noted but no formal risk score recorded.',
        'Patient education provided (warning signs) but no documentation that patient verbalized understanding.',
      ],
      FlaggedStatements: [
        {
          statement:
            'Watch for sudden severe headache, vision changes, or rapid weight gain and contact us immediately if those occur.',
          time: '2:17',
          flag:
            'Preeclampsia warning signs communicated — ensure patient received written instructions and that this is documented as a safety counseling event for liability purposes.',
          severity: 'warning',
        },
        {
          statement: 'I also want to prescribe a low-dose magnesium supplement for the muscle tension.',
          time: '1:20',
          flag:
            'Prescription order without dose or frequency — documentation gap that could cause pharmacy or billing issue.',
          severity: 'warning',
        },
        {
          statement: 'My sister had it during her pregnancy.',
          time: '1:57',
          flag:
            'Positive family history of preeclampsia — consider formal preeclampsia risk assessment tool (e.g. ACOG criteria) and document result.',
          severity: 'info',
        },
      ],
    };
  }
}

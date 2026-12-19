import { createHash } from 'crypto';

/**
 * Onboarding documents interpreters must sign. Bump `version` whenever the text changes:
 * each signature records the exact version (and a SHA-256 of the text) that was signed.
 * NOTE: these are templates and should be reviewed by counsel before production use.
 */
export const DOCUMENT_VERSION = '2026-12-v1';

export type DocumentType = 'NDA' | 'CONTRACTOR_AGREEMENT';

export type OnboardingDocument = {
  type: DocumentType;
  title: string;
  version: string;
  sections: { heading: string; body: string }[];
};

const COMPANY = 'Rolling Translations LLC ("Rolling Translations", operator of the Rolling Connect platform)';

export const ONBOARDING_DOCUMENTS: OnboardingDocument[] = [
  {
    type: 'NDA',
    title: 'Confidentiality and Non-Disclosure Agreement',
    version: DOCUMENT_VERSION,
    sections: [
      {
        heading: '1. Parties',
        body: `This Agreement is between ${COMPANY} and the individual who signs below (the "Interpreter").`,
      },
      {
        heading: '2. Confidential Information',
        body:
          'Confidential Information means everything the Interpreter hears, sees, or learns while providing interpretation services, including: the identity of clients, patients, and other participants; the content of any conversation, call, document, or recording; health, legal, financial, immigration, or other personal information; and non-public information about Rolling Translations, its clients, pricing, rates, technology, and business practices.',
      },
      {
        heading: '3. Obligations',
        body:
          'The Interpreter will (a) keep all Confidential Information strictly confidential; (b) use it only to perform interpretation services requested through Rolling Connect; (c) never disclose it to any third party, including family members and colleagues; (d) never record, transcribe, screenshot, or store any call, conversation, or client data except through tools provided by Rolling Translations; and (e) immediately report any suspected unauthorized disclosure or loss of data.',
      },
      {
        heading: '4. Professional Ethics',
        body:
          'The Interpreter will interpret accurately and completely, without adding, omitting, or altering meaning; will remain impartial; and will disclose any conflict of interest before accepting an assignment. The Interpreter will not give advice, opinions, or personal views to any party.',
      },
      {
        heading: '5. Assessment Materials',
        body:
          'Assessment scenarios, questions, scripts, and scoring criteria are confidential. The Interpreter will not share, copy, or publish them, and will complete the assessment independently, without assistance from other people or automated tools.',
      },
      {
        heading: '6. Exclusions',
        body:
          'These obligations do not apply to information that is or becomes public through no fault of the Interpreter, or that must be disclosed by law, provided the Interpreter gives Rolling Translations prompt notice where legally permitted.',
      },
      {
        heading: '7. Term and Remedies',
        body:
          'These obligations continue during the Interpreter\'s relationship with Rolling Translations and for five (5) years afterward, and indefinitely for personal health and legal information. Rolling Translations may seek injunctive relief and any other remedy available by law for a breach.',
      },
      {
        heading: '8. Electronic Signature',
        body:
          'The Interpreter agrees that typing their full legal name below is a legally binding electronic signature under the U.S. ESIGN Act and applicable state law.',
      },
    ],
  },
  {
    type: 'CONTRACTOR_AGREEMENT',
    title: 'Independent Contractor Agreement',
    version: DOCUMENT_VERSION,
    sections: [
      {
        heading: '1. Relationship',
        body: `This Agreement is between ${COMPANY} and the individual who signs below (the "Contractor"). The Contractor is an independent contractor, not an employee, partner, or agent of Rolling Translations. The Contractor is responsible for their own taxes, insurance, equipment, and internet connection, and is not entitled to employee benefits.`,
      },
      {
        heading: '2. Services',
        body:
          'The Contractor may offer on-demand over-the-phone (OPI) and video (VRI) interpretation services through Rolling Connect in the language pairs approved by Rolling Translations. The Contractor decides when to make themselves available and may accept or decline individual requests, subject to the platform\'s availability and conduct rules.',
      },
      {
        heading: '3. Qualification and Approval',
        body:
          'Providing services requires successful completion of onboarding, including this Agreement, the Confidentiality Agreement, and the language and interpreting assessment. Rolling Translations decides, in its discretion, whether and when the Contractor is approved to receive requests. Completing onboarding does not by itself guarantee approval or any volume of work.',
      },
      {
        heading: '4. Compensation',
        body:
          'The Contractor is paid the per-minute rate communicated by Rolling Translations for each service type (OPI or VRI), calculated on completed billable minutes in accordance with the platform\'s billing rules, with partial minutes rounded up to the next full minute. Rates may be changed prospectively with notice. Payment terms and schedule are communicated by Rolling Translations.',
      },
      {
        heading: '5. Standards of Conduct',
        body:
          'The Contractor will comply with professional interpreter codes of ethics, interpret accurately and completely, remain impartial, protect confidentiality, behave professionally, arrive on time, and use a quiet, private location with a reliable connection and working audio and video equipment.',
      },
      {
        heading: '6. Recording and Monitoring',
        body:
          'The Contractor understands that assessments are recorded and evaluated by automated systems and by Rolling Translations staff, and that calls may be monitored or recorded for quality, training, and compliance purposes where permitted by law.',
      },
      {
        heading: '7. Confidentiality and Data Protection',
        body:
          'The Contractor is bound by the separate Confidentiality and Non-Disclosure Agreement and will handle all client and patient information in accordance with applicable privacy laws, including HIPAA where relevant.',
      },
      {
        heading: '8. Non-Circumvention',
        body:
          'During the term and for twelve (12) months afterward, the Contractor will not solicit Rolling Translations\' clients for interpretation services that were introduced through Rolling Connect, other than through Rolling Translations.',
      },
      {
        heading: '9. Term and Termination',
        body:
          'This Agreement begins on the date of signature and continues until terminated by either party with written notice. Rolling Translations may suspend or end access immediately for breach of this Agreement, misconduct, or quality concerns.',
      },
      {
        heading: '10. General',
        body:
          'This Agreement, together with the Confidentiality Agreement, is the entire agreement between the parties on this subject and may be amended only in writing or by an updated version that the Contractor accepts electronically. If any provision is unenforceable, the remainder stays in effect. This Agreement is governed by the laws of the State of Florida, without regard to conflict-of-law rules.',
      },
      {
        heading: '11. Electronic Signature',
        body:
          'The Contractor agrees that typing their full legal name below is a legally binding electronic signature under the U.S. ESIGN Act and applicable state law.',
      },
    ],
  },
];

export function getDocument(type: string): OnboardingDocument | undefined {
  return ONBOARDING_DOCUMENTS.find((d) => d.type === type);
}

export function documentPlainText(doc: OnboardingDocument): string {
  return [doc.title, `Version ${doc.version}`, ...doc.sections.map((s) => `${s.heading}\n${s.body}`)].join('\n\n');
}

export function documentHash(doc: OnboardingDocument): string {
  return createHash('sha256').update(documentPlainText(doc)).digest('hex');
}

export const RECORDING_CONSENT_VERSION = '2026-12-v2';
export const RECORDING_CONSENT_TEXT = [
  'I consent to Rolling Translations recording my video and audio for the entire duration of this assessment.',
  'I understand that my assessment will be reviewed by Rolling Translations staff, and that Rolling Translations may also process my recordings and responses with automated tools (such as transcription and AI-assisted analysis) to help staff with the evaluation. Final decisions are made by our staff.',
  'Evaluation is based only on what I say (language accuracy, completeness, terminology, and interpreting protocol); it does not assess my appearance, facial expressions, personality, or emotions.',
  'Recordings are stored securely, are accessible only to authorized Rolling Translations staff, and are deleted after the retention period.',
];

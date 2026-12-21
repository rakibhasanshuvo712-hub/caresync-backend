import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env';
import { Doctor } from '../models/Doctor';

export type UrgencyLevel = 'Routine' | 'Prompt' | 'Emergency';

export interface AiChatInput {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiChatResult {
  reply: string;
  recommendedDepartment: string;
  urgencyLevel: UrgencyLevel;
  suggestedDoctors: unknown[];
  disclaimer: string;
}

const DISCLAIMER =
  'Disclaimer: CareSync AI Health Assistant provides general informational triage only and does not replace professional medical advice, diagnosis, or treatment. For severe or life-threatening emergencies, call emergency services immediately.';

const EMERGENCY_KEYWORDS = [
  'severe chest pain',
  'chest pain radiating',
  'cannot breathe',
  "can't breathe",
  'trouble breathing',
  'stroke',
  'face drooping',
  'slurred speech',
  'unconscious',
  'fainted',
  'severe bleeding',
  'overdose',
  'suicidal',
];

const PROMPT_KEYWORDS = [
  'high fever',
  'chest tightness',
  'shortness of breath',
  'persistent vomiting',
  'severe headache',
  'swelling',
  'sudden numbness',
  'fracture',
  'wheezing',
];

const DEPARTMENT_KEYWORDS: Array<{ department: string; keywords: string[] }> = [
  {
    department: 'Cardiology',
    keywords: [
      'heart',
      'chest',
      'palpitation',
      'blood pressure',
      'hypertension',
      'shortness of breath',
      'cardiac',
      'cholesterol',
      'pulse',
    ],
  },
  {
    department: 'Neurology',
    keywords: [
      'headache',
      'migraine',
      'dizzy',
      'dizziness',
      'seizure',
      'numbness',
      'stroke',
      'nerve',
      'brain',
      'memory',
      'tremor',
    ],
  },
  {
    department: 'Pediatrics',
    keywords: [
      'child',
      'baby',
      'infant',
      'toddler',
      'kid',
      'pediatric',
      'vaccination',
      'newborn',
    ],
  },
  {
    department: 'Dermatology',
    keywords: [
      'skin',
      'rash',
      'acne',
      'eczema',
      'itching',
      'itchy',
      'allergy',
      'hives',
      'hair loss',
      'mole',
      'psoriasis',
    ],
  },
  {
    department: 'Orthopedics',
    keywords: [
      'bone',
      'joint',
      'knee',
      'back pain',
      'shoulder',
      'fracture',
      'sprain',
      'arthritis',
      'neck pain',
      'spine',
      'muscle',
    ],
  },
  {
    department: 'General Medicine',
    keywords: [
      'fever',
      'cold',
      'cough',
      'flu',
      'stomach',
      'fatigue',
      'weakness',
      'checkup',
      'diabetes',
      'infection',
      'sore throat',
      'nausea',
    ],
  },
];

function detectDepartment(text: string): string {
  const lower = text.toLowerCase();
  for (const entry of DEPARTMENT_KEYWORDS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.department;
    }
  }
  return 'General Medicine';
}

function detectUrgency(text: string): UrgencyLevel {
  const lower = text.toLowerCase();
  if (EMERGENCY_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'Emergency';
  }
  if (PROMPT_KEYWORDS.some((kw) => lower.includes(kw))) {
    return 'Prompt';
  }
  return 'Routine';
}

export async function runHealthTriage(input: AiChatInput): Promise<AiChatResult> {
  const { message, history = [] } = input;

  let recommendedDepartment = detectDepartment(message);
  let urgencyLevel: UrgencyLevel = detectUrgency(message);
  let reply = '';

  if (env.gemini.apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.gemini.apiKey });

      const systemInstruction = `You are CareSync AI Health Assistant, a calm, clinical triage assistant.
Respond in concise, helpful language (under 200 words) with:
1. A brief empathetic acknowledgment of the symptoms.
2. Safe initial self-care guidance and warning signs to watch for.
3. Recommend the single best medical department from: Cardiology, Neurology, Pediatrics, Dermatology, Orthopedics, General Medicine.
4. Classify urgency mentally as Routine, Prompt, or Emergency; if Emergency, tell the patient to seek immediate emergency care.
Do NOT diagnose definitively or prescribe medications.`;

      const contextText = history
        .map((m) => `${m.role === 'user' ? 'Patient' : 'Assistant'}: ${m.content}`)
        .join('\n');

      const prompt = contextText
        ? `${contextText}\nPatient: ${message}`
        : `Patient: ${message}`;

      const response = await ai.models.generateContent({
        model: env.gemini.model,
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.35,
          maxOutputTokens: 450,
        },
      });

      if (response.text?.trim()) {
        reply = response.text.trim();
        const deptFromReply = detectDepartment(reply);
        if (recommendedDepartment === 'General Medicine' && deptFromReply !== 'General Medicine') {
          recommendedDepartment = deptFromReply;
        }
        const urgencyFromReply = detectUrgency(reply);
        if (urgencyFromReply === 'Emergency') urgencyLevel = 'Emergency';
      }
    } catch (err) {
      console.warn('[AI] Gemini API failed, falling back to deterministic triage:', err);
    }
  }

  if (!reply) {
    const urgencyNote =
      urgencyLevel === 'Emergency'
        ? 'These symptoms could be serious. Please seek immediate emergency medical attention or call your local emergency helpline right away.'
        : urgencyLevel === 'Prompt'
          ? 'We recommend arranging a prompt consultation with a specialist within the next 24–48 hours.'
          : 'A routine consultation with a verified specialist is appropriate to evaluate your symptoms.';

    reply =
      `Based on your description, consulting our **${recommendedDepartment}** department is recommended.\n\n` +
      `${urgencyNote}\n\n` +
      `In the meantime, rest, stay hydrated, and note when your symptoms started, their severity, and any current medications to share with your doctor. ` +
      `You can book with one of our verified ${recommendedDepartment} specialists below.`;
  }

  const suggestedDoctors = await Doctor.find({
    isVerified: true,
    verificationStatus: 'verified',
    department: recommendedDepartment,
  })
    .sort({ rating: -1, experienceYears: -1 })
    .limit(4)
    .lean();

  return {
    reply,
    recommendedDepartment,
    urgencyLevel,
    suggestedDoctors,
    disclaimer: DISCLAIMER,
  };
}

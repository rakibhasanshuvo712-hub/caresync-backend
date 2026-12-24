import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env';
import { Doctor } from '../models/Doctor';
import { User } from '../models/User';

export type UrgencyLevel = 'Routine' | 'Prompt' | 'Emergency';

export type ValidDepartment =
  | 'Cardiology'
  | 'Neurology'
  | 'Pediatrics'
  | 'Dermatology'
  | 'Orthopedics'
  | 'General Medicine';

const VALID_DEPARTMENTS: ValidDepartment[] = [
  'Cardiology',
  'Neurology',
  'Pediatrics',
  'Dermatology',
  'Orthopedics',
  'General Medicine',
];

export interface AiChatInput {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiChatResult {
  reply: string;
  recommendedDepartment: ValidDepartment;
  urgencyLevel: UrgencyLevel;
  suggestedDoctors: unknown[];
  disclaimer: string;
}

const DISCLAIMER =
  'Disclaimer: CareSync AI Health Assistant provides general informational triage only and does not replace professional medical advice, diagnosis, or treatment.';

const EMERGENCY_KEYWORDS = [
  'severe chest pain',
  'chest pain radiating',
  'cannot breathe',
  "can't breathe",
  'trouble breathing',
  'difficulty breathing',
  'stroke',
  'face drooping',
  'slurred speech',
  'unconscious',
  'fainted',
  'severe bleeding',
  'overdose',
  'suicidal',
  'heart attack',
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
  'palpitation',
];

const DEPARTMENT_KEYWORDS: Array<{
  department: ValidDepartment;
  keywords: string[];
}> = [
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

function detectDepartment(text: string): ValidDepartment {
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

function normalizeDepartment(raw?: string): ValidDepartment | null {
  if (!raw) return null;
  const match = VALID_DEPARTMENTS.find(
    (d) => d.toLowerCase() === raw.trim().toLowerCase(),
  );
  return match || null;
}

function normalizeUrgency(raw?: string): UrgencyLevel | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'emergency') return 'Emergency';
  if (lower === 'prompt') return 'Prompt';
  if (lower === 'routine') return 'Routine';
  return null;
}

function parseGeminiJson(text: string): {
  reply?: string;
  recommendedDepartment?: string;
  urgencyLevel?: string;
} | null {
  try {
    const cleaned = text
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

export async function runHealthTriage(input: AiChatInput): Promise<AiChatResult> {
  const { message, history = [] } = input;

  const isRedFlag = detectUrgency(message) === 'Emergency';
  let recommendedDepartment: ValidDepartment = detectDepartment(message);
  let urgencyLevel: UrgencyLevel = detectUrgency(message);
  let reply = '';

  if (env.gemini.apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.gemini.apiKey });

      const systemInstruction = `You are CareSync AI Health Assistant, a clinical triage assistant.
Always respond with VALID JSON ONLY (no markdown fences) matching this exact schema:
{
  "reply": "Clear, empathetic triage guidance under 180 words. Do not diagnose or prescribe medications. Include a brief reminder that AI does not replace professional medical advice.",
  "recommendedDepartment": "Cardiology | Neurology | Pediatrics | Dermatology | Orthopedics | General Medicine",
  "urgencyLevel": "Routine | Prompt | Emergency"
}
If the user mentions red-flag symptoms (severe chest pain, difficulty breathing, stroke signs, fainting, severe bleeding), set urgencyLevel to "Emergency" and advise calling 999 / 112 immediately.`;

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
          responseMimeType: 'application/json',
          temperature: 0.3,
          maxOutputTokens: 450,
        },
      });

      const rawText = response.text?.trim();
      if (rawText) {
        const parsed = parseGeminiJson(rawText);
        if (parsed?.reply) {
          reply = parsed.reply.trim();
          const dept = normalizeDepartment(parsed.recommendedDepartment);
          if (dept) recommendedDepartment = dept;
          const urg = normalizeUrgency(parsed.urgencyLevel);
          if (urg) urgencyLevel = urg;
        }
      }
    } catch {
      // Gracefully fall back without exposing API key or crashing
      console.warn('[AI] Gemini request failed; using fallback triage.');
    }
  }

  // Force Emergency override for red-flag symptoms
  if (isRedFlag) {
    urgencyLevel = 'Emergency';
    const emergencyAlert =
      'URGENT: Your symptoms may indicate a medical emergency. Please call 999 / 112 or go to the nearest emergency room immediately.';
    reply = reply ? `${emergencyAlert}\n\n${reply}` : emergencyAlert;
  } else if (!reply) {
    const urgencyNote =
      urgencyLevel === 'Prompt'
        ? 'We recommend arranging a prompt consultation with a specialist within 24–48 hours.'
        : 'A routine consultation with a verified specialist is appropriate to evaluate your symptoms.';

    reply =
      `Based on your symptoms, consulting a **${recommendedDepartment}** specialist is recommended.\n\n` +
      `${urgencyNote} Rest, stay hydrated, and note when your symptoms started so you can share them with your doctor.`;
  }

  // Guarantee disclaimer is present
  if (!reply.toLowerCase().includes('replace professional medical advice')) {
    reply = `${reply}\n\n${DISCLAIMER}`;
  }

  const activeOperators = await User.find({
    role: 'operator',
    isActive: true,
  }).distinct('_id');

  const suggestedDoctors = await Doctor.find({
    isVerified: true,
    verificationStatus: 'verified',
    userId: { $in: activeOperators },
    department: recommendedDepartment,
  })
    .select('_id name specialty department consultationFee rating clinicName')
    .sort({ rating: -1, experienceYears: -1 })
    .limit(2)
    .lean();

  return {
    reply,
    recommendedDepartment,
    urgencyLevel,
    suggestedDoctors,
    disclaimer: DISCLAIMER,
  };
}

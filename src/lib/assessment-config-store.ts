import { prisma } from './prisma';
import { AssessmentConfig, DEFAULT_CONFIG, normalizeConfig } from './assessment-scoring';

const KEY = 'assessment_config';

export async function getAssessmentConfig(): Promise<AssessmentConfig> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: KEY } });
    if (!row) return DEFAULT_CONFIG;
    return normalizeConfig(JSON.parse(row.value));
  } catch {
    return DEFAULT_CONFIG;
  }
}

export async function saveAssessmentConfig(input: unknown): Promise<AssessmentConfig> {
  const config = normalizeConfig(input);
  await prisma.systemSetting.upsert({
    where: { key: KEY },
    update: { value: JSON.stringify(config) },
    create: { key: KEY, value: JSON.stringify(config) },
  });
  return config;
}

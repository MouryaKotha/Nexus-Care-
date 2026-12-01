import { z } from 'zod';
import config from '../config/env.js';
import { langCode } from './common.js';

const body = (max) => z.string().trim().min(1, 'Required').max(max, `Must be at most ${max} characters`);

export const symptomSchema = z.object({ symptoms: body(config.ai.maxInputChars), lang: langCode });
export const mentorSchema = z.object({ message: body(config.ai.maxInputChars), lang: langCode });
export const translateSchema = z.object({
    text: body(config.ai.maxTranslateChars),
    lang: z.string().trim().max(40).optional(),
    level: z.string().trim().max(20).optional(),
});

import { GoogleGenerativeAI } from '@google/generative-ai';
import config from '../../config/env.js';
import logger from '../../utils/logger.js';

let client;
const getClient = () => {
    if (!config.ai.apiKey) {
        const err = new Error('AI service is not configured');
        err.status = 503;
        err.expose = true;
        throw err;
    }
    client ??= new GoogleGenerativeAI(config.ai.apiKey);
    return client;
};

/** Single place that defines the Gemini model + generation limits for every module. */
export const getGeminiModel = (overrides = {}) =>
    getClient().getGenerativeModel(
        {
            model: config.ai.model,
            generationConfig: {
                temperature: 0.5,
                topP: 0.95,
                topK: 40,
                maxOutputTokens: config.ai.maxOutputTokens,
                ...overrides,
            },
        },
        { timeout: config.ai.timeoutMs },
    );

/**
 * generateText(prompt) -> string. Output is length-capped. Exported through an object so tests can stub it.
 */
export const aiClient = {
    async generateText(prompt, overrides) {
        try {
            const result = await getGeminiModel(overrides).generateContent(prompt);
            const text = result.response.text() || '';
            return text.length > config.ai.maxOutputChars ? `${text.slice(0, config.ai.maxOutputChars)}…` : text;
        } catch (err) {
            if (err.status === 503 && err.expose) throw err;
            logger.error({ msg: err.message }, 'Gemini request failed');
            const e = new Error('The AI service is temporarily unavailable. Please try again shortly.');
            e.status = 502;
            e.expose = true;
            throw e;
        }
    },
};

export default aiClient;

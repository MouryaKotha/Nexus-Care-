import aiClient from '../ai/gemini/geminiConfig.js';
import Conversation from '../models/Conversation.js';
import { getSymptomPrompt } from '../ai/prompts/symptomPrompt.js';
import { getMentorPrompt } from '../ai/prompts/mentorPrompt.js';
import { getTranslatorPrompt } from '../ai/prompts/translatorPrompt.js';
import { detectEmergency, emergencyMessage } from '../services/emergencyDetector.js';
import { cleanForPrompt } from '../ai/promptSafety.js';

const MAX_STORED_MESSAGES = 40;

const loadHistory = async (userId, aiType, take) => {
    const conv = await Conversation.findOne({ userId, aiType }).select('messages').lean();
    const messages = (conv?.messages || []).slice(-take);
    return messages.map((m) => `${m.role === 'user' ? 'User' : 'AI'}: ${cleanForPrompt(m.content, 600)}`).join('\n');
};

const saveExchange = (userId, aiType, userText, modelText) =>
    Conversation.updateOne(
        { userId, aiType },
        {
            $push: {
                messages: {
                    $each: [
                        { role: 'user', content: userText.slice(0, 8000) },
                        { role: 'model', content: modelText.slice(0, 12000) },
                    ],
                    $slice: -MAX_STORED_MESSAGES,
                },
            },
        },
        { upsert: true },
    );

export const symptomCheck = async (req, res) => {
    const { symptoms, lang } = req.body;
    const emergency = detectEmergency(symptoms);
    const banner = emergency ? `EMERGENCY_WARNING:\n${emergencyMessage(lang)}\n\n` : '';

    let analysis;
    try {
        const history = await loadHistory(req.user._id, 'symptom', 5);
        analysis = await aiClient.generateText(getSymptomPrompt(symptoms, req.user, history, lang));
    } catch (err) {
        // For emergencies the guidance must still be shown even when the AI is unavailable.
        if (!emergency) throw err;
        analysis = '';
    }

    // Guarantee the emergency banner is present even if the model forgot it.
    if (emergency && !analysis.startsWith('EMERGENCY_WARNING:')) analysis = banner + analysis;

    await saveExchange(req.user._id, 'symptom', symptoms, analysis).catch(() => {});
    res.status(200).json({ analysis, emergency });
};

export const mentorAI = async (req, res) => {
    const { message, lang } = req.body;
    const emergency = detectEmergency(message);

    let reply;
    try {
        const history = await loadHistory(req.user._id, 'mentor', 10);
        reply = await aiClient.generateText(getMentorPrompt(message, req.user, history, lang));
    } catch (err) {
        if (!emergency) throw err;
        reply = '';
    }
    if (emergency) reply = `🚨 ${emergencyMessage(lang)}\n\n${reply}`.trim();

    await saveExchange(req.user._id, 'mentor', message, reply).catch(() => {});
    res.status(200).json({ reply, emergency });
};

export const mediTranslate = async (req, res) => {
    const { text, lang, level } = req.body;
    const simplifiedText = await aiClient.generateText(getTranslatorPrompt(text, lang, level));
    await saveExchange(req.user._id, 'translator', `Translate to ${lang || 'English'}: ${text.slice(0, 1000)}`, simplifiedText).catch(() => {});
    res.status(200).json({ simplifiedText });
};

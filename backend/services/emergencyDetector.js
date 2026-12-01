/**
 * Rule-based emergency detection. Runs BEFORE (and independently of) the AI model so that
 * urgent guidance is shown even if the AI service is down.
 */
const PATTERNS = [
    // English
    /chest\s*(pain|pressure|tightness)|pain\s*in\s*(my\s*)?chest/i,
    /(can'?t|cannot|unable to|difficulty|trouble|hard to)\s*breath/i,
    /short(ness)?\s*of\s*breath/i,
    /stroke|face\s*droop|slurred\s*speech|sudden\s*(weakness|numbness)/i,
    /heart\s*attack|cardiac\s*arrest/i,
    /unconscious|unresponsive|passed\s*out|fainted|fainting|seizure|convuls/i,
    /severe\s*(bleeding|headache)|bleeding\s*(heavily|a lot|won'?t stop)|coughing\s*(up\s*)?blood|vomiting\s*blood/i,
    /suicid|kill\s*myself|end\s*my\s*life|want\s*to\s*die|self[-\s]*harm/i,
    /overdose|poison(ed|ing)?|swallowed\s*(bleach|pills)/i,
    /anaphyla|throat\s*(is\s*)?(closing|swelling)|swollen\s*(tongue|throat)/i,
    /severe\s*allergic/i,
    // Hindi (Devanagari + common transliteration)
    /सीने\s*(में)?\s*(दर्द|जकड़न)|साँस\s*(नहीं|लेने में (तकलीफ|दिक्कत))|सांस\s*(नहीं|लेने में (तकलीफ|दिक्कत))|बेहोश|दौरा|आत्महत्या|खून\s*(बह|आ)/i,
    /seene\s*mein\s*dard|saans\s*(nahi|lene mein)|behosh|khoon\s*beh/i,
    // Telugu
    /ఛాతీ\s*(నొప్పి|లో నొప్పి)|శ్వాస\s*(తీసుకోవడం|ఆడటం)?\s*(కష్టం|ఇబ్బంది)|స్పృహ\s*(తప్పి|కోల్పో)|ఆత్మహత్య|రక్తస్రావం|ఫిట్స్/i,
    /chaati\s*noppi|swasa\s*(kashtam|ibbandi)/i,
];

export const detectEmergency = (text = '') => {
    const t = String(text).slice(0, 5000);
    return PATTERNS.some((re) => re.test(t));
};

const MESSAGES = {
    en: 'This may be a medical emergency. Call your local emergency number NOW (India: 112 or 108 for an ambulance; US: 911; UK: 999) or go to the nearest emergency department. Do not wait for an online assessment. If someone is with you, ask them to stay with you. If you are having thoughts of harming yourself, call a crisis helpline (India: Tele-MANAS 14416) or emergency services immediately.',
    hi: 'यह चिकित्सीय आपातकाल हो सकता है। अभी अपने स्थानीय आपातकालीन नंबर पर कॉल करें (भारत: 112 या एम्बुलेंस के लिए 108) या निकटतम अस्पताल के आपातकालीन विभाग में जाएँ। ऑनलाइन आकलन का इंतज़ार न करें। यदि आप खुद को नुकसान पहुँचाने के बारे में सोच रहे हैं तो तुरंत Tele-MANAS 14416 या आपातकालीन सेवाओं को कॉल करें।',
    te: 'ఇది వైద్య అత్యవసర పరిస్థితి కావచ్చు. వెంటనే మీ స్థానిక అత్యవసర నంబర్‌కు కాల్ చేయండి (భారతదేశం: 112 లేదా అంబులెన్స్ కోసం 108) లేదా సమీప ఆసుపత్రి అత్యవసర విభాగానికి వెళ్లండి. ఆన్‌లైన్ అంచనా కోసం వేచి ఉండకండి. మిమ్మల్ని మీరు హాని చేసుకోవాలనే ఆలోచనలు ఉంటే వెంటనే Tele-MANAS 14416 లేదా అత్యవసర సేవలకు కాల్ చేయండి.',
};

export const emergencyMessage = (lang = 'en') => MESSAGES[lang] || MESSAGES.en;

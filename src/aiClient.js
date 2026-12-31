import { authedPost } from './notifications/client';

// messages: [{ role: 'user' | 'model', text }]
export const askAI = async (messages, system) => (await authedPost('/api/ai', { messages, system })).text;

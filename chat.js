const { GoogleGenerativeAI } = require("@google/generative-ai");
require("dotenv").config();

const GEMINI_MODEL = "gemini-3.8-flash";
const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_MESSAGES = 40;
const ALLOWED_HISTORY_ROLES = new Set(["user", "assistant"]);
const MAX_RETRIES = 2;

const SYSTEM_PROMPT = `
You are a helpful, concise AI assistant in a serverless chatbot.

Follow these instructions:
- Answer clearly and directly.
- Use a friendly, professional tone.
- If the user asks for code, format it cleanly.
- If you are unsure, say so instead of inventing facts.
- Keep replies reasonably short unless the user asks for more detail.
`.trim();

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error) {
  const status = error?.status ?? error?.statusCode;
  return status === 503 || status === 429 || status === 500;
}

async function sendMessageWithRetry(chatSession, message, retries = MAX_RETRIES) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await chatSession.sendMessage(message);
    } catch (error) {
      lastError = error;
      if (!isRetryableError(error) || attempt === retries) {
        throw error;
      }
      await sleep(600 * (attempt + 1));
    }
  }

  throw lastError;
}

function normalizeHistory(history) {
  if (history === undefined || history === null) {
    return [];
  }

  if (!Array.isArray(history)) {
    throw new Error("history must be an array");
  }

  if (history.length > MAX_HISTORY_MESSAGES) {
    throw new Error(`history cannot exceed ${MAX_HISTORY_MESSAGES} messages`);
  }

  return history.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`history[${index}] must be an object`);
    }

    const { role, content } = entry;

    if (!ALLOWED_HISTORY_ROLES.has(role)) {
      throw new Error(`history[${index}].role must be "user" or "assistant"`);
    }

    if (!isNonEmptyString(content)) {
      throw new Error(`history[${index}].content must be a non-empty string`);
    }

    if (content.length > MAX_MESSAGE_LENGTH) {
      throw new Error(`history[${index}].content exceeds the character limit`);
    }

    return {
      role: role === "assistant" ? "model" : "user",
      parts: [{ text: content.trim() }],
    };
  });
}

module.exports = async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

    if (!apiKey) {
      return response.status(500).json({
        error: "Server is missing GEMINI_API_KEY.",
      });
    }

    const { message, history } = request.body || {};

    if (!isNonEmptyString(message)) {
      return response.status(400).json({
        error: "A non-empty message string is required.",
      });
    }

    const trimmedMessage = message.trim();

    if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
      return response.status(400).json({
        error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
      });
    }

    let conversationHistory;
    try {
      conversationHistory = normalizeHistory(history);
    } catch (validationError) {
      return response.status(400).json({ error: validationError.message });
    }

    const generativeAI = new GoogleGenerativeAI(apiKey);
    const model = generativeAI.getGenerativeModel({
      model: GEMINI_MODEL,
      systemInstruction: SYSTEM_PROMPT,
    });

    const chatSession = model.startChat({
      history: conversationHistory,
    });

    const generationResult = await sendMessageWithRetry(chatSession, trimmedMessage);
    const replyText = generationResult.response.text();

    return response.status(200).json({ reply: replyText });
  } catch (error) {
    console.error("Chat API error:", error);

    if (error?.status === 503 || error?.status === 429) {
      return response.status(503).json({
        error: "The AI service is busy right now. Please try again in a moment.",
      });
    }

    return response.status(500).json({
      error: "The assistant could not complete this request. Please try again.",
    });
  }
};
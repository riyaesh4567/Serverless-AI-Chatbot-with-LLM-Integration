const chatForm = document.getElementById("chat-form");
const messageInput = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const messageList = document.getElementById("message-list");
const clearChatButton = document.getElementById("clear-chat");

const conversationHistory = [];

function appendMessage(role, content) {
  const messageElement = document.createElement("article");
  messageElement.className = `message ${role}`;

  const textElement = document.createElement("p");
  textElement.textContent = content;
  messageElement.appendChild(textElement);

  messageList.appendChild(messageElement);
  messageList.scrollTop = messageList.scrollHeight;
}

function setComposerDisabled(isDisabled) {
  messageInput.disabled = isDisabled;
  sendButton.disabled = isDisabled;
}

async function sendMessage(userMessage) {
  appendMessage("user", userMessage);
  setComposerDisabled(true);

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: userMessage,
        history: conversationHistory,
      }),
    });

    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || "The request failed.");
    }

    const assistantReply = payload.reply;

    conversationHistory.push({ role: "user", content: userMessage });
    conversationHistory.push({ role: "assistant", content: assistantReply });

    appendMessage("assistant", assistantReply);
  } catch (error) {
    appendMessage("error", error.message);
  } finally {
    setComposerDisabled(false);
    messageInput.focus();
  }
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const userMessage = messageInput.value.trim();
  if (!userMessage) {
    return;
  }

  messageInput.value = "";
  sendMessage(userMessage);
});

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

clearChatButton.addEventListener("click", () => {
  conversationHistory.length = 0;
  messageList.innerHTML = "";
  appendMessage("assistant", "Chat cleared. Ask a new question whenever you are ready.");
});


document.addEventListener("DOMContentLoaded", async () => {
    "use strict";

    // =========================================
    // AUTHENTICATION
    // =========================================

    const user = await requireAuth();
    if (!user) return;

    const currentUser = user;

    // =========================================
    // DOM ELEMENTS
    // =========================================

    const $ = (selector) => document.querySelector(selector);

    const conversationList = $("#conversationList");
    const conversationCount = $("#conversationCount");
    const conversationSearch = $("#conversationSearch");
    const conversationLoading = $("#conversationLoading");

    const chatWelcome = $("#chatWelcome");
    const activeChat = $("#activeChat");
    const activeChatName = $("#activeChatName");
    const activeChatAvatar = $("#activeChatAvatar");
    const activeChatStatus = $("#activeChatStatus");

    const chatMessages = $("#chatMessages");
    const messageForm = $("#messageForm");
    const messageInput = $("#messageInput");
    const sendMessageBtn = $("#sendMessageBtn");

    const themeToggle = $("#themeToggle");
    const themeIcon = $("#themeIcon");
    const themeLabel = $("#themeLabel");

    // =========================================
    // STATE
    // =========================================

    let conversations = [];
    let activeConversationId = null;
    let isSending = false;

    // =========================================
// SIDEBAR USER
// =========================================

const name = currentUser.name || "Builder";

const sidebarUserName = $("#sidebarUserName");
const sidebarUserEmail = $("#sidebarUserEmail");
const userAvatar = $("#userAvatar");

if (!sidebarUserName || !sidebarUserEmail || !userAvatar) {
    console.error("Chat sidebar elements are missing.", {
        sidebarUserName,
        sidebarUserEmail,
        userAvatar
    });
    return;
}

sidebarUserName.textContent = name;
sidebarUserEmail.textContent = currentUser.email || "";
userAvatar.textContent = name.trim().charAt(0).toUpperCase() || "U";
    // =========================================
    // THEME
    // =========================================

    function applyTheme(theme) {
        document.documentElement.dataset.theme = theme;

        document.body.classList.toggle(
            "light-theme",
            theme === "light"
        );

        if (themeIcon) {
            themeIcon.textContent = theme === "light" ? "☾" : "☼";
        }

        if (themeLabel) {
            themeLabel.textContent = theme === "light"
                ? "Dark mode"
                : "Light mode";
        }

        localStorage.setItem("buildbuddy-theme", theme);
    }

    applyTheme(localStorage.getItem("buildbuddy-theme") || "dark");

    themeToggle?.addEventListener("click", () => {
        const currentTheme =
            document.documentElement.dataset.theme ||
            (document.body.classList.contains("light-theme")
                ? "light"
                : "dark");

        applyTheme(currentTheme === "light" ? "dark" : "light");
    });

    // =========================================
    // LOGOUT
    // =========================================

    $("#logoutBtn")?.addEventListener("click", async () => {
        try {
            await logout();
        } finally {
            window.location.href = "login.html";
        }
    });

    // =========================================
    // API HELPER
    // =========================================

    async function apiRequest(url, options = {}) {
        const response = await fetch(url, {
            credentials: "include",
            ...options,
            headers: {
                ...(options.headers || {}),
                ...(options.body ? {
                    "Content-Type": "application/json"
                } : {})
            }
        });

        let data;

        try {
            data = await response.json();
        } catch {
            data = null;
        }

        if (!response.ok) {
            throw new Error(
                data?.detail || data?.message || "Request failed"
            );
        }

        return data;
    }

    // =========================================
    // HELPERS
    // =========================================

    function escapeHTML(value = "") {
        return String(value).replace(/[&<>"']/g, (character) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        }[character]));
    }

    function initial(name = "User") {
        return name.trim().charAt(0).toUpperCase() || "U";
    }

    function formatTime(value) {
        if (!value) return "";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "";

        return date.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    // =========================================
    // LOAD CONVERSATIONS
    // =========================================

    async function loadConversations() {
        conversationLoading.hidden = false;
        conversationLoading.textContent = "Loading conversations...";

        try {
            conversations = await apiRequest("/api/chat/conversations");

            if (!Array.isArray(conversations)) {
                conversations = [];
            }

            conversationCount.textContent = conversations.length;

            renderConversations();

        } catch (error) {
            console.error(error);

            conversationLoading.hidden = true;

            conversationList.innerHTML = `
                <div class="conversation-empty">
                    ${escapeHTML(error.message)}
                </div>
            `;
        }
    }

    // =========================================
    // RENDER CONVERSATIONS
    // =========================================

    function renderConversations() {
        const query = conversationSearch.value.trim().toLowerCase();

        const filtered = conversations.filter((conversation) => {
            const other = conversation.other_user || {};

            return (other.name || "").toLowerCase().includes(query);
        });

        conversationLoading.hidden = true;

        if (!filtered.length) {
            conversationList.innerHTML = `
                <div class="conversation-empty">
                    ${query
                        ? "No conversations found."
                        : "No conversations yet. Start a new chat!"}
                </div>
                <button type="button" class="start-chat-button" id="startChatButton">
                    + Start a conversation
                </button>
            `;

            $("#startChatButton")?.addEventListener("click", startNewConversation);
            return;
        }

        conversationList.innerHTML = filtered.map((conversation) => {
            const other = conversation.other_user || {};
            const otherName = other.name || "BuildBuddy";

            const preview =
                conversation.last_message?.content || "Start chatting";

            return `
                <button
                    type="button"
                    class="conversation-item ${
                        conversation.id === activeConversationId ? "active" : ""
                    }"
                    data-id="${escapeHTML(conversation.id)}"
                >
                    <div class="conversation-avatar">
                        ${escapeHTML(initial(otherName))}
                    </div>

                    <div class="conversation-details">
                        <div class="conversation-topline">
                            <strong>${escapeHTML(otherName)}</strong>
                            <time>${escapeHTML(formatTime(conversation.updated_at))}</time>
                        </div>
                        <p>${escapeHTML(preview)}</p>
                    </div>
                </button>
            `;
        }).join("") + `
            <button type="button" class="start-chat-button" id="startChatButton">
                + Start a conversation
            </button>
        `;

        conversationList.querySelectorAll("[data-id]").forEach((button) => {
            button.addEventListener("click", () => {
                openConversation(button.dataset.id);
            });
        });

        $("#startChatButton")?.addEventListener("click", startNewConversation);
    }

    // =========================================
    // START NEW CONVERSATION
    // =========================================

    async function startNewConversation() {
        try {
            const result = await apiRequest("/api/auth/users");

            const users = Array.isArray(result)
    ? result
    : result.users || [];

            if (!users.length) {
                alert("No other BuildBuddy accounts are available yet.");
                return;
            }

            const choice = prompt(
                "Choose a BuildBuddy:\n\n" +
                users.map((person, index) =>
                    `${index + 1}. ${person.name} (${person.email || "No email"})`
                ).join("\n") +
                "\n\nEnter the number:"
            );

            if (choice === null) return;

            const index = Number(choice) - 1;

            if (!Number.isInteger(index) || index < 0 || index >= users.length) {
                alert("Invalid selection.");
                return;
            }

            const selectedUser = users[index];

            const conversation = await apiRequest(
                "/api/chat/conversations",
                {
                    method: "POST",
                    body: JSON.stringify({
                        recipient_id: selectedUser.user_id
                    })
                }
            );

            await loadConversations();

            const conversationId = conversation.conversation?.id;

            if (conversationId) {
                await openConversation(conversationId);
            } else {
                const match = conversations.find((item) =>
                    item.participant_ids?.includes(selectedUser.user_id)
                );

                if (match) {
                    await openConversation(match.id);
                }
            }

        } catch (error) {
            console.error(error);
            alert(error.message || "Could not start conversation.");
        }
    }

    // =========================================
    // OPEN CONVERSATION
    // =========================================

    async function openConversation(id) {
        const conversation = conversations.find((item) => item.id === id);

        if (!conversation) return;

        activeConversationId = id;

        const other = conversation.other_user || {};
        const otherName = other.name || "BuildBuddy";

        activeChatName.textContent = otherName;
        activeChatAvatar.textContent = initial(otherName);
        activeChatStatus.textContent = "BuildBuddy";

        chatWelcome.hidden = true;
        activeChat.hidden = false;

        $("#chatWindow").classList.add("chat-open");

        renderConversations();

        await loadMessages(id);

        messageInput.focus();
    }

    // =========================================
    // LOAD MESSAGE HISTORY
    // =========================================

    async function loadMessages(id) {
        chatMessages.innerHTML = `
            <div class="conversation-loading">Loading messages...</div>
        `;

        try {
            const messages = await apiRequest(
                `/api/chat/conversations/${encodeURIComponent(id)}/messages`
            );

            renderMessages(messages);

        } catch (error) {
            console.error(error);

            chatMessages.innerHTML = `
                <div class="conversation-empty">
                    ${escapeHTML(error.message)}
                </div>
            `;
        }
    }

    // =========================================
    // RENDER MESSAGES
    // =========================================

    function renderMessages(messages) {
        if (!Array.isArray(messages) || messages.length === 0) {
            chatMessages.innerHTML = `
                <div class="messages-empty">No messages yet. Say hello!</div>
            `;
            return;
        }

        chatMessages.innerHTML = messages.map((message) => {
            const mine = message.sender_id === currentUser.user_id;

            return `
                <div class="message-row ${
                    mine ? "message-mine" : "message-theirs"
                }">
                    <div class="message-bubble">
                        <p>${escapeHTML(message.content)}</p>
                        <time>${escapeHTML(formatTime(message.created_at))}</time>
                    </div>
                </div>
            `;
        }).join("");

        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    // =========================================
    // SEND MESSAGE
    // =========================================

    messageForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (isSending || !activeConversationId) return;

        const content = messageInput.value.trim();

        if (!content) return;

        isSending = true;
        sendMessageBtn.disabled = true;

        try {
            await apiRequest(
                `/api/chat/conversations/${encodeURIComponent(activeConversationId)}/messages`,
                {
                    method: "POST",
                    body: JSON.stringify({ content })
                }
            );

            messageInput.value = "";

            await loadMessages(activeConversationId);
            await loadConversations();

        } catch (error) {
            console.error(error);
            alert(error.message || "Message could not be sent.");
        } finally {
            isSending = false;
            sendMessageBtn.disabled = false;
            messageInput.focus();
        }
    });

    // =========================================
    // SEARCH
    // =========================================

    conversationSearch.addEventListener("input", renderConversations);

    // =========================================
    // INITIALIZE
    // =========================================

    await loadConversations();

});

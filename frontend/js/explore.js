
document.addEventListener("DOMContentLoaded", async () => {
    "use strict";

    const $ = (selector) => document.querySelector(selector);

    const grid = $("#exploreUsersGrid");
    const loading = $("#exploreLoading");
    const emptyState = $("#exploreEmptyState");
    const searchInput = $("#exploreSearch");
    const clearSearch = $("#clearSearch");
    const resultsCount = $("#userResultsCount");
    const resultsTitle = $("#resultsTitle");
    const resultsSubtitle = $("#resultsSubtitle");
    const resetButton = $("#resetExploreFilters");
    const filterButtons = document.querySelectorAll(".filter-chip");
    const incomingRequestsSection = $("#incomingRequestsSection");
const incomingRequestsList = $("#incomingRequestsList");
const incomingRequestsCount = $("#incomingRequestsCount");

    let currentUser = null;
let allUsers = [];
let activeFilter = "all";
let searchTerm = "";

const pendingConnectionIds = new Set();
const connectedUserIds = new Set();
const sendingConnectionIds = new Set();
    // =========================================
    // AUTHENTICATION
    // =========================================

    if (typeof requireAuth === "function") {
        currentUser = await requireAuth();

        if (!currentUser) return;
    } else {
        try {
            const response = await fetch("/api/auth/me", {
                credentials: "include"
            });

            if (!response.ok) {
                window.location.href = "login.html";
                return;
            }

            currentUser = await response.json();
        } catch (error) {
            console.error("Authentication error:", error);
            return;
        }
    }

    // =========================================
    // SIDEBAR USER
    // =========================================

    const name = currentUser.name || "BuildBuddy";

    if ($("#sidebarUserName")) {
        $("#sidebarUserName").textContent = name;
    }

    if ($("#sidebarUserEmail")) {
        $("#sidebarUserEmail").textContent =
            currentUser.email || "";
    }

    if ($("#userAvatar")) {
        $("#userAvatar").textContent =
            name.trim().charAt(0).toUpperCase();
    }

    // =========================================
    // THEME
    // =========================================

    const themeToggle = $("#themeToggle");

    function updateThemeUI() {
        const currentTheme =
            document.documentElement.dataset.theme || "dark";

        if ($("#themeIcon")) {
            $("#themeIcon").textContent =
                currentTheme === "dark" ? "☼" : "☾";
        }

        if ($("#themeLabel")) {
            $("#themeLabel").textContent =
                currentTheme === "dark" ? "Light mode" : "Dark mode";
        }
    }

    const savedTheme = localStorage.getItem("buildbuddy-theme");

    if (savedTheme) {
        document.documentElement.dataset.theme = savedTheme;
    }

    updateThemeUI();

    themeToggle?.addEventListener("click", () => {
        const current =
            document.documentElement.dataset.theme || "dark";

        const next = current === "dark" ? "light" : "dark";

        document.documentElement.dataset.theme = next;
        localStorage.setItem("buildbuddy-theme", next);

        updateThemeUI();
    });

    // =========================================
    // LOGOUT
    // =========================================

    $("#logoutBtn")?.addEventListener("click", async () => {
        try {
            await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "include"
            });
        } catch (error) {
            console.error("Logout error:", error);
        }

        window.location.href = "login.html";
    });

    // =========================================
    // FETCH USERS
    // =========================================

    async function fetchUsers() {
        try {
            const response = await fetch("/api/auth/users", {
                credentials: "include"
            });

            if (response.status === 401) {
                window.location.href = "login.html";
                return;
            }

            if (!response.ok) {
                throw new Error("Could not load BuildBuddy users");
            }

            const data = await response.json();

            allUsers = Array.isArray(data.users)
                ? data.users
                : [];

            renderUsers();

        } catch (error) {
            console.error("Explore users error:", error);

            grid.innerHTML = `
                <div class="explore-loading">
                    <p>Unable to load users right now.</p>
                    <button type="button" id="retryExplore">
                        Try again
                    </button>
                </div>
            `;

            $("#retryExplore")?.addEventListener("click", fetchUsers);

        } finally {
            loading?.remove();
        }
    }

    // =========================================
    // SAFE HTML
    // =========================================

    function escapeHTML(value) {
        return String(value ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function normalizeArray(value) {
        if (Array.isArray(value)) {
            return value.filter(Boolean).map(String);
        }

        if (typeof value === "string" && value.trim()) {
            return value.split(",").map(item => item.trim()).filter(Boolean);
        }

        return [];
    }

    // =========================================
// CONNECTION STATUS
// =========================================

async function fetchConnectionStatus() {
    try {
        const [outgoingResponse, connectionsResponse] =
            await Promise.all([
                fetch("/api/connections/outgoing", {
                    credentials: "include"
                }),
                fetch("/api/connections/mine", {
                    credentials: "include"
                })
            ]);

        if (outgoingResponse.ok) {
            const outgoing = await outgoingResponse.json();

            pendingConnectionIds.clear();

            outgoing.forEach(request => {
                pendingConnectionIds.add(String(request.user_id));
            });
        }

        if (connectionsResponse.ok) {
            const connections = await connectionsResponse.json();

            connectedUserIds.clear();

            connections.forEach(connection => {
                connectedUserIds.add(String(connection.user_id));
            });
        }

    } catch (error) {
        console.error("Connection status error:", error);
    }
}


async function fetchIncomingRequests() {
    try {
        const response = await fetch("/api/connections/incoming", {
            credentials: "include"
        });

        if (!response.ok) {
            throw new Error("Could not load incoming requests");
        }

        const requests = await response.json();

        renderIncomingRequests(requests);

    } catch (error) {
        console.error("Incoming requests error:", error);
        incomingRequestsSection.hidden = true;
    }
}

function renderIncomingRequests(requests) {
    if (!requests.length) {
        incomingRequestsSection.hidden = true;
        incomingRequestsList.innerHTML = "";
        return;
    }

    incomingRequestsSection.hidden = false;

    incomingRequestsCount.textContent =
        `${requests.length} ${requests.length === 1 ? "request" : "requests"}`;

    incomingRequestsList.innerHTML = requests.map(request => {
        const name = escapeHTML(request.name || "BuildBuddy");
        const userId = escapeHTML(request.user_id);
        const requestId = escapeHTML(request.request_id);
        const skills = normalizeArray(request.skills);

        const skillText = skills.length
            ? skills.slice(0, 3).map(escapeHTML).join(" · ")
            : "Skills not added yet";

        return `
            <article class="incoming-request-card"
                data-request-id="${requestId}"
                data-user-id="${userId}">

                <div class="incoming-request-avatar">
                    ${escapeHTML(
                        (request.name || "B")
                            .trim()
                            .split(/\s+/)
                            .slice(0, 2)
                            .map(part => part.charAt(0))
                            .join("")
                            .toUpperCase()
                    )}
                </div>

                <div class="incoming-request-info">
                    <h3>${name}</h3>
                    <p>${skillText}</p>
                </div>

                <div class="incoming-request-actions">
                    <button type="button"
                        class="request-accept-button"
                        data-action="accept">
                        Accept
                    </button>

                    <button type="button"
                        class="request-reject-button"
                        data-action="reject">
                        Reject
                    </button>
                </div>
            </article>
        `;
    }).join("");
}


incomingRequestsList.addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const card = button.closest(".incoming-request-card");
    if (!card) return;

    const requestId = card.dataset.requestId;
    const action = button.dataset.action;

    const buttons = card.querySelectorAll("button");
    buttons.forEach(item => item.disabled = true);

    try {
        const response = await fetch(
            `/api/connections/${encodeURIComponent(requestId)}/${action}`,
            {
                method: "PATCH",
                credentials: "include"
            }
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.detail || `Could not ${action} request`);
        }

        await fetchIncomingRequests();
        await fetchConnectionStatus();
        renderUsers();

    } catch (error) {
        console.error("Request action error:", error);
        alert(error.message || "Something went wrong.");
        buttons.forEach(item => item.disabled = false);
    }
});


    // =========================================
    // FILTERING
    // =========================================

    function matchesFilter(user) {
        if (activeFilter === "all") return true;

        const skills = normalizeArray(user.skills);
        const interests = normalizeArray(user.interests);

        const searchable = [
            user.name,
            user.bio,
            ...skills,
            ...interests
        ].join(" ").toLowerCase();

        if (activeFilter === "designers") {
            return /design|figma|ui\/ux|graphic/.test(searchable);
        }

        if (activeFilter === "beginners") {
            return /beginner|learning|student|new to/.test(searchable);
        }

        if (activeFilter === "experts") {
            return /expert|experienced|senior|professional/.test(searchable);
        }

        return searchable.includes(activeFilter);
    }

    function matchesSearch(user) {
        if (!searchTerm) return true;

        const skills = normalizeArray(user.skills);
        const interests = normalizeArray(user.interests);

        const searchable = [
            user.name,
            user.bio,
            ...skills,
            ...interests
        ].join(" ").toLowerCase();

        return searchable.includes(searchTerm);
    }

    // =========================================
    // USER CARD
    // =========================================

    function createUserCard(user) {
        const userName = user.name || "BuildBuddy";
        const skills = normalizeArray(user.skills);
        const interests = normalizeArray(user.interests);

        const initials = userName
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part.charAt(0))
            .join("")
            .toUpperCase();

        const skillTags = skills.length
            ? skills.slice(0, 5).map(skill => `
                <span class="user-skill-tag">
                    ${escapeHTML(skill)}
                </span>
            `).join("")
            : `<span class="user-skill-tag">Skills not added</span>`;

        const interestTags = interests.length
            ? interests.slice(0, 4).map(interest => `
                <span class="user-skill-tag">
                    ${escapeHTML(interest)}
                </span>
            `).join("")
            : "";

        return `
            <article class="explore-user-card"
                data-user-id="${escapeHTML(user.user_id)}">

                <div class="user-card-top">

                    <div class="user-card-identity">

                        <div class="user-card-avatar">
                            ${escapeHTML(initials || "B")}
                        </div>

                        <div>
                            <h3 class="user-card-name">
                                ${escapeHTML(userName)}
                            </h3>

                            <p class="user-card-role">
                                BuildBuddy member
                            </p>
                        </div>

                    </div>

                    <button
                        type="button"
                        class="user-like-button"
                        data-user-id="${escapeHTML(user.user_id)}"
                        aria-label="Like ${escapeHTML(userName)}"
                        title="Like profile"
                    >
                        ♡ Like
                    </button>

                </div>

                <p class="user-card-bio">
                    ${escapeHTML(user.bio || "This member hasn't added a bio yet.")}
                </p>

                <div class="user-card-section">

                    <h4 class="user-card-section-title">
                        Skills
                    </h4>

                    <div class="user-card-tags">
                        ${skillTags}
                    </div>

                </div>

                ${interestTags ? `
                    <div class="user-card-section">

                        <h4 class="user-card-section-title">
                            Interests
                        </h4>

                        <div class="user-card-tags">
                            ${interestTags}
                        </div>

                    </div>
                ` : ""}

                <div class="user-card-footer">

                    <span>Ready to collaborate?</span>

                    <button
    type="button"
    class="user-connect-button"
    data-user-id="${escapeHTML(user.user_id)}"
    ${connectedUserIds.has(String(user.user_id)) ||
      pendingConnectionIds.has(String(user.user_id)) ||
      sendingConnectionIds.has(String(user.user_id))
        ? "disabled"
        : ""}
>
    ${
        connectedUserIds.has(String(user.user_id))
            ? "Connected"
            : pendingConnectionIds.has(String(user.user_id))
                ? "Request Sent"
                : sendingConnectionIds.has(String(user.user_id))
                    ? "Sending..."
                    : "Connect"
    }
</button>
                </div>

            </article>
        `;
    }

    // =========================================
    // RENDER USERS
    // =========================================

    function renderUsers() {
        const filteredUsers = allUsers.filter(user =>
            matchesFilter(user) && matchesSearch(user)
        );

        resultsCount.textContent =
            `${filteredUsers.length} ${filteredUsers.length === 1 ? "member" : "members"}`;

        resultsTitle.textContent =
            activeFilter === "all"
                ? "BuildBuddies"
                : activeFilter.charAt(0).toUpperCase() + activeFilter.slice(1);

        if (filteredUsers.length === 0) {
            grid.innerHTML = "";
            emptyState.hidden = false;
        } else {
            emptyState.hidden = true;

            grid.innerHTML = filteredUsers
                .map(createUserCard)
                .join("");
        }

        resultsSubtitle.textContent =
            searchTerm
                ? `Showing matches for "${searchInput.value.trim()}".`
                : "Discover people to create something amazing with.";
    }

    // =========================================
    // SEARCH
    // =========================================

    searchInput?.addEventListener("input", () => {
        searchTerm = searchInput.value.trim().toLowerCase();

        clearSearch.hidden = searchTerm.length === 0;

        renderUsers();
    });

    clearSearch?.addEventListener("click", () => {
        searchInput.value = "";
        searchTerm = "";
        clearSearch.hidden = true;

        renderUsers();
        searchInput.focus();
    });

    // =========================================
    // FILTER BUTTONS
    // =========================================

    filterButtons.forEach(button => {
        button.addEventListener("click", () => {
            filterButtons.forEach(item =>
                item.classList.remove("active")
            );

            button.classList.add("active");

            activeFilter = button.dataset.filter || "all";

            renderUsers();
        });
    });

    // =========================================
    // RESET FILTERS
    // =========================================

    resetButton?.addEventListener("click", () => {
        searchInput.value = "";
        searchTerm = "";
        activeFilter = "all";
        clearSearch.hidden = true;

        filterButtons.forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.filter === "all"
            );
        });

        renderUsers();
    });

    // =========================================
// LIKE / CONNECT ACTIONS
// =========================================

grid.addEventListener("click", async event => {
    const likeButton = event.target.closest(".user-like-button");

    if (likeButton) {
        alert("Like functionality will be connected to the backend next.");
        return;
    }

    const connectButton = event.target.closest(".user-connect-button");

    if (!connectButton) return;

    const userId = connectButton.dataset.userId;

    if (!userId) return;

    if (
        pendingConnectionIds.has(userId) ||
        connectedUserIds.has(userId) ||
        sendingConnectionIds.has(userId)
    ) {
        return;
    }

    sendingConnectionIds.add(userId);
    renderUsers();

    try {
        const response = await fetch(
            `/api/connections/request/${encodeURIComponent(userId)}`,
            {
                method: "POST",
                credentials: "include"
            }
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(
                data.detail || "Could not send connection request."
            );
        }

        pendingConnectionIds.add(userId);

    } catch (error) {
        console.error("Connection request error:", error);
        alert(error.message || "Something went wrong.");

    } finally {
        sendingConnectionIds.delete(userId);
        renderUsers();
    }
});

    // =========================================
    // START
    // =========================================

   await fetchConnectionStatus();
await fetchIncomingRequests();
await fetchUsers();
});

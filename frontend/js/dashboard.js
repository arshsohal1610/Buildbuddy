
document.addEventListener("DOMContentLoaded", async () => {
    "use strict";

    // =========================================
    // DOM ELEMENTS
    // =========================================

    const $ = (selector) => document.querySelector(selector);

    const themeToggle = $("#themeToggle");
    const logoutBtn = $("#logoutBtn");

    const dashboardUserName = $("#dashboardUserName");
    const sidebarUserName = $("#sidebarUserName");
    const sidebarUserEmail = $("#sidebarUserEmail");
    const userAvatar = $("#userAvatar");

    const projectCount = $("#projectCount");
    const connectedBuddiesCount = $("#connectedBuddiesCount");
    const skillsCount = $("#skillsCount");

    const searchInput = $("#dashboardSearch");

    const createProjectForm = $("#createProjectForm");
    const createProjectButton = $("#createProjectButton");
    const createProjectMessage = $("#createProjectMessage");

    const projectNameInput = $("#projectName");
    const projectCategoryInput = $("#projectCategory");
    const projectDescriptionInput = $("#projectDescription");
    const projectSkillsInput = $("#projectSkills");
    const projectTeamSizeInput = $("#projectTeamSize");

    const myProjectsGrid = $("#myProjectsGrid");
    const discoverProjectsGrid = $("#discoverProjectsGrid");
    const connectedBuddiesGrid = $("#connectedBuddiesGrid");


    // =========================================
    // AUTHENTICATION
    // =========================================

    let currentUser;

    try {
        currentUser = await requireAuth();
    } catch (error) {
        console.error("Authentication failed:", error);
        return;
    }

    if (!currentUser) return;

    currentUser = currentUser.user || currentUser;


    // =========================================
    // USER INFORMATION
    // =========================================

    function renderUserInformation(user) {
        const name = user.name || "Builder";
        const email = user.email || "";

        if (dashboardUserName) {
            dashboardUserName.textContent = name;
        }

        if (sidebarUserName) {
            sidebarUserName.textContent = name;
        }

        if (sidebarUserEmail) {
            sidebarUserEmail.textContent = email;
        }

        if (userAvatar) {
            userAvatar.textContent =
                name.trim().charAt(0).toUpperCase() || "B";
        }
    }

    renderUserInformation(currentUser);


    // =========================================
    // THEME MANAGEMENT
    // =========================================

    const THEME_STORAGE_KEY = "buildbuddy-theme";

    function readTheme() {
        const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);

        return savedTheme === "dark" ? "dark" : "light";
    }

    function setTheme(theme) {
        const selectedTheme = theme === "dark" ? "dark" : "light";

        document.documentElement.dataset.theme = selectedTheme;

        localStorage.setItem(THEME_STORAGE_KEY, selectedTheme);

        if (themeToggle) {
            themeToggle.textContent =
                selectedTheme === "dark" ? "☀" : "☾";

            themeToggle.setAttribute(
                "aria-label",
                selectedTheme === "dark"
                    ? "Switch to light theme"
                    : "Switch to dark theme"
            );

            themeToggle.title =
                selectedTheme === "dark"
                    ? "Switch to light theme"
                    : "Switch to dark theme";
        }
    }

    setTheme(readTheme());

    themeToggle?.addEventListener("click", () => {
        const activeTheme =
            document.documentElement.dataset.theme || "light";

        setTheme(activeTheme === "dark" ? "light" : "dark");
    });


    // =========================================
    // LOGOUT
    // =========================================

    logoutBtn?.addEventListener("click", async () => {
        logoutBtn.disabled = true;

        try {
            await logout();
        } catch (error) {
            console.error("Logout request failed:", error);
        }

        window.location.href = "login.html";
    });


    // =========================================
    // API REQUEST HELPER
    // =========================================

    async function apiRequest(url, options = {}) {
        const headers = new Headers(options.headers || {});

        if (options.body && !headers.has("Content-Type")) {
            headers.set("Content-Type", "application/json");
        }

        const response = await fetch(url, {
            ...options,
            headers,
            credentials: "include"
        });

        let responseData;

        try {
            responseData = await response.json();
        } catch {
            responseData = null;
        }

        if (!response.ok) {
            const message =
                responseData?.detail ||
                responseData?.message ||
                `Server returned ${response.status}`;

            throw new Error(message);
        }

        return responseData;
    }


    // =========================================
    // HELPERS
    // =========================================

    function escapeHTML(value) {
        return String(value ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function normalizeProjects(data) {
        if (Array.isArray(data)) {
            return data;
        }

        if (Array.isArray(data?.projects)) {
            return data.projects;
        }

        if (Array.isArray(data?.items)) {
            return data.items;
        }

        return [];
    }

    function normalizeSkills(skills) {
        if (Array.isArray(skills)) {
            return skills
                .map(skill => String(skill).trim())
                .filter(Boolean);
        }

        if (typeof skills === "string") {
            return skills
                .split(",")
                .map(skill => skill.trim())
                .filter(Boolean);
        }

        return [];
    }

    function showStatus(container, message, type = "info") {
        if (!container) return;

        container.replaceChildren();

        const element = document.createElement("div");

        element.className = `dashboard-placeholder ${type}`;
        element.textContent = message;

        container.appendChild(element);
    }

    function setCreateMessage(message, type = "") {
        if (!createProjectMessage) return;

        createProjectMessage.textContent = message;
        createProjectMessage.className = `form-message ${type}`;
    }


    // =========================================
    // PROJECT DATA
    // =========================================

    let myProjects = [];
    let publicProjects = [];


    // =========================================
    // PROJECT SKILLS
    // =========================================

    function getProjectSkills(project) {
        return normalizeSkills(project.skills);
    }


    // =========================================
    // PROJECT CARD
    // =========================================

    function createProjectCard(project) {
        const card = document.createElement("article");

        card.className = "dashboard-project-card";

        const name = project.name || "Untitled Project";
        const description =
            project.description || "No description available.";

        const category = project.category || "General";
        const creator = project.creator_name || "Builder";
        const teamSize = project.team_size ?? "—";

        const skills = getProjectSkills(project);

        const skillsMarkup = skills.length
            ? skills.map(skill => `
                <span class="project-skill">
                    ${escapeHTML(skill)}
                </span>
            `).join("")
            : `<span class="project-skill">No skills specified</span>`;

        card.dataset.search = [
            name,
            description,
            category,
            creator,
            ...skills
        ].join(" ").toLowerCase();

        card.innerHTML = `
            <div class="project-card-header">
                <span class="project-category">
                    ${escapeHTML(category)}
                </span>
            </div>

            <h3>${escapeHTML(name)}</h3>

            <p class="project-description">
                ${escapeHTML(description)}
            </p>

            <div class="project-skills">
                ${skillsMarkup}
            </div>

            <div class="project-card-footer">
                <span>By ${escapeHTML(creator)}</span>
                <span>Team: ${escapeHTML(teamSize)}</span>
            </div>
        `;

        return card;
    }


    // =========================================
    // RENDER PROJECT LIST
    // =========================================

    function renderProjectList(container, projects, emptyMessage) {
        if (!container) return;

        container.replaceChildren();

        if (!projects.length) {
            showStatus(container, emptyMessage);
            return;
        }

        projects.forEach(project => {
            container.appendChild(createProjectCard(project));
        });
    }


    // =========================================
    // DASHBOARD STATISTICS
    // =========================================

    function updateStatistics() {
        if (projectCount) {
            projectCount.textContent = myProjects.length;
        }

        const skills = normalizeSkills(currentUser.skills);

        const uniqueSkills = new Set(
            skills.map(skill => skill.toLowerCase())
        );

        if (skillsCount) {
            skillsCount.textContent = uniqueSkills.size;
        }

    }
    


    // =========================================
    // CONNECTED BUDDIES
    // =========================================

    let  connectedBuddies = [];

    function createBuddyCard(buddy) {
        const card = document.createElement("article");
        card.className = "connected-buddy-card";

        const name = buddy.name || "BuildBuddy";
        const initials = name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part.charAt(0))
            .join("")
            .toUpperCase();

        const skills = normalizeSkills(buddy.skills);

        card.innerHTML = `
            <div class="connected-buddy-avatar">
                ${escapeHTML(initials || "B")}
            </div>

            <div class="connected-buddy-info">
                <h3>${escapeHTML(name)}</h3>
                <p>${escapeHTML(
                    skills.length
                        ? skills.slice(0, 3).join(" · ")
                        : "BuildBuddy member"
                )}</p>
            </div>
        `;

        card.dataset.search = [
            name,
            buddy.email || "",
            ...skills
        ].join(" ").toLowerCase();

        return card;
    }

    function renderConnectedBuddies() {
        if (!connectedBuddiesGrid) return;

        connectedBuddiesGrid.replaceChildren();

        if (!connectedBuddies.length) {
            showStatus(
                connectedBuddiesGrid,
                "No connected buddies yet. Explore and connect with builders!"
            );
            return;
        }

        connectedBuddies.forEach(buddy => {
            connectedBuddiesGrid.appendChild(
                createBuddyCard(buddy)
            );
        });
    }

    async function loadConnectedBuddies() {
        try {
            const response = await apiRequest("/api/connections/mine");

            connectedBuddies = Array.isArray(response)
                ? response
                : [];

            if (connectedBuddiesCount) {
                connectedBuddiesCount.textContent =
                    connectedBuddies.length;
            }

            renderConnectedBuddies();

        } catch (error) {
            console.error("Connected buddies loading error:", error);

            if (connectedBuddiesCount) {
                connectedBuddiesCount.textContent = "—";
            }

            showStatus(
                connectedBuddiesGrid,
                "Unable to load your connected buddies.",
                "error"
            );
        }
    }
    // =========================================
    // SEARCH PROJECTS
    // =========================================

    function filterProjectCards() {
        const query = searchInput?.value.trim().toLowerCase() || "";

        document.querySelectorAll(".dashboard-project-card").forEach(card => {
            const searchable = card.dataset.search || "";

            card.hidden = !searchable.includes(query);
        });
    }

    searchInput?.addEventListener("input", filterProjectCards);


    // =========================================
    // LOAD MY PROJECTS
    // =========================================

    async function loadMyProjects() {
        showStatus(myProjectsGrid, "Loading your projects...");

        try {
            const response = await apiRequest("/api/projects/mine");
            console.log("Projects API response:", response);
console.log("Normalized projects:", normalizeProjects(response));
console.log("Projects grid:", myProjectsGrid);

            myProjects = normalizeProjects(response);

            renderProjectList(
                myProjectsGrid,
                myProjects,
                "You haven't created any projects yet. Create your first project!"
            );

            updateStatistics();
            filterProjectCards();

        } catch (error) {
            console.error("My projects loading error:", error);

            showStatus(
                myProjectsGrid,
                `Unable to load your projects: ${error.message}`,
                "error"
            );
        }
    }


    // =========================================
    // LOAD PUBLIC PROJECTS
    // =========================================

    async function loadPublicProjects() {
        showStatus(discoverProjectsGrid, "Loading projects...");

        try {
            const response = await apiRequest("/api/projects/public");

            publicProjects = normalizeProjects(response);

            renderProjectList(
                discoverProjectsGrid,
                publicProjects,
                "There are no public projects yet."
            );

            filterProjectCards();

        } catch (error) {
            console.error("Public projects loading error:", error);

            showStatus(
                discoverProjectsGrid,
                `Unable to load projects: ${error.message}`,
                "error"
            );
        }
    }


    // =========================================
    // CREATE PROJECT
    // =========================================

    createProjectForm?.addEventListener("submit", async event => {
        event.preventDefault();

        setCreateMessage("");

        const name = projectNameInput.value.trim();
        const category = projectCategoryInput.value.trim();
        const description = projectDescriptionInput.value.trim();

        const skills = normalizeSkills(projectSkillsInput.value);
        const teamSize = Number(projectTeamSizeInput.value);

        if (name.length < 2 || name.length > 100) {
            setCreateMessage(
                "Project name must be between 2 and 100 characters.",
                "error"
            );
            return;
        }

        if (category.length < 2 || category.length > 60) {
            setCreateMessage(
                "Category must be between 2 and 60 characters.",
                "error"
            );
            return;
        }

        if (description.length < 10 || description.length > 2000) {
            setCreateMessage(
                "Description must be between 10 and 2000 characters.",
                "error"
            );
            return;
        }

        if (!skills.length || skills.length > 20) {
            setCreateMessage(
                "Please enter between 1 and 20 required skills.",
                "error"
            );
            return;
        }

        const projectPayload = {
            name,
            category,
            description,
            skills,
            team_size: teamSize
        };

        if (createProjectButton) {
            createProjectButton.disabled = true;
            createProjectButton.textContent = "Creating project...";
        }

        try {
            const result = await apiRequest("/api/projects/", {
                method: "POST",
                body: JSON.stringify(projectPayload)
            });

            if (!result?.project) {
                console.warn("Unexpected project creation response:", result);
            }

            createProjectForm.reset();

            setCreateMessage(
                "Project created successfully!",
                "success"
            );

            // Refresh both project sections.
            await Promise.all([
                loadMyProjects(),
                loadPublicProjects()
            ]);

        } catch (error) {
            console.error("Project creation error:", error);

            setCreateMessage(
                error.message || "Project creation failed.",
                "error"
            );

        } finally {
            if (createProjectButton) {
                createProjectButton.disabled = false;
                createProjectButton.textContent = "Create Project";
            }
        }
    });


    // =========================================
    // INITIALIZE DASHBOARD
    // =========================================

    updateStatistics();

    await Promise.all([
    loadMyProjects(),
    loadPublicProjects(),
    loadConnectedBuddies()
    ]);

    console.info("BuildBuddy dashboard initialized.");
    });

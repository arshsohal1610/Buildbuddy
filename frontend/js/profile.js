
document.addEventListener("DOMContentLoaded", async () => {
    const user = await requireAuth();
    if (!user) return;

    const API = "";

    // ELEMENTS
    const modal = document.getElementById("profileEditModal");
    const form = document.getElementById("profileEditForm");
    const saveButton = document.getElementById("saveProfileBtn");
    const message = document.getElementById("profileFormMessage");

    const profileContent = document.getElementById("profileContent");
    const profileLoading = document.getElementById("profileLoading");

    const fields = {
        name: document.getElementById("editName"),
        headline: document.getElementById("editHeadline"),
        bio: document.getElementById("editBio"),
        skills: document.getElementById("editSkills"),
        interests: document.getElementById("editInterests"),
        lookingFor: document.getElementById("editLookingFor"),
        github: document.getElementById("editGithub"),
        linkedin: document.getElementById("editLinkedin"),
        portfolio: document.getElementById("editPortfolio")
    };

    let profile = null;

    // HELPERS
    function getInitial(name) {
        return (name || "B").trim().charAt(0).toUpperCase() || "B";
    }

    function parseList(value) {
        return [...new Set(
            value.split(",")
                .map(item => item.trim())
                .filter(Boolean)
        )];
    }

    function showMessage(text, isError = true) {
        message.textContent = text;
        message.style.color = isError
            ? "var(--danger-color, #ef4444)"
            : "var(--primary-color, #19c7c1)";
    }

    function renderTags(container, values, emptyText) {
        container.replaceChildren();

        if (!values || values.length === 0) {
            const empty = document.createElement("span");
            empty.className = "profile-placeholder-skill";
            empty.textContent = emptyText;
            container.appendChild(empty);
            return;
        }

        values.forEach(value => {
            const tag = document.createElement("span");
            tag.className = "profile-placeholder-skill";
            tag.textContent = value;
            container.appendChild(tag);
        });
    }

    function renderSocialLinks() {
        const container = document.getElementById("profileSocialLinks");
        container.replaceChildren();

        const links = [
            ["GitHub", profile.github],
            ["LinkedIn", profile.linkedin],
            ["Portfolio", profile.portfolio]
        ];

        links.forEach(([label, url]) => {
            if (!url) return;

            const link = document.createElement("a");
            link.textContent = label;
            link.href = url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";

            container.appendChild(link);
        });
    }

    // DISPLAY PROFILE
    function renderProfile() {
        const name = profile.name || "Builder";
        const initial = getInitial(name);

        document.getElementById("profileName").textContent = name;
        document.getElementById("profileHeadline").textContent =
            profile.headline || "BuildBuddy Member";
        document.getElementById("profileEmail").textContent =
            profile.email || "";

        document.getElementById("profileBio").textContent =
            profile.bio || "Add a short introduction about yourself.";

        document.getElementById("profileSkills").replaceChildren();
        renderTags(
            document.getElementById("profileSkills"),
            profile.skills,
            "No skills added yet"
        );

        renderTags(
            document.getElementById("profileInterests"),
            profile.interests,
            "No interests added yet"
        );

        document.getElementById("profileLookingFor").textContent =
            profile.looking_for ||
            "Add what kind of teammates or opportunities you're looking for.";

        document.getElementById("profileAvatar").textContent = initial;
        document.getElementById("editProfileAvatar").textContent = initial;

        document.getElementById("sidebarUserName").textContent = name;
        document.getElementById("sidebarUserEmail").textContent =
            profile.email || "";

        document.getElementById("userAvatar").textContent = initial;

        renderSocialLinks();
    }

    // LOAD PROFILE FROM BACKEND
    async function loadProfile() {
        const response = await fetch(`${API}/api/auth/me`, {
            credentials: "include"
        });

        if (!response.ok) {
            throw new Error("Unable to load your profile. Please log in again.");
        }

        const data = await response.json();

        profile = {
            ...data,
            skills: data.skills || [],
            interests: data.interests || [],
            headline: data.headline || "",
            looking_for: data.looking_for || "",
            github: data.github || "",
            linkedin: data.linkedin || "",
            portfolio: data.portfolio || ""
        };

        renderProfile();

        profileLoading.hidden = true;
        profileContent.hidden = false;
    }

    // OPEN EDIT MODAL
    function openModal() {
        fields.name.value = profile.name || "";
        fields.headline.value = profile.headline || "";
        fields.bio.value = profile.bio || "";
        fields.skills.value = (profile.skills || []).join(", ");
        fields.interests.value = (profile.interests || []).join(", ");
        fields.lookingFor.value = profile.looking_for || "";
        fields.github.value = profile.github || "";
        fields.linkedin.value = profile.linkedin || "";
        fields.portfolio.value = profile.portfolio || "";

        message.textContent = "";
        modal.hidden = false;
        document.body.style.overflow = "hidden";
        fields.name.focus();
    }

    // CLOSE EDIT MODAL
    function closeModal() {
        modal.hidden = true;
        document.body.style.overflow = "";
    }

    document.getElementById("editProfileBtn").addEventListener("click", openModal);
    document.getElementById("closeProfileModal").addEventListener("click", closeModal);
    document.getElementById("cancelProfileEdit").addEventListener("click", closeModal);

    modal.addEventListener("click", event => {
        if (event.target === modal) closeModal();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !modal.hidden) closeModal();
    });

    // SAVE PROFILE TO BACKEND
    form.addEventListener("submit", async event => {
        event.preventDefault();

        const payload = {
            name: fields.name.value.trim(),
            headline: fields.headline.value.trim(),
            bio: fields.bio.value.trim(),
            skills: parseList(fields.skills.value),
            interests: parseList(fields.interests.value),
            looking_for: fields.lookingFor.value.trim(),
            github: fields.github.value.trim(),
            linkedin: fields.linkedin.value.trim(),
            portfolio: fields.portfolio.value.trim()
        };

        if (payload.name.length < 2) {
            showMessage("Name must contain at least 2 characters.");
            fields.name.focus();
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";
        message.textContent = "";

        try {
            const response = await fetch(`${API}/api/auth/profile`, {
                method: "PUT",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            });

            const result = await response.json();

            if (!response.ok) {
                const detail = result.detail;
                throw new Error(
                    typeof detail === "string"
                        ? detail
                        : "Could not save your profile."
                );
            }

            profile = {
                ...profile,
                ...result.profile,
                skills: result.profile.skills || [],
                interests: result.profile.interests || []
            };

            renderProfile();
            closeModal();

        } catch (error) {
            showMessage(error.message || "Something went wrong while saving.");
        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save Changes";
        }
    });

    // =========================================
// THEME
// =========================================

const themeToggle = document.getElementById("themeToggle");
const themeIcon = document.getElementById("themeIcon");
const themeLabel = document.getElementById("themeLabel");

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;

    document.body.classList.toggle(
        "light-theme",
        theme === "light"
    );

    if (themeToggle) {
    themeToggle.textContent = theme === "light" ? "☾" : "☼";
    themeToggle.title = theme === "light"
        ? "Switch to dark mode"
        : "Switch to light mode";
}

    localStorage.setItem("buildbuddy-theme", theme);
}

applyTheme(localStorage.getItem("buildbuddy-theme") || "dark");

themeToggle?.addEventListener("click", () => {
    const currentTheme = document.documentElement.dataset.theme || "dark";

    applyTheme(currentTheme === "light" ? "dark" : "light");
});

    // LOGOUT
    document.getElementById("logoutBtn").addEventListener("click", async () => {
        try {
            await logout();
        } finally {
            window.location.href = "login.html";
        }
    });

    // INITIALIZE
    try {
        await loadProfile();
    } catch (error) {
        profileLoading.textContent = error.message;
    }
});

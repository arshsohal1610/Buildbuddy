
/* =====================================
   BUILDBUDDY - MAIN JAVASCRIPT
===================================== */

document.addEventListener("DOMContentLoaded", () => {

    const themeToggle = document.getElementById("themeToggle");
    const html = document.documentElement;

    // Load saved theme
    const savedTheme = localStorage.getItem("buildbuddy-theme") || "light";

    html.setAttribute("data-theme", savedTheme);

    updateThemeIcon(savedTheme);

    // Toggle theme
    if (themeToggle) {
        themeToggle.addEventListener("click", () => {

            const currentTheme = html.getAttribute("data-theme");

            const newTheme = currentTheme === "dark"
                ? "light"
                : "dark";

            html.setAttribute("data-theme", newTheme);

            localStorage.setItem("buildbuddy-theme", newTheme);

            updateThemeIcon(newTheme);

        });
    }

    // Update toggle icon
    function updateThemeIcon(theme) {

        if (!themeToggle) return;

        themeToggle.textContent = theme === "dark" ? "☀" : "☾";

        themeToggle.setAttribute(
            "aria-label",
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
        );
    }

});


const API = "";

async function signup(name, email, password) {
    const response = await fetch(`${API}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.detail || "Signup failed");
    }

    return data;
}

async function login(email, password) {
    const response = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.detail || "Login failed");
    }

    return data;
}

async function getCurrentUser() {
    const response = await fetch(`${API}/api/auth/me`, {
        credentials: "include"
    });

    if (!response.ok) return null;

    return await response.json();
}

async function logout() {
    await fetch(`${API}/api/auth/logout`, {
        method: "POST",
        credentials: "include"
    });
}

async function requireAuth() {
    const user = await getCurrentUser();

    if (!user) {
        window.location.href = "login.html";
        return null;
    }

    return user;
}
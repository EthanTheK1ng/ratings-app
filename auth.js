/* Sign-in. Uses the same accounts as the School Planner (same Supabase project),
   so a Planner account works here too. Each person only ever sees their own
   ratings: the database enforces that with row-level security. */
(function () {
    "use strict";
    const SUPABASE_URL = "https://edcmnuriwutqxprzhkhz.supabase.co";
    const SUPABASE_KEY = "sb_publishable_22TfmhqUAKMqUIIk_H2qDg_12gWaj2e";
    const RETURNING_KEY = "ratings-returning";

    const client = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
    });

    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private window. */ } };
    const $ = id => document.getElementById(id);

    let resolveReady;
    const auth = {
        client,
        user: null,
        ready: new Promise(resolve => { resolveReady = resolve; }),
        get isGuest() { return Boolean(auth.user?.is_anonymous); },
        async signOut() {
            await client.auth.signOut().catch(() => {});
            location.reload();
        },
        // Turns a guest into a real account. The user id stays the same, so ratings are kept.
        async upgrade(email, password) {
            const { data, error } = await client.auth.updateUser({ email, password });
            if (error) throw error;
            auth.user = data.user;
            return data.user;
        }
    };
    window.ratingsAuth = auth;

    let mode = "signup";

    function friendly(error) {
        const text = String(error?.message || error || "");
        if (/invalid login/i.test(text)) return "That email and password don't match. Try again, or create an account.";
        if (/already registered|already been registered|already exists/i.test(text)) return "There's already an account with that email. Tap Sign in instead.";
        if (/password/i.test(text) && /6|short|weak/i.test(text)) return "Pick a password with at least 6 characters.";
        if (/email/i.test(text) && /valid|invalid/i.test(text)) return "That email doesn't look right.";
        if (/anonymous/i.test(text)) return "Guest mode isn't available right now. Please create an account.";
        if (/fetch|network/i.test(text)) return "Couldn't reach the server. Check your internet and try again.";
        return text || "Something went wrong. Please try again.";
    }

    function showError(message) {
        const box = $("auth-error");
        box.textContent = message;
        box.hidden = !message;
    }

    function setMode(next) {
        mode = next;
        const signup = mode === "signup";
        $("auth-title").textContent = signup ? "Create your account" : "Welcome back";
        $("auth-lead").textContent = signup
            ? "Already use the School Planner? That account works here too."
            : "Sign in with your Ratings or School Planner account.";
        $("auth-name-field").hidden = !signup;
        $("auth-password").autocomplete = signup ? "new-password" : "current-password";
        $("auth-submit").textContent = signup ? "Create account" : "Sign in";
        document.querySelectorAll("#auth-tabs button").forEach(button => {
            button.setAttribute("aria-selected", String(button.dataset.mode === mode));
        });
        showError("");
    }

    function showForm(nextMode) {
        $("auth-welcome").hidden = true;
        $("auth-form").hidden = false;
        setMode(nextMode);
        setTimeout(() => $(nextMode === "signup" ? "auth-name" : "auth-email").focus(), 50);
    }

    function showScreen() {
        document.body.classList.remove("is-loading");
        $("auth-screen").hidden = false;
        const returning = read(RETURNING_KEY) === "1";
        $("auth-welcome").hidden = returning;
        $("auth-form").hidden = !returning;
        if (returning) setMode("signin");
    }

    function signedIn(user) {
        auth.user = user;
        write(RETURNING_KEY, "1");
        $("auth-screen").hidden = true;
        resolveReady(user);
    }

    async function busy(button, work) {
        const label = button.textContent;
        button.disabled = true;
        button.textContent = "One moment…";
        try { await work(); }
        catch (error) { showError(friendly(error)); }
        finally { button.disabled = false; button.textContent = label; }
    }

    function wire() {
        $("auth-start").addEventListener("click", () => showForm("signup"));
        $("auth-have-account").addEventListener("click", () => showForm("signin"));
        $("auth-back").addEventListener("click", () => {
            $("auth-form").hidden = true;
            $("auth-welcome").hidden = false;
        });
        document.querySelectorAll("#auth-tabs button").forEach(button => {
            button.addEventListener("click", () => setMode(button.dataset.mode));
        });
        $("auth-guest").addEventListener("click", event => busy(event.currentTarget, async () => {
            const { data, error } = await client.auth.signInAnonymously();
            if (error) throw error;
            signedIn(data.user);
        }));
        $("auth-form").addEventListener("submit", event => {
            event.preventDefault();
            const email = $("auth-email").value.trim();
            const password = $("auth-password").value;
            if (!/^\S+@\S+\.\S+$/.test(email)) return showError("Enter your email address.");
            if (password.length < 6) return showError("Pick a password with at least 6 characters.");
            busy($("auth-submit"), async () => {
                if (mode === "signup") {
                    const name = $("auth-name").value.trim();
                    const { data, error } = await client.auth.signUp({ email, password, options: { data: name ? { name } : {} } });
                    if (error) throw error;
                    if (!data.session) {
                        showError("Check your email to confirm your account, then sign in.");
                        return setMode("signin");
                    }
                    signedIn(data.user);
                } else {
                    const { data, error } = await client.auth.signInWithPassword({ email, password });
                    if (error) throw error;
                    signedIn(data.user);
                }
            });
        });
    }

    async function start() {
        wire();
        const { data } = await client.auth.getSession();
        if (data.session?.user) signedIn(data.session.user);
        else showScreen();
        client.auth.onAuthStateChange((event, session) => {
            if (event === "SIGNED_OUT") location.reload();
            if (session?.user) auth.user = session.user;
        });
    }

    start().catch(() => showScreen());
})();

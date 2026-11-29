/* Ratings: books, movies and plays. Main app (runs after auth.js signs someone in). */
(function () {
    "use strict";

    // ---------- Setup ----------
    const KINDS = {
        book: { label: "Books", one: "book", creator: "Author", done: "Read it", want: "Want to read", dateLabel: "Date finished", doneWord: "read" },
        movie: { label: "Movies", one: "movie", creator: "Director", done: "Watched it", want: "Want to watch", dateLabel: "Date watched", doneWord: "watched" },
        play: { label: "Plays", one: "play", creator: "Playwright", done: "Saw it", want: "Want to see", dateLabel: "Date seen", doneWord: "seen" }
    };
    const RATING_WORDS = { 0.5: "Awful", 1: "Bad", 1.5: "Not good", 2: "Meh", 2.5: "Okay", 3: "Good", 3.5: "Pretty good", 4: "Really good", 4.5: "Amazing", 5: "All-time favorite" };

    const ICONS = {
        book: '<svg viewBox="0 0 24 24"><path d="M4 19.5V5a2 2 0 0 1 2-2h13v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H19v-5"/><path d="M8 7h7"/></svg>',
        movie: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/></svg>',
        play: '<svg viewBox="0 0 24 24"><path d="M4 4h9v7a4.5 4.5 0 0 1-9 0z"/><path d="M6.5 8.5h.01M10.5 8.5h.01M6.5 12.5c.8.8 3.2.8 4 0"/><path d="M13 9h7v6a4.5 4.5 0 0 1-8.6 1.9"/><path d="M15.5 12.5h.01M18 12.5h.01M15.5 16c.8-.7 2-.7 2.6 0"/></svg>',
        star: '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>',
        heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>'
    };

    const auth = window.ratingsAuth;
    const db = auth.client;
    const $ = id => document.getElementById(id);
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private window. */ } };

    const state = {
        items: [],
        kind: KINDS[read("ratings-kind")] ? read("ratings-kind") : "book",
        filter: "all",
        sort: read("ratings-sort") || "recent",
        query: "",
        loaded: false
    };

    // ---------- Small helpers ----------
    function el(tag, props = {}, children = []) {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(props)) {
            if (value == null || value === false) continue;
            if (key === "class") node.className = value;
            else if (key === "text") node.textContent = value;
            else if (key === "html") node.innerHTML = value; // Only ever our own icon markup.
            else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
            else node.setAttribute(key, value === true ? "" : value);
        }
        for (const child of [].concat(children)) if (child != null) node.append(child);
        return node;
    }
    const fillIcons = (root = document) => root.querySelectorAll("[data-icon]").forEach(node => {
        if (!node.firstChild) node.innerHTML = ICONS[node.dataset.icon] || "";
    });

    const todayKey = () => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    };
    function niceDate(key) {
        if (!key) return "";
        const [y, m, d] = key.split("-").map(Number);
        const date = new Date(y, m - 1, d);
        const sameYear = y === new Date().getFullYear();
        return date.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
    }
    const ratingText = value => value ? `${String(value).replace(".5", "½").replace(/^0½$/, "½")}` : "";

    // Display stars (supports halves).
    function stars(value) {
        const wrap = el("span", { class: "stars", role: "img", "aria-label": value ? `${value} out of 5 stars` : "Not rated" });
        for (let i = 1; i <= 5; i++) {
            const portion = Math.max(0, Math.min(1, value - (i - 1)));
            const star = el("span", { class: "star-glyph", html: ICONS.star });
            if (portion > 0) {
                const fill = el("span", { class: "fill", html: ICONS.star });
                fill.style.clipPath = `inset(0 ${(1 - portion) * 100}% 0 0)`;
                star.append(fill);
            }
            wrap.append(star);
        }
        return wrap;
    }

    // A cover picture, or a colorful tile with the first letter when there isn't one.
    const PAIRS = [["#3f8f69", "#1f5a3e"], ["#c4553b", "#7d2414"], ["#3d5a8a", "#1d2f52"], ["#d29a35", "#8a5c0b"], ["#2f8a8a", "#164d55"],
        ["#8a4c7d", "#4b2149"], ["#b8653a", "#6e3417"], ["#5d6b7a", "#2c3640"], ["#a33b4f", "#5c1626"], ["#6b7f3a", "#36431a"]];
    function cover(item) {
        const title = (item.title || "?").trim();
        let hash = 0;
        for (const ch of title) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
        const [c1, c2] = PAIRS[hash % PAIRS.length];
        const letter = (title.replace(/^(the|a|an)\s+/i, "")[0] || "?").toUpperCase();
        const box = el("span", { class: "cover", "aria-hidden": "true" }, [
            document.createTextNode(letter),
            el("span", { class: "cover-icon", html: ICONS[item.kind] || "" })
        ]);
        box.style.setProperty("--c1", c1);
        box.style.setProperty("--c2", c2);
        const url = item.cover_url || item.cover;
        if (url) {
            const picture = loadPicture(url);
            const src = picture.src;
            // A picture that's already loaded shows at once; others fade in when ready,
            // so a half-drawn picture never shows (the letter tile is there meanwhile).
            const img = el("img", { src, alt: "", decoding: "async", referrerpolicy: "no-referrer", class: picture.ok ? "ready" : null });
            img.addEventListener("load", () => img.classList.add("ready"));
            img.addEventListener("error", () => picture.ready.then(ok => {
                if (ok && picture.src !== src) img.src = picture.src; else img.remove();
            }));
            box.append(img);
        }
        return box;
    }

    // Every cover picture, loaded once and kept in memory so it shows instantly
    // anywhere in the app. sw.js also saves them on the device for next time.
    // Each picture is asked for in its sharpest size; if that size doesn't exist,
    // the saved address is used instead.
    const pictures = new Map();
    function loadPicture(url) {
        if (pictures.has(url)) return pictures.get(url);
        const picture = { src: RatingsLookup.hiRes(url), ok: false, img: null };
        const attempt = src => new Promise(resolve => {
            const img = new Image();
            img.referrerPolicy = "no-referrer";
            img.decoding = "async";
            img.onload = () => Promise.resolve(img.decode?.()).catch(() => {}).then(() => resolve(img));
            img.onerror = () => resolve(null);
            img.src = src;
        });
        picture.ready = attempt(picture.src)
            .then(img => img || (picture.src !== url ? attempt(url).then(other => { if (other) picture.src = url; return other; }) : null))
            .then(img => { picture.img = img; picture.ok = Boolean(img); return picture.ok; });
        pictures.set(url, picture);
        return picture;
    }
    function warmCovers() {
        return state.items.filter(item => item.cover_url).map(item => loadPicture(item.cover_url));
    }

    // Loading screen: waits for every cover to be ready (or gives up after `ms`).
    function waitForPictures(ms, showProgress) {
        const list = [...new Set(warmCovers())];
        const waiting = list.filter(picture => !picture.ok);
        if (!waiting.length) return Promise.resolve();
        let done = list.length - waiting.length;
        const progress = () => {
            if (!showProgress) return;
            $("loading-fill").style.width = `${Math.round((done / list.length) * 100)}%`;
            $("loading-text").textContent = `Loading pictures · ${done} of ${list.length}`;
            $("loading").classList.add("has-progress");
        };
        progress();
        const all = Promise.all(waiting.map(picture => picture.ready.then(() => { done++; progress(); })));
        return Promise.race([all, new Promise(resolve => setTimeout(resolve, ms))]);
    }

    let toastTimer;
    function toast(message, action) {
        const box = $("toast");
        box.replaceChildren(el("span", { text: message }));
        if (action) box.append(el("button", { type: "button", text: action.label, onclick: () => { box.hidden = true; action.run(); } }));
        box.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { box.hidden = true; }, action ? 6000 : 2600);
    }

    // ---------- Data ----------
    const cacheKey = () => `ratings-cache-${auth.user.id}`;
    function saveCache() { write(cacheKey(), JSON.stringify(state.items)); }
    function loadCache() {
        // Forget anyone else's ratings cached on this browser.
        try { Object.keys(localStorage).filter(k => k.startsWith("ratings-cache-") && k !== cacheKey()).forEach(k => localStorage.removeItem(k)); } catch { /* Nothing stored. */ }
        try { return JSON.parse(read(cacheKey()) || "null"); } catch { return null; }
    }

    async function fetchItems() {
        const { data, error } = await db.from("ratings_items").select("*").order("created_at", { ascending: false });
        if (error) throw error;
        state.items = data || [];
        state.loaded = true;
        saveCache();
    }

    async function saveItem(payload, id) {
        const query = id
            ? db.from("ratings_items").update(payload).eq("id", id).select().single()
            : db.from("ratings_items").insert(payload).select().single();
        const { data, error } = await query;
        if (error) throw error;
        const index = state.items.findIndex(item => item.id === data.id);
        if (index >= 0) state.items[index] = data; else state.items.unshift(data);
        saveCache();
        return data;
    }

    async function deleteItem(item) {
        const { error } = await db.from("ratings_items").delete().eq("id", item.id);
        if (error) throw error;
        state.items = state.items.filter(other => other.id !== item.id);
        saveCache();
    }

    async function restoreItem(item) {
        const { user_id, updated_at, ...row } = item;
        const { data, error } = await db.from("ratings_items").insert(row).select().single();
        if (error) throw error;
        state.items.push(data);
        saveCache();
        render();
    }

    // Saved items without a picture get one, a few per visit (exact title matches only).
    async function fillMissingCovers() {
        let tried = {};
        try { tried = JSON.parse(read("ratings-cover-tried") || "{}"); } catch { /* Start fresh. */ }
        const missing = state.items.filter(item => !item.cover_url && !tried[item.id]).slice(0, 10);
        for (const item of missing) {
            tried[item.id] = 1;
            write("ratings-cover-tried", JSON.stringify(tried));
            const image = await RatingsLookup.findImage(item.kind, item.title, { year: item.year, strict: true });
            const current = state.items.find(other => other.id === item.id);
            if (!image || !current || current.cover_url || !(await loadPicture(image).ready)) continue;
            const { data, error } = await db.from("ratings_items").update({ cover_url: image }).eq("id", item.id).is("cover_url", null).select().maybeSingle();
            if (error || !data) continue;
            Object.assign(current, data);
            saveCache();
            render();
        }
    }

    // Movies saved with Wikipedia's small poster get the sharper iTunes poster for
    // the same film (same title and year), a few per visit.
    async function sharpenPosters() {
        let tried = {};
        try { tried = JSON.parse(read("ratings-poster-tried") || "{}"); } catch { /* Start fresh. */ }
        const small = state.items.filter(item => item.kind === "movie" && item.year && /wikimedia\.org\//.test(item.cover_url || "") && !tried[item.id]).slice(0, 10);
        for (const item of small) {
            tried[item.id] = 1;
            write("ratings-poster-tried", JSON.stringify(tried));
            const poster = await RatingsLookup.moviePoster(item.title, item.year);
            if (!poster || !(await loadPicture(poster).ready)) continue;
            const { data, error } = await db.from("ratings_items").update({ cover_url: poster }).eq("id", item.id).eq("cover_url", item.cover_url).select().maybeSingle();
            const current = state.items.find(other => other.id === item.id);
            if (error || !data || !current) continue;
            Object.assign(current, data);
            saveCache();
            render();
        }
    }

    // ---------- Main view ----------
    const ofKind = () => state.items.filter(item => item.kind === state.kind);

    function visibleItems() {
        const q = state.query.trim().toLowerCase();
        let list = ofKind();
        if (state.filter === "rated") list = list.filter(item => item.status === "done");
        if (state.filter === "fav") list = list.filter(item => item.favorite);
        if (state.filter === "want") list = list.filter(item => item.status === "want");
        if (q) list = list.filter(item => [item.title, item.creator, item.review, item.venue, item.year].some(v => String(v || "").toLowerCase().includes(q)));
        const when = item => item.finished_on || (item.created_at || "").slice(0, 10);
        const sorters = {
            recent: (a, b) => when(b).localeCompare(when(a)) || (b.created_at || "").localeCompare(a.created_at || ""),
            high: (a, b) => (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title),
            low: (a, b) => (a.rating || 99) - (b.rating || 99) || a.title.localeCompare(b.title),
            title: (a, b) => a.title.replace(/^(the|a|an)\s+/i, "").localeCompare(b.title.replace(/^(the|a|an)\s+/i, ""), undefined, { sensitivity: "base" }),
            year: (a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title)
        };
        return list.slice().sort(sorters[state.sort] || sorters.recent);
    }

    function renderHeader() {
        const k = KINDS[state.kind];
        const list = ofKind();
        const done = list.filter(item => item.status === "done");
        const name = (auth.user?.user_metadata?.name || auth.user?.user_metadata?.full_name || "").split(" ")[0];
        document.body.dataset.kind = state.kind;
        $("kicker-kind").textContent = "Your shelf";
        $("kicker-date").textContent = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
        $("page-title").textContent = k.label;
        $("page-subtitle").textContent = !list.length
            ? (name ? `Hi ${name}! Add the first ${k.one} you want to remember.` : `Add the first ${k.one} you want to remember.`)
            : `${name ? `Hi ${name} · ` : ""}${done.length} ${done.length === 1 ? k.one : k.label.toLowerCase()} ${k.doneWord}`;
        $("search").placeholder = `Search ${k.label.toLowerCase()}`;
        $("add-label").textContent = `Add ${k.one}`;
        document.querySelectorAll("#tabs button").forEach(button => {
            if (button.dataset.kind === state.kind) button.setAttribute("aria-current", "page");
            else button.removeAttribute("aria-current");
        });
        $("guest-banner").hidden = !auth.isGuest;
    }

    function renderSummary() {
        const k = KINDS[state.kind];
        const list = ofKind();
        const rated = list.filter(item => item.status === "done" && item.rating);
        const average = rated.length ? rated.reduce((sum, item) => sum + Number(item.rating), 0) / rated.length : 0;
        const tile = (number, label, filter, withStar) => el("button", {
            class: "tile", type: "button", "aria-label": `${number} ${label}`,
            onclick: () => { state.filter = state.filter === filter ? "all" : filter; render(); }
        }, [
            el("span", { class: "tile-number" }, [withStar && average ? el("span", { class: "star-glyph", html: ICONS.star, style: "color:var(--star)" }) : null, String(number)]),
            el("span", { class: "tile-label", text: label })
        ]);
        $("summary").replaceChildren(
            tile(list.filter(item => item.status === "done").length, k.doneWord[0].toUpperCase() + k.doneWord.slice(1), "rated"),
            tile(average ? average.toFixed(1) : "–", "Average rating", "rated", true),
            tile(list.filter(item => item.favorite).length, "Favorites", "fav"),
            tile(list.filter(item => item.status === "want").length, k.want, "want")
        );
    }

    function renderFilters() {
        const k = KINDS[state.kind];
        const list = ofKind();
        const chips = [
            ["all", "All", list.length],
            ["rated", k.done.replace(" it", ""), list.filter(item => item.status === "done").length],
            ["fav", "Favorites", list.filter(item => item.favorite).length],
            ["want", k.want, list.filter(item => item.status === "want").length]
        ];
        $("filters").replaceChildren(...chips.map(([id, label, count]) => el("button", {
            class: "chip", type: "button", "aria-pressed": String(state.filter === id),
            onclick: () => { state.filter = id; render(); }
        }, [label, el("span", { class: "chip-count", text: String(count) })])));
    }

    function card(item, { ribbon = true } = {}) {
        const k = KINDS[item.kind];
        const art = cover(item);
        if (item.status === "want" && ribbon) art.append(el("span", { class: "cover-ribbon", text: k.want }));
        if (item.favorite) art.append(el("span", { class: "fav-mark", html: ICONS.heart, role: "img", "aria-label": "Favorite" }));
        const meta = [item.creator, item.year].filter(Boolean).join(" · ");
        const foot = el("div", { class: "card-foot" });
        if (item.status === "done") foot.append(item.rating ? stars(Number(item.rating)) : el("span", { class: "card-date", text: "Not rated" }));
        return el("button", { class: "card", type: "button", onclick: () => openEditor(item.kind, item), "aria-label": `${item.title}, edit` }, [
            art,
            el("div", { class: "card-body" }, [
                el("h3", { class: "card-title", text: item.title }),
                meta ? el("p", { class: "card-meta", text: meta }) : null,
                foot
            ])
        ]);
    }

    // "All" shows what you've rated first, then a separate "Want to …" shelf.
    function sections(list) {
        const k = KINDS[state.kind];
        const heading = (text, count) => el("h2", { class: "shelf-heading" }, [text, el("span", { class: "shelf-count", text: String(count) })]);
        const done = list.filter(item => item.status !== "want");
        const want = list.filter(item => item.status === "want");
        const nodes = [];
        if (done.length) nodes.push(heading(k.doneWord[0].toUpperCase() + k.doneWord.slice(1), done.length), ...done.map(item => card(item)));
        if (want.length) nodes.push(heading(k.want, want.length), ...want.map(item => card(item, { ribbon: false })));
        return nodes;
    }

    function emptyState() {
        const k = KINDS[state.kind];
        const filtered = ofKind().length > 0;
        return el("div", { class: "empty" }, [
            el("span", { class: "empty-icon", html: ICONS[state.kind] }),
            el("h2", { text: filtered ? "Nothing here" : `No ${k.label.toLowerCase()} yet` }),
            el("p", { text: filtered
                ? (state.query ? `No ${k.label.toLowerCase()} match “${state.query}”.` : "Nothing matches this filter yet.")
                : `Rate a ${k.one} you've ${k.doneWord}, or save one you ${k.want.toLowerCase()}.` }),
            filtered
                ? el("button", { class: "primary-button", type: "button", text: "Show all", onclick: () => { state.filter = "all"; state.query = ""; $("search").value = ""; render(); } })
                : el("button", { class: "primary-button", type: "button", text: `Add a ${k.one}`, onclick: () => openEditor(state.kind) })
        ]);
    }

    function render() {
        warmCovers();
        renderHeader();
        renderSummary();
        renderFilters();
        const list = visibleItems();
        $("items").replaceChildren(...(list.length ? (state.filter === "all" ? sections(list) : list.map(item => card(item))) : [emptyState()]));
        document.body.classList.toggle("is-empty", ofKind().length === 0);
        $("sort").value = state.sort;
    }

    // ---------- Editor ----------
    const editor = {
        item: null, kind: "book", status: "done", rating: 0, cover: null,
        // "auto": the picture follows the typed title. "manual": picked or removed by hand.
        coverMode: "auto",
        searchTimer: null, searchAbort: null, posterFor: ""
    };

    function setStatus(status, picked) {
        editor.status = status;
        $("editor-form").dataset.status = status;
        document.querySelectorAll("#f-status button").forEach(button => button.setAttribute("aria-checked", String(button.dataset.status === status)));
        if (status === "done" && !$("f-date").value && (picked || !editor.item)) $("f-date").value = todayKey();
    }

    function drawStarInput() {
        const box = $("f-rating");
        box.replaceChildren(...stars(editor.rating).children);
        const word = RATING_WORDS[editor.rating];
        $("rating-readout").textContent = editor.rating ? `${ratingText(editor.rating)} out of 5 · ${word}` : "Tap a star (tap the left half for ½)";
        box.setAttribute("aria-valuenow", String(editor.rating));
        box.setAttribute("aria-valuetext", editor.rating ? `${editor.rating} stars, ${word}` : "Not rated");
    }

    function setRating(value, pop) {
        editor.rating = Math.max(0, Math.min(5, Math.round(value * 2) / 2));
        drawStarInput();
        if (pop && editor.rating) {
            const star = $("f-rating").children[Math.ceil(editor.rating) - 1];
            star?.classList.add("pop");
            setTimeout(() => star?.classList.remove("pop"), 150);
        }
    }

    function wireStarInput() {
        const box = $("f-rating");
        let dragging = false, startValue = 0, moved = false;
        const valueAt = x => {
            const rect = box.getBoundingClientRect();
            const raw = ((x - rect.left - 4) / (rect.width - 8)) * 5;
            return Math.max(0.5, Math.min(5, Math.ceil(raw * 2) / 2));
        };
        box.addEventListener("pointerdown", event => {
            dragging = true; moved = false; startValue = editor.rating;
            box.setPointerCapture(event.pointerId);
            setRating(valueAt(event.clientX), true);
        });
        box.addEventListener("pointermove", event => {
            if (!dragging) return;
            const value = valueAt(event.clientX);
            if (value !== editor.rating) { moved = true; setRating(value); }
        });
        box.addEventListener("pointerup", () => {
            // Tapping the rating you already picked clears it.
            if (dragging && !moved && editor.rating === startValue) setRating(0);
            dragging = false;
        });
        box.addEventListener("pointercancel", () => { dragging = false; });
        box.addEventListener("keydown", event => {
            const step = { ArrowRight: .5, ArrowUp: .5, ArrowLeft: -.5, ArrowDown: -.5 }[event.key];
            if (step) { event.preventDefault(); setRating(editor.rating + step, true); }
            if (event.key === "Home") { event.preventDefault(); setRating(0); }
            if (event.key === "End") { event.preventDefault(); setRating(5, true); }
        });
    }

    function drawCoverSlot() {
        const slot = $("cover-slot");
        const preview = cover({ title: $("f-title").value || "?", kind: editor.kind, cover_url: editor.cover });
        if (editor.cover) {
            preview.append(el("button", {
                class: "cover-remove", type: "button", "aria-label": "Remove picture", text: "×",
                onclick: () => { editor.cover = null; editor.coverMode = "manual"; drawCoverSlot(); }
            }));
            preview.removeAttribute("aria-hidden");
        }
        slot.replaceChildren(preview);
    }

    function hideSuggestions() {
        $("suggestions").hidden = true;
        $("suggestions").replaceChildren();
    }

    function pickSuggestion(result) {
        $("f-title").value = result.title;
        if (result.creator) $("f-creator").value = result.creator;
        if (result.year) $("f-year").value = result.year;
        editor.cover = result.cover || null;
        editor.coverMode = "manual";
        hideSuggestions();
        drawCoverSlot();
        // Movies: swap in the sharper iTunes poster for the same film when there is one.
        if (editor.kind === "movie" && (result.year || !editor.cover)) {
            const wanted = editor.posterFor = `${result.title}|${result.year}`;
            const before = editor.cover;
            RatingsLookup.moviePoster(result.title, result.year).then(url => {
                if (url && editor.posterFor === wanted && editor.cover === before && $("editor").open) { editor.cover = url; drawCoverSlot(); }
            });
        }
    }

    // While the picture is automatic, show the best match for what's typed.
    function autoCover(results, query) {
        if (editor.coverMode !== "auto" || $("f-title").value !== query) return;
        const found = RatingsLookup.pickResult(results, query);
        if (found) {
            editor.cover = found.cover;
            drawCoverSlot();
            if (editor.kind === "movie" && found.year) {
                const wanted = editor.posterFor = `auto|${query}`;
                RatingsLookup.moviePoster(found.title, found.year).then(url => {
                    if (!url || editor.posterFor !== wanted || editor.coverMode !== "auto" || $("f-title").value !== query) return;
                    editor.cover = url;
                    drawCoverSlot();
                });
            }
        } else if (editor.kind === "movie") {
            const wanted = editor.posterFor = `auto|${query}`;
            RatingsLookup.moviePoster(query.trim()).then(url => {
                if (editor.posterFor !== wanted || editor.coverMode !== "auto" || $("f-title").value !== query) return;
                editor.cover = url;
                drawCoverSlot();
            });
        } else {
            editor.cover = null;
            drawCoverSlot();
        }
    }

    function lookUp() {
        clearTimeout(editor.searchTimer);
        editor.searchAbort?.abort();
        const query = $("f-title").value;
        if (editor.coverMode === "auto" && query.trim().length < 2) editor.cover = null;
        drawCoverSlot();
        if (query.trim().length < 2) return hideSuggestions();
        editor.searchTimer = setTimeout(async () => {
            const controller = editor.searchAbort = new AbortController();
            try {
                const results = await RatingsLookup.search(editor.kind, query, controller.signal);
                if (controller.signal.aborted) return;
                autoCover(results, query);
                if (document.activeElement !== $("f-title")) return;
                const box = $("suggestions");
                if (!results.length) return hideSuggestions();
                box.replaceChildren(...results.map(result => el("button", {
                    class: "suggestion", type: "button", role: "option",
                    // mousedown keeps focus in the title box so the list doesn't vanish first.
                    onmousedown: event => event.preventDefault(),
                    onclick: () => pickSuggestion(result)
                }, [
                    cover({ title: result.title, kind: editor.kind, cover: result.cover }),
                    el("span", {}, [
                        el("strong", { text: result.title }),
                        el("small", { text: [result.creator, result.year].filter(Boolean).join(" · ") || result.detail || "" })
                    ])
                ])), el("p", { class: "suggestions-note", text: editor.kind === "book" ? "From Open Library" : "From Wikipedia" }));
                box.hidden = false;
            } catch {
                hideSuggestions(); // Offline or the lookup site is down: typing still works.
            }
        }, 320);
    }

    function openEditor(kind, item = null) {
        const k = KINDS[kind];
        editor.item = item;
        editor.kind = kind;
        editor.cover = item?.cover_url || null;
        editor.coverMode = item?.cover_url ? "manual" : "auto";
        editor.posterFor = "";
        const form = $("editor-form");
        form.dataset.kind = kind;
        $("editor").dataset.kind = kind;
        $("editor-title").textContent = item ? `Edit ${k.one}` : `Add a ${k.one}`;
        $("f-creator-label").textContent = k.creator;
        $("f-date-label").textContent = k.dateLabel;
        document.querySelector('#f-status [data-status="done"]').textContent = k.done;
        document.querySelector('#f-status [data-status="want"]').textContent = k.want;
        $("f-title").value = item?.title || "";
        $("f-creator").value = item?.creator || "";
        $("f-year").value = item?.year || "";
        $("f-date").value = item?.finished_on || "";
        $("f-venue").value = item?.venue || "";
        $("f-review").value = item?.review || "";
        $("f-favorite").checked = Boolean(item?.favorite);
        $("f-title").placeholder = kind === "book" ? "Start typing a book title" : kind === "movie" ? "Start typing a movie title" : "Start typing a play or musical";
        $("editor-error").hidden = true;
        $("editor-delete").hidden = !item;
        setStatus(item?.status || (state.filter === "want" ? "want" : "done"));
        setRating(Number(item?.rating) || 0);
        hideSuggestions();
        drawCoverSlot();
        $("editor").showModal();
        $("editor").querySelector(".sheet-body").scrollTop = 0;
        if (!item && matchMedia("(pointer: fine)").matches) $("f-title").focus();
    }

    async function submitEditor(event) {
        event.preventDefault();
        const title = $("f-title").value.trim();
        const error = $("editor-error");
        if (!title) {
            error.textContent = "Add a title first.";
            error.hidden = false;
            $("f-title").focus();
            return;
        }
        const year = parseInt($("f-year").value, 10);
        const done = editor.status === "done";
        const button = $("editor-save");
        button.disabled = true;
        // Saved before the picture search finished: give it a moment to find one.
        if (editor.coverMode === "auto" && !editor.cover) {
            clearTimeout(editor.searchTimer);
            const timeout = new Promise(resolve => setTimeout(() => resolve(null), 3500));
            editor.cover = await Promise.race([RatingsLookup.findImage(editor.kind, title), timeout]);
        }
        const payload = {
            kind: editor.kind,
            title: title.slice(0, 200),
            creator: $("f-creator").value.trim() || null,
            year: year >= 1 && year <= 3000 ? year : null,
            status: editor.status,
            rating: done && editor.rating ? editor.rating : null,
            finished_on: done ? $("f-date").value || null : null,
            venue: editor.kind === "play" && done ? $("f-venue").value.trim() || null : null,
            review: done ? $("f-review").value.trim() || null : null,
            favorite: done && $("f-favorite").checked,
            cover_url: editor.cover && /^https:\/\//.test(editor.cover) ? editor.cover : null
        };
        try {
            const wasNew = !editor.item;
            await saveItem(payload, editor.item?.id);
            $("editor").close();
            if (wasNew && state.filter !== "all" && !(state.filter === "want" && !done) && !(state.filter === "rated" && done)) state.filter = "all";
            render();
            toast(wasNew ? `Added “${payload.title}”` : "Saved");
        } catch (err) {
            error.textContent = /fetch|network/i.test(err.message) ? "Couldn't save — check your internet and try again." : "Couldn't save. Please try again.";
            error.hidden = false;
        } finally {
            button.disabled = false;
        }
    }

    async function deleteFromEditor() {
        const item = editor.item;
        if (!item || !confirm(`Delete “${item.title}”?`)) return;
        try {
            await deleteItem(item);
            $("editor").close();
            render();
            toast("Deleted", { label: "Undo", run: () => restoreItem(item).catch(() => toast("Couldn't bring it back.")) });
        } catch {
            $("editor-error").textContent = "Couldn't delete. Please try again.";
            $("editor-error").hidden = false;
        }
    }

    // ---------- Settings ----------
    const THEMES = [["system", "Automatic"], ["light", "Light"], ["dark", "Dark"]];
    let themePreference = read("ratings-theme") || "system";

    function paintTheme() {
        const dark = themePreference === "dark" || (themePreference === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.dataset.theme = dark ? "dark" : "light";
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#141210" : "#f6f1e9");
    }

    function applyTheme(value, save) {
        themePreference = THEMES.some(([id]) => id === value) ? value : "system";
        write("ratings-theme", themePreference);
        paintTheme();
        drawThemes();
        if (save) db.from("ratings_settings").upsert({ user_id: auth.user.id, theme: themePreference }).then(({ error }) => {
            if (error) toast("Couldn't save your choice to your account.");
        });
    }

    function drawThemes() {
        $("theme-options").replaceChildren(...THEMES.map(([id, name]) => el("button", {
            class: "theme-choice", type: "button", role: "radio", "aria-checked": String(id === themePreference),
            onclick: () => applyTheme(id, true)
        }, [el("span", { class: `theme-swatch ${id}` }), el("span", { text: name })])));
    }

    async function loadSettings() {
        const { data } = await db.from("ratings_settings").select("theme").maybeSingle();
        if (data?.theme && data.theme !== themePreference) applyTheme(data.theme, false);
    }

    function openSettings() {
        const user = auth.user;
        $("account-line").textContent = auth.isGuest ? "You're using a guest account on this device." : `Signed in as ${user.email}`;
        $("upgrade-form").hidden = !auth.isGuest;
        $("upgrade-error").hidden = true;
        $("sign-out").textContent = auth.isGuest ? "Leave guest account" : "Sign out";
        drawThemes();
        $("settings").showModal();
    }

    async function upgrade(event) {
        event.preventDefault();
        const email = $("upgrade-email").value.trim();
        const password = $("upgrade-password").value;
        const error = $("upgrade-error");
        error.hidden = true;
        if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
            error.textContent = "Enter your email and a password with at least 6 characters.";
            error.hidden = false;
            return;
        }
        try {
            await auth.upgrade(email, password);
            $("settings").close();
            render();
            toast("Account created. Your ratings are saved.");
        } catch (err) {
            error.textContent = /already|registered|exists/i.test(err.message)
                ? "That email already has an account. Sign out of the guest account and sign in instead (guest ratings stay on the guest account)."
                : "Couldn't create the account. Please try again.";
            error.hidden = false;
        }
    }

    async function signOut() {
        if (auth.isGuest && ofKind().length + state.items.length > 0 &&
            !confirm("Leave the guest account? Your ratings can't be brought back unless you create an account first.")) return;
        await auth.signOut();
    }

    // ---------- Start ----------
    function wire() {
        fillIcons();
        document.querySelectorAll("#tabs button").forEach(button => button.addEventListener("click", () => {
            if (state.kind === button.dataset.kind) return window.scrollTo({ top: 0, behavior: "smooth" });
            state.kind = button.dataset.kind;
            state.filter = "all";
            state.query = "";
            $("search").value = "";
            write("ratings-kind", state.kind);
            render();
            window.scrollTo({ top: 0 });
        }));
        $("search").addEventListener("input", event => { state.query = event.target.value; render(); });
        $("sort").addEventListener("change", event => { state.sort = event.target.value; write("ratings-sort", state.sort); render(); });
        $("add-button").addEventListener("click", () => openEditor(state.kind));
        $("settings-button").addEventListener("click", openSettings);
        $("guest-banner").addEventListener("click", openSettings);

        $("editor-form").addEventListener("submit", submitEditor);
        $("editor-delete").addEventListener("click", deleteFromEditor);
        $("f-title").addEventListener("input", lookUp);
        $("f-title").addEventListener("blur", () => setTimeout(hideSuggestions, 150));
        $("f-title").addEventListener("keydown", event => { if (event.key === "Escape" && !$("suggestions").hidden) { event.preventDefault(); hideSuggestions(); } });
        document.querySelectorAll("#f-status button").forEach(button => button.addEventListener("click", () => setStatus(button.dataset.status, true)));
        wireStarInput();

        $("upgrade-form").addEventListener("submit", upgrade);
        $("sign-out").addEventListener("click", signOut);

        for (const dialog of document.querySelectorAll("dialog")) {
            dialog.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => dialog.close()));
            // Tapping the dimmed area closes the sheet.
            dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
        }
        matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", paintTheme);
        paintTheme();
    }

    async function start() {
        wire();
        await auth.ready;
        $("app").hidden = false;
        $("tabs").hidden = false;
        $("add-button").hidden = false;
        // The loading screen stays up until the ratings and all their pictures are ready
        // (at most about 12 seconds, so a missing picture can't keep the app shut).
        document.body.classList.add("is-loading");
        loadSettings().catch(() => {});
        const cached = loadCache();
        let fetched = false;
        if (cached) state.items = cached;
        else fetched = await fetchItems().then(() => true, () => false);
        await waitForPictures(12000, true);
        render();
        document.body.classList.remove("is-loading");
        try {
            if (!fetched) await fetchItems();
            $("status-line").hidden = true;
            // Pictures for anything added on another device load before it's shown.
            await waitForPictures(8000, false);
            setTimeout(() => fillMissingCovers().then(sharpenPosters).catch(() => {}), 800);
        } catch {
            $("status-line").textContent = cached ? "Offline — showing what was saved on this device." : "Couldn't load your ratings. Check your internet and refresh.";
            $("status-line").hidden = false;
        }
        render();
    }

    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    start();
})();

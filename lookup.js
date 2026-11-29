/* Title suggestions and pictures while typing. Free, no keys:
   - Books: Open Library (title, author, year and a cover picture).
   - Movies and plays: Wikipedia (title, year, director / playwright and the
     article's lead picture, which is usually the poster or show artwork).
   - Movie posters: Apple's iTunes search. Wikipedia only keeps small movie
     posters (about 250 pixels wide), so a sharper iTunes poster is used when
     one matches the same title and year. */
(function () {
    "use strict";

    const WIKI = "https://en.wikipedia.org/w/api.php";
    const MOVIE_WORDS = /\bfilm\b|\bmovie\b|animated feature/i;
    const PLAY_WORDS = /\bplay\b|\bmusical\b|\bopera\b|\boperetta\b|\brevue\b|\bstage\b|\btragedy\b|\bcomedy by\b|\bdrama by\b/i;
    const NOT_WORK = /soundtrack|\balbum\b|\bsong\b|\bsingle\b|video game|\bepisode\b|\bseries of\b|awards|ceremony|\blist of\b|disambiguation|same term|\bcharacter\b|\bactor\b|\bactress\b|\bdirector\b|\bproducer\b|\bborn\b/i;

    async function getJSON(url, signal) {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`Lookup failed (${response.status})`);
        return response.json();
    }

    async function books(query, signal) {
        const url = new URL("https://openlibrary.org/search.json");
        url.search = new URLSearchParams({ q: query, limit: "8", fields: "title,author_name,first_publish_year,cover_i" });
        const data = await getJSON(url, signal);
        return (data.docs || []).map(doc => ({
            title: doc.title,
            creator: (doc.author_name || []).slice(0, 2).join(", "),
            year: doc.first_publish_year || null,
            cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : null
        }));
    }

    // "2010 film by Christopher Nolan" -> { year: 2010, creator: "Christopher Nolan" }
    function parseDescription(description) {
        const year = Number((description.match(/\b(1[5-9]\d{2}|20\d{2})\b/) || [])[1]) || null;
        let creator = (description.match(/\b(?:directed by|written by|by)\s+(.+)$/i) || [])[1] || "";
        creator = creator.replace(/\s*[;(].*$/, "").replace(/,?\s+(?:based on|starring|from)\b.*$/i, "").trim();
        return { year, creator };
    }

    // "Wicked (2024 film)" -> "Wicked"
    const cleanTitle = title => title.replace(/\s*\((?:[^)]*\b(?:film|movie|musical|play|opera|stage)\b[^)]*)\)\s*$/i, "").trim();

    async function wiki(query, kind, signal) {
        const url = new URL(WIKI);
        url.search = new URLSearchParams({
            action: "query", format: "json", origin: "*", generator: "search", gsrlimit: "12",
            gsrsearch: kind === "movie" ? `${query} film` : `${query} play OR musical`,
            prop: "description|pageimages", piprop: "thumbnail", pithumbsize: "400", pilicense: "any"
        });
        const data = await getJSON(url, signal);
        const pages = Object.values(data.query?.pages || {}).sort((a, b) => a.index - b.index);
        const wanted = kind === "movie" ? MOVIE_WORDS : PLAY_WORDS;
        const seen = new Set();
        return pages
            .filter(page => page.description && wanted.test(page.description) && !NOT_WORK.test(page.description))
            .filter(page => kind !== "play" || !MOVIE_WORDS.test(page.description))
            .map(page => ({
                title: cleanTitle(page.title), ...parseDescription(page.description), detail: page.description,
                cover: /^https:\/\//.test(page.thumbnail?.source || "") ? page.thumbnail.source : null
            }))
            .filter(item => {
                const key = `${item.title.toLowerCase()}|${item.year}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
    }

    async function search(kind, query, signal) {
        query = query.trim();
        if (query.length < 2) return [];
        const results = kind === "book" ? await books(query, signal) : await wiki(query, kind, signal);
        return results.slice(0, 6);
    }

    // "The Hobbit!" -> "hobbit"
    const normal = text => String(text || "").toLowerCase().replace(/^(the|a|an)\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();

    // The search result whose picture best fits a typed title, or null.
    // strict: only a result whose title matches exactly (used for saved items).
    function pickResult(results, title, { year = null, strict = false } = {}) {
        const want = normal(title);
        const candidates = results.filter(r => r.cover && (!year || !r.year || Math.abs(r.year - year) <= 1));
        const exact = candidates.find(r => normal(r.title) === want);
        if (exact || strict) return exact || null;
        const close = candidates.find(r => normal(r.title).startsWith(want) || want.startsWith(normal(r.title)));
        return close || candidates[0] || null;
    }
    const pickImage = (results, title, options) => pickResult(results, title, options)?.cover || null;

    // Finds a picture for a title. Never throws; null when there isn't one.
    async function findImage(kind, title, { year = null, strict = false, signal } = {}) {
        try {
            const results = await search(kind, title, signal);
            const found = pickResult(results, title, { year: kind === "book" ? null : year, strict });
            if (kind !== "movie") return found?.cover || null;
            // Movies: the sharper iTunes poster for the same film, else Wikipedia's.
            if (found) return (await moviePoster(found.title, found.year || year)) || found.cover;
            return await moviePoster(title, year);
        } catch {
            return null;
        }
    }

    // The sharpest version of a saved picture's address (older saves used small sizes).
    function hiRes(url) {
        return String(url || "")
            .replace(/^(https:\/\/covers\.openlibrary\.org\/b\/id\/\d+)-[SM]\.jpg$/, "$1-L.jpg")
            .replace(/(\.mzstatic\.com\/.+)\/\d+x\d+bb\.(jpg|png|webp)$/, "$1/600x900bb.$2");
    }

    // A poster for a movie, or null. Never throws.
    async function moviePoster(title, year) {
        try {
            const url = new URL("https://itunes.apple.com/search");
            url.search = new URLSearchParams({ term: title, media: "movie", entity: "movie", limit: "10", country: "US" });
            const data = await getJSON(url);
            const results = data.results || [];
            const match = results.find(r => normal(r.trackName) === normal(title) && (!year || String(r.releaseDate || "").startsWith(String(year))))
                || (year ? null : results.find(r => normal(r.trackName) === normal(title)))
                || null;
            const art = match?.artworkUrl100;
            return art ? art.replace(/\/\d+x\d+bb\./, "/600x900bb.") : null;
        } catch {
            return null;
        }
    }

    window.RatingsLookup = { search, findImage, pickImage, pickResult, moviePoster, hiRes, parseDescription, cleanTitle };
})();

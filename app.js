const PAGE_SIZE = 20;
const config = window.CINEWAVE_CONFIG;
const isConfigured = config
  && /^https:\/\/.+/.test(config.supabaseUrl || "")
  && config.supabaseAnonKey
  && !config.supabaseAnonKey.includes("PASTE_YOUR");
const client = isConfigured && window.supabase
  ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
  : null;

const grid = document.querySelector("#movie-grid");
const searchInput = document.querySelector("#search-input");
const favoritesToggle = document.querySelector("#favorites-toggle");
const resultsCount = document.querySelector("#results-count");
const emptyState = document.querySelector("#empty-state");
const loadMoreButton = document.querySelector("#load-more-button");
const statusBar = document.querySelector("#app-status");
const authDialog = document.querySelector("#auth-dialog");
const titleDialog = document.querySelector("#title-dialog");
const adminDialog = document.querySelector("#admin-dialog");
const authForm = document.querySelector("#auth-form");
const googleAuthButton = document.querySelector("#google-auth-button");
const googleAuthMessage = document.querySelector("#google-auth-message");
const titleForm = document.querySelector("#title-form");
const authMessage = document.querySelector("#auth-message");
const titleMessage = document.querySelector("#title-message");

let currentUser = null;
let isAdmin = false;
let authMode = "signin";
let activeGenre = "all";
let activeType = null;
let favoritesOnly = false;
let featuredTitle = null;
let visibleTitles = [];
let searchTimer;
let requestNumber = 0;

function showStatus(message, kind = "info") {
  statusBar.textContent = message;
  statusBar.className = `app-status is-${kind}`;
  statusBar.hidden = !message;
}

function showFormMessage(element, message, kind = "error") {
  element.textContent = message;
  element.className = `form-message is-${kind}`;
}

function describeError(error, fallback) {
  console.error(fallback, error);
  return error && error.message ? error.message : fallback;
}

function safeImageUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

function setActiveNavigation(activeLink) {
  document.querySelectorAll(".nav-link").forEach((link) => {
    const isActive = link === activeLink;
    link.classList.toggle("is-active", isActive);
    if (isActive) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function setGenre(genre) {
  activeGenre = genre;
  document.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.classList.toggle("is-selected", chip.dataset.genre === genre);
  });
  loadTitles();
}

function setFavoritesOnly(enabled) {
  favoritesOnly = enabled;
  favoritesToggle.setAttribute("aria-pressed", String(enabled));
}

function renderCard(title, favoriteIds) {
  const card = document.createElement("article");
  card.className = "movie-card";

  const poster = document.createElement("button");
  poster.className = "poster";
  poster.type = "button";
  poster.setAttribute("aria-label", `View ${title.name}`);

  const imageUrl = safeImageUrl(title.poster_url);
  if (imageUrl) {
    const image = document.createElement("img");
    image.className = "poster-image";
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => {
      image.remove();
      poster.style.backgroundImage = "linear-gradient(145deg, #263044, #12151d 70%)";
    }, { once: true });
    poster.append(image);
  }

  const tag = document.createElement("span");
  tag.className = "card-tag";
  tag.textContent = title.content_type === "series" ? "SERIES" : "FILM";

  const label = document.createElement("span");
  label.className = "poster-label";
  label.textContent = title.name;
  poster.append(tag, label);
  poster.addEventListener("click", () => openTitle(title));

  const favoriteButton = document.createElement("button");
  favoriteButton.className = "favorite-button";
  favoriteButton.type = "button";
  const isFavorite = favoriteIds.has(title.id);
  favoriteButton.textContent = isFavorite ? "♥" : "♡";
  favoriteButton.setAttribute("aria-pressed", String(isFavorite));
  favoriteButton.setAttribute("aria-label", `${isFavorite ? "Remove" : "Add"} ${title.name} ${isFavorite ? "from" : "to"} My list`);
  favoriteButton.addEventListener("click", () => toggleFavorite(title, isFavorite));

  const info = document.createElement("div");
  info.className = "card-info";
  const name = document.createElement("span");
  name.className = "card-title";
  name.textContent = title.name;
  const year = document.createElement("span");
  year.className = "card-year";
  year.textContent = String(title.release_year);
  info.append(name, year);

  const subtitle = document.createElement("p");
  subtitle.className = "card-subtitle";
  subtitle.textContent = `${title.genre} · ${title.rating == null ? "Unrated" : `★ ${title.rating}`}`;

  const adminActions = document.createElement("div");
  adminActions.className = "admin-card-actions";
  if (isAdmin) {
    const editButton = document.createElement("button");
    editButton.className = "text-button";
    editButton.type = "button";
    editButton.textContent = "Edit";
    editButton.addEventListener("click", () => openTitleEditor(title));
    adminActions.append(editButton);
    if (!title.is_published) {
      const draftLabel = document.createElement("span");
      draftLabel.className = "draft-label";
      draftLabel.textContent = "DRAFT";
      adminActions.append(draftLabel);
    }
  }

  card.append(poster, favoriteButton, info, subtitle, adminActions);
  return card;
}

function renderTitles(titles, favoriteIds, append, totalCount) {
  if (!append) grid.replaceChildren();
  grid.append(...titles.map((title) => renderCard(title, favoriteIds)));
  visibleTitles = append ? [...visibleTitles, ...titles] : titles;
  resultsCount.textContent = `${totalCount} ${totalCount === 1 ? "title" : "titles"}`;
  emptyState.hidden = visibleTitles.length !== 0;
  loadMoreButton.hidden = visibleTitles.length >= totalCount;
}

async function loadTitles(append = false) {
  if (!client) return;
  if (!append) {
    visibleTitles = [];
    grid.replaceChildren();
    resultsCount.textContent = "Loading...";
    emptyState.hidden = true;
    loadMoreButton.hidden = true;
  }

  const thisRequest = ++requestNumber;
  const offset = append ? visibleTitles.length : 0;
  const queryText = searchInput.value.trim();
  let request;

  if (favoritesOnly) {
    if (!currentUser) {
      favoritesOnly = false;
      favoritesToggle.setAttribute("aria-pressed", "false");
      openAuth("signin");
      return;
    }
    request = client
      .from("watchlist")
      .select("created_at, title:titles!inner(*)", { count: "exact" })
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);
    if (activeGenre !== "all") request = request.eq("titles.genre", activeGenre);
    if (activeType) request = request.eq("titles.content_type", activeType);
    if (queryText) request = request.ilike("titles.name", `%${queryText}%`);
  } else {
    request = client
      .from("titles")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);
    if (!isAdmin) request = request.eq("is_published", true);
    if (activeGenre !== "all") request = request.eq("genre", activeGenre);
    if (activeType) request = request.eq("content_type", activeType);
    if (queryText) request = request.ilike("name", `%${queryText}%`);
  }

  const { data, error, count } = await request;
  if (thisRequest !== requestNumber) return;
  if (error) {
    const message = describeError(error, "Could not load titles.");
    showStatus(`Catalog error: ${message}`, "error");
    resultsCount.textContent = "Catalog unavailable";
    return;
  }

  const titles = favoritesOnly ? data.map((item) => item.title) : data;
  const favoriteIds = new Set();
  if (currentUser && titles.length) {
    const { data: saved, error: savedError } = await client
      .from("watchlist")
      .select("title_id")
      .eq("user_id", currentUser.id)
      .in("title_id", titles.map((title) => title.id));
    if (savedError) {
      const message = describeError(savedError, "Could not load your watchlist.");
      showStatus(`Watchlist error: ${message}`, "error");
      return;
    }
    saved.forEach((item) => favoriteIds.add(item.title_id));
  }

  showStatus("");
  renderTitles(titles, favoriteIds, append, count || 0);
}

async function toggleFavorite(title, currentlySaved) {
  if (!currentUser) {
    openAuth("signin");
    showStatus("Sign in to save titles to your personal list.", "info");
    return;
  }

  const operation = currentlySaved
    ? client.from("watchlist").delete().eq("user_id", currentUser.id).eq("title_id", title.id)
    : client.from("watchlist").insert({ user_id: currentUser.id, title_id: title.id });
  const { error } = await operation;
  if (error) {
    const message = describeError(error, "Could not update your watchlist.");
    showStatus(`Watchlist error: ${message}`, "error");
    return;
  }
  showStatus(currentlySaved ? "Removed from My list." : "Added to My list.", "success");
  await loadTitles();
}

function openTitle(title) {
  document.querySelector("#dialog-title").textContent = title.name;
  document.querySelector("#dialog-description").textContent = title.synopsis || "More details will be added soon.";
  document.querySelector("#dialog-kicker").textContent = `${title.content_type === "series" ? "SERIES" : "FILM"} · ${title.genre}`;
  document.querySelector("#dialog-meta").textContent = `${title.release_year} · ${title.maturity_rating || "Unrated"} · ${title.rating == null ? "No rating" : `★ ${title.rating}`}`;
  const art = document.querySelector("#dialog-art");
  const imageUrl = safeImageUrl(title.hero_url || title.poster_url);
  art.style.backgroundImage = imageUrl
    ? `linear-gradient(0deg, #111319, transparent 80%), url("${imageUrl}")`
    : "linear-gradient(145deg, #263044, #12151d)";
  openDialog(titleDialog);
}

async function loadFeaturedTitle() {
  const { data, error } = await client
    .from("titles")
    .select("*")
    .eq("is_published", true)
    .eq("is_featured", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    showStatus(`Featured title error: ${describeError(error, "Could not load featured title.")}`, "error");
    return;
  }
  if (!data) return;

  featuredTitle = data;
  document.querySelector("#hero-title").textContent = data.name;
  document.querySelector("#hero-description").textContent = data.synopsis || "";
  document.querySelector("#hero-kicker").textContent = `${data.content_type === "series" ? "FEATURED SERIES" : "FEATURED FILM"} · ${data.genre}`;
  document.querySelector("#hero-rating").textContent = data.rating == null ? "Unrated" : `★ ${data.rating}`;
  document.querySelector("#hero-year").textContent = String(data.release_year);
  document.querySelector("#hero-maturity").textContent = data.maturity_rating || "Unrated";
  document.querySelector("#hero-meta").hidden = false;
  document.querySelector("#hero-watch").hidden = false;
  const heroUrl = safeImageUrl(data.hero_url || data.poster_url);
  if (heroUrl) document.querySelector("#hero-art").style.backgroundImage = `url("${heroUrl}")`;
}

function openAuth(mode) {
  setAuthMode(mode);
  openDialog(authDialog);
}

function getAuthRedirectUrl() {
  const redirectUrl = new URL(window.location.href);
  redirectUrl.search = "";
  redirectUrl.hash = "";
  return redirectUrl.href;
}

function setAuthMode(mode) {
  authMode = mode;
  const isSignup = mode === "signup";
  document.querySelector("#auth-title").textContent = isSignup ? "Create your account." : "Welcome back.";
  document.querySelector("#auth-hint").textContent = isSignup
    ? "Join Cinewave to keep your watchlist in sync."
    : "Sign in to save titles to your personal list.";
  document.querySelector("#auth-submit").textContent = isSignup ? "Create account" : "Sign in";
  document.querySelector("#auth-mode-toggle").textContent = isSignup
    ? "Already have an account? Sign in"
    : "New here? Create an account";
  document.querySelector("#auth-password").autocomplete = isSignup ? "new-password" : "current-password";
  showFormMessage(authMessage, "");
  showFormMessage(googleAuthMessage, "");
}

function openTitleEditor(title = null) {
  titleForm.reset();
  document.querySelector("#title-id").value = title ? title.id : "";
  document.querySelector("#admin-title").textContent = title ? "Edit this title." : "Add a title.";
  document.querySelector("#title-name").value = title ? title.name : "";
  document.querySelector("#title-synopsis").value = title ? title.synopsis : "";
  document.querySelector("#title-genre").value = title ? title.genre : "";
  document.querySelector("#title-type").value = title ? title.content_type : "film";
  document.querySelector("#title-year").value = title ? title.release_year : new Date().getFullYear();
  document.querySelector("#title-rating").value = title && title.rating !== null ? title.rating : "";
  document.querySelector("#title-poster").value = title ? title.poster_url : "";
  document.querySelector("#title-hero").value = title ? title.hero_url || "" : "";
  document.querySelector("#title-maturity").value = title ? title.maturity_rating : "13+";
  document.querySelector("#title-published").checked = title ? title.is_published : true;
  document.querySelector("#title-featured").checked = title ? title.is_featured : false;
  document.querySelector("#delete-title-button").hidden = !title;
  showFormMessage(titleMessage, "");
  openDialog(adminDialog);
}

function makeSlug(value) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function saveTitle(event) {
  event.preventDefault();
  const id = document.querySelector("#title-id").value;
  const name = document.querySelector("#title-name").value.trim();
  const posterUrl = safeImageUrl(document.querySelector("#title-poster").value.trim());
  const heroInput = document.querySelector("#title-hero").value.trim();
  const heroUrl = heroInput ? safeImageUrl(heroInput) : null;
  if (!posterUrl || (heroInput && !heroUrl)) {
    showFormMessage(titleMessage, "Poster and hero image URLs must use HTTPS.");
    return;
  }

  const ratingInput = document.querySelector("#title-rating").value;
  const record = {
    slug: makeSlug(name),
    name,
    synopsis: document.querySelector("#title-synopsis").value.trim(),
    genre: document.querySelector("#title-genre").value.trim(),
    content_type: document.querySelector("#title-type").value,
    release_year: Number(document.querySelector("#title-year").value),
    rating: ratingInput ? Number(ratingInput) : null,
    poster_url: posterUrl,
    hero_url: heroUrl,
    maturity_rating: document.querySelector("#title-maturity").value.trim() || "Unrated",
    is_published: document.querySelector("#title-published").checked,
    is_featured: document.querySelector("#title-featured").checked,
  };

  let result = id
    ? await client.from("titles").update(record).eq("id", id)
    : await client.from("titles").insert(record);
  if (result.error) {
    const message = describeError(result.error, "Could not save this title.");
    showFormMessage(titleMessage, message);
    return;
  }
  adminDialog.close();
  showStatus(id ? "Title updated." : "Title added.", "success");
  await Promise.all([loadTitles(), loadFeaturedTitle()]);
}

async function deleteTitle() {
  const id = document.querySelector("#title-id").value;
  if (!id || !window.confirm("Delete this title and its watchlist entries? This cannot be undone.")) return;
  const { error } = await client.from("titles").delete().eq("id", id);
  if (error) {
    const message = describeError(error, "Could not delete this title.");
    showFormMessage(titleMessage, message);
    return;
  }
  adminDialog.close();
  showStatus("Title deleted.", "success");
  await Promise.all([loadTitles(), loadFeaturedTitle()]);
}

async function refreshAccount() {
  const { data, error } = await client.auth.getSession();
  if (error) {
    showStatus(`Account error: ${describeError(error, "Could not check your account.")}`, "error");
    return;
  }

  currentUser = data.session ? data.session.user : null;
  isAdmin = false;
  if (currentUser) {
    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("role")
      .eq("id", currentUser.id)
      .maybeSingle();
    if (profileError) {
      showStatus(`Profile error: ${describeError(profileError, "Could not load your account role.")}`, "error");
    } else {
      isAdmin = profile && profile.role === "admin";
    }
  }

  const authButton = document.querySelector("#auth-button");
  authButton.textContent = currentUser ? "Sign out" : "Sign in";
  authButton.setAttribute("aria-label", currentUser ? `Sign out ${currentUser.email}` : "Sign in");
  document.querySelector("#create-account-button").hidden = Boolean(currentUser);
  document.querySelector("#admin-open-button").hidden = !isAdmin;
  favoritesToggle.disabled = !currentUser;
  await loadTitles();
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const email = document.querySelector("#auth-email").value.trim();
  const password = document.querySelector("#auth-password").value;
  const result = authMode === "signup"
    ? await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: getAuthRedirectUrl() },
    })
    : await client.auth.signInWithPassword({ email, password });

  if (result.error) {
    showFormMessage(authMessage, describeError(result.error, "Could not authenticate."));
    return;
  }
  if (authMode === "signup" && !result.data.session) {
    showFormMessage(authMessage, "Account created. Open the confirmation link in your email to return to Cinewave.", "success");
    return;
  }
  authDialog.close();
  showFormMessage(authMessage, "");
  await refreshAccount();
}

async function handleGoogleSignIn() {
  const { error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: getAuthRedirectUrl() },
  });
  if (error) {
    showFormMessage(authMessage, describeError(error, "Could not sign in with Google."));
  }
}

document.querySelector("#current-year").textContent = String(new Date().getFullYear());

document.querySelectorAll(".filter-chip").forEach((button) => {
  button.addEventListener("click", () => {
    activeType = null;
    setFavoritesOnly(false);
    setActiveNavigation(null);
    setGenre(button.dataset.genre);
  });
});

document.querySelectorAll("[data-genre-link]").forEach((link) => {
  link.addEventListener("click", () => {
    activeType = null;
    setFavoritesOnly(false);
    activeGenre = link.dataset.genreLink;
    document.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.classList.remove("is-selected");
    });
    setActiveNavigation(link);
    loadTitles();
  });
});

document.querySelectorAll("[data-filter-link]").forEach((link) => {
  link.addEventListener("click", () => {
    activeType = link.dataset.filterLink;
    setFavoritesOnly(false);
    activeGenre = "all";
    document.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.classList.toggle("is-selected", chip.dataset.genre === "all");
    });
    setActiveNavigation(link);
    loadTitles();
  });
});

document.querySelectorAll("a.nav-link:not([data-filter-link]):not([data-genre-link])").forEach((link) => {
  link.addEventListener("click", () => {
    activeType = null;
    setFavoritesOnly(false);
    activeGenre = "all";
    document.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.classList.toggle("is-selected", chip.dataset.genre === "all");
    });
    setActiveNavigation(link);
    loadTitles();
  });
});

document.querySelector("#sidebar-search").addEventListener("click", (event) => {
  setActiveNavigation(event.currentTarget);
  searchInput.focus();
});

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadTitles(), 250);
});

favoritesToggle.addEventListener("click", () => {
  if (!currentUser) {
    openAuth("signin");
    return;
  }
  setFavoritesOnly(!favoritesOnly);
  loadTitles();
});

document.querySelector("#sidebar-my-space").addEventListener("click", (event) => {
  setActiveNavigation(event.currentTarget);
  if (!currentUser) {
    openAuth("signin");
    return;
  }
  setFavoritesOnly(true);
  document.querySelector("#browse").scrollIntoView({ behavior: "smooth" });
  loadTitles();
});

loadMoreButton.addEventListener("click", () => loadTitles(true));
document.querySelector("#hero-watch").addEventListener("click", () => {
  if (featuredTitle) openTitle(featuredTitle);
});

document.querySelector("#auth-button").addEventListener("click", async () => {
  if (!client) return;
  if (!currentUser) {
    openAuth("signin");
    return;
  }
  const { error } = await client.auth.signOut();
  if (error) {
    showStatus(`Sign-out error: ${describeError(error, "Could not sign out.")}`, "error");
    return;
  }
  showStatus("You have signed out.", "success");
  await refreshAccount();
});

document.querySelector("#create-account-button").addEventListener("click", () => {
  if (client) openAuth("signup");
});

document.querySelector("#admin-open-button").addEventListener("click", () => openTitleEditor());
document.querySelector("#auth-mode-toggle").addEventListener("click", () => {
  setAuthMode(authMode === "signin" ? "signup" : "signin");
});
googleAuthButton.addEventListener("click", () => {
  showFormMessage(googleAuthMessage, "");
  if (client) void handleGoogleSignIn();
});
document.querySelector("#auth-form").addEventListener("submit", (event) => {
  void handleAuthSubmit(event);
});
document.querySelector("#title-form").addEventListener("submit", (event) => {
  void saveTitle(event);
});
document.querySelector("#delete-title-button").addEventListener("click", () => {
  void deleteTitle();
});

document.querySelectorAll(".dialog-close").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
document.querySelector(".dialog-done").addEventListener("click", () => titleDialog.close());
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "/" && document.activeElement !== searchInput) {
    event.preventDefault();
    searchInput.focus();
  }
});

if (!client) {
  const message = isConfigured
    ? "Supabase JavaScript client did not load. Check your internet connection and reload."
    : "Connect your Supabase project: add its Project URL and anon key in supabase-config.js.";
  showStatus(message, "warning");
  resultsCount.textContent = "Database setup required";
  document.querySelector("#auth-button").disabled = true;
  document.querySelector("#create-account-button").disabled = true;
  googleAuthButton.disabled = true;
  document.querySelector("#sidebar-my-space").disabled = true;
  favoritesToggle.disabled = true;
} else {
  client.auth.onAuthStateChange(() => {
    window.setTimeout(() => {
      void refreshAccount();
    }, 0);
  });
  void Promise.all([refreshAccount(), loadFeaturedTitle()]);
}

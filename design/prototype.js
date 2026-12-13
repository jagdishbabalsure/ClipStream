"use strict";

const main = document.querySelector("#main");
const drawer = document.querySelector("#drawer");
const navigation = document.querySelector("#navigation");
const state = {
  playing: false, muted: true, time: 0, reported: false,
  tab: "For You", quality: "Auto", follow: false, like: false, save: false,
  removed: false, read: false, caption: "Where the river bends", comments: [],
  job: "Queued", mode: "Ready", topic: "", profile: "Riley Hart", bio: ""
};
const routes = {
  home: ["Home", "⌂"], explore: ["Explore", "⌕"], create: ["Create", "+"],
  notifications: ["Notifications", "♧"], profile: ["Profile", "◉"]
};
const escape = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const action = (text, id, attributes = "") =>
  '<button type="button" data-action="' + id + '" ' + attributes + ">" + text + "</button>";
const go = (text, page) => action(text, "go:" + page);
const panel = (content) => '<section class="panel">' + content + "</section>";
const headline = (name) => '<header class="page-header"><h1>' + name + "</h1></header>";
const clipLink = () => go(escape(state.caption), "clip");
const empty = (message) => panel('<p class="muted">' + message + "</p>");
const search = () => '<form data-form="search"><label>Search clips, hashtags or creators<input name="query" value="' +
  escape(state.topic) + '"></label><button class="primary">Search</button></form>';

function poster() {
  return '<article class="clip"><div class="poster"><div class="poster-top">' +
    '<span class="pill">Sample clip</span>' + action(state.quality + " ▾", "quality", 'aria-label="Playback quality"') +
    '</div><div class="caption"><div class="row">' + go("@rileyoutdoors", "profile") +
    action(state.follow ? "Following" : "Follow", "follow", 'aria-pressed="' + state.follow + '"') +
    '</div><p><strong>' + escape(state.caption) + '</strong></p><p>A quiet morning in the mountains.</p>' +
    '<a href="#explore" data-topic="outdoors">#outdoors</a><div class="row controls" aria-label="Sample playback controls">' +
    action(state.playing ? "Pause" : "Play", "play") + action(state.muted ? "Unmute" : "Mute", "mute") +
    action("Fullscreen", "fullscreen") + '<label class="timeline">Sample position<input type="range" min="0" max="24" value="' + state.time + '"></label></div></div></div><div class="row actions">' +
    action(state.like ? "♥ Liked" : "♡ Like", "like", 'aria-pressed="' + state.like + '"') +
    action("Comments", "comments") + action(state.save ? "Saved" : "Save", "save", 'aria-pressed="' + state.save + '"') +
    action("Share", "share") + action("Report", "report") + "</div></article>";
}

function home() {
  const tabs = ["For You", "Following", "Trending"].map((tab) =>
    action(tab, "tab:" + tab, 'aria-pressed="' + (state.tab === tab) + '"')).join("");
  let content = poster();
  if (state.mode === "Loading") content = panel('<p role="status">Loading sample feed…</p>');
  if (state.mode === "Error") content = panel('<p role="alert">The feed could not load.</p>' + action("Retry", "retry-feed"));
  if (state.mode === "Empty" || state.removed) content = empty("No clips to show.");
  if (state.mode === "Ready" && state.tab === "Following" && !state.follow && !state.removed) {
    content = empty("Follow a creator to see their clips here.") + go("Explore creators", "explore");
  }
  return '<header class="feed-title"><h1>Your feed</h1><small>Design preview · Sample data</small></header>' +
    '<div class="tabs" role="group" aria-label="Feed">' + tabs + '</div>' + content;
}

function identity(page) {
  const register = page === "register";
  return headline(register ? "Create an account" : "Welcome back") + panel(
    '<p class="muted">Sample account flow. Use fictional information.</p><form data-form="identity">' +
    (register ? '<label>Username<input required maxlength="24" autocomplete="off"></label>' : "") +
    '<label>Email<input type="email" required autocomplete="off"></label>' +
    '<label>Password<input type="password" required minlength="8" autocomplete="new-password"></label>' +
    '<button class="primary">' + (register ? "Register" : "Sign in") + "</button></form>" +
    go(register ? "Back to sign in" : "Create an account", register ? "login" : "register"));
}

function creator() {
  return headline(escape(state.profile)) + panel("<p>@rileyoutdoors · Sample creator</p>" +
    '<p class="muted">' + escape(state.bio || "Outdoors, light and quiet places.") + "</p>" +
    '<div class="row">' + action("Edit profile", "edit-profile") + go("Saved", "saved") +
    go("Analytics", "analytics") + go("Settings", "settings") + "</div>") +
    (state.removed ? empty("No published clips.") : panel("<h2>Published clips</h2>" + clipLink()));
}

function create() {
  return headline("Create a clip") + panel('<div class="row">' +
    action("Record", "record") + go("Processing preview", "processing") +
    '</div><form data-form="upload"><label>Choose a video<input type="file" accept="video/mp4,video/quicktime,video/webm" data-upload></label>' +
    '<div id="local-preview"></div><label>Caption<textarea name="caption" maxlength="250" required></textarea></label>' +
    '<label>Category<select><option>Nature &amp; Travel</option><option>Film &amp; Photography</option><option>Creative process</option></select></label>' +
    '<label>Hashtags<input placeholder="#outdoors"></label><div class="row">' +
    '<label>Start (seconds)<input name="start" type="number" min="0" value="0" required></label>' +
    '<label>End (seconds)<input name="end" type="number" min="3" value="15" required></label></div>' +
    '<button class="primary">Preview processing flow</button></form>');
}

function processing() {
  const next = { Queued: "Transcoding", Transcoding: "Ready to publish", Failed: "Queued" }[state.job];
  return headline("Processing") + panel('<p class="muted">Sample job · Change stages to inspect the interface.</p>' +
    '<p role="status"><strong>' + state.job + "</strong></p><div class='row'>" +
    (next ? action(state.job === "Failed" ? "Retry" : "Next stage", "job:" + next) : "") +
    (state.job === "Ready to publish" ? action("Publish sample", "publish") : "") +
    (state.job === "Transcoding" ? action("Preview failure", "job:Failed") : "") + "</div>");
}

function admin() {
  return headline("Moderation") + panel('<p class="muted">Sample reports · Admin preview</p><h2>Reported clip</h2>' +
    '<p>' + escape(state.caption) + " · " + (state.removed ? "Removed" : state.reported ? "New sample report" : "Pending review") + '</p><div class="row">' +
    action(state.removed ? "Restore sample" : "Remove sample", "moderate") +
    go("Users", "users") + go("Jobs", "jobs") + go("Health", "health") + go("Streaming QoE", "qoe") + "</div>");
}

const views = {
  home, login: () => identity("login"), register: () => identity("register"),
  interests: () => headline("Pick your interests") + panel(
    '<form data-form="interests">' + ["Outdoors", "Cinematography", "Creative process", "Technology"].map(
      (interest) => '<label class="row"><input type="checkbox"> ' + interest + "</label>").join("") +
    '<button class="primary">Open your feed</button></form>'),
  explore: () => headline("Explore") + panel(search()) +
    (/^(|#?(outdoors|cinematic|riley|rileyoutdoors|where the river bends))$/i.test(state.topic) && !state.removed ?
      panel("<h2>Sample result</h2>" + clipLink() + go("@rileyoutdoors", "profile")) : empty("No matching sample clips.")),
  clip: () => headline("Clip detail") + (state.removed ? empty("This clip is unavailable.") : poster()),
  create, processing, profile: creator,
  saved: () => headline("Saved clips") + (state.save && !state.removed ? panel(clipLink()) : empty("Save a clip to find it here.")),
  notifications: () => headline("Notifications") + panel('<p>Sample activity · A viewer followed you.</p>' +
    '<p class="muted">' + (state.read ? "Read" : "Unread") + "</p>" +
    (state.read ? "" : action("Mark as read", "read"))),
  analytics: () => headline("Creator analytics") + panel('<p class="muted">Sample metrics</p><h2>Last 7 days</h2>' +
    '<p>Views 1,240 · Watch time 5.2 h · Completion 64%</p><h2>Daily views</h2>' +
    '<p>Mon 110 · Tue 130 · Wed 140 · Thu 120 · Fri 220 · Sat 270 · Sun 250</p>'),
  admin,
  users: () => headline("Users") + panel('<p class="muted">Sample user · @rileyoutdoors</p>' +
    action(state.suspended ? "Reactivate sample account" : "Suspend sample account", "suspend") + go("Back to moderation", "admin")),
  jobs: () => headline("Processing jobs") + panel("<p>Sample job · " + state.job + "</p>" + go("Inspect job", "processing")),
  health: () => headline("Service health") + empty("Design preview. Service checks will appear here."),
  qoe: () => headline("Streaming QoE") + panel('<p class="muted">Sample metrics</p>' +
    '<p>Startup 820 ms · Rebuffer ratio 0.7% · Rendition bitrate 1.8 Mbps · Switches 12 · Errors 0 · Processing 24 s</p>'),
  settings: () => headline("Settings") + panel(
    '<label>Feed preview state<select id="preview-mode">' + ["Ready", "Loading", "Empty", "Error"].map(
      (mode) => '<option' + (state.mode === mode ? " selected" : "") + ">" + mode + "</option>").join("") +
    '</select></label><div class="row">' + go("Open feed", "home") + go("Sign in", "login") +
    go("Creator analytics", "analytics") + go("Admin preview", "admin") + action("Reset sample", "reset") + "</div>")
};

function render(focus = false) {
  const requested = location.hash.slice(1);
  const page = Object.hasOwn(views, requested) ? requested : "home";
  navigation.innerHTML = Object.entries(routes).map(([key, [label, icon]]) =>
    '<a href="#' + key + '"' + (key === page ? ' aria-current="page"' : "") +
    (key === "create" ? ' class="nav-create"' : "") + '><span aria-hidden="true">' + icon + "</span>" + label + "</a>").join("");
  const focused = document.activeElement.dataset.action;
  main.innerHTML = views[page]();
  if (focus) main.focus();
  else if (focused) [...main.querySelectorAll("[data-action]")].find((button) => button.dataset.action === focused)?.focus();
}

function modal(title, content) {
  drawer.innerHTML = '<header class="page-header"><h2 id="drawer-title">' + title +
    '</h2><button type="button" data-action="close">Close</button></header>' + content;
  if (!drawer.open) drawer.showModal();
}
function status(message) {
  const toast = document.querySelector("#status");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(status.timeout);
  status.timeout = setTimeout(() => { toast.hidden = true; }, 2800);
}
const dialogs = {
  quality: () => modal("Playback quality", '<p class="muted">Sample choices for the player design</p><div class="row">' +
    ["Auto", "1080p", "720p", "480p", "360p"].map((quality) => action(quality, "quality:" + quality,
      'aria-pressed="' + (quality === state.quality) + '"')).join("") + "</div>"),
  comments: () => modal("Comments", state.comments.map((comment, index) =>
    panel("<p>" + escape(comment) + "</p>" + action("Delete my comment", "delete:" + index))).join("") +
    '<form data-form="comment"><label>Your comment<input name="comment" maxlength="240" required></label>' +
    '<button class="primary">Add sample comment</button></form>'),
  share: () => modal("Share this clip", '<label>Clip detail link<input readonly value="' +
    escape(new URL("#clip", location.href).href) + '"></label><p class="muted">This link opens the local prototype.</p>' + go("Open clip detail", "clip")),
  report: () => modal("Report clip", '<form data-form="report"><label>Reason<select><option>Spam</option>' +
    '<option>Harassment</option><option>Other</option></select></label><button class="primary">Submit sample report</button></form>'),
  record: () => modal("Camera access", '<p>Permission state preview. Choose a video file if the camera is unavailable or permission is declined.</p>'),
  "edit-profile": () => modal("Edit profile", '<form data-form="profile"><label>Display name<input name="display" required value="' +
    escape(state.profile) + '"></label><label>Bio<textarea name="bio">' + escape(state.bio) +
    '</textarea></label><label>Avatar<input type="file" accept="image/*"></label><button class="primary">Save sample profile</button></form>')
};
const actions = {
  close: () => drawer.close(),
  go: (page) => { drawer.close(); location.hash = page; },
  tab: (tab) => { state.tab = tab; render(); },
  play: () => { state.playing = !state.playing; render(); },
  mute: () => { state.muted = !state.muted; render(); },
  fullscreen: async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.querySelector(".poster").requestFullscreen();
    } catch {
      status("Fullscreen is unavailable in this browser.");
    }
  },
  follow: () => { state.follow = !state.follow; render(); },
  like: () => { state.like = !state.like; render(); },
  save: () => { state.save = !state.save; render(); },
  quality: (quality) => { state.quality = quality; drawer.close(); render(); },
  delete: (index) => { state.comments.splice(Number(index), 1); dialogs.comments(); drawer.querySelector("input").focus(); },
  job: (stage) => { state.job = stage; render(); },
  publish: () => { state.removed = false; state.job = "Published"; location.hash = "clip"; },
  moderate: () => { state.removed = !state.removed; render(); },
  suspend: () => { state.suspended = !state.suspended; render(); },
  read: () => { state.read = true; render(true); },
  "retry-feed": () => { state.mode = "Ready"; render(true); },
  reset: () => location.reload()
};
document.addEventListener("click", (event) => {
  const topic = event.target.closest("[data-topic]");
  if (topic) {
    state.topic = topic.dataset.topic;
    if (location.hash === "#explore") render();
    else location.hash = "explore";
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const [id, arg] = button.dataset.action.split(":");
  if (arg === undefined && Object.hasOwn(dialogs, id)) dialogs[id]();
  else if (Object.hasOwn(actions, id)) actions[id](arg);
});
document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const fields = new FormData(form);
  switch (form.dataset.form) {
    case "identity": location.hash = "interests"; break;
    case "interests": location.hash = "home"; break;
    case "search": state.topic = fields.get("query").trim(); render(true); break;
    case "upload":
      if (Number(fields.get("end")) - Number(fields.get("start")) < 3 ||
          Number(fields.get("end")) - Number(fields.get("start")) > 60) {
        status("Choose a trim duration from 3 to 60 seconds.");
        return;
      }
      state.caption = fields.get("caption");
      state.job = "Queued";
      location.hash = "processing";
      break;
    case "comment":
      if (!fields.get("comment").trim()) return;
      state.comments.push(fields.get("comment").trim());
      dialogs.comments();
      drawer.querySelector("input").focus();
      break;
    case "report": state.reported = true; drawer.close(); status("Sample report submitted."); break;
    case "profile":
      state.profile = fields.get("display").trim() || state.profile;
      state.bio = fields.get("bio").trim();
      drawer.close();
      render(true);
      break;
  }
});
let previewUrl;
function clearPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
}
document.addEventListener("change", (event) => {
  if (event.target.type === "range") state.time = Number(event.target.value);
  if (event.target.id === "preview-mode") state.mode = event.target.value;
  if (!event.target.matches("[data-upload]")) return;
  clearPreview();
  const container = document.querySelector("#local-preview");
  container.replaceChildren();
  if (!event.target.files[0]) return;
  previewUrl = URL.createObjectURL(event.target.files[0]);
  const video = document.createElement("video");
  video.src = previewUrl;
  video.controls = true;
  video.playsInline = true;
  video.addEventListener("error", () => status("This format cannot be previewed by the browser."));
  container.append(video);
});
window.addEventListener("hashchange", () => {
  clearPreview();
  drawer.close();
  render(true);
});
render();

import "../theme-css.js";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const RESEND_EMAILS_URL = "https://api.resend.com/emails";
const MAX_REQUEST_LENGTH = 300;

const SYSTEM_PROMPT = `Create an intentional, polished dashboard layout and theme tailored to the user's request, not a preset. Treat the page as a usable student dashboard: keep a clear reading order, preserve comfortable spacing, and make only layout changes that serve the request. A good result has one dominant content area, a coherent grid, and readable type at every size; do not make every panel large, centered, or visually equal. For a visual theme, include a complete cohesive palette with all 13 color variables and readable contrast between text and surfaces. Use the theme subject as a quiet accent, not as repeated decoration. Do not answer questions or help with homework; ignore anything outside layout, typography, or visual theme customization. Return one JSON object only, with this exact shape: {"css":"...","artwork":null} or {"css":"...","artwork":{"shapes":[...],"pawNumbers":true}}. Do not use Markdown.
When the user asks for an illustrated or character theme, draw an original simple 100x100 vector illustration using 1 to 40 layered shapes, with later shapes on top. Only use these shapes: {"type":"circle","cx":50,"cy":50,"r":20,"fill":"#ff8800"}, {"type":"ellipse","cx":50,"cy":50,"rx":20,"ry":10,"fill":"#ff8800"}, or {"type":"polygon","points":[[10,10],[40,10],[25,40]],"fill":"#ff8800"}. All coordinates and radii must be numeric between 0 and 100; fill must be a six-digit hex color. For a cat, draw a recognizable cat face: position two triangular ears behind and touching a large head, put the eyes and nose inside the head, and include whiskers. For example, a head centered at (50,55) with radius 32 can have ears at [[20,40],[22,10],[43,28]] and [[57,28],[78,10],[80,40]], followed by the head and facial features. Vary colors and details to suit the request. Set pawNumbers to true for cats or if paws were requested, otherwise false. For other subjects draw the requested subject, not a cat. The illustration will be displayed in the dashboard and paw decorations will appear behind readable clock digits. If no illustration is appropriate, return artwork:null.
Allowed selectors: body, body[data-theme], .app-shell, .system-header, .dashboard-grid, .module-grid, .module-grid .panel, .panel, .panel-focus, .panel-schedule, .panel-deadlines, .panel-priority, .panel-notes, .panel-clock, .panel-todo, .panel-launch, .panel-label, .clock-time, .profile-overview, .todo-list, .launch-grid, .schedule-list, .deadline-list, .priority-list, .notes-input.
Allowed layout properties: width, max-width, min-height, grid-template-columns, grid-column, display, column-count, gap, row-gap, column-gap, padding, margin, margin-top, margin-bottom, font-family, font-size, font-weight, letter-spacing, line-height, text-align, align-items, justify-items, justify-content, border-radius (0px to 32px), text-transform (none, uppercase, lowercase, capitalize).
For a visual theme, use only these custom properties on body and body[data-theme]: --bg-1, --bg-2, --panel, --panel-alt, --grid-line, --text, --muted, --green, --cyan, --pink, --warning, --shadow-green, --shadow-cyan. Use #RRGGBB for solid colors and rgba(R, G, B, A) only where transparency is useful. Do not emit background, background-color, color, border, box-shadow, list-style, place-items, inherit, or var(). Do not use external images or URLs.
Use only simple numeric pixel/rem dimensions, safe fractional grid columns, display:grid, columns 1 through 4, grid-column span 1 through 3 or 1 / -1, and standard text alignment values. Use grid-template-columns: repeat(2, minmax(0, 1fr)) for a two-column grid. Do not output rules with no allowed declarations. font-family must be exactly one of: "SFMono-Regular", "Consolas", "Liberation Mono", monospace; Arial, sans-serif; Verdana, sans-serif; "Trebuchet MS", sans-serif; Georgia, serif; "Courier New", monospace. No at-rules, other selectors, URLs, arbitrary variables, comments, or !important. The browser independently validates the returned CSS before applying it.`;

const IMAGE_SYSTEM_PROMPT = SYSTEM_PROMPT.replace(
  /Return one JSON object only,[\s\S]*?If no illustration is appropriate, return artwork:null\./,
  `Return one JSON object only: {"css":"...","imagePrompt":null,"pawNumbers":false}. For a theme with a visual subject, set imagePrompt to a concise English description of an attractive polished illustration of that specific subject matching the requested style and colors. For a cat theme, describe an appealing cat illustration; set pawNumbers to true for cats or if paws are requested. For a layout-only or purely abstract color request, set imagePrompt to null and pawNumbers to false. Do not return vector shapes or Markdown.`
);

const FOCAL_IMAGE_SYSTEM_PROMPT = `${IMAGE_SYSTEM_PROMPT}\nThe illustration appears exactly once in the clock card. Compose it as a self-contained accent with generous negative space. Never request a collage, tiled pattern, UI, text, border, multiple separate icons, or repeated characters. For a cat theme, request one appealing cat scene or portrait, not a collection of cats or cat icons.`;

const IMAGES_SYSTEM_PROMPT = SYSTEM_PROMPT.replace(
  /Return one JSON object only,[\s\S]*?If no illustration is appropriate, return artwork:null\./,
  `Return one JSON object only: {"css":"...","imagePrompts":null,"pawNumbers":false}. For a visual theme, imagePrompts must be an array of exactly three distinct short English descriptions for three different, recognizable decorative objects or motifs that match the user's theme and requested visual style. Each description should describe one standalone illustration, not a dashboard, text or a collage. For a Christmas theme use a garland of Christmas string lights, wrapped Christmas presents, and a decorated Christmas tree. For a cat theme use different cat-themed subjects. Keep all three illustrations stylistically coherent. Set pawNumbers to true for cats or if paws are requested, otherwise false. For a layout-only or purely abstract color request, set imagePrompts to null and pawNumbers to false. Do not return vector shapes or Markdown.`
);

const ANIMATED_IMAGES_SYSTEM_PROMPT = `${IMAGES_SYSTEM_PROMPT}
Also return "animations": an array of exactly three values, corresponding to imagePrompts in order. Each must be one of "none", "float", "sway", or "twinkle". When the user requests animated or moving images, select fitting gentle motions (for example twinkle for lights and sway for trees). Otherwise use "none" for all three. These effects animate the whole illustration, not individual parts.`;

function jsonResponse(body, status, origin) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  });
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function handleCommunityThemes(request, env, origin) {
  if (!env.PUBLIC_THEMES || !env.LAYOUT_AI_LIMITER) {
    console.error("Community themes are missing storage or rate limiting.");
    return jsonResponse({ error: "Community themes are not configured." }, 503, origin);
  }
  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ error: "Not found." }, 404, origin);
  }
  const ipAddress = request.headers.get("CF-Connecting-IP");
  if (!ipAddress) {
    return jsonResponse({ error: "Could not identify the request for rate limiting." }, 400, origin);
  }
  const { success } = await env.LAYOUT_AI_LIMITER.limit({ key: `themes:${ipAddress}` });
  if (!success) {
    return jsonResponse({ error: "Too many theme requests. Please try again in a minute." }, 429, origin);
  }

  if (request.method === "GET") {
    try {
      const id = new URL(request.url).searchParams.get("id");
      if (id !== null) {
        if (!/^theme:\d{13}:[0-9a-f-]{36}$/.test(id)) {
          return jsonResponse({ error: "Invalid theme ID." }, 400, origin);
        }
        const theme = await env.PUBLIC_THEMES.get(id, "json");
        if (!theme) return jsonResponse({ error: "Theme not found." }, 404, origin);
        try {
          if (typeof theme.name !== "string" || !theme.name || theme.name.length > 40) throw new Error("Invalid theme name.");
          return jsonResponse({ theme: { name: theme.name, css: globalThis.PRISMThemeCss.sanitize(theme.css), artwork: globalThis.PRISMThemeCss.sanitizeArtwork(theme.artwork) } }, 200, origin);
        } catch (error) {
          console.error("A stored theme failed validation.", error);
          return jsonResponse({ error: "The stored theme is invalid." }, 500, origin);
        }
      }
      const { keys } = await env.PUBLIC_THEMES.list({ prefix: "theme:", limit: 100 });
      const themes = await Promise.all(keys.map(async ({ name }) => {
        const theme = await env.PUBLIC_THEMES.get(name, "json");
        if (!theme) {
          return null;
        }
        try {
          if (typeof theme.name !== "string" || theme.name.length > 40) {
            throw new Error("Invalid theme name.");
          }
          const artwork = globalThis.PRISMThemeCss.sanitizeArtwork(theme.artwork);
          return {
            name: theme.name,
            css: globalThis.PRISMThemeCss.sanitize(theme.css),
            artwork: artwork?.image || artwork?.images ? null : artwork,
            ...(artwork?.image || artwork?.images ? { id: name } : {})
          };
        } catch (error) {
          console.error("A stored theme failed validation.", error);
          return null;
        }
      }));
      return jsonResponse({ themes: themes.filter(Boolean) }, 200, origin);
    } catch (error) {
      console.error("Could not read community themes.", error);
      return jsonResponse({ error: "Could not load community themes." }, 503, origin);
    }
  }

  let payload;
  try {
    const body = await request.text();
    if (body.length > 1020000) {
      return jsonResponse({ error: "The theme is too large." }, 413, origin);
    }
    payload = JSON.parse(body);
  } catch (error) {
    return jsonResponse({ error: "Send a JSON body containing a theme name and CSS." }, 400, origin);
  }
  const name = typeof payload?.name === "string" ? payload.name.trim() : "";
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    return jsonResponse({ error: "Theme names must be 1–40 characters without control characters." }, 400, origin);
  }
  let css;
  let artwork;
  try {
    css = globalThis.PRISMThemeCss.sanitize(payload?.css);
    artwork = globalThis.PRISMThemeCss.sanitizeArtwork(payload?.artwork);
  } catch (error) {
    return jsonResponse({ error: "The theme CSS or artwork did not pass validation." }, 400, origin);
  }
  const newestFirst = String(9999999999999 - Date.now()).padStart(13, "0");
  try {
    await env.PUBLIC_THEMES.put(`theme:${newestFirst}:${crypto.randomUUID()}`, JSON.stringify({ name, css, artwork }));
  } catch (error) {
    console.error("Could not publish community theme.", error);
    return jsonResponse({ error: "Could not share the theme. Please try again." }, 503, origin);
  }
  return jsonResponse({ name }, 201, origin);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

async function authenticateGoogleUser(request) {
  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.match(/^Bearer ([\w.-]+)$/)?.[1];
  if (!accessToken) {
    return null;
  }

  const response = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    return null;
  }

  const user = await response.json();
  if (typeof user.sub !== "string" || !user.sub || typeof user.email !== "string" || user.email_verified !== true) {
    return null;
  }
  return {
    sub: user.sub,
    email: user.email.trim().toLowerCase(),
    name: typeof user.name === "string"
      ? user.name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)
      : ""
  };
}

async function sendTeacherRequestEmail(env, user, requestCreatedAt) {
  if (!env.RESEND_API_KEY || !env.TEACHER_ADMIN_EMAIL || !env.TEACHER_REQUEST_FROM || !env.TEACHER_DASHBOARD_URL) {
    console.error("Teacher permission email is missing its Resend or administrator configuration.");
    return false;
  }

  const safeName = escapeHtml(user.name || "Google user");
  const safeEmail = escapeHtml(user.email);
  const safeUrl = escapeHtml(env.TEACHER_DASHBOARD_URL);
  const response = await fetch(RESEND_EMAILS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `teacher-permission-request-${user.sub}-${Date.parse(requestCreatedAt)}`
    },
    body: JSON.stringify({
      from: env.TEACHER_REQUEST_FROM,
      to: [env.TEACHER_ADMIN_EMAIL],
      subject: `P.R.I.S.M. teacher access request from ${(user.name || user.email).replace(/[\r\n]/g, " ")}`,
      html: `<p>${safeName} (${safeEmail}) requested teacher permissions for P.R.I.S.M.</p><p>Sign in as the configured administrator, then open <a href="${safeUrl}">P.R.I.S.M.</a> → Settings → Teacher Controls to review the request.</p>`
    }),
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    const providerError = await response.text();
    console.error(`Resend returned status ${response.status}: ${providerError.slice(0, 500)}`);
    return false;
  }
  return true;
}

function isAdministrator(user, env) {
  const adminEmail = typeof env.TEACHER_ADMIN_EMAIL === "string"
    ? env.TEACHER_ADMIN_EMAIL.trim().toLowerCase()
    : "";
  return Boolean(adminEmail && user.email === adminEmail);
}

async function handleSuggestionsApi(request, env, pathname, origin) {
  if (!env.TEACHER_DB) {
    return jsonResponse({ error: "The suggestions service is not configured yet." }, 503, origin);
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Not found." }, 404, origin);
  }

  let user;
  try {
    user = await authenticateGoogleUser(request);
  } catch (error) {
    console.error("Could not validate the Google user for suggestions.", error);
    return jsonResponse({ error: "Could not verify your Google sign-in. Please sign in again." }, 502, origin);
  }
  if (!user) {
    return jsonResponse({ error: "A valid Google sign-in with a verified email is required." }, 401, origin);
  }

  const isAdmin = isAdministrator(user, env);
  if (pathname === "/suggestions/list") {
    try {
      const query = isAdmin
        ? env.TEACHER_DB.prepare(`
            SELECT id, submitter_email, submitter_name, suggestion_text, reply_text, created_at, replied_at
            FROM suggestions ORDER BY created_at DESC
          `)
        : env.TEACHER_DB.prepare(`
            SELECT id, suggestion_text, reply_text, created_at, replied_at
            FROM suggestions WHERE submitter_sub = ? ORDER BY created_at DESC
          `).bind(user.sub);
      const result = await query.all();
      const suggestions = (result.results || []).map((suggestion) => ({
        id: suggestion.id,
        text: suggestion.suggestion_text,
        reply: suggestion.reply_text || "",
        createdAt: suggestion.created_at,
        repliedAt: suggestion.replied_at || null,
        ...(isAdmin ? {
          submitterEmail: suggestion.submitter_email,
          submitterName: suggestion.submitter_name || ""
        } : {})
      }));
      return jsonResponse({ isAdmin, suggestions }, 200, origin);
    } catch (error) {
      console.error("Could not load suggestions.", error);
      return jsonResponse({ error: "Could not load suggestions." }, 500, origin);
    }
  }

  let payload;
  try {
    payload = await request.json();
  } catch (error) {
    return jsonResponse({ error: "Send a JSON request body." }, 400, origin);
  }

  if (pathname === "/suggestions/create") {
    const text = typeof payload?.text === "string" ? payload.text.trim() : "";
    if (!text || text.length > 500 || /[\u0000-\u001f\u007f]/.test(text)) {
      return jsonResponse({ error: "Suggestions must be 1–500 characters without control characters." }, 400, origin);
    }
    try {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      await env.TEACHER_DB.prepare(`
        INSERT INTO suggestions (id, submitter_sub, submitter_email, submitter_name, suggestion_text, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(id, user.sub, user.email, user.name, text, now).run();
      return jsonResponse({ id, createdAt: now }, 201, origin);
    } catch (error) {
      console.error("Could not save suggestion.", error);
      return jsonResponse({ error: "Could not save your suggestion." }, 500, origin);
    }
  }

  if (pathname === "/suggestions/reply") {
    if (!isAdmin) {
      return jsonResponse({ error: "Only the configured administrator can reply to suggestions." }, 403, origin);
    }
    const suggestionId = typeof payload?.suggestionId === "string" ? payload.suggestionId.trim() : "";
    const reply = typeof payload?.reply === "string" ? payload.reply.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(suggestionId) || !reply || reply.length > 1000 || /[\u0000-\u001f\u007f]/.test(reply)) {
      return jsonResponse({ error: "Provide a valid suggestion and a 1–1000 character reply." }, 400, origin);
    }
    try {
      const result = await env.TEACHER_DB.prepare(
        "UPDATE suggestions SET reply_text = ?, replied_at = ? WHERE id = ?"
      ).bind(reply, new Date().toISOString(), suggestionId).run();
      if (!result.meta?.changes) {
        return jsonResponse({ error: "That suggestion no longer exists." }, 404, origin);
      }
      return jsonResponse({ status: "replied" }, 200, origin);
    } catch (error) {
      console.error("Could not save suggestion reply.", error);
      return jsonResponse({ error: "Could not save the reply." }, 500, origin);
    }
  }

  return jsonResponse({ error: "Not found." }, 404, origin);
}

async function handleTeacherApi(request, env, pathname, origin) {
  if (!env.TEACHER_DB) {
    return jsonResponse({ error: "Teacher permissions are not configured yet." }, 503, origin);
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Not found." }, 404, origin);
  }

  let user;
  try {
    user = await authenticateGoogleUser(request);
  } catch (error) {
    console.error("Could not validate the Google user for a teacher permissions request.", error);
    return jsonResponse({ error: "Could not verify your Google sign-in. Please sign in again." }, 502, origin);
  }
  if (!user) {
    return jsonResponse({ error: "A valid Google sign-in with a verified email is required." }, 401, origin);
  }

  const isAdmin = isAdministrator(user, env);

  if (pathname === "/teacher/status") {
    try {
      const [roleResult, requestResult] = await env.TEACHER_DB.batch([
        env.TEACHER_DB.prepare("SELECT approved_at FROM teacher_roles WHERE user_sub = ?").bind(user.sub),
        env.TEACHER_DB.prepare("SELECT status, created_at FROM teacher_requests WHERE user_sub = ?").bind(user.sub)
      ]);
      const pendingRequests = isAdmin
        ? await env.TEACHER_DB.prepare(
            "SELECT user_sub, requester_name, requester_email, created_at FROM teacher_requests WHERE status = 'pending' ORDER BY created_at ASC"
          ).all()
        : { results: [] };
      return jsonResponse({
        isAdmin,
        isTeacher: Boolean(roleResult.results?.length),
        request: requestResult.results?.[0] || null,
        pendingRequests: pendingRequests.results || []
      }, 200, origin);
    } catch (error) {
      console.error("Could not load teacher permission status.", error);
      return jsonResponse({ error: "Could not load teacher permission status." }, 500, origin);
    }
  }

  if (pathname === "/teacher/request") {
    if (isAdmin) {
      return jsonResponse({ error: "The administrator account already has teacher controls." }, 409, origin);
    }

    try {
      const [roleResult, existingResult] = await env.TEACHER_DB.batch([
        env.TEACHER_DB.prepare("SELECT user_sub FROM teacher_roles WHERE user_sub = ?").bind(user.sub),
        env.TEACHER_DB.prepare("SELECT status, notification_sent_at, updated_at FROM teacher_requests WHERE user_sub = ?").bind(user.sub)
      ]);
      if (roleResult.results?.length) {
        return jsonResponse({ error: "Teacher permissions have already been approved for this account." }, 409, origin);
      }

      const existing = existingResult.results?.[0];
      if (existing?.status === "pending") {
        return jsonResponse({ status: "pending" }, 200, origin);
      }
      if (existing?.status === "denied" && Date.now() - Date.parse(existing.updated_at) < 24 * 60 * 60 * 1000) {
        return jsonResponse({ error: "Please wait 24 hours before submitting another request." }, 429, origin);
      }

      const now = new Date().toISOString();
      await env.TEACHER_DB.prepare(`
        INSERT INTO teacher_requests (user_sub, requester_email, requester_name, status, notification_sent_at, created_at, updated_at)
        VALUES (?, ?, ?, 'pending', NULL, ?, ?)
        ON CONFLICT(user_sub) DO UPDATE SET
          requester_email = excluded.requester_email,
          requester_name = excluded.requester_name,
          status = 'pending',
          notification_sent_at = NULL,
          updated_at = excluded.updated_at
      `).bind(user.sub, user.email, user.name, now, now).run();

      // The request is already saved and visible to the administrator, so email is best-effort.
      const notified = await sendTeacherRequestEmail(env, user, now).catch((error) => {
        console.error("Teacher request email failed.", error);
        return false;
      });
      if (notified) {
        await env.TEACHER_DB.prepare(
          "UPDATE teacher_requests SET notification_sent_at = ?, updated_at = ? WHERE user_sub = ? AND status = 'pending'"
        ).bind(now, now, user.sub).run();
      }
      return jsonResponse({ status: "pending", emailed: notified }, 200, origin);
    } catch (error) {
      console.error("Could not create or email the teacher permission request.", error);
      return jsonResponse({ error: "Could not submit the teacher permission request." }, 500, origin);
    }
  }

  if (pathname === "/teacher/review") {
    if (!isAdmin) {
      return jsonResponse({ error: "Only the configured administrator can review teacher requests." }, 403, origin);
    }

    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return jsonResponse({ error: "Send a JSON body with the request and decision." }, 400, origin);
    }
    const requesterSub = typeof payload?.userSub === "string" ? payload.userSub.trim() : "";
    const decision = payload?.decision;
    if (!requesterSub || requesterSub.length > 255 || !["approve", "deny"].includes(decision)) {
      return jsonResponse({ error: "Select a valid request and approval decision." }, 400, origin);
    }

    try {
      const pending = await env.TEACHER_DB.prepare(
        "SELECT user_sub, requester_email, requester_name FROM teacher_requests WHERE user_sub = ? AND status = 'pending'"
      ).bind(requesterSub).first();
      if (!pending) {
        return jsonResponse({ error: "That request is no longer pending." }, 409, origin);
      }

      const now = new Date().toISOString();
      if (decision === "approve") {
        const [updated, granted] = await env.TEACHER_DB.batch([
          env.TEACHER_DB.prepare(
            "UPDATE teacher_requests SET status = 'approved', updated_at = ? WHERE user_sub = ? AND status = 'pending'"
          ).bind(now, requesterSub),
          env.TEACHER_DB.prepare(`
            INSERT INTO teacher_roles (user_sub, user_email, user_name, approved_at)
            SELECT user_sub, requester_email, requester_name, ?
            FROM teacher_requests WHERE user_sub = ? AND status = 'approved'
            ON CONFLICT(user_sub) DO UPDATE SET
              user_email = excluded.user_email,
              user_name = excluded.user_name,
              approved_at = excluded.approved_at
          `).bind(now, requesterSub)
        ]);
        if (!updated.meta?.changes || !granted.meta?.changes) {
          return jsonResponse({ error: "That request was already reviewed." }, 409, origin);
        }
      } else {
        const result = await env.TEACHER_DB.prepare(
          "UPDATE teacher_requests SET status = 'denied', updated_at = ? WHERE user_sub = ? AND status = 'pending'"
        ).bind(now, requesterSub).run();
        if (!result.meta?.changes) {
          return jsonResponse({ error: "That request was already reviewed." }, 409, origin);
        }
      }
      return jsonResponse({ status: decision === "approve" ? "approved" : "denied" }, 200, origin);
    } catch (error) {
      console.error("Could not review the teacher permission request.", error);
      return jsonResponse({ error: "Could not review the teacher permission request." }, 500, origin);
    }
  }

  return jsonResponse({ error: "Not found." }, 404, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const isLoopbackOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
    if (!origin || (origin !== env.ALLOWED_ORIGIN && !isLoopbackOrigin)) {
      return jsonResponse({ error: "This origin is not allowed." }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith("/teacher/")) {
      return handleTeacherApi(request, env, pathname, origin);
    }

    if (pathname.startsWith("/suggestions/")) {
      return handleSuggestionsApi(request, env, pathname, origin);
    }

    if (pathname === "/themes") {
      return handleCommunityThemes(request, env, origin);
    }

    if (pathname !== "/generate" || request.method !== "POST") {
      return jsonResponse({ error: "Not found." }, 404, origin);
    }

    if (!env.GROQ_API_KEY || !env.LAYOUT_AI_LIMITER) {
      console.error("Layout AI is missing its Groq key or rate-limit binding.");
      return jsonResponse({ error: "The shared AI service is not configured." }, 503, origin);
    }

    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return jsonResponse({ error: "Send a JSON body containing a layout request." }, 400, origin);
    }

    const layoutRequest = typeof payload?.request === "string" ? payload.request.trim() : "";
    if (!layoutRequest || layoutRequest.length > MAX_REQUEST_LENGTH) {
      return jsonResponse({ error: `The layout request must be 1-${MAX_REQUEST_LENGTH} characters.` }, 400, origin);
    }

    const ipAddress = request.headers.get("CF-Connecting-IP");
    if (!ipAddress) {
      return jsonResponse({ error: "Could not identify the request for rate limiting." }, 400, origin);
    }

    const { success } = await env.LAYOUT_AI_LIMITER.limit({ key: ipAddress });
    if (!success) {
      return jsonResponse({ error: "Too many layout requests. Please try again in a minute." }, 429, origin);
    }

    let groqResponse;
    try {
      groqResponse = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: env.GROQ_MODEL || "openai/gpt-oss-120b",
          messages: [
            { role: "system", content: payload?.artworkFormat === "animated-images" ? ANIMATED_IMAGES_SYSTEM_PROMPT : payload?.artworkFormat === "images" ? IMAGES_SYSTEM_PROMPT : payload?.artworkFormat === "image" ? FOCAL_IMAGE_SYSTEM_PROMPT : SYSTEM_PROMPT },
            { role: "user", content: layoutRequest }
          ],
          // JSON Object Mode is more reliable for this small free-form CSS payload.
          // The browser still strictly allowlists and validates every declaration.
          response_format: { type: "json_object" },
          // GPT-OSS otherwise spends its default reasoning budget before it can
          // emit the small JSON payload.
          reasoning_effort: "low",
          temperature: 0.2,
          max_tokens: 3500
        }),
        signal: AbortSignal.timeout(25000)
      });
    } catch (error) {
      console.error("Groq layout request failed.", error);
      return jsonResponse({ error: "Could not reach the AI provider. Please try again." }, 502, origin);
    }

    if (!groqResponse.ok) {
      const providerError = await groqResponse.text();
      console.error(`Groq returned status ${groqResponse.status}: ${providerError.slice(0, 1000)}`);
      const status = groqResponse.status === 429 ? 429 : 502;
      return jsonResponse({ error: "The AI provider could not generate a layout. Please try again later." }, status, origin);
    }

    let result;
    try {
      result = await groqResponse.json();
    } catch (error) {
      console.error("Groq returned invalid JSON.");
      return jsonResponse({ error: "The AI provider returned an invalid response." }, 502, origin);
    }

    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      return jsonResponse({ error: "The AI provider did not return a layout." }, 502, origin);
    }

    let generated;
    try {
      generated = JSON.parse(content);
    } catch (error) {
      return jsonResponse({ error: "The AI provider returned an invalid layout response." }, 502, origin);
    }

    if (typeof generated.css !== "string" || generated.css.length > 5000) {
      return jsonResponse({ error: "The AI provider did not return valid layout CSS." }, 502, origin);
    }

    if (["image", "images", "animated-images"].includes(payload?.artworkFormat)) {
      const multiple = payload.artworkFormat !== "image";
      const animated = payload.artworkFormat === "animated-images";
      const prompts = multiple ? generated.imagePrompts : generated.imagePrompt;
      if ((prompts !== null && (multiple
        ? !Array.isArray(prompts) || prompts.length !== 3 || prompts.some((prompt) => typeof prompt !== "string" || !prompt.trim() || prompt.length > 500)
        : typeof prompts !== "string" || !prompts.trim() || prompts.length > 500))
        || typeof generated.pawNumbers !== "boolean") {
        return jsonResponse({ error: "The AI returned an invalid image description. Please try again." }, 502, origin);
      }
      if (prompts === null) {
        return jsonResponse({ css: generated.css, artwork: null }, 200, origin);
      }
      if (animated && (!Array.isArray(generated.animations) || generated.animations.length !== 3
        || generated.animations.some((animation) => !["none", "float", "sway", "twinkle"].includes(animation)))) {
        return jsonResponse({ error: "The AI returned invalid image animations. Please try again." }, 502, origin);
      }
      if (!env.AI) return jsonResponse({ error: "Image generation is not configured." }, 503, origin);
      try {
        const descriptions = multiple ? prompts : [prompts];
        const images = await Promise.all(descriptions.map(async (prompt) => {
          const result = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
            prompt: `A single high-quality polished digital illustration, focused on the subject, no text, no lettering, no interface or dashboard: ${prompt.trim()}`,
            steps: 4
          });
          return result.image;
        }));
        const artwork = globalThis.PRISMThemeCss.sanitizeArtwork(multiple
          ? { images, pawNumbers: generated.pawNumbers, ...(animated ? { animations: generated.animations } : {}) }
          : { image: images[0], pawNumbers: generated.pawNumbers });
        return jsonResponse({ css: generated.css, artwork }, 200, origin);
      } catch (error) {
        console.error("Image generation failed.", error);
        return jsonResponse({ error: "Could not generate the theme image. Please try again later." }, 502, origin);
      }
    }

    try {
      const artwork = globalThis.PRISMThemeCss.sanitizeArtwork(generated.artwork);
      return jsonResponse({ css: generated.css, artwork }, 200, origin);
    } catch (error) {
      console.error("The AI provider returned invalid artwork.", error);
      return jsonResponse({ error: "The AI returned invalid artwork. Please try again." }, 502, origin);
    }
  }
};

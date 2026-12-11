// 本地临时填写账号密码（仅限本机使用，切勿公开分享或提交到仓库）
const localAccountEmail = "";
const localAccountPassword = "";

const siteBaseUrl = "https://aigo.me";
const apiPrefix = "/api/ui";
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const sourceName = "爱果短剧";
const catalogPageSize = 30;
const rankingPageSize = 20;
const episodePageSize = 500;
const sessionState = "session";
const categoryCacheKey = "categories";
const categoryCacheTtlMs = 10 * 60 * 1000;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const loginRequiredMessage = "爱果短剧需要登录后才能播放完整剧集，请先登录爱果账号";
const loginExpiredMessage = "爱果短剧登录已失效，请重新登录爱果账号";

const rankingSorts = {
  "aigo-heat": "heat",
  "aigo-updated": "updated",
  "aigo-uploaded": "uploaded",
};

const playbackErrorMessages = {
  PLAYBACK_GUEST_COOKIE_REQUIRED: "请先完成登录校验后重试播放",
  PLAYBACK_IDEMPOTENCY_CONFLICT: "播放会话请求冲突，请稍后重试",
  PLAYBACK_CONFLICT: "播放会话已变更，请重试",
  PLAYBACK_IDENTITY_REQUIRED: loginExpiredMessage,
  PLAYBACK_ACCESS_DENIED: "爱果短剧：暂无此视频的播放权限",
  PLAYBACK_NOT_OWNED_CONTENT: "爱果短剧：该分集需要购买或解锁后播放",
  PLAYBACK_NOT_FOUND: "爱果短剧：分集不存在",
  PLAYBACK_NO_CURRENT_ASSET: "爱果短剧：该分集暂不可用",
  PLAYBACK_ASSET_NOT_READY: "爱果短剧：该分集正在处理中",
  PLAYBACK_SESSION_INACTIVE: "播放会话已失效，请重试",
  PLAYBACK_SESSION_EXPIRED: "播放会话已过期，请重试",
  PLAYBACK_RATE_LIMITED: "爱果短剧请求过于频繁，请稍后重试",
  PLAYBACK_DEPENDENCY_UNAVAILABLE: "爱果短剧播放服务暂不可用，请稍后重试",
};

function loginError(message) {
  const failure = new Error(message);
  failure.loginRequired = true;
  return failure;
}

function apiError(status, code, message) {
  const failure = new Error(message);
  failure.httpStatus = status;
  failure.apiCode = code;
  failure.apiMessage = message;
  return failure;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function truncate(value, limit) {
  const trimmed = String(value || "").trim();
  const chars = Array.from(trimmed);
  return chars.length <= limit ? trimmed : chars.slice(0, limit).join("") + "...";
}

function text(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = text(entry);
      if (found !== "") {
        return found;
      }
    }
  } else if (isRecord(value)) {
    for (const key of ["url", "src", "cover", "image", "pic"]) {
      const found = text(value[key]);
      if (found !== "") {
        return found;
      }
    }
  }
  return "";
}

function mapString(row, ...keys) {
  if (!isRecord(row)) {
    return "";
  }
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string") {
      if (value.trim() !== "") {
        return value.trim();
      }
    } else if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) {
      return String(value);
    }
  }
  return "";
}

function wholeNumber(value) {
  const digits = text(value);
  return /^[+-]?\d+$/.test(digits) ? parseInt(digits, 10) : NaN;
}

function validId(value) {
  const trimmed = String(value || "").trim();
  return idPattern.test(trimmed);
}

function httpUrl(raw) {
  let parsed;
  try {
    parsed = host.parseUrl(raw);
  } catch (failure) {
    return null;
  }
  const http = parsed.scheme === "https" || parsed.scheme === "http";
  return http && parsed.hostname !== "" && !parsed.userInfo ? parsed : null;
}

function coverAddress(value) {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const address = coverAddress(entry);
      if (address !== "") {
        return address;
      }
    }
    return "";
  }
  if (isRecord(value)) {
    for (const key of ["url", "contentUrl", "thumbnailUrl"]) {
      const address = coverAddress(value[key]);
      if (address !== "") {
        return address;
      }
    }
    return "";
  }
  if (typeof value !== "string" || value.trim() === "") {
    return "";
  }
  let address = value.trim();
  if (address.startsWith("//")) {
    address = "https:" + address;
  } else if (address.startsWith("/")) {
    address = siteBaseUrl + address;
  } else if (!/^[a-z][a-z0-9+.-]*:/i.test(address)) {
    address = siteBaseUrl + "/" + address;
  }
  const parsed = httpUrl(address);
  return parsed ? parsed.href : "";
}

function queryString(values) {
  return Object.keys(values)
    .sort()
    .map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(values[key]))
    .join("&");
}

function uuidV4() {
  const bytes = host.randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = host.hexEncode(bytes);
  return (
    hex.slice(0, 8) +
    "-" +
    hex.slice(8, 12) +
    "-" +
    hex.slice(12, 16) +
    "-" +
    hex.slice(16, 20) +
    "-" +
    hex.slice(20, 32)
  );
}

function formatHeat(value) {
  const num = wholeNumber(value);
  if (!(num > 0)) {
    return "";
  }
  if (num >= 10000) {
    return (num / 10000).toFixed(1).replace(/\.0$/, "") + "万";
  }
  return String(num);
}

function formatDatePrefix(value) {
  const raw = String(value || "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return match ? match[1] : "";
}

function headerValues(headers, targetName) {
  if (!isRecord(headers)) {
    return [];
  }
  const lower = targetName.toLowerCase();
  const result = [];
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() !== lower) {
      continue;
    }
    const val = headers[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === "string" && item !== "") {
          result.push(item);
        }
      }
    } else if (typeof val === "string" && val !== "") {
      result.push(val);
    }
  }
  return result;
}

function cloneCookies(jar) {
  const next = {};
  if (!isRecord(jar)) {
    return next;
  }
  for (const key of Object.keys(jar)) {
    if (typeof jar[key] === "string" && jar[key] !== "") {
      next[key] = jar[key];
    }
  }
  return next;
}

function mergeSetCookies(jar, headers) {
  const next = cloneCookies(jar);
  let changed = false;
  const lines = headerValues(headers, "set-cookie");
  for (const line of lines) {
    const parts = line.split(";");
    const pair = parts[0].trim();
    const eq = pair.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (name === "") {
      continue;
    }
    let remove = val === "";
    for (let i = 1; i < parts.length; i++) {
      const attr = parts[i].trim().toLowerCase();
      if (attr.startsWith("max-age=")) {
        const age = parseInt(attr.slice(8), 10);
        if (Number.isFinite(age) && age <= 0) {
          remove = true;
        }
      }
    }
    if (remove) {
      if (name in next) {
        delete next[name];
        changed = true;
      }
    } else if (next[name] !== val) {
      next[name] = val;
      changed = true;
    }
  }
  return { cookies: next, changed };
}

function cookieHeader(cookies) {
  return Object.keys(cookies)
    .filter((key) => typeof cookies[key] === "string" && cookies[key] !== "")
    .map((key) => key + "=" + cookies[key])
    .join("; ");
}

function emptySession() {
  return { version: 1, cookies: {}, viewerId: "", email: "", name: "" };
}

function loadSessionRaw() {
  const raw = host.loadState(sessionState);
  if (raw === "" || raw.length > 32 * 1024) {
    return emptySession();
  }
  let stored;
  try {
    stored = JSON.parse(raw);
  } catch (failure) {
    return emptySession();
  }
  const ok =
    isRecord(stored) &&
    stored.version === 1 &&
    isRecord(stored.cookies) &&
    Object.keys(stored.cookies).length > 0 &&
    typeof stored.name === "string";
  if (!ok) {
    return emptySession();
  }
  return {
    version: 1,
    cookies: cloneCookies(stored.cookies),
    viewerId: typeof stored.viewerId === "string" ? stored.viewerId : "",
    email: typeof stored.email === "string" ? stored.email : "",
    name: stored.name,
  };
}

function saveSessionRaw(session) {
  const hasCookies = isRecord(session.cookies) && Object.keys(session.cookies).length > 0;
  host.saveState(sessionState, hasCookies && session.viewerId ? JSON.stringify(session) : "");
}

function isLoggedInSession(session) {
  return (
    isRecord(session) &&
    session.viewerId !== "" &&
    isRecord(session.cookies) &&
    Object.keys(session.cookies).length > 0 &&
    (session.email !== "" || session.name !== "")
  );
}

function apiRequest(method, route, options) {
  const opts = options || {};
  let url = siteBaseUrl + apiPrefix + route;
  if (opts.query && Object.keys(opts.query).length > 0) {
    url += "?" + queryString(opts.query);
  }
  const headers = {
    "User-Agent": userAgent,
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9",
    Referer: siteBaseUrl + "/",
    Origin: siteBaseUrl,
  };
  const cookieStr = opts.cookies ? cookieHeader(opts.cookies) : "";
  if (cookieStr !== "") {
    headers.Cookie = cookieStr;
  }
  if (opts.viewerId) {
    headers["X-Juku-Viewer"] = opts.viewerId;
  }
  if (opts.idempotencyKey) {
    headers["Idempotency-Key"] = opts.idempotencyKey;
  }
  const request = {
    method,
    url,
    headers,
    limit: opts.limit || (4 << 20),
    timeoutMs: opts.timeoutMs || 15000,
    acceptStatus: [400, 401, 402, 403, 404, 409, 429],
  };
  if (opts.body !== null && opts.body !== undefined) {
    request.body = JSON.stringify(opts.body);
    headers["Content-Type"] = "application/json";
  }
  const response = host.fetch(request);
  const merged = mergeSetCookies(opts.cookies || {}, response.headers);
  const bodyText = typeof response.body === "string" ? response.body : "";
  let decoded = null;
  if (bodyText.trim() !== "") {
    try {
      decoded = JSON.parse(bodyText);
    } catch (failure) {
      if (response.status >= 400) {
        const err = apiError(response.status, "", "爱果短剧返回错误状态 " + response.status);
        err.cookies = merged.cookies;
        throw err;
      }
      throw new Error("爱果短剧返回的数据格式无效");
    }
  } else if (response.status !== 204 && !opts.allowEmpty) {
    throw new Error("爱果短剧返回了空响应");
  }
  if (response.status >= 400) {
    const code = mapString(decoded, "code");
    let rawMsg = mapString(decoded, "error", "message", "msg").replace(/^输入信息无效:\s*/, "");
    if (code && rawMsg === code && playbackErrorMessages[code]) {
      rawMsg = playbackErrorMessages[code];
    }
    const message = rawMsg !== "" ? truncate(rawMsg, 120) : "请求失败（HTTP " + response.status + "）";
    const err = apiError(response.status, code, message);
    err.cookies = merged.cookies;
    throw err;
  }
  return {
    status: response.status,
    data: decoded,
    cookies: merged.cookies,
    cookiesChanged: merged.changed,
  };
}

function fetchViewer(cookies) {
  const first = apiRequest("GET", "/viewer", { cookies, limit: 256 << 10 });
  if (isRecord(first.data) && first.data.ready) {
    return first;
  }
  return apiRequest("GET", "/viewer", {
    query: { confirm: "1" },
    cookies: first.cookies,
    limit: 256 << 10,
  });
}

function readCachedCategories() {
  const raw = host.cacheGet(categoryCacheKey);
  if (raw === "") {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch (failure) {
    return null;
  }
}

function fetchCategories(force) {
  if (!force) {
    const cached = readCachedCategories();
    if (cached) {
      return cached;
    }
  }
  const res = apiRequest("GET", "/catalog/categories", { limit: 512 << 10 });
  const rows = isRecord(res.data) ? res.data.data : null;
  if (!Array.isArray(rows)) {
    throw new Error("爱果短剧分类数据格式无效");
  }
  const sorted = rows
    .filter((row) => isRecord(row) && validId(row.id) && mapString(row, "name") !== "")
    .slice()
    .sort((a, b) => {
      const ao = wholeNumber(a.sortOrder);
      const bo = wholeNumber(b.sortOrder);
      return (Number.isFinite(ao) ? ao : 0) - (Number.isFinite(bo) ? bo : 0);
    })
    .map((row) => ({
      id: mapString(row, "id"),
      name: truncate(mapString(row, "name"), 64),
    }));
  if (sorted.length === 0) {
    throw new Error("爱果短剧暂未返回有效分类");
  }
  host.cacheSet(categoryCacheKey, JSON.stringify(sorted), categoryCacheTtlMs);
  return sorted;
}

function validCategory(category) {
  if (category === "") {
    return true;
  }
  if (!validId(category) || /[|/\\\x00\r\n]/.test(category)) {
    return false;
  }
  const cached = readCachedCategories();
  return cached ? cached.some((entry) => entry.id === category) : true;
}

function dramaFromRow(row) {
  if (!isRecord(row)) {
    throw new Error("爱果短剧返回的剧集信息不完整");
  }
  const id = mapString(row, "id");
  const title = mapString(row, "title", "name");
  if (!validId(id) || title === "") {
    throw new Error("爱果短剧返回的剧集信息不完整");
  }
  const description = truncate(mapString(row, "description", "desc", "intro", "summary"), 12000);
  const cover = coverAddress(row.coverUrl || row.coverThumbUrl || row.cover);
  let episodes = 0;
  for (const key of ["publishedEpisodeCount", "latestEpisodeNumber", "episodeCount", "totalEpisode"]) {
    const count = wholeNumber(row[key]);
    if (count > episodes && count <= 100000) {
      episodes = count;
    }
  }
  const category = mapString(row, "category", "categoryName");
  const tags = [];
  const addTag = (value) => {
    const trimmed = String(value || "").trim();
    if (trimmed !== "" && !tags.includes(trimmed) && Array.from(trimmed).length <= 48 && tags.length < 16) {
      tags.push(trimmed);
    }
  };
  if (Array.isArray(row.tags)) {
    for (const item of row.tags) {
      if (isRecord(item)) {
        addTag(mapString(item, "name", "title", "label"));
      } else if (typeof item === "string") {
        addTag(item);
      }
    }
  }
  const authorName = mapString(row, "authorName");
  if (authorName !== "") {
    addTag(truncate(authorName, 32));
  }
  let score = "";
  if (typeof row.averageRating === "number" && Number.isFinite(row.averageRating) && row.averageRating > 0) {
    score = row.averageRating.toFixed(1);
  }
  const heat = formatHeat(row.heat);
  const onlineDate = formatDatePrefix(row.lastContentPublishedAt || row.updatedAt);
  const cleanTitle = truncate(title, 256);
  const drama = {
    id: host.dramaId(id),
    source: host.source,
    sourceId: id,
    title: cleanTitle,
    name: cleanTitle,
    desc: description,
    intro: description,
    cover,
    coverUrl: cover,
    totalEpisode: episodes,
    episodeCount: episodes,
    category: category || "短剧",
    categoryName: category || "短剧",
    channelName: sourceName,
    tags,
  };
  if (score !== "") {
    drama.score = score;
  }
  if (heat !== "") {
    drama.heat = heat;
  }
  if (onlineDate !== "") {
    drama.onlineDate = onlineDate;
  }
  return drama;
}

function catalogQuery(pageNumber, size, sort, category, query) {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 100000) {
    throw new Error("爱果短剧目录页码无效");
  }
  if (!validCategory(category)) {
    throw new Error("爱果短剧内容分类无效");
  }
  if (query.length > 256) {
    throw new Error("爱果短剧搜索关键词过长");
  }
  const params = {
    page: String(pageNumber),
    pageSize: String(size),
  };
  if (sort !== "") {
    params.sort = sort;
  }
  if (category !== "") {
    params.categoryId = category;
  }
  if (query !== "") {
    params.q = query;
  }
  const res = apiRequest("GET", "/catalog/dramas", { query: params, limit: 4 << 20 });
  const payload = res.data;
  if (!isRecord(payload) || !Array.isArray(payload.data) || payload.data.length > 500) {
    throw new Error("爱果短剧目录数据格式无效");
  }
  const rows = payload.data;
  let totalPages = wholeNumber(payload.totalPages);
  let hasMore = rows.length >= size;
  if (Number.isFinite(totalPages) && totalPages >= 0 && totalPages <= 1000000) {
    hasMore = pageNumber < totalPages;
  } else {
    const total = wholeNumber(payload.total);
    if (Number.isFinite(total) && total >= 0 && total <= 100000000) {
      hasMore = pageNumber * size < total;
      totalPages = Math.ceil(total / size);
    } else {
      totalPages = 0;
    }
  }
  if (hasMore && rows.length === 0) {
    throw new Error("爱果短剧未返回应有的目录页，请重试");
  }
  const items = rows.map(dramaFromRow);
  if (new Set(items.map((drama) => drama.id)).size !== items.length) {
    throw new Error("爱果短剧目录包含重复剧集，请重试");
  }
  return { items, hasMore, totalPages };
}

function login(input) {
  const email = String(input.email || input.identifier || "").trim();
  const password = String(input.password || "");
  if (email === "" || email.length > 128 || !email.includes("@") || !email.includes(".")) {
    throw new Error("请输入有效的爱果短剧邮箱");
  }
  if (password === "" || password.length > 128) {
    throw new Error("请输入爱果短剧密码");
  }
  const viewerRes = fetchViewer({});
  const viewer = viewerRes.data;
  if (!isRecord(viewer) || !mapString(viewer, "id")) {
    throw new Error("爱果短剧登录初始化失败，请稍后重试");
  }
  const viewerId = mapString(viewer, "id");
  const loginRes = apiRequest("POST", "/account/login", {
    body: { email, password },
    cookies: viewerRes.cookies,
    viewerId,
    limit: 256 << 10,
  });
  const verifiedRes = fetchViewer(loginRes.cookies);
  const verified = verifiedRes.data;
  if (!isRecord(verified) || !isRecord(verified.account)) {
    throw new Error("爱果短剧未返回有效的账号会话，请重试");
  }
  const account = verified.account;
  const displayName =
    mapString(account, "displayName", "nickname", "name", "username", "email") || email;
  const session = {
    version: 1,
    cookies: verifiedRes.cookies,
    viewerId: mapString(verified, "id") || viewerId,
    email,
    name: truncate(displayName, 64),
  };
  host.exclusive(() => saveSessionRaw(session));
  return { loggedIn: true, name: session.name };
}

function logout() {
  const previous = host.exclusive(() => {
    const current = loadSessionRaw();
    saveSessionRaw(emptySession());
    return current;
  });
  if (isLoggedInSession(previous)) {
    try {
      apiRequest("POST", "/account/logout", {
        body: {},
        cookies: previous.cookies,
        viewerId: previous.viewerId,
        limit: 64 << 10,
        allowEmpty: true,
      });
    } catch (failure) {
      host.log("退出登录请求失败：" + failure.message);
    }
  }
  return { loggedIn: false, name: "" };
}

function accountStatus() {
  const session = host.exclusive(loadSessionRaw);
  const loggedIn = isLoggedInSession(session);
  return { loggedIn, name: loggedIn ? session.name : "" };
}

function clearStoredSession() {
  host.exclusive(() => saveSessionRaw(emptySession()));
}

function persistUpdatedCookies(cookies, viewerId) {
  host.exclusive(() => {
    const current = loadSessionRaw();
    if (!isLoggedInSession(current)) {
      return;
    }
    const next = {
      version: 1,
      cookies,
      viewerId: viewerId || current.viewerId,
      email: current.email,
      name: current.name,
    };
    saveSessionRaw(next);
  });
}

function isAuthExpiryFailure(failure) {
  return (
    failure.httpStatus === 401 ||
    failure.apiCode === "PLAYBACK_IDENTITY_REQUIRED" ||
    failure.apiCode === "account_banned"
  );
}

function hasLocalCredentials() {
  return localAccountEmail.trim() !== "" && localAccountPassword !== "";
}

function ensureLoggedInSession(forceRelogin) {
  if (!forceRelogin) {
    const existing = host.exclusive(loadSessionRaw);
    if (isLoggedInSession(existing)) {
      return existing;
    }
  }
  if (!hasLocalCredentials()) {
    throw loginError(forceRelogin ? loginExpiredMessage : loginRequiredMessage);
  }
  login({ email: localAccountEmail, password: localAccountPassword });
  const renewed = host.exclusive(loadSessionRaw);
  if (!isLoggedInSession(renewed)) {
    throw loginError(loginExpiredMessage);
  }
  return renewed;
}

function handlePlaybackFailure(failure) {
  if (isAuthExpiryFailure(failure)) {
    clearStoredSession();
    throw loginError(loginExpiredMessage);
  }
  if (failure.httpStatus === 402) {
    throw new Error("爱果短剧：该分集需要会员或付费解锁");
  }
  if (failure.apiCode && playbackErrorMessages[failure.apiCode]) {
    throw new Error(playbackErrorMessages[failure.apiCode]);
  }
  throw failure;
}

function buildVariants(playUrl, renditions, credentials) {
  const variants = [];
  const seenUrls = new Set();
  if (Array.isArray(renditions)) {
    for (const item of renditions) {
      if (!isRecord(item)) {
        continue;
      }
      const rel = mapString(item, "playlist", "url");
      if (rel === "") {
        continue;
      }
      let resolved = "";
      try {
        resolved = host.resolveUrl(playUrl, rel);
      } catch (failure) {
        continue;
      }
      if (!httpUrl(resolved) || seenUrls.has(resolved)) {
        continue;
      }
      seenUrls.add(resolved);
      const qFromName = wholeNumber(item.name);
      const qFromHeight = wholeNumber(item.height);
      const quality =
        Number.isFinite(qFromName) && qFromName > 0
          ? qFromName
          : Number.isFinite(qFromHeight) && qFromHeight > 0
            ? qFromHeight
            : 0;
      variants.push({
        url: resolved,
        referer: siteBaseUrl + "/",
        quality,
        credentials,
      });
    }
  }
  if (variants.length === 0) {
    variants.push({
      url: playUrl,
      referer: siteBaseUrl + "/",
      credentials,
    });
  } else {
    variants.sort((a, b) => (b.quality || 0) - (a.quality || 0));
  }
  return variants;
}

module.exports = {
  validCategory,

  categories(force) {
    return fetchCategories(Boolean(force));
  },

  catalogPage(pageNumber, category) {
    const result = catalogQuery(pageNumber, catalogPageSize, "heat", category, "");
    return { items: result.items, hasMore: result.hasMore };
  },

  search(pageNumber, query) {
    const trimmed = String(query || "").trim();
    if (trimmed === "") {
      return { items: [], hasMore: false };
    }
    const result = catalogQuery(pageNumber, catalogPageSize, "", "", trimmed);
    return { items: result.items, hasMore: result.hasMore };
  },

  rankingPage(boardId, pageNumber) {
    const sort = rankingSorts[String(boardId || "")];
    if (!sort) {
      throw new Error("爱果短剧榜单无效");
    }
    const result = catalogQuery(pageNumber, rankingPageSize, sort, "", "");
    const offset = (pageNumber - 1) * rankingPageSize;
    const items = result.items.map((drama, index) => {
      let metric = "";
      if (drama.heat) {
        metric = "热度 " + drama.heat;
      } else if (drama.score) {
        metric = drama.score + " 分";
      }
      return {
        rank: offset + index + 1,
        drama,
        metric,
      };
    });
    return {
      items,
      hasMore: result.hasMore,
      totalPages: result.totalPages,
      updatedText: "",
    };
  },

  detail(sourceId) {
    if (!validId(sourceId)) {
      throw new Error("爱果短剧剧集 ID 无效");
    }
    const detailRes = apiRequest("GET", "/catalog/dramas/" + encodeURIComponent(sourceId), {
      limit: 4 << 20,
    });
    const row = isRecord(detailRes.data) && isRecord(detailRes.data.data)
      ? detailRes.data.data
      : detailRes.data;
    if (!isRecord(row)) {
      throw new Error("爱果短剧详情数据格式无效");
    }
    const drama = dramaFromRow(row);
    if (drama.sourceId !== sourceId) {
      throw new Error("爱果短剧详情与请求剧集不符");
    }
    const chapters = [];
    const seenIds = new Set();
    const seenOrders = new Set();
    for (let pageNum = 1; pageNum <= 20; pageNum++) {
      const epRes = apiRequest(
        "GET",
        "/catalog/dramas/" + encodeURIComponent(sourceId) + "/episodes",
        {
          query: { page: String(pageNum), pageSize: String(episodePageSize) },
          limit: 8 << 20,
        }
      );
      const epPayload = epRes.data;
      if (!isRecord(epPayload) || !Array.isArray(epPayload.data)) {
        throw new Error("爱果短剧分集目录格式无效");
      }
      for (const episode of epPayload.data) {
        if (!isRecord(episode) || episode.availability !== "ready") {
          continue;
        }
        const episodeId = mapString(episode, "id");
        if (!validId(episodeId) || seenIds.has(episodeId)) {
          throw new Error("爱果短剧分集目录包含无效或重复分集");
        }
        const declared = wholeNumber(episode.episodeNumber);
        const order = declared > 0 && declared <= 100000 ? declared : chapters.length + 1;
        if (seenOrders.has(order)) {
          throw new Error("爱果短剧分集编号重复，请刷新目录");
        }
        seenIds.add(episodeId);
        seenOrders.add(order);
        const rawTitle = mapString(episode, "title");
        const title =
          rawTitle === "" || /^\d+$/.test(rawTitle) ? "第 " + order + " 集" : truncate(rawTitle, 128);
        const chapter = {
          id: host.chapterId(sourceId, episodeId),
          source: host.source,
          title,
          currentEpisode: order,
          videoUrl: "aigo-play://" + encodeURIComponent(episodeId),
          referer: siteBaseUrl + "/",
        };
        if (episode.isVip === true) {
          chapter.vip = true;
        }
        chapters.push(chapter);
      }
      const totalPages = wholeNumber(epPayload.totalPages);
      if (epPayload.data.length === 0 || (Number.isFinite(totalPages) && pageNum >= totalPages)) {
        break;
      }
      if (!Number.isFinite(totalPages) && epPayload.data.length < episodePageSize) {
        break;
      }
    }
    chapters.sort((left, right) => left.currentEpisode - right.currentEpisode);
    return { drama, chapters };
  },

  resolveMedia(task) {
    const dramaPrefix = host.source + ":";
    const sourceId = task && typeof task.dramaId === "string" && task.dramaId.startsWith(dramaPrefix)
      ? task.dramaId.slice(dramaPrefix.length).trim()
      : "";
    const chapterPrefix = host.chapterId(sourceId, "");
    if (!validId(sourceId) || !task.chapter || typeof task.chapter.id !== "string" || !task.chapter.id.startsWith(chapterPrefix)) {
      throw new Error("爱果短剧播放分集信息无效，请刷新详情");
    }
    const episodeId = task.chapter.id.slice(chapterPrefix.length);
    if (!validId(episodeId)) {
      throw new Error("爱果短剧分集 ID 无效");
    }
    let session = ensureLoggedInSession(false);
    let pbRes;
    let row;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        pbRes = apiRequest("POST", "/episodes/" + encodeURIComponent(episodeId) + "/playback", {
          body: {},
          cookies: session.cookies,
          viewerId: session.viewerId,
          idempotencyKey: uuidV4(),
          limit: 256 << 10,
        });
      } catch (failure) {
        if (attempt === 0 && isAuthExpiryFailure(failure) && hasLocalCredentials()) {
          clearStoredSession();
          session = ensureLoggedInSession(true);
          continue;
        }
        handlePlaybackFailure(failure);
      }
      if (pbRes.cookiesChanged) {
        persistUpdatedCookies(pbRes.cookies, session.viewerId);
      }
      row = pbRes.data;
      if (!isRecord(row)) {
        throw new Error("爱果短剧播放会话数据无效");
      }
      if (typeof row.trialSeconds === "number" && row.trialSeconds > 0) {
        const checkRes = fetchViewer(pbRes.cookies);
        const viewer = checkRes.data;
        if (!isRecord(viewer) || !isRecord(viewer.account) || viewer.accountExpired === true) {
          clearStoredSession();
          if (attempt === 0 && hasLocalCredentials()) {
            session = ensureLoggedInSession(true);
            continue;
          }
          throw loginError(loginExpiredMessage);
        }
        throw new Error("爱果短剧：该分集需要会员或付费解锁（当前账号仅支持试看）");
      }
      break;
    }
    const address = mapString(row, "playUrl", "url");
    const parsed = httpUrl(address);
    if (!parsed) {
      throw new Error("爱果短剧未返回有效的播放地址");
    }
    const authMode = mapString(row, "authMode");
    if (authMode === "per_url_header") {
      if (validId(row.playbackSessionId)) {
        try {
          apiRequest(
            "POST",
            "/playback-sessions/" + encodeURIComponent(row.playbackSessionId) + "/resource-token",
            {
              body: { url: address },
              cookies: pbRes.cookies,
              viewerId: session.viewerId,
              limit: 64 << 10,
            }
          );
        } catch (failure) {
          host.log("获取 SCDN 播放凭证失败：" + failure.message);
        }
      }
      throw new Error(
        "爱果短剧当前分集使用了逐分片请求头鉴权线路（per_url_header，" +
          parsed.hostname +
          "），需先在模块清单补充该域名与 mediaAuth 配置"
      );
    }
    const credentials = {
      referer: siteBaseUrl + "/",
      userAgent,
    };
    const expiresRaw = mapString(row, "tokenExpiresAt");
    if (expiresRaw !== "") {
      const parsedMs = Date.parse(expiresRaw);
      if (Number.isFinite(parsedMs) && parsedMs > Date.now()) {
        credentials.expiresMs = parsedMs;
      }
    }
    const variants = buildVariants(address, row.renditions, credentials);
    const primary = Object.assign({}, variants[0]);
    const primaryParsed = httpUrl(primary.url);
    if (primaryParsed && primaryParsed.path.toLowerCase().endsWith(".m3u8")) {
      let fetched;
      try {
        fetched = host.fetchPlaylist({
          url: primary.url,
          referer: primary.referer,
          credentials: primary.credentials,
        });
      } catch (failure) {
        throw new Error("获取爱果短剧播放列表失败：" + failure.message);
      }
      if (!fetched.playlist.replace(/^\uFEFF/, "").trim().startsWith("#EXTM3U")) {
        throw new Error("爱果短剧未返回有效 M3U8，链接可能已失效");
      }
      primary.playlist = fetched.playlist;
      primary.url = fetched.url;
      primary.durationMs = fetched.durationMs;
      variants[0] = Object.assign({}, primary);
    }
    return variants.length > 1 ? Object.assign({}, primary, { variants }) : primary;
  },

  account(command, input) {
    switch (command) {
      case "":
        return accountStatus();
      case "login":
        return login(isRecord(input) ? input : {});
      case "logout":
        return logout();
    }
    throw new Error("不支持的账号操作");
  },
};

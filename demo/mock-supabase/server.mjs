/**
 * A LOCAL stand-in for Supabase, for demos and recordings only. It serves the parts of the Supabase API
 * that Squadle uses — Auth (password sessions), REST (a PostgREST subset with embeds), RPC, Storage
 * (files on disk) and Realtime (postgres_changes over the Phoenix websocket) — on top of a local
 * PostgreSQL database built by setup-db.sh. RLS is enforced the same way Supabase does it: each
 * request runs as the `authenticated` role with the caller's user id in request.jwt.claim.sub.
 *
 * Never point this at a real database. It refuses anything but a local socket / localhost.
 *   usage: node demo/mock-supabase/server.mjs   (env: DEMO_DB, MOCK_PORT, PGHOST)
 */
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { WebSocketServer } from "ws";
import { JWT_SECRET, signJwt } from "./keys.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.MOCK_PORT ?? 54321);
const DB = process.env.DEMO_DB ?? "squadle_demo";
const STORAGE_DIR = process.env.MOCK_STORAGE_DIR ?? path.join(HERE, "..", ".storage");
const SESSION_SECONDS = 24 * 3600;

if (process.env.PGHOST && !["localhost", "127.0.0.1", "/var/run/postgresql"].includes(process.env.PGHOST))
  throw new Error("The demo mock only talks to a local PostgreSQL");

// ------------------------------------------------------------------ JWT (HS256)
function verifyJwt(token) {
  if (!token) return null;
  const [h, b, s] = token.split(".");
  if (!s) return null;
  const want = crypto.createHmac("sha256", JWT_SECRET).update(`${h}.${b}`).digest("base64url");
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const claims = JSON.parse(Buffer.from(b, "base64url").toString());
  if (claims.exp && claims.exp < Date.now() / 1000) return null;
  return claims;
}

// ------------------------------------------------------------------ database
const PG = { database: DB, host: process.env.PGHOST ?? "/var/run/postgresql", user: process.env.PGUSER ?? os.userInfo().username };
const pool = new pg.Pool({ ...PG, max: 30 });
// Dates, times and timestamps stay as Postgres prints them (as PostgREST does)
for (const oid of [1082, 1083, 1114, 1184, 1266]) pg.types.setTypeParser(oid, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));

/** Runs fn(client) in a transaction as the caller: service role (no RLS), a signed-in user, or anon */
async function asCaller(claims, fn) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    if (claims?.role === "service_role") {
      // superuser connection: like Supabase's service role, RLS doesn't apply
    } else if (claims?.role === "authenticated" && claims.sub) {
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [
        claims.sub,
        JSON.stringify(claims),
      ]);
    } else {
      await c.query("set local role anon");
    }
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

// Schema cache: columns, primary keys and foreign keys of public tables, and public functions
const schema = { tables: new Map(), fks: [], funcs: new Map() };
async function loadSchema() {
  const cols = await pool.query(
    `select c.relname t, a.attname col, format_type(a.atttypid, a.atttypmod) typ
       from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','v') and a.attnum > 0 and not a.attisdropped order by a.attnum`,
  );
  schema.tables.clear();
  for (const r of cols.rows) {
    if (!schema.tables.has(r.t)) schema.tables.set(r.t, { cols: new Map(), pk: [] });
    schema.tables.get(r.t).cols.set(r.col, r.typ);
  }
  const pks = await pool.query(
    `select c.relname t, a.attname col from pg_index i join pg_class c on c.oid = i.indrelid
       join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
      where n.nspname = 'public' and i.indisprimary`,
  );
  for (const r of pks.rows) schema.tables.get(r.t)?.pk.push(r.col);
  const fks = await pool.query(
    `select con.conname name, src.relname src, a.attname src_col, dst.relname dst, b.attname dst_col
       from pg_constraint con join pg_class src on src.oid = con.conrelid join pg_class dst on dst.oid = con.confrelid
       join pg_namespace n on n.oid = src.relnamespace join pg_namespace n2 on n2.oid = dst.relnamespace
       join pg_attribute a on a.attrelid = src.oid and a.attnum = con.conkey[1]
       join pg_attribute b on b.attrelid = dst.oid and b.attnum = con.confkey[1]
      where con.contype = 'f' and n.nspname = 'public' and n2.nspname = 'public'`,
  );
  schema.fks = fks.rows;
  const fns = await pool.query(
    `select p.proname, p.proretset, t.typtype, t.typname, p.proargnames, p.proargmodes,
            array(select format_type(x, null) from unnest(p.proargtypes) x) argtypes
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type t on t.oid = p.prorettype
      where n.nspname = 'public' and p.prokind = 'f'`,
  );
  for (const f of fns.rows) {
    const names = (f.proargnames ?? []).filter((_, i) => !f.proargmodes || ["i", "b"].includes(f.proargmodes[i]));
    schema.funcs.set(f.proname, {
      args: new Map(names.map((n, i) => [n, f.argtypes[i]])),
      set: f.proretset || f.typtype === "c",
      void: f.typname === "void",
    });
  }
}

// ------------------------------------------------------------------ PostgREST subset
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const qi = (s) => `"${String(s).replaceAll('"', '""')}"`;

/** Splits on commas that aren't inside parentheses or quotes */
function splitTop(s) {
  const out = [];
  let depth = 0, cur = "", q = false;
  for (const ch of s) {
    if (ch === '"') q = !q;
    if (!q && ch === "(") depth++;
    if (!q && ch === ")") depth--;
    if (!q && depth === 0 && ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** "a, alias:table!hint!inner(sub), *" → a tree */
function parseSelect(s) {
  return splitTop(s.replace(/\s+/g, " ")).map((item) => {
    const m = item.match(/^(?:([\w]+):)?([\w*]+)((?:![\w]+)*)(?:\((.*)\))?$/s);
    if (!m) throw new ApiError(400, "PGRST100", `Can't parse select item: ${item}`);
    const [, alias, name, bangs, sub] = m;
    const flags = bangs ? bangs.split("!").filter(Boolean) : [];
    if (sub === undefined) return { kind: "col", name, alias };
    return {
      kind: "embed",
      name,
      key: alias ?? name,
      inner: flags.includes("inner"),
      hint: flags.find((f) => f !== "inner" && f !== "left"),
      items: parseSelect(sub || "*"),
    };
  });
}

function resolveEmbed(parent, child, hint) {
  const fits = (fk) => !hint || fk.name === hint || fk.src_col === hint;
  // parent → child (to-one) first, then child → parent (to-many)
  const one = schema.fks.find((fk) => fk.src === parent && fk.dst === child && fits(fk));
  if (one) return { toOne: true, childCol: one.dst_col, parentCol: one.src_col };
  const many = schema.fks.find((fk) => fk.src === child && fk.dst === parent && fits(fk));
  if (many) return { toOne: false, childCol: many.src_col, parentCol: many.dst_col };
  throw new ApiError(400, "PGRST200", `No relationship between ${parent} and ${child}`);
}

/** Parses one "op.value" filter into SQL for column expression `col` */
function filterSql(col, raw, params) {
  let neg = false;
  let v = raw;
  if (v.startsWith("not.")) {
    neg = true;
    v = v.slice(4);
  }
  const dot = v.indexOf(".");
  const op = v.slice(0, dot);
  const val = v.slice(dot + 1);
  const p = (x) => {
    params.push(x);
    return `$${params.length}`;
  };
  const unq = (x) => (x.startsWith('"') && x.endsWith('"') ? x.slice(1, -1).replaceAll('\\"', '"') : x);
  let sql;
  switch (op) {
    case "eq": sql = `${col} = ${p(unq(val))}`; break;
    case "neq": sql = `${col} <> ${p(unq(val))}`; break;
    case "gt": sql = `${col} > ${p(unq(val))}`; break;
    case "gte": sql = `${col} >= ${p(unq(val))}`; break;
    case "lt": sql = `${col} < ${p(unq(val))}`; break;
    case "lte": sql = `${col} <= ${p(unq(val))}`; break;
    case "like": sql = `${col}::text like ${p(unq(val).replaceAll("*", "%"))}`; break;
    case "ilike": sql = `${col}::text ilike ${p(unq(val).replaceAll("*", "%"))}`; break;
    case "is": {
      const w = val.toLowerCase();
      sql = w === "null" ? `${col} is null` : w === "true" ? `${col} is true` : w === "false" ? `${col} is false` : `${col} is unknown`;
      break;
    }
    case "in": {
      const list = splitTop(val.replace(/^\(/, "").replace(/\)$/, "")).map(unq);
      sql = list.length ? `${col} = any(${p(list)})` : "false";
      break;
    }
    default:
      throw new ApiError(400, "PGRST100", `Unsupported operator ${op}`);
  }
  return neg ? `not (${sql})` : sql;
}

/** or=(a.eq.1,and(b.eq.2,c.eq.3)) → SQL, columns resolved against alias */
function logicSql(expr, alias, params, joiner) {
  const parts = splitTop(expr.replace(/^\(/, "").replace(/\)$/, "")).map((part) => {
    const m = part.match(/^(not\.)?(and|or)\((.*)\)$/s);
    if (m) {
      const inner = logicSql(`(${m[3]})`, alias, params, m[2] === "and" ? " and " : " or ");
      return m[1] ? `not ${inner}` : inner;
    }
    const d = part.indexOf(".");
    return filterSql(`${alias}.${qi(part.slice(0, d))}`, part.slice(d + 1), params);
  });
  return `(${parts.join(joiner)})`;
}

function orderSql(spec, alias) {
  return splitTop(spec)
    .map((o) => {
      const [c, ...mods] = o.split(".");
      const dir = mods.includes("desc") ? "desc" : "asc";
      const nulls = mods.includes("nullsfirst") ? " nulls first" : mods.includes("nullslast") ? " nulls last" : "";
      return `${alias}.${qi(c)} ${dir}${nulls}`;
    })
    .join(", ");
}

/**
 * Builds "select <columns> from <source> alias where ..." for a table and its embeds.
 * filters: [{path:[...], col, value}] — path [] is this level, ["plan"] an embed keyed "plan".
 */
function buildLevel(table, source, items, filters, params, counter, opts = {}) {
  const alias = `t${counter.n++}`;
  const cols = [];
  const where = [...(opts.where ?? [])];
  for (const it of items) {
    if (it.kind === "col") {
      if (it.name === "*") cols.push(`${alias}.*`);
      else cols.push(`${alias}.${qi(it.name)} as ${qi(it.alias ?? it.name)}`);
      continue;
    }
    const rel = resolveEmbed(table, it.name, it.hint);
    const sub = filters.filter((f) => f.path[0] === it.key).map((f) => ({ ...f, path: f.path.slice(1) }));
    const childAlias = `t${counter.n}`;
    const inner = buildLevel(it.name, `public.${qi(it.name)}`, it.items, sub, params, counter, {
      where: [`${childAlias}.${qi(rel.childCol)} = ${alias}.${qi(rel.parentCol)}`],
    });
    const expr = rel.toOne
      ? `(select row_to_json(_e) from (${inner} limit 1) _e)`
      : `(select coalesce(json_agg(_e), '[]'::json) from (${inner}) _e)`;
    cols.push(`${expr} as ${qi(it.key)}`);
    if (it.inner) where.push(rel.toOne ? `${expr} is not null` : `json_array_length(${expr}) > 0`);
  }
  for (const f of filters.filter((f) => f.path.length === 0)) {
    if (f.logic) where.push(logicSql(f.value, alias, params, f.logic === "and" ? " and " : " or "));
    else where.push(filterSql(`${alias}.${qi(f.col)}`, f.value, params));
  }
  let sql = `select ${cols.join(", ") || "1"} from ${source} ${alias}`;
  if (where.length) sql += ` where ${where.join(" and ")}`;
  if (opts.order) sql += ` order by ${orderSql(opts.order, alias)}`;
  if (opts.limit != null) sql += ` limit ${Number(opts.limit)}`;
  if (opts.offset != null) sql += ` offset ${Number(opts.offset)}`;
  return sql;
}

function parseQuery(sp) {
  const filters = [];
  let select = "*", order, limit, offset;
  for (const [k, v] of sp) {
    if (k === "select") select = v;
    else if (k === "order") order = v;
    else if (k === "limit") limit = v;
    else if (k === "offset") offset = v;
    else if (k === "columns" || k === "on_conflict") continue;
    else {
      const parts = k.split(".");
      const last = parts.pop();
      if (last === "or" || last === "and") filters.push({ path: parts, logic: last, value: v });
      else filters.push({ path: parts, col: last, value: v });
    }
  }
  return { items: parseSelect(select), filters, order, limit, offset };
}

function prefer(req) {
  const h = String(req.headers.prefer ?? "");
  return {
    representation: h.includes("return=representation"),
    count: /count=(exact|planned|estimated)/.test(h),
  };
}

async function handleRest(req, res, url, claims, body) {
  const rest = url.pathname.replace(/^\/rest\/v1\/?/, "");
  const wantsObject = String(req.headers.accept ?? "").includes("vnd.pgrst.object");
  const pref = prefer(req);

  if (rest.startsWith("rpc/")) return handleRpc(res, rest.slice(4), claims, req.method === "GET" ? Object.fromEntries(url.searchParams) : body, wantsObject);

  const table = rest;
  if (!schema.tables.has(table)) throw new ApiError(404, "42P01", `relation "public.${table}" does not exist`);
  const q = parseQuery(url.searchParams);
  const params = [];
  const counter = { n: 0 };

  return asCaller(claims, async (c) => {
    let data, count;
    if (req.method === "GET" || req.method === "HEAD") {
      const levelSql = buildLevel(table, `public.${qi(table)}`, q.items, q.filters, params, counter, {
        order: q.order,
        limit: q.limit,
        offset: q.offset,
      });
      const r = await c.query(`select coalesce(json_agg(_r), '[]'::json) as data from (${levelSql}) _r`, params);
      data = r.rows[0].data;
      if (pref.count) {
        const p2 = [];
        const cnt = buildLevel(table, `public.${qi(table)}`, q.items, q.filters, p2, { n: 0 }, {});
        count = (await c.query(`select count(*)::int n from (${cnt}) _c`, p2)).rows[0].n;
      }
    } else {
      // Mutations: the affected rows come back through a CTE, then the select applies to them
      let cte;
      const filterParams = params;
      const cols = schema.tables.get(table).cols;
      if (req.method === "POST") {
        const rows = Array.isArray(body) ? body : [body];
        const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => cols.has(k));
        params.push(JSON.stringify(rows));
        cte = `insert into public.${qi(table)} (${keys.map(qi).join(", ")})
               select ${keys.map(qi).join(", ")} from json_populate_recordset(null::public.${qi(table)}, $${params.length}::json)
               returning *`;
      } else if (req.method === "PATCH") {
        const keys = Object.keys(body).filter((k) => cols.has(k));
        params.push(JSON.stringify(body));
        const vp = params.length;
        const where = q.filters.filter((f) => !f.path.length).map((f) => f.logic
          ? logicSql(f.value, "_t", filterParams, f.logic === "and" ? " and " : " or ")
          : filterSql(`_t.${qi(f.col)}`, f.value, filterParams));
        cte = `update public.${qi(table)} _t set ${keys.map((k) => `${qi(k)} = _v.${qi(k)}`).join(", ")}
               from json_populate_record(null::public.${qi(table)}, $${vp}::json) _v
               ${where.length ? `where ${where.join(" and ")}` : ""} returning _t.*`;
      } else if (req.method === "DELETE") {
        const where = q.filters.filter((f) => !f.path.length).map((f) => f.logic
          ? logicSql(f.value, "_t", filterParams, f.logic === "and" ? " and " : " or ")
          : filterSql(`_t.${qi(f.col)}`, f.value, filterParams));
        cte = `delete from public.${qi(table)} _t ${where.length ? `where ${where.join(" and ")}` : ""} returning _t.*`;
      } else throw new ApiError(405, "PGRST000", "Method not allowed");
      const levelSql = buildLevel(table, "_m", q.items, [], params, counter, {});
      const r = await c.query(
        `with _m as (${cte}) select (select count(*)::int from _m) n, (select coalesce(json_agg(_r), '[]'::json) from (${levelSql}) _r) data`,
        params,
      );
      count = r.rows[0].n;
      data = pref.representation ? r.rows[0].data : null;
    }
    return send(res, data, { wantsObject, count, method: req.method, head: req.method === "HEAD" });
  });
}

async function handleRpc(res, name, claims, args, wantsObject) {
  const fn = schema.funcs.get(name);
  if (!fn) throw new ApiError(404, "PGRST202", `Could not find the function public.${name}`);
  const params = [];
  const named = Object.entries(args ?? {})
    .filter(([k]) => fn.args.has(k))
    .map(([k, v]) => {
      const typ = fn.args.get(k);
      params.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v);
      return `${qi(k)} => $${params.length}::${typ}`;
    });
  const call = `public.${qi(name)}(${named.join(", ")})`;
  return asCaller(claims, async (c) => {
    if (fn.set) {
      const r = await c.query(`select coalesce(json_agg(_r), '[]'::json) data from (select * from ${call}) _r`, params);
      return send(res, r.rows[0].data, { wantsObject, method: "GET" });
    }
    const r = await c.query(`select to_json(${call}) v`, params);
    if (fn.void) return send(res, null, { method: "GET", noContent: true });
    return send(res, r.rows[0].v, { method: "GET", raw: true });
  });
}

function send(res, data, { wantsObject, count, method, head, noContent, raw }) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (count !== undefined && count !== null) {
    const n = Array.isArray(data) ? data.length : count;
    headers["content-range"] = n ? `0-${n - 1}/${count}` : `*/${count}`;
  }
  if (noContent || (method !== "GET" && method !== "HEAD" && data === null)) {
    res.writeHead(method === "POST" ? 201 : 204, headers);
    return res.end();
  }
  if (raw) {
    res.writeHead(200, headers);
    return res.end(JSON.stringify(data));
  }
  let out = data;
  if (wantsObject) {
    if (!Array.isArray(data) || data.length !== 1) {
      res.writeHead(406, headers);
      return res.end(JSON.stringify({
        code: "PGRST116",
        message: "JSON object requested, multiple (or no) rows returned",
        details: `The result contains ${Array.isArray(data) ? data.length : 0} rows`,
        hint: null,
      }));
    }
    out = data[0];
  }
  res.writeHead(method === "POST" ? 201 : 200, headers);
  res.end(head ? undefined : JSON.stringify(out));
}

// ------------------------------------------------------------------ Auth (GoTrue subset)
function hashPassword(pw, salt = crypto.randomBytes(16).toString("hex")) {
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString("hex")}`;
}
function checkPassword(pw, stored) {
  if (!stored) return false;
  const [salt] = stored.split(":");
  return hashPassword(pw, salt) === stored;
}
function userJson(u) {
  return {
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: u.email,
    email_confirmed_at: u.created_at,
    phone: "",
    confirmed_at: u.created_at,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: u.raw_user_meta_data ?? {},
    identities: [],
    created_at: u.created_at,
    updated_at: u.created_at,
  };
}
function sessionFor(u) {
  const now = Math.floor(Date.now() / 1000);
  const access_token = signJwt({
    aud: "authenticated",
    exp: now + SESSION_SECONDS,
    iat: now,
    iss: `http://localhost:${PORT}/auth/v1`,
    sub: u.id,
    email: u.email,
    role: "authenticated",
    aal: "aal1",
    session_id: crypto.randomUUID(),
    user_metadata: u.raw_user_meta_data ?? {},
    app_metadata: { provider: "email" },
  });
  return {
    access_token,
    token_type: "bearer",
    expires_in: SESSION_SECONDS,
    expires_at: now + SESSION_SECONDS,
    refresh_token: signJwt({ typ: "refresh", sub: u.id, n: crypto.randomUUID() }),
    user: userJson(u),
  };
}
const authErr = (status, code, msg) => Object.assign(new ApiError(status, code, msg), { auth: true });

async function handleAuth(req, res, url, claims, body) {
  const p = url.pathname.replace(/^\/auth\/v1/, "");
  const json = (status, obj) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(obj === undefined ? undefined : JSON.stringify(obj));
  };
  const findUser = async (where, v) => (await pool.query(`select * from auth.users where ${where} = $1`, [v])).rows[0];

  if (p === "/health" || p === "/settings")
    return json(200, { external: { email: true }, disable_signup: false, mailer_autoconfirm: true });
  if (p === "/token" && req.method === "POST") {
    const grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      const u = body?.email ? await findUser("lower(email)", String(body.email).toLowerCase()) : null;
      if (!u || !checkPassword(String(body.password ?? ""), u.encrypted_password))
        throw authErr(400, "invalid_credentials", "Invalid login credentials");
      return json(200, sessionFor(u));
    }
    if (grant === "refresh_token") {
      const rc = verifyJwt(body?.refresh_token);
      const u = rc?.typ === "refresh" ? await findUser("id", rc.sub) : null;
      if (!u) throw authErr(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      return json(200, sessionFor(u));
    }
    throw authErr(400, "unsupported_grant_type", "Unsupported grant type");
  }
  if (p === "/signup" && req.method === "POST") {
    if (!body?.email || !body?.password) throw authErr(422, "validation_failed", "Email and password are required");
    if (await findUser("lower(email)", String(body.email).toLowerCase()))
      throw authErr(422, "user_already_exists", "User already registered");
    try {
      const r = await pool.query(
        "insert into auth.users (email, raw_user_meta_data, encrypted_password) values (lower($1), $2, $3) returning *",
        [body.email, JSON.stringify(body.data ?? {}), hashPassword(String(body.password))],
      );
      return json(200, sessionFor(r.rows[0]));
    } catch (e) {
      throw authErr(500, "unexpected_failure", `Database error saving new user: ${e.message}`);
    }
  }
  if (p === "/user") {
    if (claims?.role !== "authenticated") throw authErr(401, "no_authorization", "This endpoint requires a valid Bearer token");
    let u = await findUser("id", claims.sub);
    if (!u) throw authErr(403, "user_not_found", "User from sub claim in JWT does not exist");
    if (req.method === "PUT") {
      if (body?.password)
        u = (await pool.query("update auth.users set encrypted_password = $2 where id = $1 returning *", [u.id, hashPassword(String(body.password))])).rows[0];
      if (body?.email)
        u = (await pool.query("update auth.users set email = lower($2) where id = $1 returning *", [u.id, body.email])).rows[0];
    }
    return json(200, userJson(u));
  }
  if (p === "/logout") return json(204);
  if (p === "/recover" || p === "/otp") return json(200, {});
  if (p === "/verify") throw authErr(400, "otp_expired", "Email link is invalid or has expired");
  throw authErr(404, "not_found", `No auth route ${p}`);
}

// ------------------------------------------------------------------ Storage
const mimeOf = (name) =>
  ({ ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" })[
    path.extname(name).toLowerCase()
  ] ?? "application/octet-stream";
const filePath = (bucket, name) => {
  const full = path.resolve(STORAGE_DIR, bucket, name);
  if (!full.startsWith(path.resolve(STORAGE_DIR))) throw new ApiError(400, "InvalidKey", "Invalid key");
  return full;
};

async function handleStorage(req, res, url, claims, rawBody) {
  const p = decodeURIComponent(url.pathname.replace(/^\/storage\/v1/, ""));
  const json = (status, obj) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  const serve = (bucket, name) => {
    const f = filePath(bucket, name);
    if (!fs.existsSync(f)) return json(404, { statusCode: "404", error: "not_found", message: "Object not found" });
    res.writeHead(200, { "content-type": mimeOf(name), "cache-control": "max-age=3600" });
    fs.createReadStream(f).pipe(res);
  };

  let m;
  if ((m = p.match(/^\/object\/public\/([^/]+)\/(.+)$/)) && req.method === "GET") {
    const b = await pool.query("select public from storage.buckets where id = $1", [m[1]]);
    if (!b.rows[0]?.public) return json(400, { statusCode: "404", error: "not_found", message: "Bucket not public" });
    return serve(m[1], m[2]);
  }
  if ((m = p.match(/^\/object\/sign\/([^/]+)\/(.+)$/)) && req.method === "GET") {
    const t = verifyJwt(url.searchParams.get("token"));
    if (!t || t.url !== `${m[1]}/${m[2]}`) return json(400, { statusCode: "400", error: "InvalidJWT", message: "invalid signature" });
    return serve(m[1], m[2]);
  }
  if ((m = p.match(/^\/object\/sign\/([^/]+)\/?$/)) && req.method === "POST") {
    const body = JSON.parse(rawBody.toString() || "{}");
    const bucket = m[1];
    const visible = await asCaller(claims, (c) =>
      c.query("select name from storage.objects where bucket_id = $1 and name = any($2)", [bucket, body.paths ?? []]),
    );
    const ok = new Set(visible.rows.map((r) => r.name));
    return json(200, (body.paths ?? []).map((name) => {
      if (!ok.has(name)) return { error: "Either the object does not exist or you do not have access to it", path: name, signedURL: null };
      const token = signJwt({ url: `${bucket}/${name}`, exp: Math.floor(Date.now() / 1000) + (body.expiresIn ?? 3600) });
      return { error: null, path: name, signedURL: `/object/sign/${bucket}/${encodeURI(name)}?token=${token}` };
    }));
  }
  if ((m = p.match(/^\/object\/([^/]+)\/?$/)) && req.method === "DELETE") {
    const body = JSON.parse(rawBody.toString() || "{}");
    const r = await asCaller(claims, (c) =>
      c.query("delete from storage.objects where bucket_id = $1 and name = any($2) returning name, bucket_id", [m[1], body.prefixes ?? []]),
    );
    for (const row of r.rows) fs.rmSync(filePath(m[1], row.name), { force: true });
    return json(200, r.rows);
  }
  if ((m = p.match(/^\/object\/([^/]+)\/(.+)$/)) && (req.method === "POST" || req.method === "PUT")) {
    const [, bucket, name] = m;
    let bytes = rawBody;
    let type = req.headers["content-type"] ?? mimeOf(name);
    if (String(type).startsWith("multipart/form-data")) {
      const form = await new Request("http://x", { method: "POST", headers: { "content-type": type }, body: rawBody }).formData();
      const file = [...form.values()].find((v) => typeof v === "object");
      bytes = Buffer.from(await file.arrayBuffer());
      type = file.type || mimeOf(name);
    }
    try {
      await asCaller(claims, (c) =>
        c.query("insert into storage.objects (bucket_id, name, mimetype) values ($1, $2, $3)", [bucket, name, type]),
      );
    } catch (e) {
      return json(e.code === "23505" ? 409 : 403, {
        statusCode: e.code === "23505" ? "409" : "403",
        error: e.code === "23505" ? "Duplicate" : "Unauthorized",
        message: e.message,
      });
    }
    const f = filePath(bucket, name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, bytes);
    return json(200, { Key: `${bucket}/${name}`, Id: crypto.randomUUID() });
  }
  return json(404, { statusCode: "404", error: "not_found", message: `No storage route ${p}` });
}

// ------------------------------------------------------------------ Realtime (Phoenix v2 JSON)
const sockets = new Set();
let bindingSeq = 1;

function attachRealtime(server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    if (!req.url.startsWith("/realtime/v1/websocket")) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });
  wss.on("connection", (ws) => {
    const conn = { ws, channels: new Map() };
    sockets.add(conn);
    const push = (msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const [joinRef, ref, topic, event, payload] = msg;
      const reply = (response = {}) => push([joinRef, ref, topic, "phx_reply", { status: "ok", response }]);
      if (topic === "phoenix" && event === "heartbeat") return reply();
      if (event === "phx_join") {
        const claims = verifyJwt(payload?.access_token) ?? null;
        const bindings = (payload?.config?.postgres_changes ?? []).map((b) => ({ ...b, id: bindingSeq++ }));
        conn.channels.set(topic, { joinRef, claims, bindings });
        reply({ postgres_changes: bindings.map(({ id, event, schema, table, filter }) => ({ id, event, schema, table, filter })) });
        push([joinRef, null, topic, "system", { status: "ok", message: "Subscribed to PostgreSQL", extension: "postgres_changes", channel: topic.replace(/^realtime:/, "") }]);
        return;
      }
      if (event === "access_token") {
        const ch = conn.channels.get(topic);
        if (ch) ch.claims = verifyJwt(payload?.access_token) ?? ch.claims;
        return;
      }
      if (event === "phx_leave") {
        conn.channels.delete(topic);
        return reply();
      }
      if (ref) reply();
    });
    ws.on("close", () => sockets.delete(conn));
  });
}

function matchesFilter(filter, record) {
  if (!filter) return true;
  const m = filter.match(/^(\w+)=(eq|neq|gt|gte|lt|lte|in)\.(.*)$/);
  if (!m || !record) return false;
  const [, col, op, val] = m;
  const v = record[col] == null ? null : String(record[col]);
  switch (op) {
    case "eq": return v === val;
    case "neq": return v !== val;
    case "in": return val.replace(/^\(|\)$/g, "").split(",").includes(v);
    default: return false;
  }
}

async function canSee(claims, table, record) {
  const pk = schema.tables.get(table)?.pk ?? [];
  if (!pk.length || !record) return false;
  try {
    return await asCaller(claims, async (c) => {
      const r = await c.query(
        `select 1 from public.${qi(table)} where ${pk.map((k, i) => `${qi(k)} = $${i + 1}`).join(" and ")}`,
        pk.map((k) => record[k]),
      );
      return r.rowCount > 0;
    });
  } catch {
    return false;
  }
}

async function broadcastChange(change) {
  const { table, type } = change;
  for (const conn of sockets) {
    for (const [topic, ch] of conn.channels) {
      const ids = ch.bindings
        .filter((b) => (b.schema ?? "public") === "public" && (!b.table || b.table === table))
        .filter((b) => b.event === "*" || b.event === type)
        .filter((b) => matchesFilter(b.filter, change.record ?? change.old_record))
        .map((b) => b.id);
      if (!ids.length || ch.claims?.role !== "authenticated") continue;
      if (type !== "DELETE" && !(await canSee(ch.claims, table, change.record))) continue;
      const msg = [ch.joinRef, null, topic, "postgres_changes", {
        ids,
        data: {
          schema: "public",
          table,
          commit_timestamp: change.commit_timestamp,
          type,
          columns: [],
          record: change.record ?? {},
          old_record: change.old_record ?? {},
          errors: null,
        },
      }];
      if (conn.ws.readyState === 1) conn.ws.send(JSON.stringify(msg));
    }
  }
}

async function listen() {
  const c = new pg.Client(PG);
  await c.connect();
  c.on("notification", (n) => {
    try {
      broadcastChange(JSON.parse(n.payload)).catch((e) => console.error("realtime:", e.message));
    } catch (e) {
      console.error("realtime payload:", e.message);
    }
  });
  await c.query("listen mock_realtime");
}

// ------------------------------------------------------------------ HTTP
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS",
  "access-control-expose-headers": "content-range, content-type, x-total-count",
};

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks);
  const bearer = String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const claims = verifyJwt(bearer) ?? verifyJwt(String(req.headers.apikey ?? ""));
  const started = Date.now();
  try {
    if (url.pathname.startsWith("/rest/v1")) {
      const body = raw.length ? JSON.parse(raw.toString()) : {};
      await handleRest(req, res, url, claims, body);
    } else if (url.pathname.startsWith("/auth/v1")) {
      await handleAuth(req, res, url, claims, raw.length ? JSON.parse(raw.toString()) : {});
    } else if (url.pathname.startsWith("/storage/v1")) {
      await handleStorage(req, res, url, claims, raw);
    } else {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: "Not found" }));
    }
  } catch (e) {
    const status = e.status ?? (e.code === "23505" ? 409 : e.code === "42501" ? 403 : e.code === "P0001" ? 400 : 400);
    if (process.env.MOCK_DEBUG) console.error(req.method, url.pathname + url.search, e.message);
    if (!res.headersSent) {
      res.writeHead(status, { "content-type": "application/json" });
      const out = e.auth
        ? { code: status, error_code: e.code, msg: e.message, error: e.code, error_description: e.message }
        : { code: e.code ?? "PGRST000", message: e.message, details: e.detail ?? null, hint: e.hint ?? null };
      res.end(JSON.stringify(out));
    }
  } finally {
    if (process.env.MOCK_DEBUG) console.log(req.method, url.pathname, res.statusCode, `${Date.now() - started}ms`);
  }
});

await loadSchema();
await listen();
attachRealtime(server);
server.listen(PORT, "127.0.0.1", () => console.log(`Local Supabase mock on http://localhost:${PORT} (database ${DB})`));

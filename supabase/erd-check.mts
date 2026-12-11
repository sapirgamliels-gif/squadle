// Checks that the ERD page's model (src/app/erd/erd-model.ts) matches the real database (docs/schema.json)
// and docs/ERD.md: every table, column and foreign key is mapped, nothing is invented, and the (min,max) agree.
//   usage: npm run erd:check   (Node 22.18+ runs TypeScript directly)
import { readFileSync } from "node:fs";
import { ENTITIES, RELATIONSHIPS } from "../src/app/erd/erd-model.ts";
import { MN_NAMES } from "../src/app/erd/erd-mn-names.ts";
import type { ErdAttr } from "../src/app/erd/erd-types.ts";

const root = new URL("..", import.meta.url);
type Table = { name: string; columns: { name: string }[] };
type Fk = { child: string; parent: string; columns: string[] };
const schema = JSON.parse(readFileSync(new URL("docs/schema.json", root), "utf8")) as { tables: Table[]; relationships: Fk[] };
const md = readFileSync(new URL("docs/ERD.md", root), "utf8");
const problems: string[] = [];
const fail = (msg: string) => problems.push(msg);

const columns = new Set(schema.tables.flatMap((t) => t.columns.map((c) => `${t.name}.${c.name}`)));
const flat = (attrs: ErdAttr[] = []): ErdAttr[] => attrs.flatMap((a) => [a, ...flat(a.parts)]);
const covered = new Set<string>();
const cover = (src: string, where: string) => {
  if (!columns.has(src)) fail(`${where}: ${src} is not a column in the database`);
  covered.add(src);
};

// Tables ↔ entities, one each
for (const t of schema.tables) {
  const n = ENTITIES.filter((e) => e.table === t.name).length;
  if (n !== 1) fail(`table ${t.name} maps to ${n} entities (should be 1)`);
}
for (const e of ENTITIES) {
  if (!schema.tables.some((t) => t.name === e.table)) fail(`${e.id}: table ${e.table} doesn't exist`);
  const keys = e.attrs.filter((a) => a.kind === "key");
  if (keys.length < (e.detail ? 2 : 1)) fail(`${e.id}: ${e.detail ? "a detail entity needs both keys" : "no key"}`);
  for (const k of keys) if (!/_id$/.test(k.name)) fail(`${e.id}: key ${k.name} isn't a code`);
  for (const a of flat(e.attrs)) {
    if (a.kind === "derived") {
      if (a.source?.length) fail(`${e.id}.${a.name}: a derived attribute can't have a stored column`);
      if (!a.derivedFrom) fail(`${e.id}.${a.name}: derived, but how isn't said`);
    } else if (!a.parts && !a.source?.length) fail(`${e.id}.${a.name}: no source column`);
    for (const s of a.source ?? []) cover(s, `${e.id}.${a.name}`);
  }
  for (const c of e.dsdOnly ?? []) cover(`${e.table}.${c}`, `${e.id} (DSD only)`);
}

// Foreign keys ↔ relationships, one each (users.user_id → auth.users is outside the model)
const fks = schema.relationships.filter((r) => schema.tables.some((t) => t.name === r.parent));
for (const fk of fks) {
  const col = `${fk.child}.${fk.columns[0]}`;
  const n = RELATIONSHIPS.filter((r) => r.fk === col).length;
  if (n !== 1) fail(`foreign key ${col} maps to ${n} relationships (should be 1)`);
  covered.add(col);
}
const ids = new Set(ENTITIES.map((e) => e.id));
for (const r of RELATIONSHIPS) {
  if (!columns.has(r.fk)) fail(`${r.id}: ${r.fk} is not a column`);
  for (const side of [r.a, r.b]) if (!ids.has(side.entity)) fail(`${r.id}: no entity ${side.entity}`);
  const fkTable = r.fk.split(".")[0];
  if (![r.a.entity, r.b.entity].some((id) => ENTITIES.find((e) => e.id === id)?.table === fkTable))
    fail(`${r.id}: ${r.fk} doesn't belong to either side`);
  if (!/^\((0|1),(1|N)\)$/.test(r.a.card) || !/^\((0|1),(1|N)\)$/.test(r.b.card)) fail(`${r.id}: bad (min,max)`);
  for (const a of r.attrs ?? []) for (const s of a.source ?? []) cover(s, `${r.id}.${a.name}`);
}
if (RELATIONSHIPS.length !== fks.length) fail(`${RELATIONSHIPS.length} relationships for ${fks.length} foreign keys`);

// Every column is somewhere: an attribute, a relationship, or a DSD-only surrogate
for (const c of columns) if (!covered.has(c)) fail(`column ${c} isn't in the ERD model`);

// The same (min,max) as docs/ERD.md
for (const [, id, a, ca, b, cb] of md.matchAll(/^\| (R\d+) \| [^|]+ \| (\w+) (\(\d,[N1]\)) \| (\w+) (\(\d,[N1]\)) \|/gm)) {
  const r = RELATIONSHIPS.find((x) => x.id === id);
  if (!r) fail(`${id} is in docs/ERD.md but not in the model`);
  else if (r.a.entity !== a || r.a.card !== ca || r.b.entity !== b || r.b.card !== cb) fail(`${id}: differs from docs/ERD.md`);
}

// Each detail entity's M:N has the verb docs/ERD.md gives it ("| PARTICIPATION | USER – takes part in – PLAN ...")
for (const e of ENTITIES.filter((x) => x.detail)) {
  const n = MN_NAMES[e.id];
  const row = md.match(new RegExp(`^\\| ${e.id} \\| (\\w+) – ([^–|]+) – (\\w+)`, "m"));
  if (!n || !row) fail(`${e.id}: no M:N name${row ? " on the page" : " in docs/ERD.md"}`);
  else if (row[1] !== n.left || row[2].trim() !== n.verb || row[3] !== n.right) fail(`${e.id}: M:N name differs from docs/ERD.md`);
}

if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log(`ERD matches the database: ${ENTITIES.length} entities, ${RELATIONSHIPS.length} relationships, ${columns.size} columns`);

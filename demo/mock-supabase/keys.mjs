// Keys of the LOCAL demo mock only (HS256, a fixed secret): meaningless outside this machine
import crypto from "node:crypto";
export const JWT_SECRET = "squadle-local-demo-only-secret-not-for-production";
const b64u = (b) => Buffer.from(b).toString("base64url");
export function signJwt(claims) {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify(claims));
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
export const ANON_KEY = signJwt({ iss: "supabase-demo", role: "anon", exp: 2000000000 });
export const SERVICE_KEY = signJwt({ iss: "supabase-demo", role: "service_role", exp: 2000000000 });
export const MOCK_URL = `http://localhost:${process.env.MOCK_PORT ?? 54321}`;

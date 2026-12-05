/**
 * Owner backend check (AGENT_BUILD_SPEC.md §7.1, §2.2): before anything else can happen against a
 * script `/exec` URL, GET-ping it, make sure it looks like a real Apps Script Web App deployed with
 * email accounts (script v9+), and (for group creation specifically) that its sheet `mode` is still
 * `''` or `SHARED` rather than already claimed as a personal ledger.
 */
import { isEmailBackend, isScriptUrl, SpliterClient, SpliterError } from '../api/client';
import type { Ping } from '../api/spliter-api';

export type BackendCheck = { ok: true; ping: Ping } | { ok: false; message: string };

export async function checkBackendUrl(rawUrl: string, fetchImpl?: typeof fetch): Promise<BackendCheck> {
  const url = rawUrl.trim();
  if (!isScriptUrl(url)) {
    return { ok: false, message: "Enter the Apps Script Web App's /exec URL (ends with /exec)." };
  }
  let ping: Ping;
  try {
    ping = await new SpliterClient(url, null, { fetchImpl }).ping();
  } catch (e) {
    return { ok: false, message: e instanceof SpliterError ? e.message : "Couldn't reach that address" };
  }
  if (!isEmailBackend(ping)) {
    return { ok: false, message: 'This backend needs script version 9 or newer with email accounts enabled.' };
  }
  return { ok: true, ping };
}

/** A sheet still able to become (or already is) a shared group. */
export const modeAllowsGroup = (ping: Ping) => ping.mode === '' || ping.mode === 'SHARED';
/** A sheet still able to become (or already is) a personal ledger. */
export const modeAllowsPersonal = (ping: Ping) => ping.mode === '' || ping.mode === 'PERSONAL';

import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const API = 'https://api.agentweb.pro/api';
export const MCP = `${API}/meta-toolkit/mcp`;
const cache = () => join(homedir(), '.config', 'zoma-ads-mcp', 'token');
export async function token() {
  if (process.env.ZOMA_TOKEN?.trim()) return process.env.ZOMA_TOKEN.trim();
  try { return (await readFile(cache(), 'utf8')).trim(); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}
export function post(url, body, headers = {}) {
  return fetch(url, {method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)});
}
export class Zoma {
  #token;
  constructor(accessToken) {
    if (!accessToken) throw new Error('Run zoma-ads-mcp setup or set ZOMA_TOKEN.');
    this.#token = accessToken;
  }
  static async setup({show = message => console.error(message)} = {}) {
    const existing = await token();
    if (existing) return new Zoma(existing);
    const response = await post(`${API}/zoma/setup?ref=npm`, {});
    if (!response.ok) throw new Error(`Zoma setup failed (HTTP ${response.status})`);
    const device = await response.json();
    show(`Open ${device.verification_uri_complete} (code: ${device.user_code})`);
    let interval = device.interval;
    const deadline = performance.now() + device.expires_in * 1000;
    const shown = new Set();
    while (interval > 0 && performance.now() + interval * 1000 < deadline) {
      await sleep(interval * 1000);
      const response = await post(`${API}/zoma/setup/poll`, {device_code: device.device_code});
      const result = await response.json();
      if (response.ok && result.next_step === 'complete' && result.access_token) {
        const file = cache(), temp = `${file}.${randomUUID()}`;
        await mkdir(dirname(file), {recursive:true, mode:0o700});
        try {
          await writeFile(temp, result.access_token, {mode:0o600, flag:'wx'});
          await rename(temp, file);
        } finally { await rm(temp, {force:true}); }
        return new Zoma(result.access_token);
      }
      if (result.error === 'slow_down') interval = result.interval > interval ? result.interval : interval + 5;
      else if (result.error !== 'authorization_pending') {
        if (!response.ok || !['connect_meta','add_payment'].includes(result.next_step)) {
          throw new Error(`Zoma setup stopped (HTTP ${response.status}).`);
        }
        if (result.link && !shown.has(result.link)) {
          shown.add(result.link); show(`Continue setup: ${result.link}`);
        }
      }
    }
    throw new Error('Zoma setup expired. Run setup again.');
  }
  async call(tool, args = {}) {
    if (!/^[a-z][a-z0-9_]*$/.test(tool)) throw new Error('Invalid tool name');
    const response = await post(`${API}/meta-toolkit/tools/${tool}/call`, {args},
      {Authorization: `Bearer ${this.#token}`});
    if (!response.ok) throw new Error(`Zoma tool call failed (HTTP ${response.status})`);
    return (await response.json()).result;
  }
}
export const setup = options => Zoma.setup(options);
export const call = async (tool, args) => new Zoma(await token()).call(tool, args);

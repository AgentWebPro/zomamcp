#!/usr/bin/env node
import { lstat, readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { MCP, post, setup, token } from './sdk.js';

const clients = {
  claude: ['.mcp.json', 'mcpServers', '.claude/skills', 'http'],
  cursor: ['.cursor/mcp.json', 'mcpServers', '.cursor/skills', null],
  vscode: ['.vscode/mcp.json', 'servers', '.github/skills', 'http'],
};
async function read(path) {
  // Refuse symlinks anywhere in the project-relative target path.
  for (let part = path; part !== '.'; part = dirname(part)) {
    try {
      const stat = await lstat(part);
      if (stat.isSymbolicLink() || !(part === path ? stat.isFile() : stat.isDirectory())) {
        throw new Error(`Not a regular project path: ${part}`);
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  try { return await readFile(path, 'utf8'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; return null; }
}
const template = name => readFile(new URL(`./templates/${name}`, import.meta.url), 'utf8');
async function init(args) {
  const {values} = parseArgs({args, options:{client:{type:'string', default:'claude'},
    'dry-run':{type:'boolean'}, yes:{type:'boolean'}}});
  if (!Object.hasOwn(clients, values.client)) throw new Error('Choose claude, cursor or vscode.');
  const [path, key, skills, type] = clients[values.client];
  const old = await read(path), config = JSON.parse(old ?? '{}');
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!object(config) || (Object.hasOwn(config,key) && !object(config[key]))) throw new Error(`Invalid ${path}`);
  config[key] ??= {};
  const entry = type ? {type,url:MCP} : {url:MCP};
  if (Object.hasOwn(config[key], 'zoma') && (config[key].zoma?.url !== MCP ||
      (type && config[key].zoma?.type !== type))) {
    throw new Error(`Existing Zoma entry in ${path} differs; no files written.`);
  }
  const plan = [];
  if (!Object.hasOwn(config[key], 'zoma')) {
    config[key].zoma = entry;
    plan.push([path,old,JSON.stringify(config,null,2)+'\n']);
  }
  const agents = await read('AGENTS.md');
  const append = (before, content) => (before ? before + (before.endsWith('\n') ? '\n' : '\n\n') : '') + content;
  if (!/^## Ads \(Meta, Google, X\)\s*$/m.test(agents ?? '')) {
    plan.push(['AGENTS.md',agents,append(agents,(await template('SKILL.md')).split('---\n')[2].trimStart())]);
  }
  const claude = await read('CLAUDE.md');
  if (claude !== null && !/^@AGENTS\.md\s*$/m.test(claude)) plan.push(['CLAUDE.md',claude,append(claude,'@AGENTS.md\n')]);
  const skill = `${skills}/zoma-ads/SKILL.md`;
  if (await read(skill) === null) plan.push([skill,null,await template('SKILL.md')]);
  if (!plan.length) { console.log('Already configured.'); return; }
  for (const [file,before,after] of plan) {
    const preview = file === path ? JSON.stringify({[key]:{zoma:entry}},null,2)
      : after.slice(before?.length ?? 0);
    console.log(`${before === null ? 'Create' : 'Update'} ${file}:\n${preview}`);
  }
  if (values['dry-run']) return;
  if (!values.yes) {
    const rl = createInterface({input:process.stdin,output:process.stdout});
    console.log('Apply these changes? [y/N]');
    let answer;
    try { for await (const line of rl) { answer = line; break; } }
    finally { rl.close(); }
    if (!/^y(es)?$/i.test(answer?.trim() ?? '')) return;
  }
  for (const [file,before] of plan) if (await read(file) !== before) throw new Error(`Changed during review: ${file}`);
  for (const [file,before,after] of plan) {
    await mkdir(dirname(file),{recursive:true});
    await writeFile(file,after,{flag:before === null ? 'wx' : 'w'});
  }
}
async function bridge() {
  const auth = await token();
  const rl = createInterface({input:process.stdin,crlfDelay:Infinity});
  for await (const line of rl) {
    let request;
    try { request = JSON.parse(line); }
    catch { console.log(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})); continue; }
    try {
      const response = await post(MCP, request, {Accept:'application/json, text/event-stream',
        ...(auth ? {Authorization:`Bearer ${auth}`} : {})});
      if (!response.ok) throw new Error(`Zoma HTTP ${response.status}${response.status === 401 ? '; run zoma-ads-mcp setup or set ZOMA_TOKEN' : ''}`);
      if (request?.id !== undefined && response.status !== 202 && response.status !== 204) {
        console.log(JSON.stringify(await response.json()));
      } else { await response.body?.cancel(); }
    } catch (e) {
      if (request?.id !== undefined) console.log(JSON.stringify({jsonrpc:'2.0',id:request.id,error:{code:-32000,message:e.message}}));
    }
  }
}
const [command='stdio',...args] = process.argv.slice(2);
try {
  if (command === 'init') await init(args);
  else if (command === 'setup' && !args.length) await setup();
  else if (command === 'stdio' && !args.length) await bridge();
  else if (command === '--help') console.log('zoma-ads-mcp [stdio | setup | init [--client claude|cursor|vscode] [--dry-run|--yes]]');
  else throw new Error('See zoma-ads-mcp --help');
} catch (e) { console.error(e instanceof SyntaxError ? 'Invalid JSON; no changes applied.' : e.message); process.exitCode = 1; }

'use strict';

// Checks the Codex plugin against the rules Codex's loader actually applies,
// because a manifest it silently ignores looks identical to one that works
// until someone tries to install it.
//
// Mirrored from openai/codex: manifest discovery order, the `./` prefix
// required on every manifest path, the default component locations, and the
// two accepted shapes of an MCP declarations file.

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MARKETPLACE = path.join(ROOT, '.agents/plugins/marketplace.json');

// codex: DISCOVERABLE_PLUGIN_MANIFEST_PATHS, after the root agent-plugins one.
const MANIFEST_PATHS = [
  '.codex-plugin/plugin.json',
  '.claude-plugin/plugin.json',
  '.cursor-plugin/plugin.json',
];

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

// --- marketplace ------------------------------------------------------------

assert.ok(fs.existsSync(MARKETPLACE), 'marketplace manifest must exist at .agents/plugins/marketplace.json');
const marketplace = read(MARKETPLACE);
assert.ok(marketplace.name, 'marketplace needs a name — it is the @suffix in `plugin add name@marketplace`');
assert.ok(Array.isArray(marketplace.plugins) && marketplace.plugins.length, 'marketplace lists no plugins');

// Sources resolve against the marketplace ROOT, not the manifest's directory.
for (const entry of marketplace.plugins) {
  assert.ok(entry.name, 'every marketplace entry needs a name');
  const source = typeof entry.source === 'string' ? entry.source : entry.source?.path;
  assert.ok(source, `${entry.name}: only local path sources are used here`);
  const pluginRoot = path.join(ROOT, source);
  assert.ok(fs.existsSync(pluginRoot), `${entry.name}: source ${source} does not exist`);

  const manifestRel = MANIFEST_PATHS.find((rel) => fs.existsSync(path.join(pluginRoot, rel)));
  assert.ok(manifestRel, `${entry.name}: no discoverable plugin manifest under ${source}`);
  checkPlugin(entry, pluginRoot, path.join(pluginRoot, manifestRel));
}

// --- the plugin itself ------------------------------------------------------

function checkPlugin(entry, pluginRoot, manifestPath) {
  const manifest = read(manifestPath);
  assert.strictEqual(manifest.name, entry.name,
    'the marketplace entry and the plugin manifest must agree on the name');
  assert.ok(manifest.description, `${entry.name}: manifest needs a description`);

  // Every declared path must start with "./" or the loader drops it with only
  // a log line. Missing keys fall back to the defaults below.
  const resolve = (field, value, fallback) => {
    if (value === undefined) return fallback;
    const list = Array.isArray(value) ? value : [value];
    return list.map((rel) => {
      assert.ok(typeof rel === 'string' && rel.startsWith('./') && rel !== './',
        `${entry.name}: ${field} path ${JSON.stringify(rel)} must start with "./" and not be "./"`);
      const abs = path.join(pluginRoot, rel.slice(2));
      assert.ok(fs.existsSync(abs), `${entry.name}: ${field} path ${rel} does not exist`);
      return abs;
    });
  };

  const skillRoots = resolve('skills', manifest.skills, [path.join(pluginRoot, 'skills')]);
  checkSkills(entry.name, skillRoots);

  if (manifest.mcpServers !== undefined && typeof manifest.mcpServers !== 'object') {
    const [mcpPath] = resolve('mcpServers', manifest.mcpServers, []);
    checkMcp(entry.name, pluginRoot, mcpPath);
  } else if (manifest.mcpServers === undefined) {
    const fallback = path.join(pluginRoot, '.mcp.json');
    if (fs.existsSync(fallback)) checkMcp(entry.name, pluginRoot, fallback);
  }
}

function checkSkills(name, roots) {
  let found = 0;
  for (const root of roots) {
    for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const skillFile = path.join(root, dir.name, 'SKILL.md');
      assert.ok(fs.existsSync(skillFile), `${name}: ${dir.name} has no SKILL.md`);
      const text = fs.readFileSync(skillFile, 'utf8');
      const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
      assert.ok(front, `${name}: ${dir.name}/SKILL.md needs YAML frontmatter`);
      const fields = Object.fromEntries(
        front[1].split('\n')
          .filter((line) => /^[a-z_]+:/.test(line))
          .map((line) => {
            const at = line.indexOf(':');
            return [line.slice(0, at), line.slice(at + 1).trim()];
          }));
      assert.strictEqual(fields.name, dir.name,
        `${name}: ${dir.name}/SKILL.md declares name ${fields.name}`);
      assert.ok(fields.description && fields.description.length > 40,
        `${name}: ${dir.name} needs a description saying when to use it`);
      assert.ok(text.length > front[0].length + 200, `${name}: ${dir.name} has no body`);
      found += 1;
    }
  }
  assert.ok(found > 0, `${name}: no skills found`);
}

function checkMcp(name, pluginRoot, file) {
  const parsed = read(file);
  // Codex accepts {"mcpServers": {...}} or a bare map of servers.
  const servers = parsed.mcpServers || parsed;
  const names = Object.keys(servers);
  assert.ok(names.length, `${name}: ${path.basename(file)} declares no servers`);

  for (const server of names) {
    const config = servers[server];
    if (!config.command) continue;  // an http server has nothing local to check
    // Relative cwd resolves against the plugin root; argv is left alone, so
    // script paths have to be relative to that cwd.
    const cwd = path.join(pluginRoot, config.cwd || '.');
    assert.ok(cwd === pluginRoot || cwd.startsWith(pluginRoot + path.sep),
      `${name}: ${server} cwd must stay inside the plugin`);
    for (const arg of config.args || []) {
      if (arg.startsWith('-')) continue;
      assert.ok(fs.existsSync(path.join(cwd, arg)),
        `${name}: ${server} argument ${arg} does not resolve under its cwd`);
    }
    for (const env of config.env_vars || []) {
      assert.ok(/^[A-Z][A-Z0-9_]*$/.test(env),
        `${name}: ${server} env_vars entry ${env} is not an environment variable name`);
    }
    assert.ok(!JSON.stringify(config).match(/sk-|Bearer\s+\S|token"\s*:\s*"\S/i),
      `${name}: ${server} looks like it carries a credential; use env_vars`);
  }
}

console.log('codex plugin tests passed');

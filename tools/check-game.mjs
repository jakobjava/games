import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSimulation } from '../src/engine/sim.js';

const FORBIDDEN = ['Math.random', 'Date.now', 'performance.now', 'document.', 'window.', 'console.log'];
const COUNTS = [1, 2, 4, 8];
const DIFFICULTIES = ['easy', 'normal', 'hard'];
const MAX_VIEW_BYTES = 4096;
const MAX_AVERAGE_VIEW_BYTES = 2048;
const DEFAULT_SEED = 12345;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function deepEqual(first, second) {
  if (first === second) return true;
  if (typeof first !== typeof second || first === null || second === null || typeof first !== 'object') return false;
  if (Array.isArray(first) !== Array.isArray(second)) return false;
  if (Array.isArray(first)) return first.length === second.length && first.every((value, index) => deepEqual(value, second[index]));
  const keys = Object.keys(first); const plain = Object.getPrototypeOf(first) === Object.prototype || Object.getPrototypeOf(first) === null;
  return plain && keys.length === Object.keys(second).length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(second, key) && deepEqual(first[key], second[key]));
}

function errorMessage(error) {
  return error && error.message ? error.message : String(error);
}

function parseArgs(args) {
  let id = null;
  let seed = DEFAULT_SEED;
  const usage = 'usage: node tools/check-game.mjs <id> [--seed n]';
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--seed' || arg.startsWith('--seed=')) {
      const value = arg === '--seed' ? args[index + 1] : arg.slice(7);
      if (arg === '--seed') index += 1;
      if (value === undefined || value === '' || !Number.isFinite(Number(value))) {
        return { id, seed, error: usage };
      }
      seed = Number(value);
    } else if (arg.startsWith('--')) {
      return { id, seed, error: `unknown option ${arg}` };
    } else if (id === null) {
      id = arg;
    } else {
      return { id, seed, error: `unexpected argument ${arg}` };
    }
  }
  return { id, seed, error: id === null ? usage : null };
}

function checkRange(block, label, lowest, highest, errors) {
  if (!isPlainObject(block)) {
    errors.push(`metadata: ${label} must be an object with min and max`);
  } else if (!Number.isInteger(block.min) || !Number.isInteger(block.max)) {
    errors.push(`metadata: ${label}.min and ${label}.max must be integers`);
  } else if (block.min < lowest || block.max > highest || block.min > block.max) {
    errors.push(`metadata: ${label} must satisfy ${lowest} <= min <= max <= ${highest}`);
  }
}

function validateMetadata(game, id) {
  const errors = [];
  if (!isPlainObject(game)) return ['metadata: default export must be an object'];

  if (!isNonEmptyString(game.id)) {
    errors.push('metadata: id must be a non-empty string');
  } else {
    if (game.id !== id) errors.push(`metadata: id "${game.id}" must equal the folder name "${id}"`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.id)) {
      errors.push('metadata: id must be lowercase letters, digits and dashes');
    }
  }
  if (!isNonEmptyString(game.title)) errors.push('metadata: title must be a non-empty string');
  if (!isNonEmptyString(game.tagline) || game.tagline.includes('\n')) {
    errors.push('metadata: tagline must be a non-empty one-line string');
  }

  let modesValid = false;
  if (!Array.isArray(game.modes) || game.modes.length === 0) {
    errors.push('metadata: modes must be a non-empty array');
  } else {
    modesValid = true;
    const seen = new Set();
    for (const mode of game.modes) {
      if (mode !== 'ffa' && mode !== 'teams') {
        errors.push(`metadata: unknown mode "${mode}"`);
        modesValid = false;
      }
      if (seen.has(mode)) {
        errors.push(`metadata: duplicate mode "${mode}"`);
        modesValid = false;
      }
      seen.add(mode);
    }
  }

  checkRange(game.players, 'players', 1, 8, errors);
  if (modesValid && game.modes.includes('teams') && game.teams === undefined) {
    errors.push('metadata: teams is required when modes includes teams');
  } else if (game.teams !== undefined) {
    checkRange(game.teams, 'teams', 2, 4, errors);
  }

  if (typeof game.roundSeconds !== 'number' || !Number.isFinite(game.roundSeconds) || game.roundSeconds <= 0) {
    errors.push('metadata: roundSeconds must be a positive number');
  }
  if (game.kind !== 'simple' && game.kind !== 'skill') {
    errors.push('metadata: kind must be "simple" or "skill"');
  }
  if (game.dimension !== '2d' && game.dimension !== '3d') {
    errors.push('metadata: dimension must be "2d" or "3d"');
  }
  if (game.camera !== 'fixed' && game.camera !== 'follow') {
    errors.push('metadata: camera must be "fixed" or "follow"');
  }
  if (!Array.isArray(game.controls) || game.controls.length === 0) {
    errors.push('metadata: controls must be a non-empty array');
  } else {
    for (const control of game.controls) {
      if (!isPlainObject(control) || !isNonEmptyString(control.input) || !isNonEmptyString(control.label)) errors.push('metadata: each control needs non-empty input and label strings');
    }
  }
  if (game.dimension !== undefined && game.dimension !== '2d' && game.dimension !== '3d') {
    errors.push('metadata: dimension must be "2d" or "3d" when present');
  }
  if (game.firstPerson !== undefined && typeof game.firstPerson !== 'boolean') {
    errors.push('metadata: firstPerson must be a boolean when present');
  }
  if (game.netRate !== undefined
    && (typeof game.netRate !== 'number' || !Number.isFinite(game.netRate)
      || game.netRate < 20 || game.netRate > 30)) {
    errors.push('metadata: netRate must be between 20 and 30 when present');
  }
  if (game.lagCompensation !== undefined && typeof game.lagCompensation !== 'boolean') {
    errors.push('metadata: lagCompensation must be a boolean when present');
  } else if (game.lagCompensation === true && typeof game.history !== 'function') {
    errors.push('metadata: history must be a function when lagCompensation is true');
  }
  if (typeof game.showdown !== 'boolean') errors.push('metadata: showdown must be a boolean');
  if (game.onLeave !== 'bot' && game.onLeave !== 'remove') errors.push('metadata: onLeave must be "bot" or "remove"');
  if (!Array.isArray(game.entities) || game.entities.some((name) => !isNonEmptyString(name))) {
    errors.push('metadata: entities must be an array of non-empty strings');
  }
  for (const name of ['setup', 'step', 'bot', 'isOver', 'results', 'render']) {
    if (typeof game[name] !== 'function') errors.push(`metadata: ${name} must be a function`);
  }
  for (const name of ['view', 'onEvent', 'predictSelf', 'history', 'setup3d', 'dispose3d']) {
    if (game[name] !== undefined && typeof game[name] !== 'function') {
      errors.push(`metadata: ${name} must be a function when present`);
    }
  }
  return errors;
}

function scanFolder(dir, shownDir, errors) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    errors.push(`source: cannot read ${shownDir}: ${errorMessage(error)}`);
    return;
  }
  entries.sort((first, second) => first.name.localeCompare(second.name));
  for (const entry of entries) {
    const shown = `${shownDir}/${entry.name}`;
    if (entry.isDirectory()) {
      scanFolder(path.join(dir, entry.name), shown, errors);
    } else if (entry.isFile() && /\.(js|mjs)$/.test(entry.name)) {
      let source;
      try {
        source = fs.readFileSync(path.join(dir, entry.name), 'utf8');
      } catch (error) {
        errors.push(`source: cannot read ${shown}: ${errorMessage(error)}`);
        continue;
      }
      for (const pattern of FORBIDDEN) {
        if (source.includes(pattern)) errors.push(`source: ${shown} contains forbidden ${pattern}`);
      }
    }
  }
}
function buildParticipants(count, mode) {
  const players = Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Bot ${index + 1}`,
    slot: index,
    team: mode === 'teams' ? `t${index % 2}` : null,
    isBot: true,
    difficulty: DIFFICULTIES[index % DIFFICULTIES.length],
  }));
  const teams = mode === 'teams' ? [0, 1].map((index) => ({
    id: `t${index}`, name: `Team ${index + 1}`, colorIndex: index,
    members: players.filter((player) => player.team === `t${index}`).map((player) => player.id),
  })) : [];
  return { players, teams };
}

function validateRanking(ranking, expectedIds, field, label, errors) {
  if (!Array.isArray(ranking)) {
    errors.push(`${label}: ${field} must be an array of groups`);
    return;
  }
  const expected = new Set(expectedIds);
  const counts = new Map();
  for (const group of ranking) {
    if (!Array.isArray(group) || group.length === 0) {
      errors.push(`${label}: ${field} groups must be non-empty arrays`);
      continue;
    }
    for (const entry of group) {
      if (typeof entry !== 'string' || !expected.has(entry)) {
        errors.push(`${label}: ${field} contains unknown id "${entry}"`);
      }
      counts.set(entry, (counts.get(entry) || 0) + 1);
    }
  }
  for (const [entry, count] of counts) if (count > 1) errors.push(`${label}: ${field} contains "${entry}" more than once`);
  for (const entry of expected) {
    if (!counts.has(entry)) errors.push(`${label}: ${field} is missing "${entry}"`);
  }
}

function validateResults(output, run, label, errors) {
  if (!isPlainObject(output)) {
    errors.push(`${label}: results must be an object`);
    return;
  }
  validateRanking(output.ranking, run.players.map((player) => player.id), 'ranking', label, errors);
  if (run.mode === 'teams') {
    if (output.teamRanking === undefined) {
      errors.push(`${label}: teamRanking is required in teams mode`);
    } else {
      validateRanking(output.teamRanking, run.teams.map((team) => team.id), 'teamRanking', label, errors);
    }
  }
  if (output.bonus !== undefined) {
    if (!isPlainObject(output.bonus)) {
      errors.push(`${label}: bonus must be an object`);
    } else {
      const known = new Set(run.players.map((player) => player.id));
      for (const [playerId, value] of Object.entries(output.bonus)) {
        if (!known.has(playerId)) errors.push(`${label}: bonus has unknown player "${playerId}"`);
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 20) errors.push(`${label}: bonus for "${playerId}" must be between 0 and 20`);
      }
    }
  }
  if (output.highlights !== undefined) {
    if (!Array.isArray(output.highlights)) {
      errors.push(`${label}: highlights must be an array`);
    } else {
      if (output.highlights.length > 3) errors.push(`${label}: highlights has more than 3 lines`);
      for (const line of output.highlights) if (typeof line !== 'string') errors.push(`${label}: highlights must be strings`);
    }
  }
}

function runRound(game, run, detailed) {
  const errors = [];
  const label = `${run.mode} with ${run.count} players`;
  const { players, teams } = buildParticipants(run.count, run.mode);
  const fullRun = { ...run, players, teams };
  const viewSizes = [];
  let stepMsTotal = 0;
  let stepCount = 0;
  let sim = null;

  function checkStateAndView() {
    let serialized;
    try {
      serialized = JSON.stringify(sim.state);
    } catch (error) {
      errors.push(`${label}: state is not JSON-safe (${errorMessage(error)})`);
      return;
    }
    if (serialized === undefined) {
      errors.push(`${label}: state is not JSON-safe`);
    } else if (!deepEqual(JSON.parse(serialized), sim.state)) {
      errors.push(`${label}: state does not survive a JSON round trip`);
    }
    let viewJson;
    try {
      viewJson = JSON.stringify(sim.view());
    } catch (error) {
      errors.push(`${label}: view threw (${errorMessage(error)})`);
      return;
    }
    if (viewJson === undefined) {
      errors.push(`${label}: view must produce JSON data`);
      return;
    }
    const bytes = Buffer.byteLength(viewJson, 'utf8');
    viewSizes.push(bytes);
    if (bytes > MAX_VIEW_BYTES) errors.push(`${label}: view is ${bytes} bytes, over the 4096 byte limit`);
  }

  try {
    sim = createSimulation(game, {
      players, teams, mode: run.mode, seed: run.seed, settings: {},
    });
    if (detailed) checkStateAndView();
    const maxTicks = Math.ceil(game.roundSeconds * 1.5 * 60);
    let over = sim.isOver();
    while (!over && sim.tick < maxTicks && errors.length === 0) {
      const startedAt = performance.now();
      sim.step({});
      stepMsTotal += performance.now() - startedAt;
      stepCount += 1;
      if (detailed && sim.tick % 60 === 0) checkStateAndView();
      over = sim.isOver();
    }
    if (!over && errors.length === 0) {
      errors.push(`${label}: round did not end within ${game.roundSeconds * 1.5} simulated seconds`);
    } else if (over && detailed && errors.length === 0) {
      if (sim.tick % 60 !== 0) checkStateAndView();
      if (errors.length === 0) {
        const average = viewSizes.reduce((total, size) => total + size, 0) / Math.max(1, viewSizes.length);
        if (average > MAX_AVERAGE_VIEW_BYTES) {
          errors.push(`${label}: view averages ${Math.round(average)} bytes, over the 2048 byte limit`);
        }
        validateResults(sim.results(), fullRun, label, errors);
      }
    }
  } catch (error) {
    errors.push(`${label}: threw ${errorMessage(error)}`);
  }

  let finalStateJson;
  try {
    finalStateJson = sim ? JSON.stringify(sim.state) : undefined;
  } catch (error) {
    finalStateJson = `unstringifiable: ${errorMessage(error)}`;
  }
  return {
    errors, seconds: sim ? sim.time : 0, finalStateJson,
    averageView: viewSizes.length ? viewSizes.reduce((total, size) => total + size, 0) / viewSizes.length : 0,
    maxView: viewSizes.length ? Math.max(...viewSizes) : 0,
    averageStepMs: stepCount ? stepMsTotal / stepCount : 0,
  };
}

async function checkGame(id, seed) {
  const errors = [];
  const lines = [];
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const gameDir = path.join(rootDir, 'games', id);
  const gamePath = path.join(gameDir, 'game.js');

  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
    return { errors: [`id "${id}" must be a folder name with lowercase letters, digits and dashes`], lines };
  }
  if (!fs.existsSync(gamePath)) return { errors: [`games/${id}/game.js is missing`], lines };
  if (!fs.existsSync(path.join(gameDir, 'README.md'))) errors.push(`games/${id}/README.md is missing`);
  scanFolder(gameDir, `games/${id}`, errors);

  let game;
  try {
    game = (await import(pathToFileURL(gamePath).href)).default;
  } catch (error) {
    errors.push(`loading games/${id}/game.js threw ${errorMessage(error)}`);
    return { errors, lines };
  }

  const metadataErrors = validateMetadata(game, id);
  errors.push(...metadataErrors);
  if (metadataErrors.length > 0) return { errors, lines };

  const counts = [...new Set(COUNTS.map((count) => Math.min(game.players.max, Math.max(game.players.min, count))))];
  for (const mode of game.modes) {
    for (const count of counts) {
      const run = { mode, count, seed };
      const label = `${mode} with ${count} players`;
      const first = runRound(game, run, true);
      if (first.errors.length > 0) {
        errors.push(...first.errors);
        continue;
      }
      const second = runRound(game, run, false);
      if (second.errors.length > 0) {
        errors.push(`${label}: determinism run failed (${second.errors[0]})`);
      } else if (second.finalStateJson !== first.finalStateJson) {
        errors.push(`${label}: two runs with the same seed ended in different final states`);
      } else {
        lines.push(
          `${mode} ${count} players: ${first.seconds.toFixed(2)}s simulated, `
          + `view avg ${Math.round(first.averageView)} B max ${first.maxView} B, `
          + `step avg ${first.averageStepMs.toFixed(2)} ms`,
        );
      }
    }
  }
  return { errors, lines };
}

const parsed = parseArgs(process.argv.slice(2));
if (parsed.error) {
  process.stderr.write(`FAIL: ${parsed.error}\n`);
  process.exitCode = 1;
} else {
  try {
    const outcome = await checkGame(parsed.id, parsed.seed);
    if (outcome.errors.length > 0) {
      for (const problem of outcome.errors) process.stderr.write(`FAIL: ${problem}\n`);
      process.exitCode = 1;
    } else {
      for (const line of outcome.lines) process.stdout.write(`${line}\n`);
      process.stdout.write(`PASS ${parsed.id}\n`);
      process.exitCode = 0;
    }
  } catch (error) {
    process.stderr.write(`FAIL: ${errorMessage(error)}\n`);
    process.exitCode = 1;
  }
}

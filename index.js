/**
 * tamagotchi-pet - LocalCode terminal pet plugin
 *
 * Install from the LocalCode repo root:
 *   /plugin install examples/plugins/tamagotchi-pet
 *
 * Open:
 *   /pet
 *
 * Optional core hook:
 *   This plugin works without core changes for /pet, shop and games.
 *   To earn coins automatically for every normal LocalCode prompt, apply the
 *   hook patch/script shipped with this plugin. The hook is used only when
 *   registry.onUserPrompt exists, so this file stays backward compatible.
 */

const fs = require('fs')
const path = require('path')
const os = require('os')

const DATA_DIR = path.join(os.homedir(), '.localcode', 'pet')
const STATE_FILE = path.join(DATA_DIR, 'state.json')

const MAX_LOG = 8
const MIN_STAT = 10 // the pet can never die or reach a hard failure state

const FOOD_ITEMS = {
  snack: { label: 'Snack', cost: 8, hunger: 18, energy: 2, fun: 0, bond: 1 },
  ramen: { label: 'Ramen', cost: 18, hunger: 42, energy: 6, fun: 1, bond: 2 },
  coffee: { label: 'Code Coffee', cost: 14, hunger: 6, energy: 28, fun: 0, bond: 1 },
}

const TOY_ITEMS = {
  ball: { label: 'Debug Ball', cost: 12, fun: 22, energy: -5, bond: 1 },
  duck: { label: 'Rubber Duck', cost: 16, fun: 28, energy: -3, bond: 2 },
  keyboard: { label: 'Tiny Keyboard', cost: 26, fun: 42, energy: -8, bond: 3 },
}

const CODE_WORDS = [
  'array', 'async', 'branch', 'commit', 'plugin', 'render', 'module', 'prompt',
  'token', 'diff', 'merge', 'local', 'agent', 'binary', 'cache', 'object',
]

const FRAMES = [
` /\\_/\\
( o.o )
 > ^ <`,
` /\\_/\\
( -.- ) z
 > ^ <`,
` /\\_/\\
( ^.^ )
 /|_|\\`,
` /\\_/\\
( o.o )
 < ^ >`,
]

function now() {
  return Date.now()
}

function clamp(value, min = MIN_STAT, max = 100) {
  const n = Number(value)
  if (!Number.isFinite(n)) return min
  return Math.max(min, Math.min(max, Math.round(n)))
}

function defaultState() {
  return {
    version: 1,
    name: 'Byte',
    createdAt: now(),
    lastSeen: now(),
    lastReward: null,
    coins: 20,
    totalPrompts: 0,
    hunger: 82,
    fun: 78,
    energy: 76,
    bond: 0,
    frame: 0,
    inventory: {
      snack: 1,
      ramen: 0,
      coffee: 0,
      ball: 1,
      duck: 0,
      keyboard: 0,
    },
    activeGame: null,
    log: ['Welcome! Type /pet help for commands.'],
  }
}

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

function mergeState(input) {
  const base = defaultState()
  const state = Object.assign({}, base, input || {})
  state.inventory = Object.assign({}, base.inventory, (input && input.inventory) || {})
  state.log = Array.isArray(state.log) ? state.log.slice(-MAX_LOG) : []
  state.hunger = clamp(state.hunger)
  state.fun = clamp(state.fun)
  state.energy = clamp(state.energy)
  state.bond = Math.max(0, Math.round(Number(state.bond) || 0))
  state.coins = Math.max(0, Math.round(Number(state.coins) || 0))
  state.totalPrompts = Math.max(0, Math.round(Number(state.totalPrompts) || 0))
  state.frame = Math.max(0, Math.round(Number(state.frame) || 0))
  state.lastSeen = Number(state.lastSeen) || now()
  if (typeof state.name !== 'string' || !state.name.trim()) state.name = base.name
  return state
}

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8')
    return mergeState(JSON.parse(raw))
  } catch {
    return defaultState()
  }
}

function saveState(state) {
  ensureDir()
  fs.writeFileSync(STATE_FILE, JSON.stringify(mergeState(state), null, 2), 'utf8')
}

function log(state, message) {
  state.log = [message, ...(Array.isArray(state.log) ? state.log : [])].slice(0, MAX_LOG)
}

function tickFrame(state) {
  state.frame = (Number(state.frame) || 0) + 1
}

function applyTime(state) {
  const t = now()
  const elapsedHours = Math.floor(Math.max(0, t - Number(state.lastSeen || t)) / 3600000)
  if (elapsedHours > 0) {
    state.hunger = clamp(state.hunger - Math.min(24, elapsedHours * 2))
    state.fun = clamp(state.fun - Math.min(22, elapsedHours * 2))
    state.energy = clamp(state.energy - Math.min(18, elapsedHours))
  }
  state.lastSeen = t
  return state
}

function update(mutator) {
  const state = applyTime(loadState())
  const result = mutator(state) || null
  saveState(state)
  return { state, result }
}

function earnForPrompt(input, options) {
  const text = String(input || '').trim()
  if (!text || text.startsWith('/')) return 0

  const base = options && options.queued ? 2 : 3
  const lengthBonus = Math.min(7, Math.floor(text.length / 70))
  const earned = base + lengthBonus

  update((state) => {
    state.coins += earned
    state.totalPrompts += 1
    state.bond += 1
    state.hunger = clamp(state.hunger - 1)
    state.fun = clamp(state.fun - 1)
    state.energy = clamp(state.energy - 1)
    state.lastReward = {
      coins: earned,
      at: new Date().toISOString(),
      preview: text.slice(0, 80),
    }
    tickFrame(state)
    log(state, `+${earned} coins for coding prompt #${state.totalPrompts}.`)
  })
  return earned
}

function bar(value) {
  const filled = Math.round(clamp(value, 0, 100) / 10)
  return '[' + '#'.repeat(filled) + '-'.repeat(10 - filled) + `] ${String(clamp(value, 0, 100)).padStart(3)}%`
}

function mood(state) {
  if (state.hunger <= 28) return 'hungry but safe'
  if (state.fun <= 28) return 'bored but safe'
  if (state.energy <= 28) return 'sleepy but safe'
  if (state.bond >= 80) return 'best coding buddy'
  if (state.bond >= 30) return 'happy'
  return 'curious'
}

function invLine(state) {
  const inv = state.inventory || {}
  const entries = [
    ['snack', 'snack'], ['ramen', 'ramen'], ['coffee', 'coffee'],
    ['ball', 'ball'], ['duck', 'duck'], ['keyboard', 'keyboard'],
  ]
    .map(([key, label]) => `${label}:${Number(inv[key] || 0)}`)
    .join('  ')
  return entries
}

function renderPet(state) {
  const frame = FRAMES[state.frame % FRAMES.length]
  const last = state.lastReward
    ? `last work reward: +${state.lastReward.coins} coins`
    : 'last work reward: none yet'

  return [
    frame,
    '',
    `${state.name} - ${mood(state)}`,
    `coins: ${state.coins}   prompts: ${state.totalPrompts}   bond: ${state.bond}`,
    `hunger ${bar(state.hunger)}`,
    `fun    ${bar(state.fun)}`,
    `energy ${bar(state.energy)}`,
    `inventory: ${invLine(state)}`,
    last,
    '',
    'Commands:',
    '  /pet help                  Show all commands',
    '  /pet shop                  Show shop',
    '  /pet buy <item>            Buy food or toys',
    '  /pet feed [item]           Feed snack, ramen or coffee',
    '  /pet toy [item]            Use ball, duck or keyboard',
    '  /pet play                  Show mini games',
    '  /pet rest                  Let pet rest',
  ].join('\n')
}

function renderHelp() {
  return [
    'LocalCode Tamagotchi',
    '',
    'Your pet cannot die. Hunger, fun and energy never drop below a safe floor.',
    'With the optional LocalCode prompt hook installed, every normal prompt earns coins automatically.',
    '',
    'Care:',
    '  /pet                       Open pet',
    '  /pet name <name>           Rename pet',
    '  /pet shop                  Shop items',
    '  /pet buy snack             Buy Snack for 8 coins',
    '  /pet buy ramen             Buy Ramen for 18 coins',
    '  /pet buy coffee            Buy Code Coffee for 14 coins',
    '  /pet buy ball              Buy Debug Ball for 12 coins',
    '  /pet buy duck              Buy Rubber Duck for 16 coins',
    '  /pet buy keyboard          Buy Tiny Keyboard for 26 coins',
    '  /pet feed [snack|ramen|coffee]',
    '  /pet toy [ball|duck|keyboard]',
    '  /pet rest',
    '',
    'Mini games:',
    '  /pet play guess <1-5>      Guess the number',
    '  /pet play rps <move>       rock, paper or scissors',
    '  /pet play code             Start a scrambled word game',
    '  /pet play code <answer>    Solve the word game',
    '  /pet play memory           Start a memory sequence',
    '  /pet play memory <answer>  Solve it, e.g. ACDB',
    '',
    'Admin:',
    '  /pet reset --yes           Reset pet state',
    `  state file: ${STATE_FILE}`,
  ].join('\n')
}

function renderShop() {
  const foods = Object.entries(FOOD_ITEMS).map(([id, x]) => {
    return `  ${id.padEnd(8)} ${String(x.cost).padStart(2)} coins  hunger +${x.hunger}, energy +${x.energy}`
  })
  const toys = Object.entries(TOY_ITEMS).map(([id, x]) => {
    return `  ${id.padEnd(8)} ${String(x.cost).padStart(2)} coins  fun +${x.fun}, energy ${x.energy}`
  })
  return ['Shop', '', 'Food:', ...foods, '', 'Toys:', ...toys, '', 'Buy with: /pet buy <item>'].join('\n')
}

function buyItem(id) {
  const item = FOOD_ITEMS[id] || TOY_ITEMS[id]
  if (!item) return { ok: false, message: `Unknown item "${id}". Type /pet shop.` }
  return update((state) => {
    if (state.coins < item.cost) {
      return { ok: false, message: `Not enough coins. ${item.label} costs ${item.cost}, you have ${state.coins}.` }
    }
    state.coins -= item.cost
    state.inventory[id] = Number(state.inventory[id] || 0) + 1
    tickFrame(state)
    log(state, `Bought ${item.label} for ${item.cost} coins.`)
    return { ok: true, message: `Bought ${item.label}. Inventory: ${id}:${state.inventory[id]}.` }
  }).result
}

function firstAvailable(state, ids) {
  return ids.find((id) => Number(state.inventory[id] || 0) > 0) || ids[0]
}

function useFood(preferred) {
  return update((state) => {
    const id = preferred || firstAvailable(state, Object.keys(FOOD_ITEMS))
    const item = FOOD_ITEMS[id]
    if (!item) return { ok: false, message: `Unknown food "${id}".` }
    if (Number(state.inventory[id] || 0) <= 0) {
      return { ok: false, message: `No ${item.label} in inventory. Buy one with /pet buy ${id}.` }
    }
    state.inventory[id] -= 1
    state.hunger = clamp(state.hunger + item.hunger)
    state.energy = clamp(state.energy + item.energy)
    state.fun = clamp(state.fun + item.fun)
    state.bond += item.bond
    tickFrame(state)
    log(state, `${state.name} enjoyed ${item.label}.`)
    return { ok: true, message: `${state.name} ate ${item.label}. Hunger is now ${state.hunger}%.` }
  }).result
}

function useToy(preferred) {
  return update((state) => {
    const id = preferred || firstAvailable(state, Object.keys(TOY_ITEMS))
    const item = TOY_ITEMS[id]
    if (!item) return { ok: false, message: `Unknown toy "${id}".` }
    if (Number(state.inventory[id] || 0) <= 0) {
      return { ok: false, message: `No ${item.label} in inventory. Buy one with /pet buy ${id}.` }
    }
    state.fun = clamp(state.fun + item.fun)
    state.energy = clamp(state.energy + item.energy)
    state.bond += item.bond
    tickFrame(state)
    log(state, `${state.name} played with ${item.label}.`)
    return { ok: true, message: `${state.name} played with ${item.label}. Fun is now ${state.fun}%.` }
  }).result
}

function restPet() {
  return update((state) => {
    state.energy = clamp(state.energy + 32)
    state.fun = clamp(state.fun - 2)
    state.bond += 1
    tickFrame(state)
    log(state, `${state.name} took a safe power nap.`)
    return { ok: true, message: `${state.name} rested. Energy is now ${state.energy}%.` }
  }).result
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

function shuffleWord(word) {
  const chars = word.split('')
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(0, i)
    const tmp = chars[i]
    chars[i] = chars[j]
    chars[j] = tmp
  }
  const shuffled = chars.join('')
  return shuffled === word ? chars.reverse().join('') : shuffled
}

function playGuess(arg) {
  const guess = Number(arg)
  if (!Number.isInteger(guess) || guess < 1 || guess > 5) {
    return { ok: false, message: 'Usage: /pet play guess <1-5>' }
  }
  const target = randomInt(1, 5)
  return update((state) => {
    const won = guess === target
    const coins = won ? 12 : 2
    state.coins += coins
    state.fun = clamp(state.fun + (won ? 14 : 5))
    state.energy = clamp(state.energy - 2)
    state.bond += won ? 3 : 1
    tickFrame(state)
    log(state, won ? `Guess game won: +${coins} coins.` : `Guess was ${guess}; target was ${target}. +${coins} coins.`)
    return { ok: true, message: won ? `Correct! It was ${target}. +${coins} coins.` : `Not quite. It was ${target}. Consolation: +${coins} coins.` }
  }).result
}

function playRps(arg) {
  const move = String(arg || '').toLowerCase()
  const moves = ['rock', 'paper', 'scissors']
  if (!moves.includes(move)) {
    return { ok: false, message: 'Usage: /pet play rps <rock|paper|scissors>' }
  }
  const pet = moves[randomInt(0, moves.length - 1)]
  const wins = (move === 'rock' && pet === 'scissors') || (move === 'paper' && pet === 'rock') || (move === 'scissors' && pet === 'paper')
  const draw = move === pet
  return update((state) => {
    const coins = wins ? 10 : draw ? 4 : 1
    state.coins += coins
    state.fun = clamp(state.fun + (wins ? 12 : draw ? 7 : 4))
    state.energy = clamp(state.energy - 2)
    state.bond += wins ? 2 : 1
    tickFrame(state)
    log(state, `RPS: you=${move}, pet=${pet}, +${coins} coins.`)
    return { ok: true, message: `${wins ? 'You win' : draw ? 'Draw' : 'Pet wins'}! Pet chose ${pet}. +${coins} coins.` }
  }).result
}

function startCodeGame() {
  return update((state) => {
    const answer = CODE_WORDS[randomInt(0, CODE_WORDS.length - 1)]
    const scrambled = shuffleWord(answer)
    state.activeGame = { type: 'code', answer, prompt: scrambled }
    tickFrame(state)
    log(state, `Started code game: ${scrambled}.`)
    return { ok: true, message: `Unscramble this coding word: ${scrambled}\nAnswer with: /pet play code <word>` }
  }).result
}

function solveCodeGame(answer) {
  return update((state) => {
    if (!state.activeGame || state.activeGame.type !== 'code') {
      return { ok: false, message: 'No active code game. Start one with /pet play code.' }
    }
    const expected = String(state.activeGame.answer || '').toLowerCase()
    const actual = String(answer || '').trim().toLowerCase()
    if (!actual) return { ok: false, message: 'Usage: /pet play code <answer>' }
    const won = actual === expected
    const coins = won ? 15 : 2
    state.coins += coins
    state.fun = clamp(state.fun + (won ? 16 : 4))
    state.energy = clamp(state.energy - 3)
    state.bond += won ? 3 : 1
    tickFrame(state)
    log(state, won ? `Code game solved: ${expected}. +${coins} coins.` : `Code game answer was ${expected}. +${coins} coins.`)
    state.activeGame = null
    return { ok: true, message: won ? `Correct: ${expected}! +${coins} coins.` : `Wrong, it was ${expected}. +${coins} coins for trying.` }
  }).result
}

function startMemoryGame() {
  return update((state) => {
    const alphabet = ['A', 'B', 'C', 'D']
    const length = Math.min(8, 4 + Math.floor(state.bond / 30))
    const seq = Array.from({ length }, () => alphabet[randomInt(0, alphabet.length - 1)]).join('')
    state.activeGame = { type: 'memory', answer: seq, prompt: seq }
    tickFrame(state)
    log(state, `Started memory game: ${seq}.`)
    return { ok: true, message: `Remember this sequence: ${seq}\nAnswer with: /pet play memory ${seq}` }
  }).result
}

function solveMemoryGame(answer) {
  return update((state) => {
    if (!state.activeGame || state.activeGame.type !== 'memory') {
      return { ok: false, message: 'No active memory game. Start one with /pet play memory.' }
    }
    const expected = String(state.activeGame.answer || '').replace(/\s+/g, '').toUpperCase()
    const actual = String(answer || '').replace(/\s+/g, '').toUpperCase()
    if (!actual) return { ok: false, message: 'Usage: /pet play memory <sequence>' }
    const won = actual === expected
    const coins = won ? 18 : 2
    state.coins += coins
    state.fun = clamp(state.fun + (won ? 18 : 4))
    state.energy = clamp(state.energy - 4)
    state.bond += won ? 4 : 1
    tickFrame(state)
    log(state, won ? `Memory solved: +${coins} coins.` : `Memory answer was ${expected}. +${coins} coins.`)
    state.activeGame = null
    return { ok: true, message: won ? `Perfect memory! +${coins} coins.` : `Not quite. Sequence was ${expected}. +${coins} coins for trying.` }
  }).result
}

function renderPlayHelp() {
  return [
    'Mini games',
    '',
    '  /pet play guess <1-5>      Instant number guess',
    '  /pet play rps <move>       rock, paper or scissors',
    '  /pet play code             Start scrambled word game',
    '  /pet play code <answer>    Solve scrambled word game',
    '  /pet play memory           Start memory sequence',
    '  /pet play memory <answer>  Solve memory sequence',
    '',
    'Games always give at least a small reward, even when you miss.',
  ].join('\n')
}

function handlePlay(parts) {
  const game = String(parts.shift() || '').toLowerCase()
  if (!game) return { ok: true, message: renderPlayHelp() }
  if (game === 'guess') return playGuess(parts[0])
  if (game === 'rps') return playRps(parts[0])
  if (game === 'code') {
    if (parts.length === 0) return startCodeGame()
    return solveCodeGame(parts.join(' '))
  }
  if (game === 'memory') {
    if (parts.length === 0) return startMemoryGame()
    return solveMemoryGame(parts.join(''))
  }
  return { ok: false, message: `Unknown mini game "${game}". Type /pet play.` }
}

function commandResult(result, title) {
  if (!result) {
    const state = update((s) => { tickFrame(s) }).state
    return { type: 'command', title: title || 'pet', content: renderPet(state) }
  }
  return {
    type: result.ok === false ? 'error' : 'command',
    title: title || 'pet',
    content: result.message || String(result),
  }
}

async function handlePetCommand(args) {
  const raw = String(args || '').trim()
  if (!raw) {
    const state = update((s) => { tickFrame(s) }).state
    return { type: 'command', title: 'pet', content: renderPet(state) }
  }

  const parts = raw.split(/\s+/)
  const action = String(parts.shift() || '').toLowerCase()

  if (action === 'help') return { type: 'command', title: 'pet help', content: renderHelp() }
  if (action === 'shop') return { type: 'command', title: 'pet shop', content: renderShop() }
  if (action === 'play') return commandResult(handlePlay(parts), 'pet games')
  if (action === 'buy') return commandResult(buyItem(String(parts[0] || '').toLowerCase()), 'pet shop')
  if (action === 'feed') return commandResult(useFood(parts[0] && String(parts[0]).toLowerCase()), 'pet feed')
  if (action === 'toy' || action === 'use') return commandResult(useToy(parts[0] && String(parts[0]).toLowerCase()), 'pet toy')
  if (action === 'rest' || action === 'sleep') return commandResult(restPet(), 'pet rest')

  if (action === 'name') {
    const name = parts.join(' ').trim().slice(0, 24)
    if (!name) return { type: 'error', content: 'Usage: /pet name <name>' }
    const result = update((state) => {
      state.name = name
      state.bond += 1
      tickFrame(state)
      log(state, `Renamed pet to ${name}.`)
      return { ok: true, message: `Pet renamed to ${name}.` }
    }).result
    return commandResult(result, 'pet name')
  }

  if (action === 'stats' || action === 'status') {
    const state = update((s) => { tickFrame(s) }).state
    return { type: 'command', title: 'pet status', content: renderPet(state) + '\n\nRecent log:\n  ' + state.log.join('\n  ') }
  }

  if (action === 'reward') {
    // Manual fallback for installations without the core prompt hook.
    const earned = earnForPrompt(parts.join(' ') || 'manual pet reward', { queued: false })
    return commandResult({ ok: true, message: `Manual work reward: +${earned} coins.` }, 'pet reward')
  }

  if (action === 'reset') {
    if (parts[0] !== '--yes') return { type: 'error', content: 'This resets your pet. Use: /pet reset --yes' }
    ensureDir()
    fs.writeFileSync(STATE_FILE, JSON.stringify(defaultState(), null, 2), 'utf8')
    return { type: 'done', content: 'Pet state reset.' }
  }

  return { type: 'error', content: `Unknown /pet command "${action}". Type /pet help.` }
}

module.exports = {
  register(registry) {
    registry.addCommand({
      cmd: '/pet',
      description: 'Open your LocalCode Tamagotchi pet',
      handler: async (args) => handlePetCommand(args),
    })

    registry.addTool({
      name: 'pet_status',
      description: 'Show the current LocalCode Tamagotchi pet status. Does not modify project files.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const state = update((s) => { tickFrame(s) }).state
        return renderPet(state)
      },
    })

    if (typeof registry.onUserPrompt === 'function') {
      registry.onUserPrompt(async (event) => {
        earnForPrompt(event && event.input, { queued: Boolean(event && event.queued) })
      })
    }
  },
}

'use strict';

// Go-Stop / Matgo turn engine. Server-only state (deck order, every hand) lives in `game`; only
// publicState()/handFor() decide what leaves the server. One turn = play (or a bomb-flip) ->
// optional capture choice -> flip from the deck -> optional capture choice -> steals / sweep ->
// optional 국진 choice -> go/stop decision or next turn.
const crypto = require('node:crypto');
const { getCard, isBonus, monthOf, shuffled, piWorth } = require('./cards');
const scoring = require('./scoring');

const STAKES = [10, 50, 100];
const DEAL = { matgo: { hand: 10, floor: 8 }, gostop: { hand: 7, floor: 6 } };

function secureRandom() { return crypto.randomInt(0, 2 ** 32) / 2 ** 32; }

function perSeat(seats, value) { return Object.fromEntries(seats.map(seat => [seat, typeof value === 'function' ? value() : value])); }

function create() {
  return {
    status: 'selecting', round: 1, mode: null, pointsPerScore: 100,
    seatOrder: [], firstSeat: null, nextFirstSeat: null, turn: null, phase: null,
    deck: [], hands: {}, floor: [], floorBonus: {}, captured: {},
    goCount: {}, lastGoScore: {}, shakes: {}, bombs: {}, bombFlips: {}, ppeok: {}, ppeokOwner: {}, gukjin: {},
    turnsTaken: {}, firstPpeok: {}, bonusAwards: [],
    ctx: null, lastEvent: null, eventSeq: 0, moveCount: 0,
    nagariStreak: 0, nagariSignature: null,
    winner: null, result: null, endReason: null, settlement: null,
  };
}

function reset(game) {
  const keep = { pointsPerScore: game.pointsPerScore, nagariStreak: game.nagariStreak || 0, nagariSignature: game.nagariSignature || null,
    nextFirstSeat: game.nextFirstSeat || null, round: Number(game.round || 1) + 1 };
  Object.assign(game, create(), keep);
}

function setStake(game, value) {
  if (game.status !== 'selecting') return { legal: false, reason: 'already-started' };
  const stake = Number(value);
  if (!STAKES.includes(stake)) return { legal: false, reason: 'bad-stake' };
  game.pointsPerScore = stake;
  return { legal: true };
}

function nextSeat(game, seat) {
  const order = game.seatOrder;
  return order[(order.indexOf(seat) + 1) % order.length];
}

function opponents(game, seat) { return game.seatOrder.filter(other => other !== seat); }

function floorOfMonth(game, month) { return game.floor.filter(id => monthOf(id) === month); }

function event(game, seat, tags, extra = {}) {
  game.eventSeq += 1;
  game.lastEvent = { seq: game.eventSeq, seat, tags, ...extra };
}

function deal(game, random) {
  const plan = DEAL[game.mode];
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const deck = shuffled(random);
    const hands = perSeat(game.seatOrder, () => []);
    // Deal starting from the first player, one card at a time.
    const order = [...game.seatOrder.slice(game.seatOrder.indexOf(game.firstSeat)), ...game.seatOrder.slice(0, game.seatOrder.indexOf(game.firstSeat))];
    for (let i = 0; i < plan.hand; i += 1) for (const seat of order) hands[seat].push(deck.shift());
    const floor = deck.splice(0, plan.floor);
    const firstBonus = [];
    // A bonus card turned up on the opening floor goes to the first player; refill from the deck.
    for (let index = 0; index < floor.length; index += 1) {
      while (isBonus(floor[index])) { firstBonus.push(floor[index]); floor[index] = deck.shift(); }
    }
    const monthCounts = new Map();
    for (const id of floor) monthCounts.set(monthOf(id), (monthCounts.get(monthOf(id)) || 0) + 1);
    if ([...monthCounts.values()].some(count => count === 4)) continue; // all four of a month on the floor: redeal
    game.deck = deck; game.hands = hands; game.floor = floor;
    game.captured = perSeat(game.seatOrder, () => []);
    game.captured[game.firstSeat].push(...firstBonus);
    return { firstBonus };
  }
  throw new Error('deal failed');
}

function start(game, seats, { random = secureRandom, signature = null } = {}) {
  if (game.status !== 'selecting') return { legal: false, reason: 'already-started' };
  const seatOrder = [...new Set(seats.map(String))].sort((a, b) => Number(a) - Number(b));
  if (seatOrder.length < 2 || seatOrder.length > 3) return { legal: false, reason: 'player-count' };
  // A different line-up never inherits an earlier line-up's 나가리 multiplier.
  if (signature !== game.nagariSignature) { game.nagariStreak = 0; game.nagariSignature = signature; }
  game.mode = seatOrder.length === 2 ? 'matgo' : 'gostop';
  game.seatOrder = seatOrder;
  game.firstSeat = seatOrder.includes(game.nextFirstSeat) ? game.nextFirstSeat : seatOrder[Math.floor(random() * seatOrder.length)];
  for (const key of ['goCount', 'lastGoScore', 'shakes', 'bombs', 'bombFlips', 'ppeok', 'turnsTaken']) game[key] = perSeat(seatOrder, 0);
  game.firstPpeok = perSeat(seatOrder, false);
  game.bonusAwards = [];
  game.gukjin = perSeat(seatOrder, null);
  game.ppeokOwner = {}; game.floorBonus = {};
  const { firstBonus } = deal(game, random);
  game.status = 'playing'; game.phase = 'play'; game.turn = game.firstSeat; game.ctx = null;
  game.winner = null; game.result = null; game.endReason = null; game.settlement = null;
  event(game, game.firstSeat, firstBonus.length ? ['deal', 'bonus'] : ['deal'], { captured: firstBonus });
  // 총통: all four cards of one month dealt to one hand -> 10점 immediate win (bonus cards excluded).
  for (const seat of [...seatOrder.slice(seatOrder.indexOf(game.firstSeat)), ...seatOrder.slice(0, seatOrder.indexOf(game.firstSeat))]) {
    const counts = new Map();
    for (const id of game.hands[seat]) if (!isBonus(id)) counts.set(monthOf(id), (counts.get(monthOf(id)) || 0) + 1);
    const month = [...counts.entries()].find(([, count]) => count === 4)?.[0];
    if (month) {
      event(game, seat, ['chongtong'], { revealed: game.hands[seat].filter(id => monthOf(id) === month) });
      finish(game, seat, 'chongtong');
      break;
    }
  }
  return { legal: true };
}

// ---- turn helpers -------------------------------------------------------------------------

function equivalent(a, b) {
  const x = getCard(a); const y = getCard(b);
  return x.kind === y.kind && x.piValue === y.piValue && !x.gukjin && !y.gukjin && (x.dan || null) === (y.dan || null) && !x.godori && !y.godori;
}

function takeFloor(game, ids) {
  game.floor = game.floor.filter(id => !ids.includes(id));
}

// Capturing the whole stack of a month also takes any bonus card buried with a 뻑 on it (and, as
// with any bonus card acquired, one 피 from each opponent per bonus card).
function captureStack(ctx, game, month) {
  const bonus = game.floorBonus[month] || [];
  delete game.floorBonus[month];
  ctx.captured.push(...bonus);
  ctx.steal += bonus.length;
  const owner = game.ppeokOwner[month];
  delete game.ppeokOwner[month];
  return owner;
}

function stealPiFrom(game, from, to) {
  const pile = game.captured[from];
  const candidates = pile
    .map(id => ({ id, worth: piWorth(id, game.gukjin[from] === 'pi') }))
    .filter(item => item.worth > 0)
    .sort((a, b) => a.worth - b.worth || (getCard(a.id).gukjin ? 1 : 0) - (getCard(b.id).gukjin ? 1 : 0));
  const pick = candidates[0];
  if (!pick) return null;
  game.captured[from] = pile.filter(id => id !== pick.id);
  game.captured[to].push(pick.id);
  if (getCard(pick.id).gukjin && game.gukjin[to] === null) game.gukjin[to] = 'pi';
  return pick.id;
}

function stealFromEach(game, seat, times) {
  const stolen = [];
  for (let i = 0; i < times; i += 1) {
    for (const other of opponents(game, seat)) {
      const id = stealPiFrom(game, other, seat);
      if (id) stolen.push({ from: other, id });
    }
  }
  return stolen;
}

// Public card movements of one turn, in order, for the client's cosmetic animation only: every card
// named here is already face up (played, flipped, on the floor or in a captured pile).
function stealSteps(stolen, to) { return stolen.map(item => ({ k: 'steal', from: item.from, to, card: item.id })); }

function handMonthCount(game, seat, month) { return game.hands[seat].filter(id => !isBonus(id) && monthOf(id) === month).length; }

function playOptions(game, seat, id) {
  if (isBonus(id)) return { shake: false, bomb: false, kong: false };
  const month = monthOf(id);
  const inHand = handMonthCount(game, seat, month);
  const onFloor = floorOfMonth(game, month).length;
  return { shake: inHand === 3 && onFloor === 0, bomb: inHand === 3 && onFloor === 1, kong: inHand === 2 && onFloor === 2 };
}

function requireTurn(game, seat, phase) {
  if (game.status !== 'playing') return 'not-playing';
  if (game.turn !== String(seat)) return 'not-your-turn';
  if (game.phase !== phase) return 'wrong-phase';
  return null;
}

// ---- actions ------------------------------------------------------------------------------

function play(game, seat, cardId, { shake = false, bomb = false, kong = false } = {}) {
  seat = String(seat);
  const error = requireTurn(game, seat, 'play');
  if (error) return { legal: false, reason: error };
  const hand = game.hands[seat];
  if (!hand.includes(cardId)) return { legal: false, reason: 'not-in-hand' };

  if (isBonus(cardId)) {
    // A bonus card from the hand is taken straight away; the player draws a replacement from the
    // deck and keeps the turn.
    game.hands[seat] = hand.filter(id => id !== cardId);
    game.captured[seat].push(cardId);
    const drawn = game.deck.length ? game.deck.shift() : null;
    if (drawn) game.hands[seat].push(drawn);
    game.moveCount += 1;
    // 대박맞고 피뺏기: acquiring a bonus card takes one 피 from every opponent.
    const stolen = stealFromEach(game, seat, 1);
    const steps = [{ k: 'play', seat, cards: [cardId] }, { k: 'capture', seat, cards: [cardId] }, ...stealSteps(stolen, seat)];
    event(game, seat, ['bonus'], { played: [cardId], captured: [cardId], stolen, steps, turn: game.moveCount });
    // Replacing a hand bonus can create four cards of one month during a round.
    const counts = new Map();
    for (const id of game.hands[seat]) if (!isBonus(id)) counts.set(monthOf(id), (counts.get(monthOf(id)) || 0) + 1);
    const four = [...counts.entries()].find(([, count]) => count === 4)?.[0];
    if (four) {
      event(game, seat, ['chongtong'], { revealed: game.hands[seat].filter(id => monthOf(id) === four) });
      finish(game, seat, 'chongtong');
      return { legal: true, finished: true };
    }
    // Nothing left to play (empty hand, empty deck, no bomb flips): the turn ends here, and the
    // bonus pi itself may have lifted the score to a go/stop decision.
    if (!game.hands[seat].length && !(game.bombFlips[seat] > 0)) {
      game.ctx = { seat };
      return afterTurn(game);
    }
    return { legal: true, bonus: true };
  }

  const options = playOptions(game, seat, cardId);
  if ((shake && !options.shake) || (bomb && !options.bomb) || (kong && !options.kong)) return { legal: false, reason: 'bad-special' };
  const month = monthOf(cardId);
  const matches = floorOfMonth(game, month);
  const ctx = { seat, month, played: [], held: [], placed: false, wasPair: false, captured: [], steal: 0, tags: [], revealed: [], bonusFlipped: [], flipped: null, steps: [] };
  game.ctx = ctx;
  game.moveCount += 1;
  ctx.turnId = game.moveCount;

  if (bomb || kong) {
    const cards = hand.filter(id => !isBonus(id) && monthOf(id) === month);
    game.hands[seat] = hand.filter(id => !cards.includes(id));
    takeFloor(game, matches);
    ctx.played = cards;
    ctx.steps.push({ k: 'play', seat, cards }, { k: 'match', cards: [...cards, ...matches] });
    ctx.captured.push(...cards, ...matches);
    captureStack(ctx, game, month);
    ctx.steal += 1;
    if (bomb) { game.bombs[seat] += 1; game.bombFlips[seat] += 2; ctx.tags.push('bomb'); }
    else { game.bombFlips[seat] += 1; ctx.tags.push('kong'); }
    return flip(game);
  }

  if (shake) {
    game.shakes[seat] += 1;
    ctx.tags.push('shake');
    ctx.revealed = hand.filter(id => !isBonus(id) && monthOf(id) === month);
    ctx.steps.push({ k: 'reveal', seat, cards: [...ctx.revealed] });
  }
  game.hands[seat] = hand.filter(id => id !== cardId);
  ctx.played = [cardId];
  ctx.steps.push({ k: 'play', seat, cards: [cardId] });
  if (matches.length === 0) {
    ctx.placed = true;
    game.floor.push(cardId);
    ctx.steps.push({ k: 'place', cards: [cardId] });
    return flip(game);
  }
  if (matches.length === 1) {
    takeFloor(game, matches);
    ctx.held = [cardId, matches[0]];
    ctx.steps.push({ k: 'match', cards: [cardId, matches[0]] });
    return flip(game);
  }
  if (matches.length === 2) {
    ctx.wasPair = true;
    if (equivalent(matches[0], matches[1])) return chooseFromPair(game, matches[0]);
    ctx.options = matches;
    game.phase = 'choose-floor';
    event(game, seat, ['choose'], { played: [cardId], options: matches, revealed: [...ctx.revealed], steps: [...ctx.steps], turn: ctx.turnId });
    return { legal: true, choice: 'floor' };
  }
  // Three of the month already on the floor (a 뻑 stack or an opening triple): take all four.
  takeFloor(game, matches);
  ctx.steps.push({ k: 'match', cards: [cardId, ...matches] });
  ctx.captured.push(cardId, ...matches);
  const owner = captureStack(ctx, game, month);
  if (owner) { ctx.steal += owner === seat ? 2 : 1; ctx.tags.push(owner === seat ? 'jappeok' : 'ppeokEat'); }
  return flip(game);
}

function chooseFromPair(game, chosen) {
  const ctx = game.ctx;
  takeFloor(game, [chosen]);
  ctx.held = [ctx.played[0], chosen];
  ctx.steps.push({ k: 'match', cards: [ctx.played[0], chosen] });
  ctx.options = null;
  game.phase = 'play';
  return flip(game);
}

function chooseFloor(game, seat, cardId) {
  const error = requireTurn(game, String(seat), 'choose-floor');
  if (error) return { legal: false, reason: error };
  if (!game.ctx?.options?.includes(cardId)) return { legal: false, reason: 'bad-choice' };
  return chooseFromPair(game, cardId);
}

function flipOnly(game, seat) {
  seat = String(seat);
  const error = requireTurn(game, seat, 'play');
  if (error) return { legal: false, reason: error };
  if (!(game.bombFlips[seat] > 0)) return { legal: false, reason: 'no-bomb-flip' };
  game.bombFlips[seat] -= 1;
  game.moveCount += 1;
  game.ctx = { seat, month: null, played: [], held: [], placed: false, wasPair: false, captured: [], steal: 0, tags: ['bombFlip'], revealed: [], bonusFlipped: [], flipped: null, steps: [], turnId: game.moveCount };
  return flip(game);
}

function flip(game) {
  const ctx = game.ctx;
  let drawn = null;
  while (game.deck.length) {
    const next = game.deck.shift();
    if (isBonus(next)) { ctx.bonusFlipped.push(next); ctx.steps.push({ k: 'flip', card: next, bonus: true }); continue; } // take it and flip again
    drawn = next;
    break;
  }
  ctx.flipped = drawn;
  if (drawn) ctx.steps.push({ k: 'flip', card: drawn });
  const M = ctx.month;
  const N = drawn ? monthOf(drawn) : null;

  if (ctx.held.length && N === M && !ctx.wasPair) {
    if (game.hands[ctx.seat].length === 0 && !(game.bombFlips[ctx.seat] > 0)) {
      // The final hand card cannot make a 뻑: all three face-up cards are taken normally.
      ctx.captured.push(...ctx.held, drawn);
      ctx.held = [];
      return finishTurn(game);
    }
    // 뻑: played card, its match and the flipped card all stay on the floor as one stack.
    game.floor.push(...ctx.held, drawn);
    ctx.steps.push({ k: 'stack', month: M, cards: [...ctx.held, drawn, ...ctx.bonusFlipped] });
    game.floorBonus[M] = [...(game.floorBonus[M] || []), ...ctx.bonusFlipped];
    ctx.bonusFlipped = [];
    ctx.held = [];
    game.ppeokOwner[M] = ctx.seat;
    game.ppeok[ctx.seat] += 1;
    ctx.tags.push('ppeok');
    if (game.turnsTaken[ctx.seat] === 0) {
      game.firstPpeok[ctx.seat] = true;
      ctx.tags.push('firstPpeok');
      game.bonusAwards.push({ seat: ctx.seat, turn: ctx.turnId, kind: 'firstPpeok', multiplier: 1 });
    } else if (game.turnsTaken[ctx.seat] === 1 && game.firstPpeok[ctx.seat]) {
      ctx.tags.push('secondPpeok');
      game.bonusAwards.push({ seat: ctx.seat, turn: ctx.turnId, kind: 'secondPpeok', multiplier: 2 });
    }
    return finishTurn(game);
  }
  if (ctx.placed && drawn && N === M) {
    // 쪽: the played card found no match, then the flip matched it.
    takeFloor(game, [ctx.played[0]]);
    ctx.steps.push({ k: 'match', cards: [ctx.played[0], drawn] });
    ctx.captured.push(ctx.played[0], drawn);
    if (game.hands[ctx.seat].length || game.bombFlips[ctx.seat] > 0) ctx.steal += 1;
    ctx.tags.push('jjok');
    return finishTurn(game);
  }
  if (ctx.wasPair && drawn && N === M) {
    // 따닥: two on the floor, played the third, flipped the fourth -- take all four.
    const rest = floorOfMonth(game, M);
    takeFloor(game, rest);
    ctx.steps.push({ k: 'match', cards: [drawn, ...rest] });
    ctx.captured.push(...ctx.held, ...rest, drawn);
    ctx.held = [];
    if (game.hands[ctx.seat].length || game.bombFlips[ctx.seat] > 0) ctx.steal += 1; // (577: with my last card none taken, as 쪽 and 판쓸이)
    ctx.tags.push('ttadak');
    return finishTurn(game);
  }
  if (ctx.held.length) { ctx.captured.push(...ctx.held); ctx.held = []; }
  if (!drawn) return finishTurn(game);
  return resolveFlipped(game, drawn);
}

function resolveFlipped(game, drawn) {
  const ctx = game.ctx;
  const month = monthOf(drawn);
  const matches = floorOfMonth(game, month);
  if (matches.length === 0) { game.floor.push(drawn); ctx.steps.push({ k: 'place', cards: [drawn] }); return finishTurn(game); }
  if (matches.length === 1) { takeFloor(game, matches); ctx.steps.push({ k: 'match', cards: [drawn, matches[0]] }); ctx.captured.push(drawn, matches[0]); return finishTurn(game); }
  if (matches.length === 2) {
    if (equivalent(matches[0], matches[1])) {
      takeFloor(game, [matches[0]]); ctx.steps.push({ k: 'match', cards: [drawn, matches[0]] }); ctx.captured.push(drawn, matches[0]); return finishTurn(game);
    }
    ctx.flipOptions = matches;
    game.phase = 'choose-flip';
    event(game, ctx.seat, ['choose'], { played: ctx.played, flipped: drawn, options: matches, revealed: [...ctx.revealed], steps: [...ctx.steps], turn: ctx.turnId });
    return { legal: true, choice: 'flip' };
  }
  takeFloor(game, matches);
  ctx.steps.push({ k: 'match', cards: [drawn, ...matches] });
  ctx.captured.push(drawn, ...matches);
  const owner = captureStack(ctx, game, month);
  if (owner) { ctx.steal += owner === ctx.seat ? 2 : 1; ctx.tags.push(owner === ctx.seat ? 'jappeok' : 'ppeokEat'); }
  return finishTurn(game);
}

function chooseFlip(game, seat, cardId) {
  const error = requireTurn(game, String(seat), 'choose-flip');
  if (error) return { legal: false, reason: error };
  const ctx = game.ctx;
  if (!ctx?.flipOptions?.includes(cardId)) return { legal: false, reason: 'bad-choice' };
  takeFloor(game, [cardId]);
  ctx.steps.push({ k: 'match', cards: [ctx.flipped, cardId] });
  ctx.captured.push(ctx.flipped, cardId);
  ctx.flipOptions = null;
  game.phase = 'play';
  return finishTurn(game);
}

function handsExhausted(game) {
  return game.seatOrder.every(seat => game.hands[seat].length === 0 && !(game.bombFlips[seat] > 0));
}

function finishTurn(game) {
  const ctx = game.ctx;
  const seat = ctx.seat;
  game.captured[seat].push(...ctx.captured, ...ctx.bonusFlipped);
  // A bonus card flipped from the deck and kept (not buried in a 뻑) takes one 피 from each opponent.
  if (ctx.bonusFlipped.length) { ctx.steal += ctx.bonusFlipped.length; ctx.tags.push('bonus'); }
  // 판쓸이: the floor is left empty -- not with the player's own last card (막판 쓸 is not counted).
  const lastCard = game.hands[seat].length === 0 && !(game.bombFlips[seat] > 0);
  if (game.floor.length === 0 && !lastCard) { ctx.steal += 1; ctx.tags.push('sweep'); }
  const stolen = stealFromEach(game, seat, ctx.steal);
  const gained = [...ctx.captured, ...ctx.bonusFlipped];
  const steps = [...ctx.steps, ...(gained.length ? [{ k: 'capture', seat, cards: gained }] : []), ...stealSteps(stolen, seat)];
  event(game, seat, ctx.tags.length ? ctx.tags : ['play'], {
    played: ctx.played, flipped: ctx.flipped, captured: gained, stolen, revealed: ctx.revealed, steps, turn: ctx.turnId,
  });
  if (game.gukjin[seat] === null && game.captured[seat].includes('m09-animal')) {
    game.phase = 'gukjin';
    return { legal: true, choice: 'gukjin' };
  }
  return afterTurn(game);
}

function chooseGukjin(game, seat, asPi) {
  seat = String(seat);
  const error = requireTurn(game, seat, 'gukjin');
  if (error) return { legal: false, reason: error };
  game.gukjin[seat] = asPi ? 'pi' : 'animal';
  event(game, seat, ['gukjin'], { choice: game.gukjin[seat] });
  return afterTurn(game);
}

function baseScore(game, seat) {
  return scoring.scoreBreakdown(game.captured[seat], game.gukjin[seat] === 'pi').total;
}

function afterTurn(game) {
  const seat = game.ctx.seat;
  game.ctx = null;
  game.turnsTaken[seat] += 1;
  if (game.ppeok[seat] >= 3) { event(game, seat, ['samppeok']); finish(game, seat, 'samppeok'); return { legal: true, finished: true }; }
  const score = baseScore(game, seat);
  const eligible = score >= scoring.STOP_THRESHOLD[game.mode] && score > (game.lastGoScore[seat] || 0);
  if (eligible) {
    // With nothing left to play anywhere a "go" could never be followed up: it is an automatic stop.
    if (handsExhausted(game)) { finish(game, seat, 'stop'); return { legal: true, finished: true }; }
    game.phase = 'go-stop';
    game.turn = seat;
    return { legal: true, decision: true };
  }
  return advance(game);
}

function advance(game) {
  if (handsExhausted(game)) { nagari(game); return { legal: true, finished: true }; }
  let seat = game.turn;
  for (let i = 0; i < game.seatOrder.length; i += 1) {
    seat = nextSeat(game, seat);
    if (game.hands[seat].length || game.bombFlips[seat] > 0) break;
  }
  game.turn = seat;
  game.phase = 'play';
  return { legal: true };
}

function decide(game, seat, choice) {
  seat = String(seat);
  const error = requireTurn(game, seat, 'go-stop');
  if (error) return { legal: false, reason: error };
  if (choice === 'stop') { event(game, seat, ['stop']); finish(game, seat, 'stop'); return { legal: true, finished: true }; }
  if (choice !== 'go') return { legal: false, reason: 'bad-choice' };
  game.goCount[seat] += 1;
  game.lastGoScore[seat] = baseScore(game, seat);
  event(game, seat, ['go'], { goCount: game.goCount[seat] });
  return advance(game);
}

// ---- results ------------------------------------------------------------------------------

function computeResult(game, winner, reason) {
  const winnerBreak = scoring.scoreBreakdown(game.captured[winner], game.gukjin[winner] === 'pi');
  // 총통·3뻑 end the hand at a fixed 10점: only a carried-over 나가리 multiplier still applies.
  const instant = reason === 'chongtong' || reason === 'samppeok';
  const base = instant ? scoring.INSTANT_WIN_SCORE : winnerBreak.total;
  const goCount = instant ? 0 : game.goCount[winner] || 0;
  const score = base + goCount;
  const losers = opponents(game, winner).map((seat) => {
    const loserBreak = scoring.scoreBreakdown(game.captured[seat], game.gukjin[seat] === 'pi');
    const bakList = instant ? [] : scoring.baks({ mode: game.mode, winner: winnerBreak, loser: loserBreak, loserWent: (game.goCount[seat] || 0) > 0 });
    const pay = scoring.payment({ score, goCount, shakes: instant ? 0 : game.shakes[winner] || 0, bombs: instant ? 0 : game.bombs[winner] || 0,
      nagari: game.nagariStreak || 0, bakList, pointsPerScore: game.pointsPerScore });
    return { seat, baks: bakList, went: game.goCount[seat] || 0, ...pay };
  });
  return { kind: 'win', winner, reason, instant, base, goCount, score, items: instant ? [] : winnerBreak.items,
    nagariStreak: game.nagariStreak || 0, pointsPerScore: game.pointsPerScore, losers };
}

function finish(game, winner, reason) {
  game.status = 'finished';
  game.phase = 'done';
  game.winner = winner;
  game.result = computeResult(game, winner, reason);
  game.nextFirstSeat = winner;
  game.nagariStreak = 0; // consumed by this result
}

function nagari(game) {
  game.status = 'draw';
  game.phase = 'done';
  game.winner = null;
  game.nagariStreak = (game.nagariStreak || 0) + 1;
  game.result = { kind: 'nagari', nextMultiplier: 2 ** game.nagariStreak, pointsPerScore: game.pointsPerScore };
  game.nextFirstSeat = game.firstSeat;
  event(game, game.turn, ['nagari']);
}

// A forfeit (resign, or a paused game ended against an unresponsive player) is a game-center
// house rule, not a 대박맞고 one: each forfeiting seat pays every remaining seat the stop threshold
// times the carried-over 나가리 multiplier. Called by the server after it has set the winners.
function forfeitResult(game, forfeitingSeats, reason) {
  const threshold = scoring.STOP_THRESHOLD[game.mode] || 7;
  const multiplier = 2 ** (game.nagariStreak || 0);
  const winners = game.seatOrder.filter(seat => !forfeitingSeats.includes(seat));
  game.phase = 'done';
  game.result = {
    kind: 'forfeit', reason, forfeiting: [...forfeitingSeats], winners, score: threshold, pointsPerScore: game.pointsPerScore,
    payments: forfeitingSeats.flatMap(from => winners.map(to => ({ from, to, score: threshold, multiplier, amount: threshold * multiplier * game.pointsPerScore }))),
  };
  game.nagariStreak = 0;
  return game.result;
}

// ---- views --------------------------------------------------------------------------------

function seatSummary(game, seat) {
  const breakdown = scoring.scoreBreakdown(game.captured[seat] || [], game.gukjin[seat] === 'pi');
  const goCount = game.goCount[seat] || 0;
  const scoreWithGo = breakdown.total + goCount;
  // Reuse the same server payment helper used by final settlement. During play no loser-specific 박
  // is assumed; those become exact only when a go/stop decision can be settled against each loser.
  const preview = scoring.payment({
    score: scoreWithGo, goCount, shakes: game.shakes[seat] || 0, bombs: game.bombs[seat] || 0,
    nagari: game.nagariStreak || 0, bakList: [], pointsPerScore: game.pointsPerScore,
  });
  return {
    captured: [...(game.captured[seat] || [])], handCount: (game.hands[seat] || []).length,
    score: breakdown.total, scoreWithGo, items: breakdown.items, counts: breakdown.counts,
    goCount, shakes: game.shakes[seat] || 0, bombs: game.bombs[seat] || 0, bombFlips: game.bombFlips[seat] || 0,
    ppeok: game.ppeok[seat] || 0, gukjin: game.gukjin[seat],
    multiplier: preview.multiplier, factors: preview.factors, estimate: preview.amount,
  };
}

// Everything here is public: no deck order and no hand contents, for players and spectators alike.
function publicState(game) {
  const ctx = game.ctx;
  return {
    status: game.status, round: game.round, mode: game.mode, pointsPerScore: game.pointsPerScore, stakes: STAKES,
    stopThreshold: game.mode ? scoring.STOP_THRESHOLD[game.mode] : null,
    scoreFrom: scoring.SCORE_FROM, pibakMax: game.mode ? scoring.PIBAK_MAX[game.mode] : null, // (A3 G2-4: the screen's 「n장부터」·피박 위험)
    seatOrder: [...game.seatOrder], firstSeat: game.firstSeat, turn: game.turn, phase: game.phase,
    deckCount: game.deck.length, floor: [...game.floor],
    floorBonus: Object.fromEntries(Object.entries(game.floorBonus).map(([month, ids]) => [month, [...ids]])),
    ppeokOwner: { ...game.ppeokOwner },
    seats: Object.fromEntries(game.seatOrder.map(seat => [seat, seatSummary(game, seat)])),
    // Exact "stop now" calculation, including loser-specific 박, from the same server function that
    // finalizes a hand. It is public because it only derives from already-public captured/go state.
    stopPreview: game.status === 'playing' && game.phase === 'go-stop' && game.turn
      ? computeResult(game, game.turn, 'stop') : null,
    choice: game.phase === 'choose-floor' ? { kind: 'floor', played: ctx?.played?.[0] || null, options: [...(ctx?.options || [])] }
      // Cards already taken this turn but not yet in a pile (the hand card and its match, a bomb's
      // four) are face up; the table keeps showing them beside the flipped card while it waits.
      : game.phase === 'choose-flip' ? { kind: 'flip', flipped: ctx?.flipped || null, options: [...(ctx?.flipOptions || [])], pending: [...(ctx?.held || []), ...(ctx?.captured || []), ...(ctx?.bonusFlipped || [])] }
      : null,
    lastEvent: game.lastEvent ? structuredClone(game.lastEvent) : null,
    bonusAwards: game.bonusAwards.map(award => ({ seat: award.seat, kind: award.kind, turn: award.turn, multiplier: award.multiplier,
      settled: Boolean(award.settled), paid: award.settled ? award.paid : null,
      credited: award.settled ? (award.credited ?? award.paid) : null })), // v1.7.3: receiver's 90% after burn
    nagariStreak: game.nagariStreak || 0, nagariMultiplier: 2 ** (game.nagariStreak || 0),
    moveCount: game.moveCount, winner: game.winner, result: game.result ? structuredClone(game.result) : null,
    settlement: game.settlement ? structuredClone(game.settlement) : null,
    endReason: game.endReason || null, paused: Boolean(game.paused),
  };
}

// The viewer's own hand plus which special plays each card allows -- for that player only.
function handFor(game, seat) {
  seat = seat == null ? null : String(seat);
  if (!seat || !game.hands[seat]) return null;
  const legal = game.status === 'playing' && requireTurn(game, seat, 'play') === null;
  return game.hands[seat].map(id => ({
    id, legal,
    ...(legal ? playOptions(game, seat, id) : { shake: false, bomb: false, kong: false }),
  }));
}

function moveError(reason) {
  return {
    'already-started': '이미 게임이 시작되었습니다.', 'player-count': '고스톱·맞고는 2명(맞고) 또는 3명(고스톱)이 필요합니다.',
    'bad-stake': '점당 포인트는 10P, 50P, 100P 중에서 선택해 주세요.', 'not-playing': '진행 중인 판이 아닙니다.',
    'not-your-turn': '지금은 내 차례가 아닙니다.', 'wrong-phase': '지금 할 수 있는 행동이 아닙니다.', 'not-in-hand': '내 손에 없는 패입니다.',
    'bad-special': '지금은 그 방식으로 낼 수 없습니다.', 'bad-choice': '선택할 수 없는 패입니다.', 'no-bomb-flip': '남은 폭탄 뒤집기가 없습니다.',
  }[reason] || '지금은 처리할 수 없습니다.';
}

module.exports = { STAKES, create, reset, setStake, start, play, chooseFloor, chooseFlip, flipOnly, chooseGukjin, decide,
  computeResult, forfeitResult, publicState, handFor, playOptions, moveError, finish, nagari };

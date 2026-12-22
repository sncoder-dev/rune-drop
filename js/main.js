(function () {
  var c = RD.config, store = RD.storage, audio = RD.audio;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), images = {}, renderer, battle = null, scale = 1, portrait = false;
  var paused = true, aiming = null, dragging = false, last = 0, carry = 0, page = 0, step = -1, pulse = 0, bubbleTimer = 0, finish = 0, shown = {};
  var spellColors = { hammer: '#FF7A6A', quake: '#B98AFF', rise: '#5CF0C8' };
  var tips = {
    rock: 'Cursed rocks never merge. Merge runes next to them to break them!',
    freeze: 'Frozen runes cannot merge. Merge next to them to melt the ice!',
    weaken: 'The guardian weakens your biggest rune by one step!',
    strike: 'Watch the counter! The guardian strikes when it reaches zero.',
    spell: 'Your magic is charged! Tap a spell to use it.'
  };

  function fileList() {
    var list = ['well', 'curse', 'ice'];
    c.runes.forEach(function (r, i) { list.push('stone-' + (i + 1)); });
    c.worlds.forEach(function (w) {
      ['idle', 'attack', 'hurt'].forEach(function (p) { list.push('golem-' + w.id + '-' + p); });
    });
    return list;
  }

  function load(done) {
    var list = fileList(), left = list.length + 1, bar = document.querySelector('#loading i');
    function tick() {
      left--;
      bar.style.width = (1 - left / (list.length + 1)) * 95 + '%';
      if (left === 0) done();
    }
    list.forEach(function (name) {
      var img = new Image();
      img.onload = img.onerror = tick;
      img.src = 'assets/images/' + name + '.png';
      images[name] = img;
    });
    Promise.all([document.fonts.load("40px 'Titan One'"), document.fonts.load("900 20px 'Nunito'")]).then(tick, tick);
  }

  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    portrait = h > w;
    var sw = portrait ? 720 : 1280, sh = portrait ? 1280 : 720;
    scale = Math.min(w / sw, h / sh);
    stage.classList.toggle('portrait', portrait);
    stage.style.transform = 'scale(' + scale + ') translate(-50%, -50%)';
    renderer.layout(portrait, Math.min(2, scale * Math.min(2, window.devicePixelRatio || 1)));
    backdrop();
  }

  function backdrop(world) {
    if (world !== undefined) backdrop.world = world;
    var id = c.worlds[backdrop.world || 0].id;
    $('backdrop').style.backgroundImage = "url('assets/images/bg-" + id + (portrait ? '-p' : '-l') + ".jpg')";
  }

  function show(name) {
    ['menu', 'levels', 'popup', 'hud'].forEach(function (id) { $(id).classList.toggle('hidden', id !== name); });
    paused = name !== 'hud';
  }

  function say(text, seconds) {
    $('bubble').classList.toggle('hidden', !text);
    if (text) $('bubble').firstElementChild.textContent = text;
    bubbleTimer = seconds || 0;
  }

  function tip(key) {
    var seen = store.get('tips') || {};
    if (!tips[key] || seen[key] || step >= 0) return;
    seen[key] = true;
    store.set('tips', seen);
    say(tips[key], 5);
  }

  function banner(text) {
    var b = $('banner');
    b.textContent = text;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
  }

  function menu() {
    battle = null;
    show('menu');
    backdrop(0);
    $('best').textContent = store.get('best') ? 'Endless best: ' + store.get('best') : '';
    toggles();
  }

  function toggles() {
    document.querySelectorAll('[data-toggle]').forEach(function (b) {
      var key = b.dataset.toggle;
      b.firstElementChild.src = 'assets/images/btn-' + key + (store.get(key) ? '-on' : '-off') + '.png';
    });
  }

  function levelScreen(world) {
    battle = null;
    page = (world + c.worlds.length) % c.worlds.length;
    show('levels');
    backdrop(page);
    var info = c.worlds[page];
    $('world-name').textContent = info.name;
    $('world-golem').src = 'assets/images/golem-' + info.id + '-idle.png';
    $('star-total').textContent = store.total() + '/' + c.levels.length * 3;
    $('tiles').innerHTML = '';
    c.levels.forEach(function (level, i) {
      if (level.world !== page) return;
      var open = store.unlocked(i), stars = store.stars(i), tile = document.createElement('button');
      tile.className = 'tile' + (open ? '' : ' locked') + (open && !stars ? ' now' : '');
      if (open) {
        var marks = '';
        for (var s = 1; s <= 3; s++) marks += '<img src="assets/images/star' + (s <= stars ? '' : '-empty') + '.png" alt="">';
        tile.innerHTML = '<b>' + (i + 1) + '</b><i>' + marks + '</i>';
        tile.addEventListener('click', function () { audio.play('click'); start('level', i); });
      } else {
        tile.innerHTML = '<img src="assets/images/lock.png" alt="Locked">';
      }
      $('tiles').appendChild(tile);
    });
    $('dots').innerHTML = c.worlds.map(function (w, i) { return '<i class="' + (i === page ? 'on' : '') + '"></i>'; }).join('');
  }

  function start(mode, level) {
    var teach = c.tutorial && mode === 'level' && level === 0 && !store.get('tutorialDone');
    battle = new RD.Battle({ mode: mode, level: level, queue: teach ? [0, 0, 1, 2, 0, 1] : [] }, handle);
    renderer.reset();
    aiming = null;
    finish = 0;
    shown = {};
    step = teach ? 0 : -1;
    pulse = 0;
    show('hud');
    say(teach ? 'Drag to aim, then release to drop the rune.' : '');
    $('hint').textContent = '';
    document.querySelectorAll('#box-chain img').forEach(function (i) { i.className = ''; });
    opponent();
    refresh();
    if (!teach) banner(mode === 'level' ? 'Level ' + (level + 1) : 'Wave 1');
    if (mode === 'level' && level === 1) tip('strike');
  }

  function opponent() {
    backdrop(battle.level.world);
    $('foe-name').textContent = c.worlds[battle.level.world].guardian;
    $('weak-rune').src = 'assets/images/stone-' + (battle.level.weak + 1) + '.png';
    $('mode-label').textContent = battle.mode === 'level' ? 'Level ' + (battle.index + 1) : 'Wave ' + (battle.wave + 1);
  }

  function put(key, value, apply) {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  }

  function refresh() {
    put('score', battle.score, function (v) { $('score').textContent = v; });
    put('next', battle.next, function (v) {
      $('next-rune').src = 'assets/images/stone-' + (v + 1) + '.png';
      $('next-rune').style.width = 44 + v * 9 + 'px';
    });
    put('hp', battle.hp + '/' + battle.maxHp, function () {
      var part = battle.hp / battle.maxHp, width = 'calc((100% - 18px) * ' + part + ')';
      document.querySelector('#health i').style.width = width;
      document.querySelector('#health u').style.width = width;
      document.querySelector('#health b').textContent = battle.hp + ' / ' + battle.maxHp;
    });
    put('mana', battle.mana, function (v) {
      document.querySelector('#mana i').style.width = 'calc((100% - 18px) * ' + v / c.mana.max + ')';
    });
    put('turns', battle.level.every ? battle.counter : -1, function (v) {
      $('foe-turns').style.visibility = v < 0 ? 'hidden' : 'visible';
      $('foe-turns').textContent = 'Strikes in ' + v + (v === 1 ? ' drop' : ' drops');
      $('foe-turns').classList.toggle('soon', v <= 2);
    });
    document.querySelectorAll('.spell').forEach(function (b) {
      var name = b.dataset.spell, cost = c.spells[name].cost;
      put('spell-' + name, (battle.mana >= cost) + '|' + (aiming === name), function () {
        b.classList.toggle('off', battle.mana < cost);
        b.classList.toggle('on', aiming === name);
      });
    });
    battle.world.bodies.forEach(function (b) {
      if (b.tier >= 0 && !shown['tier' + b.tier]) {
        shown['tier' + b.tier] = true;
        var icon = $('box-chain').children[b.tier];
        icon.classList.add('seen', 'bump');
        setTimeout(function () { icon.classList.remove('bump'); }, 320);
      }
    });
  }

  function handle(type, e) {
    var r = renderer, p = e.x === undefined ? null : r.toStage(e.x, e.y || 0), owner = battle;
    if (type === 'drop') {
      audio.play('drop');
      if (step === 0) {
        step = 1;
        say('Now drop the matching rune right on top of it!');
      }
    }
    if (type === 'merge') {
      var color = c.runes[e.tier].color, big = c.runes[e.tier].radius * r.well.s;
      audio.play('merge', 0.85 + Math.min(e.combo - 1, 6) * 0.1 + (9 - e.tier) * 0.025);
      r.burst(p.x, p.y, color, 14 + e.tier * 5, 190 + e.tier * 34, 9 + e.tier * 1.4);
      r.ring(p.x, p.y, color, big * 1.25);
      if (e.tier > 3) r.shake = Math.max(r.shake, e.tier * 1.7);
      if (e.combo > 1) r.text(p.x, p.y - big * 0.6, 'Combo x' + e.combo, '#FFD23C', 30 + Math.min(e.combo, 6) * 4);
      setTimeout(function () { audio.play('bolt', 1.15 - e.tier * 0.04); }, 90);
      r.shoot(p, r.chest(), color, 0.42, null, 13 + e.tier * 3, function () {
        if (battle !== owner) return;
        var at = r.chest();
        r.burst(at.x, at.y, color, 16 + e.tier * 3, 300, 11);
        r.golem.flash = 1;
        r.golem.jolt = 1;
        if (r.golem.pose !== 'attack') r.pose('hurt', 0.4);
        audio.play('hit', 1.2 - e.tier * 0.05);
        r.text(at.x + (Math.random() - 0.5) * 90, at.y - 60, '-' + e.damage + (e.weak ? '!' : ''), e.weak ? '#FFD23C' : '#FFFFFF', (e.weak ? 50 : 36) + Math.min(24, e.damage / 5));
        battle.hurt(e.damage);
      });
      if (step >= 1) {
        step++;
        if (step === 2) say('Every merge blasts the guardian. Merge again!');
        if (step === 3) say('Bigger runes hit harder. One more time!');
        if (step === 4) {
          step = -1;
          store.set('tutorialDone', true);
          say('Great! Empty the red bar, and never let the runes pile over the line.', 6);
        }
      }
      if (battle.mana >= c.spells.quake.cost && battle.index > 0) tip('spell');
    }
    if (type === 'crack' || type === 'thaw') {
      audio.play('crack');
      r.burst(p.x, p.y, type === 'crack' ? '#C98AFF' : '#BFF4FF', 18, 260, 9);
    }
    if (type === 'attack') {
      r.pose('attack', 0.75);
      audio.play('attack');
      tip(e.kind);
      e.targets.forEach(function (t) {
        var to = r.toStage(t.x, t.y), from = r.chest();
        from.y -= r.foe.size * 0.3;
        r.shoot(from, to, e.kind === 'freeze' ? '#7FEBFF' : '#C86BFF', 0.6, e.kind === 'rock' ? 'curse' : null, e.kind === 'rock' ? 27 * r.well.s : 22, function () {
          if (battle !== owner) return;
          battle.applyAttack(e.kind, t);
          audio.play(e.kind === 'freeze' ? 'freeze' : 'rock');
          r.shake = Math.max(r.shake, 9);
          var hit = r.toStage(t.x, t.y);
          r.burst(hit.x, hit.y, e.kind === 'freeze' ? '#9FF0FF' : '#C86BFF', 20, 250, 10);
        });
      });
    }
    if (type === 'smash' || type === 'rise') {
      var tone = type === 'smash' ? spellColors.hammer : spellColors.rise;
      audio.play(type === 'smash' ? 'crack' : 'spell');
      r.burst(p.x, p.y, tone, 34, 340, 13);
      r.ring(p.x, p.y, tone, 90);
      if (type === 'smash') r.shake = 12;
    }
    if (type === 'quake') {
      audio.play('quake');
      r.shake = 30;
      r.ring(r.well.x + 300 * r.well.s, r.well.y + 600 * r.well.s, spellColors.quake, 320);
    }
    if (type === 'defeated') {
      var core = r.chest();
      r.pose('hurt', 9);
      r.golem.fall = 0.01;
      r.shake = 26;
      audio.play('quake');
      ['#FFD23C', '#FFFFFF', '#FF8A3A', '#7FEBFF'].forEach(function (k) {
        r.burst(core.x, core.y, k, 34, 620, 17);
        r.ring(core.x, core.y, k, 120 + Math.random() * 150);
      });
      say('');
      finish = 1.7;
      if (battle.mode === 'endless') banner('Defeated!');
    }
    if (type === 'lost') {
      audio.play('lose');
      finish = 1.1;
      r.shake = 18;
    }
  }

  function popup(title, stars, body, buttons) {
    $('popup-title').textContent = title;
    $('popup-stars').classList.toggle('hidden', stars < 0);
    $('popup-body').innerHTML = body;
    $('popup-buttons').innerHTML = '';
    buttons.forEach(function (b) {
      var el = document.createElement('button');
      el.className = 'round' + (b.main ? ' main' : '');
      el.innerHTML = '<img src="assets/images/btn-' + b.icon + '.png" alt="' + b.label + '">';
      el.addEventListener('click', function () { audio.play('click'); b.run(); });
      $('popup-buttons').appendChild(el);
    });
    $('popup').classList.remove('hidden');
    paused = true;
    if (stars < 0) return;
    Array.prototype.forEach.call($('popup-stars').children, function (img, i) {
      img.className = '';
      img.src = 'assets/images/star-empty.png';
      if (i < stars) setTimeout(function () {
        img.src = 'assets/images/star.png';
        img.className = 'hit';
        audio.play('star', 0.9 + i * 0.15);
      }, 450 + i * 330);
    });
  }

  function leave() {
    if (battle && battle.mode === 'level') levelScreen(battle.level.world);
    else menu();
  }

  function again() { start(battle.mode, battle.index); }

  function finished() {
    if (battle.state === 'swap') {
      battle.nextWave();
      renderer.golem = { pose: 'idle', hold: 0, flash: 0, jolt: 0, fall: 0, enter: 1 };
      opponent();
      banner('Wave ' + (battle.wave + 1));
      return;
    }
    var out = { icon: battle.mode === 'level' ? 'back' : 'home', label: 'Leave', run: leave };
    var retry = { icon: 'restart', label: 'Restart', run: again };
    if (battle.state === 'won') {
      var stars = battle.stars(), i = battle.index, more = i + 1 < c.levels.length;
      store.setStars(i, stars);
      audio.play('win');
      popup('Victory!', stars, '<p>Score</p><big>' + battle.score + '</big><p>Drops used: ' + battle.drops + (stars < 3 ? '<br>3 stars: ' + c.levels[i].par + ' or fewer' : '') + '</p>',
        more ? [out, { icon: 'next', label: 'Next level', main: true, run: function () { start('level', i + 1); } }, retry] : [out, retry]);
      return;
    }
    if (battle.mode === 'endless') {
      var record = battle.score > store.get('best');
      if (record) store.set('best', battle.score);
      popup('Game Over', -1, '<p>Guardians defeated: ' + battle.wave + '</p><big>' + battle.score + '</big><p>' + (record ? 'New best score!' : 'Best: ' + store.get('best')) + '</p>', [out, Object.assign(retry, { main: true })]);
    } else {
      popup('Well Full!', -1, '<p>The runes piled over the line.</p><p>Guardian health left</p><big>' + battle.hp + '</big><p>Tip: use Quake to settle a messy pile.</p>', [out, Object.assign(retry, { main: true })]);
    }
  }

  function pause() {
    if (!battle || paused || finish > 0) return;
    popup('Paused', -1, '<div class="toggles"><button class="round" data-toggle="sound"><img alt="Sound"></button><button class="round" data-toggle="music"><img alt="Music"></button></div>', [
      { icon: battle.mode === 'level' ? 'back' : 'home', label: 'Leave', run: leave },
      { icon: 'play', label: 'Resume', main: true, run: resume },
      { icon: 'restart', label: 'Restart', run: again }
    ]);
    toggles();
  }

  function resume() {
    $('popup').classList.add('hidden');
    paused = false;
  }

  function help() {
    popup('How to Play', -1, '<div class="how">' +
      '<img src="assets/images/stone-1.png" alt=""><span>Drop runes. Two matching runes merge into a bigger one.</span>' +
      '<img src="assets/images/golem-moss-hurt.png" alt=""><span>Every merge blasts the guardian. Its weak rune deals double damage.</span>' +
      '<img src="assets/images/curse.png" alt=""><span>Guardians strike back. Merge beside rocks and ice to clear them.</span>' +
      '<img src="assets/images/spell-hammer.png" alt=""><span>Merges charge magic for three spells: Hammer, Quake and Rise.</span></div>',
      [{ icon: 'play', label: 'Close', main: true, run: menu }]);
  }

  function choose(name) {
    if (!battle || paused || battle.state !== 'play') return;
    if (aiming === name) name = null;
    else if (battle.mana < c.spells[name].cost) {
      renderer.text(renderer.well.x + 300 * renderer.well.s, renderer.well.y + 330 * renderer.well.s, 'Not enough magic', '#8FF2FF', 40);
      return;
    }
    audio.play('click');
    if (name === 'quake') {
      battle.spell('quake');
      name = null;
    }
    aiming = name;
    $('hint').textContent = name === 'hammer' ? 'Tap a rune to smash it' : name === 'rise' ? 'Tap a rune to raise it' : '';
  }

  function locate(e) {
    var box = $('view').getBoundingClientRect();
    return renderer.toWell((e.clientX - box.left) / scale, (e.clientY - box.top) / scale);
  }

  function bind() {
    var view = $('view');
    view.addEventListener('pointerdown', function (e) {
      if (!battle || paused || battle.state !== 'play') return;
      var p = locate(e);
      if (aiming) {
        var target = battle.at(p.x, p.y);
        if (target && battle.spell(aiming, target)) choose(aiming);
        return;
      }
      if (p.x < -20 || p.x > c.well.width + 20) return;
      dragging = true;
      try { view.setPointerCapture(e.pointerId); } catch (x) {}
      battle.clampAim(p.x);
    });
    view.addEventListener('pointermove', function (e) {
      if (!battle || paused || aiming) return;
      if (dragging || e.pointerType === 'mouse') battle.clampAim(locate(e).x);
    });
    view.addEventListener('pointerup', function (e) {
      if (!dragging) return;
      dragging = false;
      if (!battle || paused || aiming) return;
      battle.clampAim(locate(e).x);
      battle.drop();
    });
    view.addEventListener('pointercancel', function () { dragging = false; });
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('keydown', function (e) {
      if (!battle || paused) return;
      if (e.key === 'ArrowLeft') battle.clampAim(battle.aimX - 14);
      if (e.key === 'ArrowRight') battle.clampAim(battle.aimX + 14);
      if ((e.key === ' ' || e.key === 'ArrowDown') && !e.repeat && !aiming) battle.drop();
      if (e.key === '1') choose('hammer');
      if (e.key === '2') choose('quake');
      if (e.key === '3') choose('rise');
      if (e.key === 'p' || e.key === 'Escape') pause();
      if (e.key.indexOf('Arrow') === 0 || e.key === ' ') e.preventDefault();
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-toggle]');
      if (!b) return;
      audio.toggle(b.dataset.toggle);
      audio.play('click');
      toggles();
    });
    function tap(id, run) { $(id).addEventListener('click', function () { audio.play('click'); run(); this.blur(); }); }
    tap('btn-adventure', function () {
      var i = 0;
      while (i < c.levels.length - 1 && store.stars(i)) i++;
      levelScreen(c.levels[i].world);
    });
    tap('btn-endless', function () { start('endless', 0); });
    tap('btn-help', help);
    tap('btn-pause', pause);
    tap('btn-levels-back', menu);
    tap('world-prev', function () { levelScreen(page - 1); });
    tap('world-next', function () { levelScreen(page + 1); });
    document.querySelectorAll('.spell').forEach(function (b) {
      b.lastElementChild.textContent = c.spells[b.dataset.spell].cost;
      b.addEventListener('click', function () { choose(b.dataset.spell); b.blur(); });
    });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });
  }

  function build() {
    for (var i = 0; i < c.runes.length; i++) {
      var img = document.createElement('img');
      img.src = 'assets/images/stone-' + (i + 1) + '.png';
      img.alt = '';
      $('box-chain').appendChild(img);
    }
    [[3, 60, 560, 96], [9, 545, 350, 124], [6, 560, 540, 108], [5, 52, 400, 84]].forEach(function (d, k) {
      var img = document.createElement('img');
      img.src = 'assets/images/stone-' + d[0] + '.png';
      img.alt = '';
      img.style.cssText = 'left:' + d[1] + 'px;top:' + d[2] + 'px;width:' + d[3] + 'px;animation-delay:-' + k * 0.7 + 's';
      $('menu-runes').appendChild(img);
    });
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (!battle) return;
    if (!paused) {
      carry += dt;
      while (carry >= 1 / 60) {
        carry -= 1 / 60;
        battle.update(1 / 60);
      }
      refresh();
      if (bubbleTimer > 0) {
        bubbleTimer -= dt;
        if (bubbleTimer <= 0) say('');
      }
      if (step >= 1) {
        pulse -= dt;
        if (pulse <= 0) {
          pulse = 0.7;
          battle.world.bodies.forEach(function (b) {
            if (b.tier !== battle.current || !b.landed) return;
            var p = renderer.toStage(b.x, b.y);
            renderer.ring(p.x, p.y, '#FFFFFF', b.r * 1.5);
          });
        }
      }
      if (finish > 0) {
        finish -= dt;
        if (finish <= 0) finished();
      }
    }
    renderer.update(dt);
    renderer.draw(battle, aiming);
  }

  renderer = new RD.Renderer($('view'), images);
  build();
  resize();
  bind();
  $('menu').classList.add('hidden');
  load(function () {
    $('loading').classList.add('hidden');
    menu();
    requestAnimationFrame(frame);
  });
})();

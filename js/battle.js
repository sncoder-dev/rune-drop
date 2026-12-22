RD.Battle = function (options, emit) {
  var c = RD.config;
  this.mode = options.mode;
  this.index = options.level || 0;
  this.emit = emit || function () {};
  this.world = new RD.World(c.physics, c.well);
  this.score = 0;
  this.drops = 0;
  this.mana = c.mana.start;
  this.combo = 0;
  this.comboTime = 0;
  this.cooldown = 0;
  this.overflow = 0;
  this.state = 'play';
  this.pendingAttack = 0;
  this.attackTurn = 0;
  this.queue = (options.queue || []).slice();
  this.aimX = (c.well.left + c.well.right) / 2;
  this.wave = 0;
  this.setGuardian(this.mode === 'endless' ? this.endlessLevel(0) : c.levels[this.index]);
  this.current = this.pick();
  this.next = this.pick();
};

RD.Battle.prototype = {
  endlessLevel: function (wave) {
    var e = RD.config.endless, sets = [['rock'], ['rock', 'freeze'], ['rock', 'weaken'], ['freeze', 'weaken'], ['rock', 'freeze', 'weaken']];
    return {
      world: wave % 5,
      hp: Math.round(e.hp * Math.pow(e.growth, wave) / 5) * 5,
      every: Math.max(e.minEvery, e.every - Math.floor(wave / 3)),
      attacks: sets[Math.min(wave, 4)],
      weak: 1 + (wave * 2) % 5
    };
  },
  setGuardian: function (level) {
    this.level = level;
    this.hp = this.maxHp = level.hp;
    this.counter = level.every;
  },
  pick: function () {
    if (this.queue.length) return this.queue.shift();
    var w = RD.config.spawnWeights, total = w.reduce(function (a, b) { return a + b; }, 0);
    var r = Math.random() * total;
    for (var i = 0; i < w.length; i++) {
      r -= w[i];
      if (r < 0) return i;
    }
    return 0;
  },
  body: function (tier, x, y, extra) {
    var r = RD.config.runes[tier].radius;
    return this.world.add(Object.assign({ tier: tier, x: x, y: y, r: r, age: 0, over: 0, pop: 1 }, extra));
  },
  clampAim: function (x) {
    var w = RD.config.well, r = RD.config.runes[this.current].radius;
    this.aimX = Math.max(w.left + r + 1, Math.min(w.right - r - 1, x));
    return this.aimX;
  },
  canDrop: function () {
    return this.state === 'play' && this.cooldown <= 0;
  },
  drop: function () {
    if (!this.canDrop()) return false;
    var x = this.clampAim(this.aimX);
    this.body(this.current, x, RD.config.well.dropY, { vy: 220 });
    this.current = this.next;
    this.next = this.pick();
    this.clampAim(this.aimX);
    this.drops++;
    this.cooldown = RD.config.dropDelay;
    if (this.level.every > 0) {
      this.counter--;
      if (this.counter <= 0) {
        this.counter = this.level.every;
        this.pendingAttack = 0.9;
      }
    }
    this.emit('drop', { x: x });
    return true;
  },
  hurt: function (amount) {
    if (this.state !== 'play') return;
    this.hp = Math.max(0, this.hp - amount);
    this.emit('hurt', { amount: amount });
    if (this.hp > 0) return;
    if (this.mode === 'endless') {
      this.score += 100 * (this.wave + 1);
      this.state = 'swap';
    } else {
      this.state = 'won';
    }
    this.emit('defeated', {});
  },
  nextWave: function () {
    this.wave++;
    this.setGuardian(this.endlessLevel(this.wave));
    this.state = 'play';
    this.pendingAttack = 0;
  },
  stars: function () {
    return this.drops <= this.level.par ? 3 : this.drops <= this.level.par * 1.5 ? 2 : 1;
  },
  merge: function (a, b) {
    var c = RD.config, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, tier = a.tier, self = this;
    this.world.remove(a);
    this.world.remove(b);
    this.combo = this.comboTime > 0 ? this.combo + 1 : 1;
    this.comboTime = c.combo.window;
    var scale = Math.min(c.combo.max, 1 + (this.combo - 1) * c.combo.step);
    var weak = tier === this.level.weak;
    var damage = Math.round(c.runes[tier].damage * scale * (weak ? c.weakMultiplier : 1));
    this.score += damage * 2;
    this.mana = Math.min(c.mana.max, this.mana + c.mana.base + tier * c.mana.perTier);
    var reach = c.runes[Math.min(tier + 1, 9)].radius + 16, freed = [];
    this.world.bodies.slice().forEach(function (o) {
      if (!o.curse && !o.ice) return;
      var dx = o.x - x, dy = o.y - y;
      if (Math.sqrt(dx * dx + dy * dy) < reach + o.r) freed.push(o);
    });
    freed.forEach(function (o) { self.free(o); });
    if (tier < c.runes.length - 1) {
      this.body(tier + 1, x, Math.min(y, c.well.floor - 4), { vx: (a.vx + b.vx) / 3, vy: (a.vy + b.vy) / 3, angle: (a.angle + b.angle) / 2, pop: 0, landed: true });
    }
    this.emit('merge', { x: x, y: y, tier: tier, damage: damage, combo: this.combo, weak: weak });
  },
  free: function (o) {
    if (o.curse) {
      this.world.remove(o);
      this.emit('crack', { x: o.x, y: o.y });
    } else if (o.ice) {
      o.ice = false;
      this.emit('thaw', { x: o.x, y: o.y });
    }
  },
  runAttack: function () {
    var kinds = this.level.attacks, kind = kinds[this.attackTurn++ % kinds.length], w = RD.config.well;
    var targets = this.world.bodies.filter(function (b) { return !b.curse && !b.ice; });
    targets.sort(function (a, b) { return b.tier - a.tier; });
    if (kind !== 'rock' && targets.length < 3) kind = 'rock';
    var hits = [];
    if (kind === 'rock') hits.push({ x: w.left + 50 + Math.random() * (w.right - w.left - 100), y: w.dropY });
    if (kind === 'freeze') hits = targets.slice(0, 2);
    if (kind === 'weaken') hits = targets.filter(function (b) { return b.tier > 0; }).slice(0, 1);
    this.emit('attack', { kind: kind, targets: hits });
  },
  applyAttack: function (kind, target) {
    if (this.state !== 'play') return;
    if (kind === 'rock') {
      this.world.add({ curse: true, tier: -1, x: target.x, y: target.y, r: 27, age: 0, over: 0, pop: 1, vy: 260 });
    } else if (this.world.bodies.indexOf(target) >= 0) {
      if (kind === 'freeze') target.ice = true;
      if (kind === 'weaken' && target.tier > 0) {
        target.tier--;
        target.r = RD.config.runes[target.tier].radius;
      }
    }
  },
  spell: function (name, target) {
    var c = RD.config, s = c.spells[name], self = this;
    if (this.state !== 'play' || this.mana < s.cost) return false;
    if (name !== 'quake' && !target) return false;
    if (name === 'rise' && (target.curse || target.tier >= c.runes.length - 1)) return false;
    this.mana -= s.cost;
    if (name === 'hammer') {
      this.world.remove(target);
      this.emit('smash', { x: target.x, y: target.y, tier: target.tier });
    }
    if (name === 'rise') {
      target.ice = false;
      target.tier++;
      target.pop = 0;
      this.emit('rise', { x: target.x, y: target.y, tier: target.tier });
    }
    if (name === 'quake') {
      this.world.bodies.slice().forEach(function (b) {
        if (b.ice || b.curse) self.free(b);
        b.vx += (Math.random() - 0.5) * 900;
        b.vy -= 260 + Math.random() * 420;
        b.over = 0;
      });
      this.emit('quake', {});
    }
    if (s.damage) this.hurt(s.damage);
    return true;
  },
  at: function (x, y) {
    var found = null, best = 1e9;
    this.world.bodies.forEach(function (b) {
      var d = Math.sqrt((b.x - x) * (b.x - x) + (b.y - y) * (b.y - y)) - b.r;
      if (d < 10 && d < best) { best = d; found = b; }
    });
    return found;
  },
  update: function (dt) {
    var c = RD.config, i, self = this;
    if (this.state === 'lost' || this.state === 'won') return;
    this.cooldown -= dt;
    this.comboTime -= dt;
    this.world.bodies.forEach(function (b) {
      b.age += dt;
      if (b.pop < 1) {
        b.pop = Math.min(1, b.pop + dt * 7);
        var full = c.runes[b.tier].radius;
        b.r = full * (0.72 + 0.28 * b.pop);
      }
    });
    this.world.step(dt);
    var used = [];
    for (i = 0; i < this.world.touching.length; i++) {
      var a = this.world.touching[i][0], b = this.world.touching[i][1];
      if (a.curse || b.curse || a.ice || b.ice || a.tier !== b.tier) continue;
      if (a.pop < 1 || b.pop < 1 || used.indexOf(a) >= 0 || used.indexOf(b) >= 0) continue;
      used.push(a, b);
      this.merge(a, b);
    }
    if (this.pendingAttack > 0 && this.state === 'play') {
      this.pendingAttack -= dt;
      if (this.pendingAttack <= 0) this.runAttack();
    }
    var worst = 0;
    this.world.bodies.forEach(function (b) {
      if (b.age > 1 && b.landed && Math.abs(b.vy) < 160 && b.y - b.r < c.well.line) b.over += dt;
      else b.over = Math.max(0, b.over - dt * 2);
      worst = Math.max(worst, b.over);
    });
    this.overflow = worst / c.well.overflowSeconds;
    if (this.overflow >= 1 && this.state === 'play') {
      self.state = 'lost';
      this.emit('lost', {});
    }
  }
};

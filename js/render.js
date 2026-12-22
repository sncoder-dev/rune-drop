RD.Renderer = function (canvas, images) {
  this.canvas = canvas;
  this.ctx = canvas.getContext('2d');
  this.images = images;
  this.glows = {};
  this.reset();
};

RD.Renderer.prototype = {
  reset: function () {
    this.parts = [];
    this.rings = [];
    this.texts = [];
    this.shots = [];
    this.shake = 0;
    this.time = 0;
    this.golem = { pose: 'idle', hold: 0, flash: 0, jolt: 0, fall: 0, enter: 1 };
  },
  layout: function (portrait, scale) {
    this.portrait = portrait;
    this.width = portrait ? 720 : 1280;
    this.height = portrait ? 1280 : 720;
    this.canvas.width = Math.round(this.width * scale);
    this.canvas.height = Math.round(this.height * scale);
    this.scale = scale;
    this.well = portrait ? { x: 30, y: 398, s: 1.1 } : { x: 330, y: 20, s: 1 };
    this.foe = portrait ? { x: 480, y: 470, size: 330 } : { x: 1098, y: 700, size: 372 };
  },
  toWell: function (x, y) {
    return { x: (x - this.well.x) / this.well.s, y: (y - this.well.y) / this.well.s };
  },
  toStage: function (x, y) {
    return { x: this.well.x + x * this.well.s, y: this.well.y + y * this.well.s };
  },
  chest: function () {
    return { x: this.foe.x, y: this.foe.y - this.foe.size * 0.38 };
  },
  glow: function (color) {
    if (!this.glows[color]) {
      var c = document.createElement('canvas');
      c.width = c.height = 64;
      var g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, '#FFFFFF');
      r.addColorStop(0.25, color);
      r.addColorStop(1, color + '00');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      this.glows[color] = c;
    }
    return this.glows[color];
  },
  burst: function (x, y, color, count, power, size) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * 6.283, v = power * (0.3 + Math.random() * 0.7);
      this.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * 0.25, life: 1, rate: 1.2 + Math.random() * 1.4, size: size * (0.5 + Math.random()), color: color, pull: 420 });
    }
    if (this.parts.length > 420) this.parts.splice(0, this.parts.length - 420);
  },
  ring: function (x, y, color, size) {
    this.rings.push({ x: x, y: y, color: color, size: size, life: 1 });
  },
  text: function (x, y, value, color, size) {
    this.texts.push({ x: x, y: y, value: value, color: color, size: size, life: 1 });
  },
  shoot: function (from, to, color, time, image, size, done) {
    var bend = (Math.random() - 0.5) * 160;
    this.shots.push({ a: from, b: to, mx: (from.x + to.x) / 2 + bend * 0.4, my: Math.min(from.y, to.y) - 90 + bend, t: 0, time: time, color: color, image: image, size: size, done: done });
  },
  pose: function (name, hold) {
    this.golem.pose = name;
    this.golem.hold = hold;
  },
  update: function (dt) {
    var g = this.golem;
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 40);
    if (g.hold > 0 && !g.fall) {
      g.hold -= dt;
      if (g.hold <= 0) g.pose = 'idle';
    }
    g.flash = Math.max(0, g.flash - dt * 5);
    g.jolt = Math.max(0, g.jolt - dt * 4);
    g.enter = Math.max(0, g.enter - dt * 2);
    if (g.fall) g.fall = Math.min(1, g.fall + dt * 0.9);
    this.parts = this.parts.filter(function (p) {
      p.life -= dt * p.rate;
      p.vy += p.pull * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return p.life > 0;
    });
    this.rings = this.rings.filter(function (r) { r.life -= dt * 2.6; return r.life > 0; });
    this.texts = this.texts.filter(function (t) { t.life -= dt * 1.15; t.y -= dt * 60; return t.life > 0; });
    var self = this, finished = [];
    this.shots = this.shots.filter(function (s) {
      s.t += dt / s.time;
      var k = Math.min(1, s.t), q = 1 - k;
      s.x = q * q * s.a.x + 2 * q * k * s.mx + k * k * s.b.x;
      s.y = q * q * s.a.y + 2 * q * k * s.my + k * k * s.b.y;
      self.parts.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50, life: 1, rate: 3, size: s.size * 0.6, color: s.color, pull: 0 });
      if (s.t >= 1) finished.push(s);
      return s.t < 1;
    });
    finished.forEach(function (s) { s.done(); });
  },
  sprite: function (image, x, y, size, angle) {
    var c = this.ctx;
    c.save();
    c.translate(x, y);
    if (angle) c.rotate(angle);
    c.drawImage(image, -size / 2, -size / 2, size, size);
    c.restore();
  },
  drawFoe: function (battle) {
    var c = this.ctx, g = this.golem, f = this.foe, id = RD.config.worlds[battle.level.world].id;
    var breath = Math.sin(this.time * 2.6) * 0.014, jolt = g.jolt * Math.sin(this.time * 55) * 12;
    var lunge = g.pose === 'attack' ? Math.sin(Math.min(1, g.hold / 0.7) * Math.PI) * 26 : 0;
    c.save();
    c.translate(f.x + jolt - (this.portrait ? 0 : lunge), f.y + (this.portrait ? lunge * 0.6 : 0));
    c.globalAlpha = Math.max(0, 1 - Math.max(g.enter, g.fall > 0.55 ? (g.fall - 0.55) / 0.45 : 0));
    if (!this.portrait) {
      c.fillStyle = 'rgba(30,40,60,.25)';
      c.beginPath();
      c.ellipse(0, -f.size * 0.085, f.size * 0.36, f.size * 0.05, 0, 0, 7);
      c.fill();
    }
    c.translate(0, g.enter * -80);
    c.scale(1 - breath + g.jolt * 0.05, (1 + breath - g.jolt * 0.07) * (1 - g.fall * 0.55));
    c.rotate(g.fall * 0.12);
    if (g.flash > 0) c.filter = 'brightness(' + (1 + g.flash * 0.9) + ')';
    c.drawImage(this.images['golem-' + id + '-' + g.pose], -f.size / 2, -f.size, f.size, f.size);
    c.restore();
  },
  drawStone: function (b) {
    var c = this.ctx;
    var size = b.r * 2 * (b.pop < 1 ? 1 + Math.sin(b.pop * Math.PI) * 0.16 : 1);
    if (b.curse) return this.sprite(this.images.curse, b.x, b.y, size * 1.05, b.angle);
    this.sprite(this.images['stone-' + (b.tier + 1)], b.x, b.y, size * 1.03, b.angle);
    if (b.ice) {
      c.globalAlpha = 0.62;
      this.sprite(this.images.ice, b.x, b.y, size * 1.12, b.angle);
      c.globalAlpha = 1;
    }
    if (b.over > 0.4) {
      c.globalAlpha = 0.3 + 0.3 * Math.sin(this.time * 16);
      c.fillStyle = '#FF3355';
      c.beginPath();
      c.arc(b.x, b.y, b.r, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    }
  },
  drawGuide: function (battle) {
    var c = this.ctx, w = RD.config.well, x = battle.aimX, r = RD.config.runes[battle.current].radius, y = w.floor - r;
    battle.world.bodies.forEach(function (b) {
      var dx = Math.abs(b.x - x), sum = b.r + r;
      if (dx < sum) y = Math.min(y, b.y - Math.sqrt(sum * sum - dx * dx));
    });
    c.fillStyle = 'rgba(255,255,255,.5)';
    for (var q = w.dropY + r + 14 + (this.time * 40) % 22; q < y + r - 4; q += 22) {
      c.beginPath();
      c.arc(x, q, 3.6, 0, 7);
      c.fill();
    }
    if (y > w.dropY + r) {
      c.globalAlpha = 0.24;
      this.sprite(this.images['stone-' + (battle.current + 1)], x, y, r * 2, 0);
      c.globalAlpha = 1;
    }
  },
  draw: function (battle, mode) {
    var c = this.ctx, self = this, k = this.scale;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!battle) return;
    var sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    c.setTransform(k, 0, 0, k, sx * k, sy * k);
    this.drawFoe(battle);
    c.save();
    c.translate(this.well.x, this.well.y);
    c.scale(this.well.s, this.well.s);
    var w = RD.config.well;
    c.drawImage(this.images.well, 0, 0, w.width, w.height);
    var alarm = Math.min(1, battle.overflow * 2);
    c.strokeStyle = alarm > 0.1 ? 'rgba(255,80,100,' + (0.6 + 0.4 * Math.sin(this.time * 14)) + ')' : 'rgba(255,226,138,.65)';
    c.lineWidth = 4;
    c.setLineDash([14, 12]);
    c.beginPath();
    c.moveTo(w.left + 6, w.line);
    c.lineTo(w.right - 6, w.line);
    c.stroke();
    c.setLineDash([]);
    if (battle.state === 'play' && !mode) this.drawGuide(battle);
    battle.world.bodies.forEach(function (b) { self.drawStone(b); });
    if (mode) {
      c.lineWidth = 5;
      c.strokeStyle = 'rgba(255,255,255,' + (0.55 + 0.4 * Math.sin(this.time * 8)) + ')';
      battle.world.bodies.forEach(function (b) {
        if (mode === 'rise' && b.curse) return;
        c.beginPath();
        c.arc(b.x, b.y, b.r + 3, 0, 7);
        c.stroke();
      });
    }
    if (battle.state === 'play' && !mode) {
      var r = RD.config.runes[battle.current].radius, ready = battle.cooldown <= 0;
      var grow = ready ? 1 : Math.max(0.1, 1 - battle.cooldown / RD.config.dropDelay);
      this.sprite(this.images['stone-' + (battle.current + 1)], battle.aimX, w.dropY + Math.sin(this.time * 4) * 2, r * 2 * grow, 0);
    }
    c.restore();
    this.rings.forEach(function (r) {
      c.globalAlpha = r.life;
      c.strokeStyle = r.color;
      c.lineWidth = 12 * r.life + 1;
      c.beginPath();
      c.arc(r.x, r.y, r.size * (1.7 - r.life * 0.9), 0, 7);
      c.stroke();
    });
    c.globalCompositeOperation = 'lighter';
    this.parts.forEach(function (p) {
      var s = p.size * p.life;
      c.globalAlpha = Math.min(1, p.life * 1.4);
      c.drawImage(self.glow(p.color), p.x - s, p.y - s, s * 2, s * 2);
    });
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    this.shots.forEach(function (s) {
      if (s.image) self.sprite(self.images[s.image], s.x, s.y, s.size * 2.2, s.t * 9);
      else c.drawImage(self.glow(s.color), s.x - s.size * 1.6, s.y - s.size * 1.6, s.size * 3.2, s.size * 3.2);
    });
    c.textAlign = 'center';
    c.lineJoin = 'round';
    this.texts.forEach(function (t) {
      c.globalAlpha = Math.min(1, t.life * 2.2);
      c.font = t.size * (t.life > 0.85 ? 1 + (t.life - 0.85) * 3 : 1) + "px 'Titan One'";
      c.lineWidth = 9;
      c.strokeStyle = '#2B2A5F';
      c.strokeText(t.value, t.x, t.y);
      c.fillStyle = t.color;
      c.fillText(t.value, t.x, t.y);
    });
    c.globalAlpha = 1;
  }
};

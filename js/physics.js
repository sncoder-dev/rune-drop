RD.World = function (settings, bounds) {
  this.settings = settings;
  this.bounds = bounds;
  this.bodies = [];
  this.touching = [];
};

RD.World.prototype.add = function (body) {
  body.px = body.x;
  body.py = body.y;
  body.vx = body.vx || 0;
  body.vy = body.vy || 0;
  body.angle = body.angle || 0;
  body.spin = body.spin || 0;
  this.bodies.push(body);
  return body;
};

RD.World.prototype.remove = function (body) {
  var i = this.bodies.indexOf(body);
  if (i >= 0) this.bodies.splice(i, 1);
};

RD.World.prototype.step = function (dt) {
  var s = this.settings, w = this.bounds, list = this.bodies;
  var n = s.substeps, h = dt / n, limit = 260 * h;
  var pairs = [], i, j, a, b, k, c;
  this.touching = [];
  for (i = 0; i < list.length; i++) {
    a = list[i];
    for (j = i + 1; j < list.length; j++) {
      b = list[j];
      var reach = a.r + b.r + 14, ax = a.x - b.x, ay = a.y - b.y;
      if (ax * ax + ay * ay < reach * reach) pairs.push([a, b, false]);
    }
  }
  for (k = 0; k < n; k++) {
    var contacts = [];
    for (i = 0; i < list.length; i++) {
      a = list[i];
      a.vy += s.gravity * h;
      a.px = a.x;
      a.py = a.y;
      a.x += a.vx * h;
      a.y += a.vy * h;
      a.angle += a.spin * h;
    }
    for (var pass = 0; pass < 2; pass++) {
      for (i = 0; i < pairs.length; i++) {
        a = pairs[i][0];
        b = pairs[i][1];
        var dx = b.x - a.x, dy = b.y - a.y, sum = a.r + b.r, d2 = dx * dx + dy * dy;
        if (d2 >= sum * sum) continue;
        var d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d;
        var ma = 1 / (a.r * a.r), mb = 1 / (b.r * b.r), total = ma + mb;
        var fix = Math.min(sum - d, limit * 2);
        a.x -= nx * fix * ma / total;
        a.y -= ny * fix * ma / total;
        b.x += nx * fix * mb / total;
        b.y += ny * fix * mb / total;
        pairs[i][2] = true;
        if (pass === 0) contacts.push([a, b, nx, ny, fix]);
      }
      for (i = 0; i < list.length; i++) {
        a = list[i];
        if (a.x - a.r < w.left) {
          if (pass === 0) contacts.push([a, null, -1, 0, w.left - a.x + a.r]);
          a.x = w.left + a.r;
        }
        if (a.x + a.r > w.right) {
          if (pass === 0) contacts.push([a, null, 1, 0, a.x + a.r - w.right]);
          a.x = w.right - a.r;
        }
        if (a.y + a.r > w.floor) {
          if (pass === 0) contacts.push([a, null, 0, 1, a.y + a.r - w.floor]);
          a.y = w.floor - a.r;
          a.landed = true;
        }
      }
    }
    for (i = 0; i < list.length; i++) {
      a = list[i];
      a.oldX = a.vx;
      a.oldY = a.vy;
      a.vx = (a.x - a.px) / h;
      a.vy = (a.y - a.py) / h;
      var before = Math.sqrt(a.oldX * a.oldX + a.oldY * a.oldY), after = Math.sqrt(a.vx * a.vx + a.vy * a.vy);
      var most = Math.max(before, s.maxPush);
      if (after > most) {
        a.vx *= most / after;
        a.vy *= most / after;
      }
    }
    for (i = 0; i < contacts.length; i++) {
      c = contacts[i];
      a = c[0];
      b = c[1];
      var ux = c[2], uy = c[3], tx = -uy, ty = ux;
      var ia = 1 / (a.r * a.r), ib = b ? 1 / (b.r * b.r) : 0;
      var rx = (b ? b.vx : 0) - a.vx, ry = (b ? b.vy : 0) - a.vy;
      var slide = rx * tx + ry * ty - (b ? b.spin * b.r : 0) - a.spin * a.r;
      var cap = s.friction * c[4] / h;
      var push = Math.max(-cap, Math.min(cap, slide / 3));
      var sa = ia / (ia + ib), sb = ib / (ia + ib);
      a.vx += tx * push * sa;
      a.vy += ty * push * sa;
      a.spin += 2 * push * sa / a.r;
      if (b) {
        b.vx -= tx * push * sb;
        b.vy -= ty * push * sb;
        b.spin += 2 * push * sb / b.r;
      }
      var ox = (b ? b.oldX : 0) - a.oldX, oy = (b ? b.oldY : 0) - a.oldY;
      var impact = ox * ux + oy * uy;
      if (impact < -120) {
        var bounce = -impact * s.bounce;
        a.vx -= ux * bounce * sa;
        a.vy -= uy * bounce * sa;
        if (b) {
          b.vx += ux * bounce * sb;
          b.vy += uy * bounce * sb;
        }
        a.impact = Math.max(a.impact || 0, -impact);
        if (b) b.impact = Math.max(b.impact || 0, -impact);
      }
    }
    for (i = 0; i < list.length; i++) {
      a = list[i];
      a.vx *= 0.9994;
      a.vy *= 0.9994;
      a.spin *= 0.997;
    }
  }
  for (i = 0; i < pairs.length; i++) {
    if (pairs[i][2]) {
      pairs[i][0].landed = pairs[i][1].landed = true;
      this.touching.push(pairs[i]);
    }
  }
};

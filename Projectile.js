export default class Projectile {
  constructor(image, x = 0, y = 0, vx = 0, vy = 0, options = {}) {
    this.image = image;
    this._nearbyBlocks = [];
    this.alive = false;

    if (image) {
      this.drawHeight = options.height ?? 18;
      this.drawWidth =
        this.drawHeight * (image.naturalWidth / image.naturalHeight);
    }

    if (arguments.length > 1) {
      this.reset(x, y, vx, vy, options);
    }
  }

  // Переиспользование снаряда из пула объектов без выделения новой памяти
  reset(x, y, vx, vy, options = {}) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;

    this.radius = options.radius ?? 5;
    this.life = options.life ?? 5;
    this.angle = Math.atan2(vy, vx);
    this.alive = true;

    if (this.image && options.height) {
      this.drawHeight = options.height;
      this.drawWidth =
        this.drawHeight * (this.image.naturalWidth / this.image.naturalHeight);
    }
  }

  detonate(x = this.x, y = this.y) {
    if (!this.alive) return null;

    this.x = x;
    this.y = y;
    this.alive = false;

    return { x: this.x, y: this.y };
  }

  intersectsRect(cx, cy, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= this.radius * this.radius;
  }

  pushOutsideSurface(cx, cy, rect, dirX, dirY) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    const dist = Math.hypot(dx, dy);

    const surfaceOffset = 2;

    if (dist > 0.001) {
      return {
        x: closestX + (dx / dist) * surfaceOffset,
        y: closestY + (dy / dist) * surfaceOffset,
      };
    }

    return {
      x: cx - dirX * surfaceOffset,
      y: cy - dirY * surfaceOffset,
    };
  }

  update(
    dt,
    gravity,
    gameMap,
    bounds = { width: 960, height: 540 },
    beetleManager = null
  ) {
    if (!this.alive) return null;

    this.life -= dt;
    if (this.life <= 0) {
      this.alive = false;
      return null;
    }

    const prevX = this.x;
    const prevY = this.y;

    this.vy += gravity * dt;

    const nextX = prevX + this.vx * dt;
    const nextY = prevY + this.vy * dt;

    this.angle = Math.atan2(this.vy, this.vx);

    const minX = Math.min(prevX, nextX) - this.radius - 2;
    const minY = Math.min(prevY, nextY) - this.radius - 2;
    const maxX = Math.max(prevX, nextX) + this.radius + 2;
    const maxY = Math.max(prevY, nextY) + this.radius + 2;
    const candidates = gameMap.queryRect(
      minX,
      minY,
      maxX,
      maxY,
      this._nearbyBlocks
    );

    const moveDist = Math.hypot(nextX - prevX, nextY - prevY);
    const stepSize = 2;
    const steps = Math.max(1, Math.ceil(moveDist / stepSize));

    const dirX =
      moveDist > 0.0001 ? (nextX - prevX) / moveDist : Math.cos(this.angle);
    const dirY =
      moveDist > 0.0001 ? (nextY - prevY) / moveDist : Math.sin(this.angle);

    let lastFreeX = prevX;
    let lastFreeY = prevY;

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sampleX = prevX + (nextX - prevX) * t;
      const sampleY = prevY + (nextY - prevY) * t;

      // 1. Проверка границ арены
      if (sampleX - this.radius <= 0) {
        return this.detonate(2, sampleY);
      }
      if (sampleX + this.radius >= bounds.width) {
        return this.detonate(bounds.width - 2, sampleY);
      }
      if (sampleY + this.radius >= bounds.height) {
        return this.detonate(sampleX, bounds.height - 2);
      }

      // 2. Проверка прямого попадания снаряда в любого активного жука
      if (
        beetleManager &&
        beetleManager.checkProjectileHit(sampleX, sampleY, this.radius)
      ) {
        return this.detonate(sampleX, sampleY);
      }

      // 3. Проверка контакта с блоками карты
      for (let i = 0; i < candidates.length; i++) {
        const rect = candidates[i];
        if (this.intersectsRect(sampleX, sampleY, rect)) {
          const safePos = this.pushOutsideSurface(
            lastFreeX,
            lastFreeY,
            rect,
            dirX,
            dirY
          );
          return this.detonate(safePos.x, safePos.y);
        }
      }

      lastFreeX = sampleX;
      lastFreeY = sampleY;
    }

    this.x = nextX;
    this.y = nextY;

    return null;
  }

  draw(ctx) {
    if (!this.alive || !this.image) return;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    ctx.imageSmoothingEnabled = false;

    ctx.drawImage(
      this.image,
      -this.drawWidth / 2,
      -this.drawHeight / 2,
      this.drawWidth,
      this.drawHeight
    );

    ctx.restore();
  }
}

export class Beetle {
  constructor(image, blockSize) {
    this.image = image;

    this.height = blockSize * 0.58;
    const aspect =
      image && image.naturalWidth && image.naturalHeight
        ? image.naturalWidth / image.naturalHeight
        : 1.2;
    this.width = this.height * aspect;
    this.hitRadius = Math.max(this.width, this.height) * 0.44;

    this.baseSpeed = 100;
    this.speed = this.baseSpeed;
    this.maxHealth = 100;
    this.health = this.maxHealth;
    this.alive = false;
    this.damage = 15;
    this.attackCooldown = 0.85;
    this.attackTimer = 0;

    this.surfaceX = 0;
    this.surfaceY = 0;

    this.state = "emerging";
    this.emergeDuration = 0.7;
    this.emergeTimer = 0;
    this.emergeDepth = this.height * 0.9;

    this.x = 0;
    this.y = 0;
    this.nx = 0;
    this.ny = -1;

    this.surfaceAngle = 0;
    this.spawnOffsetAngle = Math.PI / 2;
    this.spriteScaleX = 1;
    this.dirToPlayer = -1;

    this.walkTime = 0;
    this.walkCycleSpeed = 9;
    this.walkLiftHeight = this.height * 0.14;
    this.walkTiltRad = (30 * Math.PI) / 180;

    this.attackAnimTimer = 0;
    this.attackAnimDuration = 0.4;
    this.attackTiltRad = (30 * Math.PI) / 180;
  }

  spawn(block, playerX) {
    this.alive = true;
    this.health = this.maxHealth;
    this.attackTimer = 0;
    this.attackAnimTimer = 0;

    const speedFactor = 0.7 + Math.random() * 0.7;
    this.speed = this.baseSpeed * speedFactor;
    this.walkCycleSpeed = 9 * speedFactor;

    this.surfaceX = block.x + block.width / 2;
    this.surfaceY = block.y;

    this.state = "emerging";
    this.emergeTimer = 0;
    this.x = this.surfaceX;
    this.y = this.surfaceY + this.emergeDepth;

    this.nx = 0;
    this.ny = -1;
    this.surfaceAngle = 0;

    const dx = playerX - this.x;
    this.dirToPlayer = dx >= 0 ? 1 : -1;
    this.spriteScaleX = dx >= 0 ? -1 : 1;
    this.spawnOffsetAngle = (this.dirToPlayer >= 0 ? -1 : 1) * (Math.PI / 2);
    this.walkTime = Math.random() * Math.PI * 2;
  }

  takeDamage(amount) {
    if (!this.alive) return;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
    }
  }

  // Проверка попадания в радиус взрыва или ударной волны (dx^2 + dy^2 <= R^2)
  onExplosion(explosionX, explosionY, radiusSq) {
    if (!this.alive) return;
    const halfH = this.height * 0.5;
    const cx = this.x + this.nx * halfH;
    const cy = this.y + this.ny * halfH;

    const dx = cx - explosionX;
    const dy = cy - explosionY;
    if (dx * dx + dy * dy <= radiusSq) {
      this.takeDamage(this.health);
    }
  }

  intersectsCircle(cx, cy, radius) {
    if (!this.alive) return false;
    const halfH = this.height * 0.5;
    const bx = this.x + this.nx * halfH;
    const by = this.y + this.ny * halfH;

    const dx = bx - cx;
    const dy = by - cy;
    const combinedR = this.hitRadius + radius;
    return dx * dx + dy * dy <= combinedR * combinedR;
  }

  update(dt, player, gameMap, onStompShockwave = null) {
    if (!this.alive) return;

    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
    }
    if (this.attackAnimTimer > 0) {
      this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dt);
    }

    const dxToPlayer = player.x - this.x;
    if (Math.abs(dxToPlayer) > 1) {
      this.dirToPlayer = dxToPlayer >= 0 ? 1 : -1;
      this.spriteScaleX = dxToPlayer >= 0 ? -1 : 1;
    }

    if (this.state === "emerging") {
      this.emergeTimer += dt;
      const t = Math.min(1, this.emergeTimer / this.emergeDuration);
      const ease = 1 - (1 - t) * (1 - t);

      this.x = this.surfaceX;
      this.y = this.surfaceY + this.emergeDepth * (1 - ease);
      const sign = this.dirToPlayer >= 0 ? -1 : 1;
      this.spawnOffsetAngle = sign * (Math.PI / 2) * (1 - ease);

      if (t >= 1) {
        this.state = "chasing";
        this.spawnOffsetAngle = 0;
        this.y = this.surfaceY;
      }

      if (!player.dead) {
        this.checkPlayerContact(player, onStompShockwave);
      }
      return;
    }

    if (!player.dead) {
      this.moveAlongSurface(dt, player, gameMap);
      this.checkPlayerContact(player, onStompShockwave);
    }
  }

  moveAlongSurface(dt, player, gameMap) {
    const step = this.speed * dt;
    const probe = 3;
    const moveDirX = player.x >= this.x ? 1 : -1;

    let tx = 0;
    let ty = 0;

    if (this.ny === -1) {
      tx = moveDirX;
      ty = 0;
    } else if (this.nx !== 0) {
      tx = 0;
      ty = this.nx === -moveDirX ? -1 : 1;
    } else if (this.ny === 1) {
      tx = moveDirX;
      ty = 0;
    }

    const nextX = this.x + tx * step;
    const nextY = this.y + ty * step;

    const wallCheckX =
      nextX + tx * (this.width * 0.42) + this.nx * (this.height * 0.35);
    const wallCheckY =
      nextY + ty * (this.width * 0.42) + this.ny * (this.height * 0.35);
    const hitWall = gameMap.getBlockAt(wallCheckX, wallCheckY);

    if (hitWall) {
      this.nx = -tx;
      this.ny = -ty;

      if (this.nx === -1) this.x = hitWall.x;
      if (this.nx === 1) this.x = hitWall.x + hitWall.width;
      if (this.ny === -1) this.y = hitWall.y;
      if (this.ny === 1) this.y = hitWall.y + hitWall.height;

      this.updateSurfaceAngle();
      this.walkTime += dt * this.walkCycleSpeed;
      return;
    }

    const supportCheckX = nextX - this.nx * probe;
    const supportCheckY = nextY - this.ny * probe;
    const supportBlock = gameMap.getBlockAt(supportCheckX, supportCheckY);

    if (supportBlock) {
      this.x = nextX;
      this.y = nextY;
      this.walkTime += dt * this.walkCycleSpeed;
      return;
    }

    const prevBlock = gameMap.getBlockAt(
      this.x - this.nx * probe,
      this.y - this.ny * probe
    );

    if (prevBlock) {
      if (tx > 0) this.x = prevBlock.x + prevBlock.width;
      if (tx < 0) this.x = prevBlock.x;
      if (ty > 0) this.y = prevBlock.y + prevBlock.height;
      if (ty < 0) this.y = prevBlock.y;

      this.nx = tx;
      this.ny = ty;
      this.x +=
        -this.nx * 0.1 + (this.ny !== 0 ? moveDirX * 2 : 0);
      this.y += -this.ny * 0.1 + (this.nx !== 0 ? 2 : 0);

      this.updateSurfaceAngle();
      this.walkTime += dt * this.walkCycleSpeed;
    } else {
      this.y += 220 * dt;
      this.nx = 0;
      this.ny = -1;
      this.updateSurfaceAngle();
      const landed = gameMap.getBlockAt(this.x, this.y + probe);
      if (landed) {
        this.y = landed.y;
      }
    }
  }

  updateSurfaceAngle() {
    this.surfaceAngle = Math.atan2(this.ny, this.nx) + Math.PI / 2;
  }

  checkPlayerContact(player, onStompShockwave = null) {
    if (player.dead || !this.alive) return;

    const halfH = this.height * 0.5;
    const cx = this.x + this.nx * halfH;
    const cy = this.y + this.ny * halfH;
    const r = this.hitRadius;

    const pLeft = player.x - player.width * 0.5;
    const pRight = player.x + player.width * 0.5;
    const pTop = player.y;
    const pBottom = player.y + player.height;

    const overlaps =
      cx - r <= pRight &&
      cx + r >= pLeft &&
      cy - r <= pBottom &&
      cy + r >= pTop;

    if (!overlaps) return;

    // Если игрок падает сверху вниз (vy > 0) и его ноги находятся выше или на уровне центра жука:
    // игрок не умирает — жук погибает и срабатывает ударная волна
    const isFallingFromAbove = player.vy > 0 && pBottom <= cy + r * 0.45;

    if (isFallingFromAbove) {
      this.takeDamage(this.health);
      if (typeof onStompShockwave === "function") {
        onStompShockwave(player.x, pBottom);
      }
      return;
    }

    // Обычное столкновение сбоку или снизу — мгновенная смерть игрока
    this.attackTimer = this.attackCooldown;
    this.attackAnimTimer = this.attackAnimDuration;

    if (typeof player.takeDamage === "function") {
      player.takeDamage(this.damage);
    }
  }

  draw(ctx) {
    if (!this.alive || !this.image) return;

    let localLiftY = 0;
    let animTiltAngle = 0;

    if (this.state === "emerging") {
      animTiltAngle = this.spawnOffsetAngle;
    } else if (this.attackAnimTimer > 0) {
      const progress = 1 - this.attackAnimTimer / this.attackAnimDuration;
      const pulse = Math.sin(progress * Math.PI);
      animTiltAngle = this.dirToPlayer * this.attackTiltRad * pulse;
      localLiftY = 0;
    } else {
      const phase = this.walkTime % (Math.PI * 2);
      const lift = Math.abs(Math.sin(phase));
      const tilt = Math.sin(phase);
      localLiftY = -lift * this.walkLiftHeight;
      animTiltAngle = tilt * this.walkTiltRad;
    }

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.surfaceAngle);
    ctx.translate(0, localLiftY + 1);
    ctx.rotate(animTiltAngle);
    ctx.scale(this.spriteScaleX, 1);
    ctx.imageSmoothingEnabled = false;

    ctx.drawImage(
      this.image,
      -this.width / 2,
      -this.height,
      this.width,
      this.height
    );

    ctx.restore();
  }
}

export class BeetleManager {
  constructor(beetleImage, blockSize, options = {}) {
    this.beetleImage = beetleImage;
    this.blockSize = blockSize;

    this.maxBeetles = options.maxBeetles ?? 18;
    this.spawnInterval = options.spawnInterval ?? 1.2;
    this.spawnTimer = 0.6;

    this.pool = Array.from(
      { length: this.maxBeetles },
      () => new Beetle(beetleImage, blockSize)
    );
    this._candidateBuffer = [];
  }

  acquireFromPool() {
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].alive) {
        return this.pool[i];
      }
    }
    return null;
  }

  spawnFromRandomBlock(gameMap, player) {
    const beetle = this.acquireFromPool();
    if (!beetle) return false;

    const candidates = this._candidateBuffer;
    candidates.length = 0;

    const minDistSq = (gameMap.blockSize * 2.2) ** 2;

    for (let r = 1; r < gameMap.rows - 1; r++) {
      for (let c = 1; c < gameMap.cols - 1; c++) {
        const block = gameMap.grid[r][c];
        const blockAbove = gameMap.grid[r - 1][c];
        if (block && block.destructible && !blockAbove) {
          const dx = block.x + block.width * 0.5 - player.x;
          if (dx * dx > minDistSq) {
            candidates.push(block);
          }
        }
      }
    }
    if (candidates.length === 0) return false;
    const chosenBlock =
      candidates[Math.floor(Math.random() * candidates.length)];
    beetle.spawn(chosenBlock, player.x);
    return true;
  }
  onExplosion(explosionX, explosionY, radius) {
    const radiusSq = radius * radius;
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].alive) {
        this.pool[i].onExplosion(explosionX, explosionY, radiusSq);
      }
    }
  }
  checkProjectileHit(cx, cy, radius) {
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].alive && this.pool[i].intersectsCircle(cx, cy, radius)) {
        return true;
      }
    }
    return false;
  }
  update(dt, player, gameMap, onStompShockwave = null) {
    if (!player.dead) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnFromRandomBlock(gameMap, player);
        this.spawnTimer = this.spawnInterval;
      }
    }
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].alive) {
        this.pool[i].update(dt, player, gameMap, onStompShockwave);
      }
    }
  }
  draw(ctx) {
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].alive) {
        this.pool[i].draw(ctx);
      }
    }
  }
}
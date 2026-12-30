export default class Player {
  constructor(images, x, y) {
    this.images = images;
    this.startX = x;
    this.startY = y;

    this.playerScale = 1.1;
    this.width = 17 * this.playerScale;
    this.height = 30 * this.playerScale;

    this.handOffsetX = 4 * this.playerScale;
    this.handOffsetY = 14 * this.playerScale + 4 * (this.playerScale / 1.5);
    this.weaponHeight = 77 * this.playerScale;

    this.moveSpeed = 250;
    this.gravity = 1050;

    this.walkSpeed = 10;
    this.walkHeight = 4 * this.playerScale;
    this.walkAngle = (15 * Math.PI) / 180;
    this.walkReturnSpeed = 12;
    this.walkPhase = 0;
    this.walkBlend = 0;

    this.recoil = 0;
    this.recoilAmount = 8 * this.playerScale;
    this.recoilReturnSpeed = 18;

    this.reloadDuration = 1.2;
    this.reloadTimer = 0;
    this.reloadIndicatorSize = 14 * this.playerScale;
    this.reloadIndicatorOffsetY = 12 * this.playerScale;

    this.weaponAngle = 0;
    this.dead = false;
    this._nearbyBlocks = [];

    this.reset();
  }

  reset() {
    this.x = this.startX;
    this.y = this.startY;

    this.vx = 0;
    this.vy = 0;

    this.grounded = false;
    this.facingRight = true;
    this.dead = false;

    this.walkPhase = 0;
    this.walkBlend = 0;
    this.recoil = 0;
    this.reloadTimer = 0;
    this.weaponAngle = 0;
  }

  takeDamage(amount) {
    if (this.dead) return;
    if (amount > 0) {
      this.dead = true;
      this.vx = 0;
      this.walkBlend = 0;
      this.reloadTimer = 0;
    }
  }

  canFire() {
    return !this.dead && this.reloadTimer <= 0;
  }

  triggerFire() {
    if (this.dead) return;
    this.recoil = this.recoilAmount;
    this.reloadTimer = this.reloadDuration;
  }

  update(dt, commands, gameMap, onLandShockwave = null) {
    const wasAirborne = !this.grounded;

    if (!this.dead) {
      this.weaponAngle = commands.weaponAngle;

      if (this.reloadTimer > 0) {
        this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      }

      const horizontalDirection = Math.cos(this.weaponAngle);
      if (Math.abs(horizontalDirection) > 0.0001) {
        this.facingRight = horizontalDirection > 0;
      }
    }

    const targetVelocityX = this.dead ? 0 : commands.moveX * this.moveSpeed;
    const response = this.grounded ? 12 : 2.2;
    const blend = Math.min(1, dt * response);

    this.vx += (targetVelocityX - this.vx) * blend;
    this.vy += this.gravity * dt;

    const halfW = this.width / 2;
    const eps = 0.05;

    // 1. Движение и коллизия по горизонтали
    this.x += this.vx * dt;
    const nearbyX = gameMap.queryRect(
      this.x - halfW - 2,
      this.y - 2,
      this.x + halfW + 2,
      this.y + this.height + 2,
      this._nearbyBlocks
    );

    for (let i = 0; i < nearbyX.length; i++) {
      const rect = nearbyX[i];
      const overlapX =
        this.x + halfW > rect.x + eps &&
        this.x - halfW < rect.x + rect.width - eps;
      const overlapY =
        this.y + this.height > rect.y + eps &&
        this.y < rect.y + rect.height - eps;

      if (overlapX && overlapY) {
        if (this.vx > 0) {
          this.x = rect.x - halfW;
        } else if (this.vx < 0) {
          this.x = rect.x + rect.width + halfW;
        }
        this.vx = 0;
      }
    }

    // 2. Движение и коллизия по вертикали
    const fallSpeedBeforeLand = this.vy;
    this.y += this.vy * dt;
    this.grounded = false;
    const nearbyY = gameMap.queryRect(
      this.x - halfW - 2,
      this.y - 2,
      this.x + halfW + 2,
      this.y + this.height + 2,
      this._nearbyBlocks
    );

    for (let i = 0; i < nearbyY.length; i++) {
      const rect = nearbyY[i];
      const overlapX =
        this.x + halfW > rect.x + eps &&
        this.x - halfW < rect.x + rect.width - eps;
      const overlapY =
        this.y + this.height > rect.y + eps &&
        this.y < rect.y + rect.height - eps;

      if (overlapX && overlapY) {
        if (this.vy >= 0) {
          this.y = rect.y - this.height;
          this.vy = 0;
          this.grounded = true;
        } else if (this.vy < 0) {
          this.y = rect.y + rect.height;
          this.vy = 0;
        }
      }
    }

    // Ударная волна при приземлении падающего игрока на землю (блоки)
    if (
      !this.dead &&
      wasAirborne &&
      this.grounded &&
      fallSpeedBeforeLand > 40 &&
      typeof onLandShockwave === "function"
    ) {
      onLandShockwave(this.x, this.y + this.height);
    }

    if (this.dead) {
      this.walkBlend = 0;
      this.recoil = 0;
      return;
    }

    const isWalking = this.grounded && Math.abs(commands.moveX) > 0.01;
    const targetWalkBlend = isWalking ? 1 : 0;
    const walkBlendAmount = Math.min(1, dt * this.walkReturnSpeed);

    this.walkBlend += (targetWalkBlend - this.walkBlend) * walkBlendAmount;

    if (isWalking) {
      this.walkPhase += dt * this.walkSpeed;
    }

    this.recoil += (0 - this.recoil) * Math.min(1, dt * this.recoilReturnSpeed);
    if (this.recoil < 0.05) {
      this.recoil = 0;
    }
  }

  applyExplosion(explosionX, explosionY, radius, power) {
    if (this.dead) return;

    const centerX = this.x;
    const centerY = this.y + this.height / 2;

    let dx = centerX - explosionX;
    let dy = centerY - explosionY;
    let distance = Math.hypot(dx, dy);

    if (distance >= radius) return;

    if (distance < 0.001) {
      dx = 0;
      dy = -1;
      distance = 1;
    }

    const length = Math.hypot(dx, dy) || 1;
    const nx = dx / length;
    const ny = dy / length;

    const falloff = 1 - Math.min(distance / radius, 1);

    this.vx += nx * power * falloff;
    this.vy += (ny * power * 0.35 - power * 0.9) * falloff;
    this.grounded = false;
  }

  getHand() {
    const facing = this.facingRight ? 1 : -1;
    return {
      x: this.x + facing * this.handOffsetX,
      y: this.y + this.handOffsetY,
    };
  }

  getWeaponGeometry() {
    const image = this.images.weapon;
    const drawHeight = this.weaponHeight;
    const drawWidth =
      drawHeight * (image.naturalWidth / image.naturalHeight);
    const gripX = drawWidth * 0.28;

    return {
      image,
      drawWidth,
      drawHeight,
      gripX,
    };
  }

  getMuzzle(angle = this.weaponAngle) {
    const hand = this.getHand();
    const { drawWidth, gripX } = this.getWeaponGeometry();
    const tip = drawWidth - gripX - this.recoil;

    return {
      x: hand.x + Math.cos(angle) * tip,
      y: hand.y + Math.sin(angle) * tip,
      angle,
    };
  }

  draw(ctx) {
    if (this.dead) {
      const deadImg = this.images.dead || this.images.idle;
      this.drawDeadCharacter(ctx, deadImg);
      return;
    }

    const characterImage = this.grounded
      ? this.images.idle
      : this.images.jump;

    this.drawCharacter(ctx, characterImage);
    this.drawWeapon(ctx);
    this.drawReloadIndicator(ctx);
  }

  drawDeadCharacter(ctx, image) {
    const drawHeight = this.height;
    const drawWidth =
      drawHeight * (image.naturalWidth / image.naturalHeight);

    ctx.save();
    ctx.translate(this.x, this.y + this.height);
    ctx.scale(this.facingRight ? 1 : -1, 1);
    ctx.imageSmoothingEnabled = false;

    ctx.drawImage(
      image,
      -drawWidth / 2,
      -drawHeight,
      drawWidth,
      drawHeight
    );

    ctx.restore();
  }

  drawCharacter(ctx, image) {
    const drawHeight = this.height;
    const drawWidth =
      drawHeight * (image.naturalWidth / image.naturalHeight);

    const wave = Math.sin(this.walkPhase);
    const bob = Math.abs(wave) * this.walkHeight * this.walkBlend;
    const bodyAngle = wave * this.walkAngle * this.walkBlend;

    ctx.save();
    ctx.translate(this.x, this.y + this.height);
    ctx.rotate(bodyAngle);
    ctx.scale(this.facingRight ? 1 : -1, 1);

    ctx.drawImage(
      image,
      -drawWidth / 2,
      -drawHeight - bob,
      drawWidth,
      drawHeight
    );

    ctx.restore();
  }

  drawWeapon(ctx) {
    const hand = this.getHand();
    const { image, drawWidth, drawHeight, gripX } = this.getWeaponGeometry();

    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(this.weaponAngle);

    if (!this.facingRight) {
      ctx.scale(1, -1);
    }

    ctx.drawImage(
      image,
      -gripX - this.recoil,
      -drawHeight / 2,
      drawWidth,
      drawHeight
    );

    ctx.restore();
  }

  drawReloadIndicator(ctx) {
    if (this.reloadTimer <= 0 || this.reloadDuration <= 0) return;

    const frames = this.images.reloadFrames;
    if (!frames || frames.length === 0) return;

    const progress = 1 - this.reloadTimer / this.reloadDuration;
    const frameIndex = Math.min(
      frames.length - 1,
      Math.floor(progress * frames.length)
    );

    const frame = frames[frameIndex];
    if (!frame) return;

    const drawHeight = this.reloadIndicatorSize;
    const drawWidth =
      drawHeight * (frame.naturalWidth / frame.naturalHeight);

    const drawX = this.x - drawWidth / 2;
    const drawY = this.y - this.reloadIndicatorOffsetY - drawHeight / 2;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame, drawX, drawY, drawWidth, drawHeight);
    ctx.restore();
  }
}

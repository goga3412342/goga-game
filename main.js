import Player from "./Player.js";
import Input from "./Input.js";
import Projectile from "./Projectile.js";
import Explosion from "./Explosion.js";
import GameMap from "./Map.js";
import { BeetleManager } from "./Beetle.js";

const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });

if (!ctx) {
  throw new Error("Браузер не смог создать Canvas 2D-контекст.");
}

const WIDTH = 960;
let HEIGHT = 540;

const SHOT_SPEED = 520;
const SHOT_GRAVITY = 900;

const EXPLOSION_RADIUS = 95;
const EXPLOSION_POWER = 880;
const EXPLOSION_ANIMATION_FPS = 12;

const CAMERA_ZOOM = 0.8;
const CAMERA_DEADZONE_W = 0.25;
const CAMERA_DEADZONE_H = 0.25;
const CAMERA_LERP_SPEED = 8;

const camera = {
  x: WIDTH / 2,
  y: HEIGHT / 2,
  zoom: CAMERA_ZOOM,
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Failed to load image: " + src));
    image.src = src;
  });
}

async function loadImageSafe(paths, fallback = null) {
  for (const src of paths) {
    try {
      return await loadImage(src);
    } catch {
      // Пробуем следующий вариант пути
    }
  }
  return fallback;
}

function prepareBeetleSprite(image) {
  const w = image.naturalWidth;
  const h = image.naturalHeight;

  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = w;
  tempCanvas.height = h;
  const tempCtx = tempCanvas.getContext("2d");

  tempCtx.drawImage(image, 0, 0);
  const imgData = tempCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (r > 235 && g > 235 && b > 235) {
        data[idx + 3] = 0;
      } else if (a > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  tempCtx.putImageData(imgData, 0, 0);

  if (maxX < minX || maxY < minY) {
    tempCanvas.naturalWidth = w;
    tempCanvas.naturalHeight = h;
    return tempCanvas;
  }

  const trimmedW = maxX - minX + 1;
  const trimmedH = maxY - minY + 1;
  const trimmedCanvas = document.createElement("canvas");
  trimmedCanvas.width = trimmedW;
  trimmedCanvas.height = trimmedH;

  const trimmedCtx = trimmedCanvas.getContext("2d");
  trimmedCtx.drawImage(
    tempCanvas,
    minX,
    minY,
    trimmedW,
    trimmedH,
    0,
    0,
    trimmedW,
    trimmedH
  );

  trimmedCanvas.naturalWidth = trimmedW;
  trimmedCanvas.naturalHeight = trimmedH;
  return trimmedCanvas;
}

function resizeGame(input = null) {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  if (!viewportWidth || !viewportHeight) return;

  const aspectRatio = Math.max(16 / 9, viewportWidth / viewportHeight);
  HEIGHT = WIDTH / aspectRatio;

  canvas.width = WIDTH;
  canvas.height = Math.round(HEIGHT);

  input?.resize(WIDTH, HEIGHT);
}

resizeGame();

async function startGame() {
  const [
    idle,
    jump,
    weapon,
    projectileImage,
    explosionFrame1,
    explosionFrame2,
    explosionFrame3,
    explosionFrame4,
    explosionFrame5,
    explosionFrame6,
    explosionFrame7,
    reloadCircle1,
    reloadCircle2,
    reloadCircle3,
    reloadCircle4,
    block1,
    block2,
    block3,
  ] = await Promise.all([
    loadImage("./sprite/inaction%20step1.png"),
    loadImage("./sprite/jump%20hop%20step2%20sprite.png"),
    loadImage("./sprite/grenade%20launcher%20sprite.png"),
    loadImage("./sprite/grenade%20launcher%20projectile%20sprite.png"),
    loadImage("./sprite/explosion-1.png"),
    loadImage("./sprite/explosion-2.png"),
    loadImage("./sprite/explosion-3.png"),
    loadImage("./sprite/explosion-4.png"),
    loadImage("./sprite/explosion-5.png"),
    loadImage("./sprite/explosion-6.png"),
    loadImage("./sprite/explosion-7.png"),
    loadImage("./sprite/reload%20circle1.png"),
    loadImage("./sprite/reload%20circle2.png"),
    loadImage("./sprite/reload%20circle3.png"),
    loadImage("./sprite/reload%20circle4.png"),
    loadImage("./sprite/block1.png"),
    loadImage("./sprite/block2.png"),
    loadImage("./sprite/block3.png"),
  ]);

  const dead = await loadImageSafe(
    [
      "./sprite/dead%20sprite.png",
      "./sprite/dead sprite.png",
      "./sprite/dead%20%20sprite.png",
    ],
    idle
  );

  const rawBugsImage = await loadImageSafe(
    ["./sprite/bugs.png", "./sprite/bugs.jpg"],
    block1
  );
  const beetleSprite = prepareBeetleSprite(rawBugsImage);

  const explosionFrames = [
    explosionFrame1,
    explosionFrame2,
    explosionFrame3,
    explosionFrame4,
    explosionFrame5,
    explosionFrame6,
    explosionFrame7,
  ];

  let maxExplosionFrameDim = 1;
  for (let i = 0; i < explosionFrames.length; i++) {
    const f = explosionFrames[i];
    const dim = Math.max(f.naturalWidth || 1, f.naturalHeight || 1);
    if (dim > maxExplosionFrameDim) {
      maxExplosionFrameDim = dim;
    }
  }
  const explosionSpriteScale = (EXPLOSION_RADIUS * 2) / maxExplosionFrameDim;

  const reloadFrames = [
    reloadCircle1,
    reloadCircle2,
    reloadCircle3,
    reloadCircle4,
  ];

  const blockSprites = [block1, block2, block3];

  const tempPlayer = new Player({ idle, jump, dead, weapon, reloadFrames }, 0, 0);
  const BLOCK_SIZE = tempPlayer.height;

  const gameMap = new GameMap(blockSprites, BLOCK_SIZE);
  gameMap.build();

  const spawn = gameMap.getPlayerSpawn(tempPlayer.height);
  const player = new Player(
    { idle, jump, dead, weapon, reloadFrames },
    spawn.x,
    spawn.y
  );

  const beetleManager = new BeetleManager(beetleSprite, player.height);

  const LANDING_SHOCKWAVE_RADIUS = player.width * 1.8;

  const input = new Input(canvas, WIDTH, HEIGHT);

  const PROJECTILE_POOL_SIZE = 12;
  const projectilePool = Array.from(
    { length: PROJECTILE_POOL_SIZE },
    () => new Projectile(projectileImage)
  );
  const explosions = [];

  let score = 0;
  let deadElapsed = 0;

  resizeGame(input);

  camera.x = player.x;
  camera.y = player.y + player.height / 2;

  const mapBounds = {
    width: Math.max(WIDTH, gameMap.pixelWidth),
    height: Math.max(HEIGHT, gameMap.pixelHeight),
  };

  function countAliveBeetles() {
    let count = 0;
    for (let i = 0; i < beetleManager.pool.length; i++) {
      if (beetleManager.pool[i].alive) count++;
    }
    return count;
  }

  function resetRound() {
    gameMap.build();
    const newSpawn = gameMap.getPlayerSpawn(player.height);
    player.startX = newSpawn.x;
    player.startY = newSpawn.y;
    player.reset();

    for (let i = 0; i < beetleManager.pool.length; i++) {
      beetleManager.pool[i].alive = false;
    }
    beetleManager.spawnTimer = 0.6;

    for (let i = 0; i < projectilePool.length; i++) {
      projectilePool[i].alive = false;
    }
    explosions.length = 0;
    score = 0;
    deadElapsed = 0;

    camera.x = player.x;
    camera.y = player.y + player.height / 2;
  }

  // Перезапуск по касанию экрана или клику после проигрыша (для APK без перезагрузки страницы)
  window.addEventListener("pointerdown", () => {
    if (player.dead && deadElapsed >= 0.6) {
      resetRound();
    }
  });

  function acquireProjectile() {
    for (let i = 0; i < projectilePool.length; i++) {
      if (!projectilePool[i].alive) {
        return projectilePool[i];
      }
    }
    return null;
  }

  function canFire() {
    return player.canFire();
  }

  function triggerLandingShockwave(x, y) {
    const before = countAliveBeetles();
    beetleManager.onExplosion(x, y, LANDING_SHOCKWAVE_RADIUS);
    const after = countAliveBeetles();
    if (before > after) {
      score += before - after;
    }
  }

  function explode(x, y) {
    gameMap.explodeAt(x, y);
    player.applyExplosion(x, y, EXPLOSION_RADIUS, EXPLOSION_POWER);

    const before = countAliveBeetles();
    beetleManager.onExplosion(x, y, EXPLOSION_RADIUS);
    const after = countAliveBeetles();
    if (before > after) {
      score += before - after;
    }

    explosions.push(
      new Explosion(explosionFrames, x, y, {
        fps: EXPLOSION_ANIMATION_FPS,
        scale: explosionSpriteScale,
      })
    );
  }

  function fire(weaponAngle) {
    const hand = player.getHand();
    const muzzle = player.getMuzzle(weaponAngle);

    const barrelDx = muzzle.x - hand.x;
    const barrelDy = muzzle.y - hand.y;
    const barrelLen = Math.hypot(barrelDx, barrelDy);
    const steps = Math.max(1, Math.ceil(barrelLen));

    let lastFreeX = hand.x;
    let lastFreeY = hand.y;

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const px = hand.x + barrelDx * t;
      const py = hand.y + barrelDy * t;

      if (
        gameMap.containsPoint(px, py) ||
        beetleManager.checkProjectileHit(px, py, 5)
      ) {
        const dirX =
          barrelLen > 0.001 ? barrelDx / barrelLen : Math.cos(weaponAngle);
        const dirY =
          barrelLen > 0.001 ? barrelDy / barrelLen : Math.sin(weaponAngle);
        explode(lastFreeX - dirX * 2, lastFreeY - dirY * 2);
        return;
      }

      lastFreeX = px;
      lastFreeY = py;
    }

    const proj = acquireProjectile();
    if (!proj) return;

    const vx = Math.cos(weaponAngle) * SHOT_SPEED;
    const vy = Math.sin(weaponAngle) * SHOT_SPEED;

    proj.reset(muzzle.x, muzzle.y, vx, vy, {
      height: 18,
      radius: 5,
      life: 5,
    });
  }

  function updateCamera(dt) {
    const viewW = WIDTH / camera.zoom;
    const viewH = HEIGHT / camera.zoom;

    const halfDeadW = (viewW * CAMERA_DEADZONE_W) / 2;
    const halfDeadH = (viewH * CAMERA_DEADZONE_H) / 2;

    const targetX = player.x;
    const targetY = player.y + player.height / 2;
    let desiredCamX = camera.x;
    let desiredCamY = camera.y;
    if (targetX < camera.x - halfDeadW) {
      desiredCamX = targetX + halfDeadW;
    } else if (targetX > camera.x + halfDeadW) {
      desiredCamX = targetX - halfDeadW;
    }
    if (targetY < camera.y - halfDeadH) {
      desiredCamY = targetY + halfDeadH;
    } else if (targetY > camera.y + halfDeadH) {
      desiredCamY = targetY - halfDeadH;
    }
    const t = Math.min(1, dt * CAMERA_LERP_SPEED);
    camera.x += (desiredCamX - camera.x) * t;
    camera.y += (desiredCamY - camera.y) * t;
  }
  function updateProjectiles(dt) {
    for (let i = 0; i < projectilePool.length; i++) {
      const projectile = projectilePool[i];
      if (!projectile.alive) continue;
      const impact = projectile.update(
        dt,
        SHOT_GRAVITY,
        gameMap,
        mapBounds,
        beetleManager
      );
      if (impact) {
        explode(impact.x, impact.y);
      }
    }
  }
  function updateExplosions(dt) {
    for (let i = explosions.length - 1; i >= 0; i--) {
      const explosion = explosions[i];
      explosion.update(dt);
      if (explosion.finished) {
        explosions.splice(i, 1);
      }
    }
  }
  function drawTrajectory(weaponAngle) {
    const hand = player.getHand();
    const muzzle = player.getMuzzle(weaponAngle);
    const barrelDx = muzzle.x - hand.x;
    const barrelDy = muzzle.y - hand.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(barrelDx, barrelDy)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (gameMap.containsPoint(hand.x + barrelDx * t, hand.y + barrelDy * t)) {
        return;
      }
    }
    const vx = Math.cos(weaponAngle) * SHOT_SPEED;
    const initialVy = Math.sin(weaponAngle) * SHOT_SPEED;
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.beginPath();
    const step = 0.08;
    const maxTime = 0.625;
    for (let time = step; time <= maxTime; time += step) {
      const x = muzzle.x + vx * time;
      const y =
        muzzle.y + initialVy * time + 0.5 * SHOT_GRAVITY * time * time;
      if (gameMap.containsPoint(x, y)) {
        break;
      }
      ctx.moveTo(x + 2.2, y);
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  function drawHUD() {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillText("Жуков: " + score, WIDTH - 20, 16);
    ctx.restore();
  }
  function drawGameOverOverlay() {
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#ff5252";
    ctx.font = "bold 42px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ВЫ ПРОИГРАЛИ", WIDTH / 2, HEIGHT / 2 - 22);
    ctx.fillStyle = "#ffffff";
    ctx.font = "20px sans-serif";
    ctx.fillText("Счёт: " + score, WIDTH / 2, HEIGHT / 2 + 16);
    if (deadElapsed >= 0.6) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
      ctx.font = "16px sans-serif";
      ctx.fillText(
        "Нажмите на экран, чтобы начать заново",
        WIDTH / 2,
        HEIGHT / 2 + 48
      );
    }
    ctx.restore();
  }
  function drawScene(commands) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.save();
    ctx.translate(WIDTH / 2, HEIGHT / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    gameMap.draw(ctx);
    for (let i = 0; i < explosions.length; i++) {
      explosions[i].draw(ctx);
    }
    if (commands.stickActive && canFire()) {
      drawTrajectory(commands.weaponAngle);
    }
    beetleManager.draw(ctx);
    player.draw(ctx);
    for (let i = 0; i < projectilePool.length; i++) {
      if (projectilePool[i].alive) {
        projectilePool[i].draw(ctx);
      }
    }
    ctx.restore();
    drawHUD();
    if (player.dead) {
      drawGameOverOverlay();
    }
  }
  let previousTime = null;
  function frame(time) {
    const dt =
      previousTime === null
        ? 0
        : Math.min((time - previousTime) / 1000, 0.033);
    previousTime = time;
    const commands = input.read();
    player.update(dt, commands, gameMap, triggerLandingShockwave);
    beetleManager.update(dt, player, gameMap, triggerLandingShockwave);
    if (player.dead) {
      deadElapsed += dt;
    } else if (commands.firePressed && canFire()) {
      fire(commands.weaponAngle);
      player.triggerFire();
    }
    updateProjectiles(dt);
    updateExplosions(dt);
    updateCamera(dt);
    drawScene(commands);
    requestAnimationFrame(frame);
  }
  window.addEventListener("resize", () => {
    resizeGame(input);
  });
  window.addEventListener("orientationchange", () => {
    resizeGame(input);
  });
  requestAnimationFrame(frame);
}
startGame().catch((error) => {
  console.error(error);
  const message = document.createElement("div");
  message.style.position = "fixed";
  message.style.top = "16px";
  message.style.left = "16px";
  message.style.right = "16px";
  message.style.zIndex = "9999";
  message.style.background = "rgba(0, 0, 0, 0.85)";
  message.style.color = "#ff6b6b";
  message.style.padding = "12px";
  message.style.fontFamily = "monospace";
  message.style.fontSize = "14px";
  message.textContent = error.message;
  document.body.append(message);
});
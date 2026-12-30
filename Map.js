export default class GameMap {
  constructor(blockSprites, blockSize) {
    this.blockSprites = blockSprites;
    this.blockSize = blockSize; // Размер S одного блока (равен росту персонажа)
    this.grid = []; // Двумерная сетка [row][col] для мгновенного доступа O(1)

    // Offscreen-холст для кэширования всей карты
    this.cacheCanvas = document.createElement("canvas");
    this.cacheCtx = this.cacheCanvas.getContext("2d");
    this.dirty = true;

    // Схема карты 28x14 блоков:
    // '#' — неразрушаемый блок периметра (спрайты block1-3.png)
    // 'G' — разрушаемый блок (спрайты block1-3.png)
    // '.' — пустое пространство
    this.layout = [
      "############################",
      "#..........................#",
      "#..........................#",
      "#..........................#",
      "#..........................#",
      "#..........................#",
      "#.......G..................#",
      "#.......G..................#",
      "#.......G..........GG......#",
      "#.......G.........GGGG.....#",
      "#GGGG...G.....GGGGGGGG..GGG#",
      "#GGGG...G....GGGGGGGGGGGGGG#",
      "#GGGGGGGGGGGGGGGGGGGGGGGGGG#",
      "############################",
    ];
  }

  get rows() {
    return this.layout.length;
  }

  get cols() {
    return this.layout[0].length;
  }

  get pixelWidth() {
    return this.cols * this.blockSize;
  }

  get pixelHeight() {
    return this.rows * this.blockSize;
  }

  getRandomSprite() {
    if (!this.blockSprites || this.blockSprites.length === 0) return null;
    const index = Math.floor(Math.random() * this.blockSprites.length);
    return this.blockSprites[index];
  }

  // Строит 2D-сетку карты и подготавливает кэш-холст
  build() {
    this.grid = Array.from({ length: this.rows }, () =>
      Array(this.cols).fill(null)
    );

    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const cell = this.layout[row][col];
        if (cell === ".") continue;

        const destructible = cell === "G";
        this.grid[row][col] = {
          row,
          col,
          x: col * this.blockSize,
          y: row * this.blockSize,
          width: this.blockSize,
          height: this.blockSize,
          destructible,
          image: this.getRandomSprite(), // Спрайты block1-3.png для всех блоков, включая периметр
        };
      }
    }

    this.breakUnsupportedBlocks();

    this.cacheCanvas.width = Math.ceil(this.pixelWidth);
    this.cacheCanvas.height = Math.ceil(this.pixelHeight);
    this.dirty = true;
    this.rebuildCache();
  }

  // Разрушает все разрушаемые блоки, под которыми нет блока (снизу вверх)
  breakUnsupportedBlocks() {
    let brokeAny = false;

    for (let row = this.rows - 2; row >= 1; row--) {
      for (let col = 1; col < this.cols - 1; col++) {
        const block = this.grid[row][col];
        if (!block || !block.destructible) continue;

        const blockBelow = this.grid[row + 1][col];
        if (!blockBelow) {
          this.grid[row][col] = null;
          brokeAny = true;
        }
      }
    }

    if (brokeAny) {
      this.dirty = true;
    }

    return brokeAny;
  }

  // Перерисовывает кэш карты только при изменении блоков
  rebuildCache() {
    if (!this.dirty) return;

    const ctx = this.cacheCtx;
    ctx.clearRect(0, 0, this.cacheCanvas.width, this.cacheCanvas.height);
    ctx.imageSmoothingEnabled = false;

    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const block = this.grid[row][col];
        if (!block) continue;

        if (block.image) {
          ctx.drawImage(
            block.image,
            block.x,
            block.y,
            block.width,
            block.height
          );
        } else {
          ctx.fillStyle = "#555";
          ctx.fillRect(block.x, block.y, block.width + 0.5, block.height + 0.5);
        }
      }
    }

    this.dirty = false;
  }

  getPlayerSpawn(playerHeight) {
    return {
      x: 2.5 * this.blockSize,
      y: 10 * this.blockSize - playerHeight,
    };
  }

  // Мгновенное получение блока по мировым координатам (O(1))
  getBlockAt(x, y) {
    const col = Math.floor(x / this.blockSize);
    const row = Math.floor(y / this.blockSize);
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return null;
    }
    return this.grid[row][col];
  }

  // Возвращает только те блоки, которые пересекают заданный прямоугольник
  queryRect(minX, minY, maxX, maxY, out = []) {
    out.length = 0;
    const startCol = Math.max(0, Math.floor(minX / this.blockSize));
    const endCol = Math.min(this.cols - 1, Math.floor(maxX / this.blockSize));
    const startRow = Math.max(0, Math.floor(minY / this.blockSize));
    const endRow = Math.min(this.rows - 1, Math.floor(maxY / this.blockSize));

    for (let r = startRow; r <= endRow; r++) {
      const rowArr = this.grid[r];
      for (let c = startCol; c <= endCol; c++) {
        const block = rowArr[c];
        if (block) out.push(block);
      }
    }
    return out;
  }

  // Проверка прямой видимости по сетке O(1) на каждый шаг луча
  hasLineOfSight(epicenterX, epicenterY, targetBlock) {
    const targetX = targetBlock.x + targetBlock.width / 2;
    const targetY = targetBlock.y + targetBlock.height / 2;

    const dx = targetX - epicenterX;
    const dy = targetY - epicenterY;
    const dist = Math.hypot(dx, dy);

    if (dist < 0.5) return true;

    const stepSize = 3;
    const steps = Math.ceil(dist / stepSize);

    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = epicenterX + dx * t;
      const py = epicenterY + dy * t;

      const blocker = this.getBlockAt(px, py);
      if (blocker && blocker !== targetBlock) {
        return false;
      }
    }

    return true;
  }

  // Уничтожает первый слой разрушаемых блоков и обрушивает блоки, оставшиеся без опоры снизу
  explodeAt(epicenterX, epicenterY) {
    const halfZone = this.blockSize * 0.85;
    const candidates = this.queryRect(
      epicenterX - halfZone - this.blockSize,
      epicenterY - halfZone - this.blockSize,
      epicenterX + halfZone + this.blockSize,
      epicenterY + halfZone + this.blockSize
    );

    const toDestroy = [];

    for (let i = 0; i < candidates.length; i++) {
      const b = candidates[i];
      if (!b.destructible) continue;

      const centerX = b.x + b.width / 2;
      const centerY = b.y + b.height / 2;

      if (
        Math.abs(centerX - epicenterX) <= halfZone &&
        Math.abs(centerY - epicenterY) <= halfZone
      ) {
        if (this.hasLineOfSight(epicenterX, epicenterY, b)) {
          toDestroy.push(b);
        }
      }
    }

    if (toDestroy.length === 0) return false;

    for (let i = 0; i < toDestroy.length; i++) {
      const b = toDestroy[i];
      this.grid[b.row][b.col] = null;
    }

    this.breakUnsupportedBlocks();

    this.dirty = true;
    this.rebuildCache();
    return true;
  }

  containsPoint(x, y) {
    return this.getBlockAt(x, y) !== null;
  }

  draw(ctx) {
    if (this.dirty) {
      this.rebuildCache();
    }
    ctx.drawImage(this.cacheCanvas, 0, 0);
  }
}

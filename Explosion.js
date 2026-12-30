export default class Explosion {
  constructor(frames, x, y, options = {}) {
    this.frames = frames;
    this.x = x;
    this.y = y;

    // Настройки анимации.
    this.fps = options.fps ?? 12;
    this.scale = options.scale ?? 3;

    this.elapsed = 0;
    this.frameIndex = 0;
    this.finished = false;
  }

  update(dt) {
    if (this.finished) return;

    // Вычисляем, какой кадр нужно показать сейчас.
    this.elapsed += dt;
    this.frameIndex = Math.floor(this.elapsed * this.fps);

    // После показа последнего кадра удаляем эффект.
    if (this.frameIndex >= this.frames.length) {
      this.finished = true;
    }
  }

  draw(ctx) {
    if (this.finished) return;

    const frame = this.frames[this.frameIndex];
    if (!frame) return;

    // Каждый PNG может иметь свой размер — используем размеры текущего кадра.
    const drawWidth = frame.naturalWidth * this.scale;
    const drawHeight = frame.naturalHeight * this.scale;

    ctx.save();

    // Сохраняем чёткие края пиксельной графики.
    ctx.imageSmoothingEnabled = false;

    // Рисуем текущий кадр центром в точке попадания.
    ctx.drawImage(
      frame,
      this.x - drawWidth / 2,
      this.y - drawHeight / 2,
      drawWidth,
      drawHeight
    );

    ctx.restore();
  }
}

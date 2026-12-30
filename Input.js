export default class Input {
  constructor(canvas, width, height) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;

    // Направление оружия в радианах. По умолчанию оружие направлено вправо.
    this.weaponAngle = 0;

    // Флаг удержания динамического стика.
    this.stickActive = false;

    // Флаг выстрела передаётся игровому циклу только один раз.
    this.firePressed = false;

    // Каждый палец получает собственный pointerId.
    this.leftPointers = new Set();
    this.rightPointers = new Set();
    this.pointerActions = new Map();

    this.leftButton = document.querySelector("#move-left");
    this.rightButton = document.querySelector("#move-right");
    this.stickZone = document.querySelector("#stick-zone");
    this.stickBase = document.querySelector("#stick-base");
    this.stickKnob = document.querySelector("#stick-knob");

    this.stickPointerId = null;
    this.stickOrigin = null;
    this.stickRadius = 60;

    this.installBrowserTouchGuards();
    this.installFullscreenRequest();

    this.installMoveButton(
      this.leftButton,
      this.leftPointers,
      "left"
    );

    this.installMoveButton(
      this.rightButton,
      this.rightPointers,
      "right"
    );

    this.installDynamicJoystick();

    window.addEventListener("blur", () => {
      this.leftPointers.clear();
      this.rightPointers.clear();
      this.pointerActions.clear();

      this.updateButtonAppearance();
      this.resetJoystick();
    });
  }

  installBrowserTouchGuards() {
    /*
      Отключаем прокрутку, системные жесты, выделение текста
      и контекстное меню при взаимодействии с игрой.
    */
    const preventDefault = event => {
      event.preventDefault();
    };

    document.addEventListener("touchstart", preventDefault, {
      passive: false,
    });

    document.addEventListener("touchmove", preventDefault, {
      passive: false,
    });

    document.addEventListener("touchend", preventDefault, {
      passive: false,
    });

    document.addEventListener("touchcancel", preventDefault, {
      passive: false,
    });

    document.addEventListener("contextmenu", preventDefault);
    document.addEventListener("selectstart", preventDefault);
  }

  installFullscreenRequest() {
    let requested = false;

    /*
      Запрашиваем полноэкранный режим только от касания.
      События мыши и клавиатуры нигде не используются как управление.
    */
    document.addEventListener(
      "pointerdown",
      event => {
        if (event.pointerType !== "touch" || requested) return;

        requested = true;

        const root = document.documentElement;
        const requestFullscreen =
          root.requestFullscreen?.bind(root) ??
          root.webkitRequestFullscreen?.bind(root);

        if (!requestFullscreen) return;

        Promise.resolve(requestFullscreen())
          .then(() => screen.orientation?.lock?.("landscape"))
          .catch(() => {
            // Если браузер не разрешил fullscreen или landscape,
            // сенсорное управление продолжает работать.
          });
      },
      { passive: false }
    );
  }

  installMoveButton(button, pointers, action) {
    if (!button) return;

    button.addEventListener(
      "pointerdown",
      event => {
        if (event.pointerType !== "touch") return;

        event.preventDefault();

        pointers.add(event.pointerId);
        this.pointerActions.set(event.pointerId, action);
        this.updateButtonAppearance();

        try {
          button.setPointerCapture(event.pointerId);
        } catch {
          // Глобальные pointerup/pointercancel освободят кнопку,
          // даже если захват указателя не поддерживается.
        }
      },
      { passive: false }
    );
  }

  installDynamicJoystick() {
    if (!this.stickZone || !this.stickBase || !this.stickKnob) {
      return;
    }

    this.stickZone.addEventListener(
      "pointerdown",
      event => {
        // Стик доступен только касанием, не мышью и не пером.
        if (event.pointerType !== "touch") return;

        // Не позволяем второму пальцу перехватить уже активный стик.
        if (this.stickPointerId !== null) return;

        event.preventDefault();

        this.stickPointerId = event.pointerId;
        this.pointerActions.set(event.pointerId, "stick");
        this.stickActive = true;

        const zoneRect = this.stickZone.getBoundingClientRect();

        /*
          Центр базы перемещается точно под точку первого касания.
          Координаты задаются относительно правой зоны экрана.
        */
        this.stickOrigin = {
          x: event.clientX,
          y: event.clientY,
          zoneLeft: zoneRect.left,
          zoneTop: zoneRect.top,
        };

        this.stickBase.style.left =
          `${event.clientX - zoneRect.left}px`;
        this.stickBase.style.top =
          `${event.clientY - zoneRect.top}px`;
        this.stickBase.classList.add("is-active");

        try {
          this.stickZone.setPointerCapture(event.pointerId);
        } catch {
          // Движение также отслеживается на window.
        }

        this.updateJoystick(event.clientX, event.clientY);
      },
      { passive: false }
    );

    /*
      Глобальное отслеживание нужно, чтобы палец мог выйти за пределы круга
      или зоны стика и продолжал менять угол оружия.
    */
    window.addEventListener(
      "pointermove",
      event => {
        if (event.pointerType !== "touch") return;
        if (event.pointerId !== this.stickPointerId) return;

        event.preventDefault();
        this.updateJoystick(event.clientX, event.clientY);
      },
      { passive: false }
    );

    /*
      pointerup и pointercancel всплывают до window.
      Поэтому завершение касания обрабатывается и вне зоны стика.
    */
    window.addEventListener(
      "pointerup",
      event => {
        if (event.pointerType !== "touch") return;
        this.finishPointer(event.pointerId, true);
      },
      { passive: false }
    );

    window.addEventListener(
      "pointercancel",
      event => {
        if (event.pointerType !== "touch") return;
        this.finishPointer(event.pointerId, true);
      },
      { passive: false }
    );

    window.addEventListener(
      "lostpointercapture",
      event => {
        if (event.pointerType !== "touch") return;
        this.finishPointer(event.pointerId, true);
      },
      { passive: false }
    );
  }

  updateJoystick(clientX, clientY) {
    if (!this.stickOrigin) return;

    const dx = clientX - this.stickOrigin.x;
    const dy = clientY - this.stickOrigin.y;
    const distance = Math.hypot(dx, dy);

    /*
      В самом центре направление не определено. В этом случае сохраняем
      последнее направление, чтобы угол не перескакивал.
    */
    if (distance < 1) return;

    // Именно этот угол напрямую задаёт поворот оружия.
    this.weaponAngle = Math.atan2(dy, dx);

    /*
      Ручка визуально остаётся в пределах круга.
      Угол при этом вычислен по полному движению пальца до ограничения.
    */
    const knobDistance = Math.min(distance, this.stickRadius);
    const knobX = (dx / distance) * knobDistance;
    const knobY = (dy / distance) * knobDistance;

    this.stickKnob.style.transform =
      `translate(calc(-50% + ${knobX}px), calc(-50% + ${knobY}px))`;
  }

  finishPointer(pointerId, fireOnRelease) {
    const action = this.pointerActions.get(pointerId);

    // Не обрабатываем чужие или уже завершённые касания повторно.
    if (!action) return;

    this.pointerActions.delete(pointerId);

    if (action === "left") {
      this.leftPointers.delete(pointerId);
      this.updateButtonAppearance();
      return;
    }

    if (action === "right") {
      this.rightPointers.delete(pointerId);
      this.updateButtonAppearance();
      return;
    }

    if (action === "stick" && pointerId === this.stickPointerId) {
      if (fireOnRelease) {
        this.firePressed = true;
      }

      this.resetJoystick();
    }
  }

  resetJoystick() {
    this.stickPointerId = null;
    this.stickOrigin = null;
    this.stickActive = false;

    this.stickBase?.classList.remove("is-active");

    if (this.stickBase) {
      // Удаляем координаты касания: CSS вернёт базу в положение покоя.
      this.stickBase.style.left = "";
      this.stickBase.style.top = "";
    }

    if (this.stickKnob) {
      this.stickKnob.style.transform = "translate(-50%, -50%)";
    }
  }

  updateButtonAppearance() {
    this.leftButton?.classList.toggle(
      "is-pressed",
      this.leftPointers.size > 0
    );

    this.rightButton?.classList.toggle(
      "is-pressed",
      this.rightPointers.size > 0
    );
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
  }

  read() {
    const left = this.leftPointers.size > 0;
    const right = this.rightPointers.size > 0;

    const commands = {
      moveX: Number(right) - Number(left),
      weaponAngle: this.weaponAngle,
      stickActive: this.stickActive,
      firePressed: this.firePressed,
    };

    this.firePressed = false;

    return commands;
  }
}

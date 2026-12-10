(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const WORLD_W = 3840;
  const GATE_X = 1600;
  const DOOR_REWARD_MESSAGE = 'DOOR REACHED — EXTRA LIFE!';
  const GROUND_Y = 426;
  const keys = new Set();

  const sprites = {
    background: new Image(),
    player: new Image(),
    coin: new Image(),
    rock: new Image(),
    stump: new Image(),
    dogs: new Image(),
    dogItems: new Image()
  };
  sprites.background.src = 'assets/pixel-forest.jpeg';
  sprites.player.src = 'assets/autumn-girl.png';
  sprites.coin.src = 'assets/coin.png';
  sprites.rock.src = 'assets/rock.png';
  sprites.stump.src = 'assets/mossy-stump.png';
  sprites.dogs.src = 'assets/Dogs.png';
  sprites.dogItems.src = 'assets/DogItems.png';

  const coins = [200, 600, 920, 1200, 1480, 1900, 2550, 2920, 3460, 3740];
  const obstacles = [
    { x: 500, type: 'rock', w: 76, h: 62 },
    { x: 1050, type: 'stump', w: 100, h: 50 },
    { x: 2020, type: 'rock', w: 90, h: 74 },
    { x: 2700, type: 'stump', w: 110, h: 55 },
    { x: 3300, type: 'rock', w: 92, h: 75 }
  ];
  const dogs = [
    {
      startX: 750, x: 750, minX: 650, maxX: 850, direction: 1, startDirection: 1,
      speed: 90, row: 2, frame: 0, animationTimer: 0, hitW: 44, hitH: 40, alive: true
    },
    {
      startX: 2350, x: 2350, minX: 2200, maxX: 2500, direction: -1, startDirection: -1,
      speed: 110, row: 3, frame: 0, animationTimer: 0, hitW: 44, hitH: 40, alive: true
    },
    {
      startX: 3000, x: 3000, minX: 2810, maxX: 3200, direction: 1, startDirection: 1,
      speed: 125, row: 0, frame: 0, animationTimer: 0, hitW: 44, hitH: 40, alive: true
    }
  ];
  const DOG_FRAME_SIZE = 64;
  const DOG_FRAME_COUNT = 6;
  const player = {
    x: 80,
    y: GROUND_Y,
    vy: 0,
    w: 46,
    h: 92,
    face: 1,
    walk: 0,
    grounded: true,
    hearts: 3,
    coins: 0,
    invuln: 0
  };

  const collected = new Set();
  let playerCutout = null;
  let rockCutout = null;
  let started = false;
  let ended = false;
  let won = false;
  let doorLifeAwarded = false;
  let lastTime = 0;
  let camera = 0;
  let message = '';
  let messageTimer = 0;
  let record = null;
  let recordChunks = [];
  let recorderStream = null;

  const coinCount = document.getElementById('coin-count');
  const lifeCount = document.getElementById('life-count');
  const chapter = document.getElementById('chapter');
  const overlay = document.getElementById('start-overlay');
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function ellipse(target, x, y, rx, ry, color) {
    target.fillStyle = color;
    target.beginPath();
    target.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    target.fill();
  }

  function rounded(target, x, y, w, h, r, color) {
    target.fillStyle = color;
    target.beginPath();
    target.roundRect(x, y, w, h, r);
    target.fill();
  }

  function makeDarkBackgroundTransparent(image) {
    const cutout = document.createElement('canvas');
    cutout.width = image.naturalWidth;
    cutout.height = image.naturalHeight;
    const cutoutCtx = cutout.getContext('2d', { willReadFrequently: true });
    cutoutCtx.drawImage(image, 0, 0);
    const pixels = cutoutCtx.getImageData(0, 0, cutout.width, cutout.height);
    let transparentPixels = 0;
    for (let i = 3; i < pixels.data.length; i += 4) {
      if (pixels.data[i] < 245) transparentPixels++;
    }
    if (transparentPixels < pixels.data.length / 80) {
      for (let i = 0; i < pixels.data.length; i += 4) {
        const r = pixels.data[i];
        const g = pixels.data[i + 1];
        const b = pixels.data[i + 2];
        const darkness = Math.max(r, g, b);
        const warmDark = r < 72 && g < 50 && b < 48;
        if (darkness < 34 || warmDark) pixels.data[i + 3] = 0;
      }
      cutoutCtx.putImageData(pixels, 0, 0);
    }
    return cutout;
  }

  function makeLightBackgroundTransparent(image) {
    const cutout = document.createElement('canvas');
    cutout.width = image.naturalWidth;
    cutout.height = image.naturalHeight;
    const cutoutCtx = cutout.getContext('2d', { willReadFrequently: true });
    cutoutCtx.drawImage(image, 0, 0);
    const pixels = cutoutCtx.getImageData(0, 0, cutout.width, cutout.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const r = pixels.data[i];
      const g = pixels.data[i + 1];
      const b = pixels.data[i + 2];
      const min = Math.min(r, g, b);
      const max = Math.max(r, g, b);
      if (min > 185 && max - min < 24) pixels.data[i + 3] = 0;
    }
    cutoutCtx.putImageData(pixels, 0, 0);
    return cutout;
  }

  sprites.player.addEventListener('load', () => {
    playerCutout = makeDarkBackgroundTransparent(sprites.player);
    drawPreviews();
  });

  sprites.rock.addEventListener('load', () => {
    rockCutout = makeLightBackgroundTransparent(sprites.rock);
    drawPreviews();
  });

  function drawBackground(target, offset, dusk = false) {
    target.imageSmoothingEnabled = false;
    if (sprites.background.complete && sprites.background.naturalWidth) {
      const parallax = -((offset * 0.12) % W);
      for (let x = parallax - W; x <= W; x += W) {
        target.drawImage(sprites.background, x, 0, W, H);
      }
    } else {
      const sky = target.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#58aaa4');
      sky.addColorStop(0.75, '#315f55');
      sky.addColorStop(0.76, '#7fae4e');
      sky.addColorStop(1, '#172b2a');
      target.fillStyle = sky;
      target.fillRect(0, 0, W, H);
    }
    if (dusk) {
      target.fillStyle = 'rgba(15, 30, 50, .25)';
      target.fillRect(0, 0, W, H);
    }
    target.fillStyle = 'rgba(167, 205, 82, .72)';
    target.fillRect(0, GROUND_Y - 3, W, 4);
    target.fillStyle = 'rgba(14, 35, 30, .48)';
    target.fillRect(0, GROUND_Y + 1, W, 5);
  }

  function drawWorldBorder(worldX, label) {
    const x = worldX - camera;
    if (x < -50 || x > W + 50) return;
    ctx.fillStyle = '#3a2419';
    ctx.fillRect(x - 7, GROUND_Y - 128, 14, 128);
    ctx.fillStyle = '#8b5b32';
    ctx.fillRect(x - 4, GROUND_Y - 124, 5, 124);
    ctx.fillStyle = '#d1a053';
    ctx.fillRect(x - 31, GROUND_Y - 118, 62, 27);
    ctx.strokeStyle = '#3a2419';
    ctx.lineWidth = 4;
    ctx.strokeRect(x - 31, GROUND_Y - 118, 62, 27);
    ctx.fillStyle = '#3b2b1e';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, GROUND_Y - 100);
    ctx.textAlign = 'left';
  }

  function drawCoin(x, time, target = ctx, scale = 1) {
    const y = GROUND_Y - 43 * scale;
    const spin = 0.35 + Math.abs(Math.sin(time * 0.004 + x)) * 0.65;
    ellipse(target, x, GROUND_Y - 2, 13 * scale, 4 * scale, 'rgba(8, 20, 16, .4)');
    if (sprites.coin.complete && sprites.coin.naturalWidth) {
      target.save();
      target.translate(x, y);
      target.scale(spin, 1);
      target.imageSmoothingEnabled = false;
      target.drawImage(sprites.coin, -17 * scale, -17 * scale, 34 * scale, 34 * scale);
      target.restore();
    } else {
      ellipse(target, x, y, 9 * spin * scale, 12 * scale, '#f3cd50');
    }
  }

  function drawRock(x, width, target = ctx) {
    const height = width * 0.82;
    ellipse(target, x, GROUND_Y - 1, width * 0.45, 8, 'rgba(8, 20, 16, .42)');
    const image = rockCutout || sprites.rock;
    if (image && (image.width || image.naturalWidth)) {
      target.drawImage(image, x - width / 2, GROUND_Y - height, width, height);
    }
  }

  function drawStump(x, width, target = ctx) {
    const height = width * 0.5;
    ellipse(target, x, GROUND_Y - 1, width * 0.42, 8, 'rgba(8, 20, 16, .42)');
    if (sprites.stump.complete && sprites.stump.naturalWidth) {
      target.drawImage(sprites.stump, x - width / 2, GROUND_Y - height, width, height);
    } else {
      rounded(target, x - width / 3, GROUND_Y - height, width * 0.66, height, 5, '#704529');
    }
  }

  function drawObstacle(obstacle, target = ctx, overrideX = null) {
    const x = overrideX === null ? obstacle.x - camera : overrideX;
    if (x < -obstacle.w || x > W + obstacle.w) return;
    if (obstacle.type === 'rock') drawRock(x, obstacle.w, target);
    else drawStump(x, obstacle.w, target);
  }

  function drawDog(dog) {
    if (!dog.alive) return;
    const x = dog.x - camera;
    if (x < -DOG_FRAME_SIZE || x > W + DOG_FRAME_SIZE) return;
    ellipse(ctx, x, GROUND_Y - 1, 21, 6, 'rgba(5, 17, 13, .42)');
    if (!sprites.dogs.complete || !sprites.dogs.naturalWidth) return;

    ctx.save();
    ctx.translate(x, GROUND_Y);
    if (dog.direction < 0) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sprites.dogs,
      dog.frame * DOG_FRAME_SIZE, dog.row * DOG_FRAME_SIZE, DOG_FRAME_SIZE, DOG_FRAME_SIZE,
      -DOG_FRAME_SIZE / 2, -DOG_FRAME_SIZE, DOG_FRAME_SIZE, DOG_FRAME_SIZE
    );
    ctx.restore();
  }

  function drawPlayer(time, target = ctx, drawX = player.x - camera, drawY = player.y, scale = 1) {
    if (player.invuln > 0 && Math.floor(time / 90) % 2 === 0 && target === ctx) return;
    const jumpHeight = GROUND_Y - drawY;
    const shadowScale = clamp(1 - jumpHeight / 260, 0.45, 1);
    ellipse(target, drawX, GROUND_Y - 1, 24 * shadowScale * scale, 7 * shadowScale * scale, 'rgba(5, 17, 13, .42)');
    const bob = player.grounded && Math.abs(player.walk % (Math.PI * 2)) > 0.01 ? Math.sin(player.walk) * 1.5 : 0;
    const image = playerCutout || sprites.player;
    target.save();
    target.translate(drawX, drawY + bob);
    if (player.face < 0) target.scale(-1, 1);
    target.imageSmoothingEnabled = false;
    if (image && (image.width || image.naturalWidth)) {
      const sourceW = image.width || image.naturalWidth;
      const sourceH = image.height || image.naturalHeight;
      target.drawImage(
        image,
        sourceW * 0.14, sourceH * 0.07, sourceW * 0.72, sourceH * 0.82,
        -34 * scale, -112 * scale, 68 * scale, 112 * scale
      );
    } else {
      rounded(target, -18 * scale, -75 * scale, 36 * scale, 75 * scale, 8, '#c95836');
    }
    target.restore();
  }

  function drawGate(time) {
    const x = GATE_X - camera;
    if (x < -80 || x > W + 80) return;
    const open = player.coins >= 4;
    ctx.fillStyle = '#4d321f';
    ctx.fillRect(x - 34, GROUND_Y - 121, 14, 121);
    ctx.fillRect(x + 25, GROUND_Y - 121, 14, 121);
    ctx.fillStyle = '#9a6939';
    ctx.fillRect(x - 29, GROUND_Y - 116, 5, 116);
    ctx.fillRect(x + 30, GROUND_Y - 116, 5, 116);
    ctx.strokeStyle = '#d5a353';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x - 27, GROUND_Y - 116);
    ctx.quadraticCurveTo(x + 2, GROUND_Y - 153, x + 32, GROUND_Y - 116);
    ctx.stroke();
    if (!open) {
      ctx.fillStyle = '#6d492c';
      for (let i = 0; i < 5; i++) ctx.fillRect(x - 23 + i * 12, GROUND_Y - 92, 7, 92);
      ctx.fillStyle = '#e3bc62';
      ctx.fillRect(x - 26, GROUND_Y - 55, 61, 7);
    } else {
      ctx.fillStyle = `rgba(226, 231, 153, ${0.12 + Math.sin(time * 0.004) * 0.04})`;
      ctx.fillRect(x - 19, GROUND_Y - 105, 48, 105);
    }
  }

  function drawScene(time) {
    camera = clamp(player.x - W * 0.38, 0, WORLD_W - W);
    drawBackground(ctx, camera, player.x >= WORLD_W / 2);
    drawWorldBorder(38, 'START');
    drawWorldBorder(WORLD_W - 38, 'TRAIL END');

    coins.forEach((x, index) => {
      if (collected.has(index)) return;
      const screenX = x - camera;
      if (screenX > -30 && screenX < W + 30) drawCoin(screenX, time);
    });
    obstacles.forEach(obstacle => drawObstacle(obstacle));
    drawGate(time);
    dogs.forEach(drawDog);
    drawPlayer(time);

    if (!started) {
      ctx.fillStyle = 'rgba(8, 22, 18, .12)';
      ctx.fillRect(0, 0, W, H);
    }
    if (messageTimer > 0) {
      rounded(ctx, W / 2 - 165, 18, 330, 34, 4, 'rgba(10, 26, 21, .86)');
      ctx.fillStyle = '#f6f1d7';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      const dogBite = message === 'A DOG BITES — WATCH OUT';
      if (dogBite && sprites.dogItems.complete && sprites.dogItems.naturalWidth) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sprites.dogItems, 0, 0, 32, 32, W / 2 - 142, 25, 20, 20);
        ctx.restore();
      }
      ctx.fillText(message, W / 2 + (dogBite ? 8 : 0), 40);
      ctx.textAlign = 'left';
    }
    if (ended) {
      ctx.fillStyle = 'rgba(7, 18, 16, .72)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f4f0dc';
      ctx.font = 'italic 44px Georgia';
      ctx.fillText(won ? 'The trail remembers you.' : 'The forest grows quiet.', W / 2, H / 2 - 20);
      ctx.font = '12px monospace';
      ctx.fillStyle = '#d7e2c8';
      ctx.fillText(won ? `YOU FOUND THE WAY · ${player.coins} COINS` : 'YOUR JOURNEY ENDED · PRESS RESTART', W / 2, H / 2 + 19);
      ctx.textAlign = 'left';
    }
  }

  function tryJump() {
    if (!started || ended || !player.grounded) return;
    player.vy = -650;
    player.grounded = false;
  }

  function damagePlayer(damageMessage) {
    if (player.invuln > 0 || ended) return;
    player.hearts--;
    player.invuln = 1100;
    lifeCount.textContent = player.hearts;
    message = damageMessage;
    messageTimer = 1300;
    if (player.hearts <= 0) ended = true;
  }

  function resolveObstacleCollision(obstacle, previousX) {
    if (player.y <= GROUND_Y - obstacle.h + 8) return;
    const collisionHalfWidth = obstacle.w * 0.5 + player.w * 0.32;
    if (Math.abs(player.x - obstacle.x) >= collisionHalfWidth) return;

    // Obstacles stay solid even while the player is temporarily invulnerable.
    const approachedFromLeft = previousX <= obstacle.x;
    player.x = approachedFromLeft
      ? obstacle.x - collisionHalfWidth
      : obstacle.x + collisionHalfWidth;

    if (player.invuln > 0) return;
    damagePlayer('OUCH — THESE OBSTACLES ARE SOLID');
  }

  function updateDogs(dt) {
    dogs.forEach(dog => {
      if (!dog.alive) return;
      dog.x += dog.direction * dog.speed * (dt / 1000);
      if (dog.x <= dog.minX || dog.x >= dog.maxX) {
        dog.x = clamp(dog.x, dog.minX, dog.maxX);
        dog.direction *= -1;
      }
      dog.animationTimer += dt;
      dog.frame = Math.floor(dog.animationTimer / 130) % DOG_FRAME_COUNT;
    });
  }

  function resolveDogCollision(dog, previousY) {
    if (!dog.alive || ended) return;
    const playerLeft = player.x - player.w * 0.32;
    const playerRight = player.x + player.w * 0.32;
    const playerTop = player.y - player.h;
    const dogLeft = dog.x - dog.hitW / 2;
    const dogRight = dog.x + dog.hitW / 2;
    const dogTop = GROUND_Y - dog.hitH;
    if (playerRight <= dogLeft || playerLeft >= dogRight || player.y < dogTop || playerTop >= GROUND_Y) return;
    if (player.vy > 0 && previousY <= dogTop && player.y >= dogTop) {
      dog.alive = false;
      player.y = dogTop;
      player.vy = -420;
      player.grounded = false;
      message = 'DOG STOMPED — NICE!';
      messageTimer = 1100;
      return;
    }
    if (player.invuln > 0) return;
    damagePlayer('A DOG BITES — WATCH OUT');
  }

  function update(dt) {
    if (!started || ended) return;
    const seconds = dt / 1000;
    let direction = 0;
    if (keys.has('arrowleft') || keys.has('a')) direction--;
    if (keys.has('arrowright') || keys.has('d')) direction++;

    const previousX = player.x;
    if (direction) {
      player.x += direction * 245 * seconds;
      player.face = direction;
      if (player.grounded) player.walk += dt * 0.014;
    }
    player.x = clamp(player.x, 56, WORLD_W - 56);

    if (player.x > GATE_X - 56 && player.x < GATE_X + 35 && player.coins < 4) {
      player.x = direction >= 0 ? GATE_X - 56 : GATE_X + 35;
      if (message !== DOOR_REWARD_MESSAGE || messageTimer <= 0) {
        message = `${4 - player.coins} MORE COIN${4 - player.coins === 1 ? '' : 'S'} TO OPEN THE GATE`;
        messageTimer = 900;
      }
    }
    if (!doorLifeAwarded && player.x >= GATE_X - 56) {
      doorLifeAwarded = true;
      player.hearts++;
      lifeCount.textContent = player.hearts;
      message = DOOR_REWARD_MESSAGE;
      messageTimer = 1500;
    }

    const previousY = player.y;
    player.vy += 1650 * seconds;
    player.y += player.vy * seconds;
    if (player.y >= GROUND_Y) {
      player.y = GROUND_Y;
      player.vy = 0;
      player.grounded = true;
    }

    if (player.invuln > 0) player.invuln -= dt;
    if (messageTimer > 0) messageTimer -= dt;

    updateDogs(dt);
    obstacles.forEach(obstacle => resolveObstacleCollision(obstacle, previousX));
    dogs.forEach(dog => resolveDogCollision(dog, previousY));
    coins.forEach((x, index) => {
      if (collected.has(index)) return;
      const playerCenterY = player.y - player.h * 0.5;
      if (Math.abs(player.x - x) < 31 && Math.abs(playerCenterY - (GROUND_Y - 43)) < 58) {
        collected.add(index);
        player.coins++;
        coinCount.textContent = player.coins;
        if (player.coins === 4) {
          message = 'THE GATE IS OPEN — KEEP GOING';
          messageTimer = 1600;
        }
      }
    });

    chapter.textContent = player.x >= WORLD_W / 2 ? 'MOONFALL GROVE' : 'THE GREENHOLLOW';
    if (player.x >= WORLD_W - 75) {
      ended = true;
      won = true;
    }
  }

  function loop(time) {
    const dt = Math.min(40, time - (lastTime || time));
    lastTime = time;
    update(dt);
    drawScene(time);
    requestAnimationFrame(loop);
  }

  function startGame() {
    started = true;
    overlay.classList.add('hidden');
    canvas.focus({ preventScroll: true });
  }

  function restart() {
    player.x = 80;
    player.y = GROUND_Y;
    player.vy = 0;
    player.face = 1;
    player.hearts = 3;
    player.coins = 0;
    player.invuln = 0;
    player.walk = 0;
    player.grounded = true;
    dogs.forEach(dog => {
      dog.x = dog.startX;
      dog.direction = dog.startDirection;
      dog.frame = 0;
      dog.animationTimer = 0;
      dog.alive = true;
    });
    doorLifeAwarded = false;
    collected.clear();
    keys.clear();
    ended = false;
    won = false;
    message = '';
    messageTimer = 0;
    coinCount.textContent = '0';
    lifeCount.textContent = '3';
    chapter.textContent = 'THE GREENHOLLOW';
    startGame();
  }

  document.getElementById('start-button').addEventListener('click', startGame);
  document.getElementById('restart-button').addEventListener('click', restart);
  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd'].includes(key)) {
      event.preventDefault();
    }
    if ((key === ' ' || key === 'arrowup' || key === 'w') && !event.repeat) tryJump();
    keys.add(key);
    if (key === 'enter' && !started) startGame();
  });
  window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  document.getElementById('shot-button').addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `whisperwood-screenshot-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  });

  function drawPreview(element, variant) {
    if (!element) return;
    const target = element.getContext('2d');
    const sx = element.width / W;
    const sy = element.height / H;
    target.save();
    target.scale(sx, sy);
    drawBackground(target, variant * 340, variant === 1);
    const previewObstacle = variant === 2
      ? { x: 0, type: 'rock', w: 76, h: 62 }
      : { x: 0, type: 'stump', w: 82, h: 46 };
    drawObstacle(previewObstacle, target, variant === 2 ? 590 : 720);
    drawCoin(variant === 1 ? 650 : 500, variant * 450, target);
    const oldFace = player.face;
    player.face = variant === 1 ? -1 : 1;
    drawPlayer(0, target, variant === 1 ? 420 : 330, GROUND_Y, 1.15);
    player.face = oldFace;
    target.restore();
  }

  function drawPreviews() {
    drawPreview(document.getElementById('shot-one'), 0);
    drawPreview(document.getElementById('shot-two'), 1);
    drawPreview(document.getElementById('shot-three'), 2);
  }

  Object.values(sprites).forEach(sprite => sprite.addEventListener('load', drawPreviews));
  drawPreviews();

  const recordButton = document.getElementById('record-button');
  const recordNote = document.getElementById('record-note');
  const video = document.getElementById('demo-video');
  const empty = document.getElementById('video-empty');
  recordButton.addEventListener('click', () => {
    if (!started) {
      recordNote.textContent = 'Start the game before recording your demo.';
      document.getElementById('start-button').focus();
      return;
    }
    if (record && record.state === 'recording') {
      record.stop();
      recordButton.innerHTML = '● <span>Record another demo</span>';
      recordNote.textContent = 'Finishing your clip…';
      return;
    }
    if (!canvas.captureStream || !window.MediaRecorder) {
      recordNote.textContent = 'Video recording is not supported in this browser.';
      return;
    }
    recordChunks = [];
    recorderStream = canvas.captureStream(30);
    try {
      record = new MediaRecorder(recorderStream, { mimeType: 'video/webm' });
    } catch (error) {
      record = new MediaRecorder(recorderStream);
    }
    record.ondataavailable = event => {
      if (event.data.size) recordChunks.push(event.data);
    };
    record.onstop = () => {
      const blob = new Blob(recordChunks, { type: record.mimeType || 'video/webm' });
      video.src = URL.createObjectURL(blob);
      video.style.display = 'block';
      video.load();
      empty.style.display = 'none';
      recordNote.textContent = 'Your demo is ready. Use the video controls to watch or download it.';
      let download = document.getElementById('download-demo');
      if (!download) {
        download = document.createElement('a');
        download.id = 'download-demo';
        download.className = 'download-demo';
        download.textContent = 'Download demo ↗';
        recordNote.after(download);
      }
      download.href = video.src;
      download.download = 'whisperwood-demo.webm';
      download.hidden = false;
    };
    record.start();
    recordButton.innerHTML = '■ <span>Stop recording</span>';
    recordNote.textContent = 'Recording… move through the forest, then stop when you’re done.';
  });

  window.__whisperwood = {
    step: milliseconds => {
      for (let remaining = milliseconds; remaining > 0; remaining -= 40) update(Math.min(40, remaining));
      drawScene(performance.now());
    },
    getState: () => ({
      started,
      ended,
      won,
      x: Math.round(player.x),
      y: Math.round(player.y),
      vy: Math.round(player.vy),
      grounded: player.grounded,
      coins: player.coins,
      hearts: player.hearts,
      dogs: dogs.filter(dog => dog.alive).map(dog => Math.round(dog.x)),
      camera: Math.round(camera)
    })
  };

  requestAnimationFrame(loop);
})();

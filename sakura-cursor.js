/**
 * 夜樱漫舞光标特效（Sakura Breeze Cursor Effect）
 * 适配「桜小路秋玌」二次元玻璃拟态个人网站主题：
 * - 全本地实景樱花贴图：素材直接截取/抠取自项目「背景视频.mp4」
 *   （3 种实景漂浮樱瓣 + 1 枚手绘樱花花朵）
 * - 丝滑流光尾迹：速度自适应樱粉→浅紫→月白柔光丝带，停下即散，不遮挡页面文字
 * - 大范围轻盈漫舞：花朵与花瓣尺寸更舒展，结合微风摆动、空气阻尼与更长滞空时间，飘散范围更广
 * - 性能与体验：空闲自动休眠、高分屏适配、支持减少动效设置、移动端仅保留轻点绽放
 */
(() => {
    "use strict";

    // 防止重复初始化
    if (window.__sakuraCursorInitialized) {
        return;
    }
    window.__sakuraCursorInitialized = true;

    // 尊重系统“减少动态效果”无障碍偏好
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotionQuery.matches) {
        return;
    }

    // 根据页面主题切换流光与星芒配色（默认夜樱月华，足迹页额外融入青蓝星光）
    const THEME_PRESETS = {
        sakura: {
            ribbonOuter: "rgba(255, 134, 196, 0.28)",
            ribbonMid: "rgba(215, 182, 255, 0.24)",
            ribbonCore: "rgba(255, 245, 252, 0.62)",
            rippleStart: "rgba(255, 178, 224, 0.74)",
            rippleEnd: "rgba(200, 182, 255, 0.54)",
            sparkles: ["#fff8fd", "#ffd6f2", "#dcd0ff", "#ffefc4"],
            dust: ["#ffc4e8", "#d7c6ff", "#fff3fa", "#ffe8b6"]
        },
        azure: {
            ribbonOuter: "rgba(114, 243, 255, 0.24)",
            ribbonMid: "rgba(255, 155, 216, 0.24)",
            ribbonCore: "rgba(244, 253, 255, 0.62)",
            rippleStart: "rgba(114, 243, 255, 0.72)",
            rippleEnd: "rgba(255, 155, 216, 0.56)",
            sparkles: ["#f4feff", "#8ef5ff", "#ffd4ee", "#ffe6a8"],
            dust: ["#8ef5ff", "#ffb8e4", "#ffffff", "#ffe4a8"]
        }
    };

    const themeName = document.body?.dataset?.cursorTheme === "azure" ? "azure" : "sakura";
    const theme = THEME_PRESETS[themeName];

    // 本地樱花图片素材路径（均截取自「背景视频.mp4」，无需外链）
    const ASSET_PATHS = {
        petals: [
            "./cursor-assets/sakura-petal-white.png",
            "./cursor-assets/sakura-petal-pink.png",
            "./cursor-assets/sakura-petal-lavender.png"
        ],
        blossom: "./cursor-assets/sakura-blossom.png"
    };

    // 特效参数集中配置，便于后续微调花朵尺寸与飘散范围
    const CONFIG = {
        maxParticles: 108,
        maxRipples: 10,
        maxTrailPoints: 20,
        trailPointLife: 320,
        spawnDistance: 26,
        maxJumpDistance: 180,
        interactiveSelector: "a, button, input, textarea, select, [role='button']"
    };

    // 预加载本地图片精灵
    function loadSprite(src) {
        const image = new Image();
        image.decoding = "async";
        image.src = src;
        return image;
    }

    function isSpriteReady(image) {
        return Boolean(image && image.complete && image.naturalWidth > 0);
    }

    const sprites = {
        petals: ASSET_PATHS.petals.map(loadSprite),
        blossom: loadSprite(ASSET_PATHS.blossom)
    };

    // 创建全屏透明画布覆盖层
    const canvas = document.createElement("canvas");
    canvas.className = "sakura-cursor-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = [
        "position: fixed",
        "inset: 0",
        "width: 100%",
        "height: 100%",
        "pointer-events: none",
        "z-index: 99999"
    ].join(";");
    document.body.appendChild(canvas);

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) {
        canvas.remove();
        return;
    }

    let viewportWidth = window.innerWidth;
    let viewportHeight = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // 预生成柔光光晕精灵图缓存，避免逐帧高开销 shadowBlur
    const glowSpriteCache = new Map();

    function getGlowSprite(color) {
        if (glowSpriteCache.has(color)) {
            return glowSpriteCache.get(color);
        }

        const size = 64;
        const offscreen = document.createElement("canvas");
        offscreen.width = size;
        offscreen.height = size;
        const offCtx = offscreen.getContext("2d");

        if (offCtx) {
            const half = size / 2;
            const gradient = offCtx.createRadialGradient(half, half, 0, half, half, half);
            gradient.addColorStop(0, color);
            gradient.addColorStop(0.32, color);
            gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
            offCtx.fillStyle = gradient;
            offCtx.fillRect(0, 0, size, size);
        }

        glowSpriteCache.set(color, offscreen);
        return offscreen;
    }

    function resizeCanvas() {
        viewportWidth = window.innerWidth;
        viewportHeight = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(viewportWidth * dpr);
        canvas.height = Math.round(viewportHeight * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas, { passive: true });

    // 运行时状态容器
    const particles = [];
    const ripples = [];
    const trailPoints = [];

    let animationFrameId = null;
    let lastFrameTime = 0;
    let lastPointerX = null;
    let lastPointerY = null;
    let distanceAccumulator = 0;
    let windClock = 0;
    let isHoveringInteractive = false;

    function randomRange(min, max) {
        return min + Math.random() * (max - min);
    }

    function pickRandom(list) {
        return list[Math.floor(Math.random() * list.length)];
    }

    function easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }

    function easeOutBack(t) {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    /**
     * 向粒子池添加粒子，超出上限时淘汰最旧的一颗，保持帧率稳定
     */
    function pushParticle(particle) {
        if (particles.length >= CONFIG.maxParticles) {
            particles.shift();
        }
        particles.push(particle);
    }

    /**
     * 创建一片使用「背景视频.mp4」实景樱瓣贴图的 3D 翻滚花瓣（大尺寸、宽幅飘散）
     */
    function createPetal(x, y, vx, vy, options = {}) {
        const spriteIndex = Math.floor(Math.random() * sprites.petals.length);
        return {
            type: "petal",
            sprite: sprites.petals[spriteIndex],
            x,
            y,
            vx,
            vy,
            size: options.size ?? randomRange(22, 34),
            rotation: randomRange(0, Math.PI * 2),
            rotationSpeed: randomRange(-2.2, 2.2),
            flipPhase: randomRange(0, Math.PI * 2),
            flipSpeed: randomRange(2.8, 5.4),
            swayPhase: randomRange(0, Math.PI * 2),
            swaySpeed: randomRange(1.9, 3.6),
            swayAmplitude: randomRange(42, 86),
            driftBiasX: randomRange(-28, 36),
            gravity: randomRange(82, 138),
            drag: randomRange(0.978, 0.988),
            age: 0,
            maxAge: options.maxAge ?? randomRange(1850, 2850)
        };
    }

    /**
     * 创建一朵使用「背景视频.mp4」手绘樱花贴图的花朵粒子（更大更舒展、可随风远飘）
     */
    function createBlossom(x, y, vx, vy, options = {}) {
        return {
            type: "blossom",
            sprite: sprites.blossom,
            x,
            y,
            vx,
            vy,
            size: options.size ?? randomRange(32, 46),
            rotation: randomRange(0, Math.PI * 2),
            rotationSpeed: randomRange(-1.5, 1.5),
            swayPhase: randomRange(0, Math.PI * 2),
            swaySpeed: randomRange(1.6, 3.0),
            swayAmplitude: randomRange(32, 68),
            driftBiasX: randomRange(-24, 32),
            gravity: randomRange(74, 122),
            drag: randomRange(0.976, 0.986),
            age: 0,
            maxAge: options.maxAge ?? randomRange(1900, 2800)
        };
    }

    /**
     * 创建一颗二次元闪烁四芒星
     */
    function createSparkle(x, y, vx, vy, options = {}) {
        return {
            type: "sparkle",
            x,
            y,
            vx,
            vy,
            size: options.size ?? randomRange(5.5, 10.5),
            rotation: randomRange(-0.25, 0.25),
            rotationSpeed: randomRange(-0.9, 0.9),
            twinklePhase: randomRange(0, Math.PI * 2),
            twinkleSpeed: randomRange(7, 12),
            gravity: randomRange(-12, 16),
            drag: 0.96,
            age: 0,
            maxAge: options.maxAge ?? randomRange(680, 1150),
            color: pickRandom(theme.sparkles)
        };
    }

    /**
     * 创建一颗柔和漂浮的散景微光浮尘
     */
    function createDust(x, y, vx, vy, options = {}) {
        return {
            type: "dust",
            x,
            y,
            vx,
            vy,
            size: options.size ?? randomRange(2.2, 4.2),
            gravity: randomRange(-18, 10),
            drag: 0.965,
            age: 0,
            maxAge: options.maxAge ?? randomRange(720, 1280),
            color: pickRandom(theme.dust)
        };
    }

    /**
     * 鼠标移动时按距离与速度生成宽幅飘散的大樱花、花瓣与星芒
     */
    function spawnMoveParticles(x, y, dx, dy, speed) {
        // 放大鼠标切向气流与初始散射范围，让花朵能够自然飘散到更大区域
        const flowScale = Math.min(speed * 0.3, 66);
        const dirLength = Math.hypot(dx, dy) || 1;
        const flowX = (dx / dirLength) * flowScale;
        const flowY = (dy / dirLength) * flowScale;

        const offsetX = randomRange(-14, 14);
        const offsetY = randomRange(-14, 14);
        const roll = Math.random();
        const sparkleThreshold = isHoveringInteractive ? 0.26 : 0.17;

        if (roll < sparkleThreshold) {
            pushParticle(
                createSparkle(
                    x + offsetX,
                    y + offsetY,
                    flowX * 0.55 + randomRange(-58, 58),
                    flowY * 0.5 + randomRange(-58, 34)
                )
            );
        } else if (roll < sparkleThreshold + 0.28) {
            pushParticle(
                createBlossom(
                    x + offsetX,
                    y + offsetY,
                    flowX * 0.65 + randomRange(-78, 78),
                    flowY * 0.45 + randomRange(-16, 74)
                )
            );
        } else {
            pushParticle(
                createPetal(
                    x + offsetX,
                    y + offsetY,
                    flowX * 0.72 + randomRange(-88, 88),
                    flowY * 0.48 + randomRange(-20, 84)
                )
            );
        }

        // 伴生柔光微尘，烘托宽广的樱花飘舞层次
        if (Math.random() < (speed > 20 ? 0.72 : 0.45)) {
            pushParticle(
                createDust(
                    x + randomRange(-18, 18),
                    y + randomRange(-18, 18),
                    flowX * 0.4 + randomRange(-52, 52),
                    flowY * 0.4 + randomRange(-52, 24)
                )
            );
        }
    }

    /**
     * 点击页面时触发「宽幅玻璃光环 + 大朵樱花与落瓣四散绽放」特效
     */
    function spawnClickBurst(x, y, isTouch) {
        if (ripples.length >= CONFIG.maxRipples) {
            ripples.shift();
        }
        ripples.push({
            x,
            y,
            age: 0,
            maxAge: isTouch ? 560 : 680,
            maxRadius: isTouch ? 48 : 68
        });

        // 中心盛放 1 朵饱满的大樱花
        pushParticle(
            createBlossom(
                x,
                y,
                randomRange(-26, 26),
                randomRange(-20, 22),
                {
                    size: isTouch ? 42 : 54,
                    maxAge: isTouch ? 1750 : 2350
                }
            )
        );

        // 外圈呈放射状飞散多朵中大樱花，随后顺势往下飘落
        const blossomCount = isTouch ? 2 : 4;
        for (let i = 0; i < blossomCount; i += 1) {
            const angle = (Math.PI * 2 * i) / blossomCount + randomRange(-0.35, 0.35);
            const speed = randomRange(isTouch ? 72 : 95, isTouch ? 130 : 185);
            pushParticle(
                createBlossom(
                    x + Math.cos(angle) * 10,
                    y + Math.sin(angle) * 10,
                    Math.cos(angle) * speed,
                    Math.sin(angle) * speed + 10,
                    {
                        size: randomRange(32, 46),
                        maxAge: randomRange(1850, 2700)
                    }
                )
            );
        }

        // 更宽范围飞舞并持续下落的实景樱花瓣
        const petalCount = isTouch ? 5 : 8;
        for (let i = 0; i < petalCount; i += 1) {
            const angle = (Math.PI * 2 * i) / petalCount + randomRange(-0.28, 0.28);
            const burstSpeed = randomRange(isTouch ? 92 : 120, isTouch ? 165 : 235);
            pushParticle(
                createPetal(
                    x + Math.cos(angle) * 10,
                    y + Math.sin(angle) * 10,
                    Math.cos(angle) * burstSpeed,
                    Math.sin(angle) * burstSpeed + 12,
                    {
                        size: randomRange(24, 38),
                        maxAge: randomRange(1800, 2750)
                    }
                )
            );
        }

        // 四芒星点缀
        const sparkleCount = isTouch ? 2 : 5;
        for (let i = 0; i < sparkleCount; i += 1) {
            const angle = randomRange(0, Math.PI * 2);
            const burstSpeed = randomRange(85, 195);
            pushParticle(
                createSparkle(
                    x,
                    y,
                    Math.cos(angle) * burstSpeed,
                    Math.sin(angle) * burstSpeed - 20,
                    { size: randomRange(6.2, 11.2), maxAge: randomRange(650, 1080) }
                )
            );
        }
    }

    /**
     * 绘制实景樱花瓣贴图（带伪 3D 翻滚透视，无额外外围光圈）
     */
    function drawPetal(p, alpha) {
        if (!isSpriteReady(p.sprite)) {
            return;
        }

        const flipCos = Math.cos(p.flipPhase);
        const scaleY = Math.sign(flipCos || 1) * Math.max(0.24, Math.abs(flipCos));
        const r = p.size;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.scale(1, scaleY);
        ctx.globalAlpha = flipCos < 0 ? alpha * 0.78 : alpha;
        ctx.drawImage(p.sprite, -r / 2, -r / 2, r, r);
        ctx.restore();
    }

    /**
     * 绘制手绘樱花花朵贴图（带弹性绽放，无额外外围光圈）
     */
    function drawBlossom(p, alpha, progress) {
        if (!isSpriteReady(p.sprite)) {
            return;
        }

        const scale = progress < 0.18
            ? 0.3 + 0.7 * easeOutBack(progress / 0.18)
            : 1 - (progress - 0.18) * 0.18;
        const r = p.size * scale;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.drawImage(p.sprite, -r / 2, -r / 2, r, r);
        ctx.restore();
    }

    function drawSparkle(p, alpha) {
        const twinkle = 0.72 + 0.28 * Math.sin(p.twinklePhase);
        const rx = p.size * 0.95 * twinkle;
        const ry = p.size * 1.28 * twinkle;

        const glowSize = ry * 2.8;
        ctx.save();
        ctx.globalAlpha = alpha * 0.32;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(getGlowSprite(p.color), p.x - glowSize / 2, p.y - glowSize / 2, glowSize, glowSize);
        ctx.restore();

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;

        ctx.beginPath();
        ctx.moveTo(0, -ry);
        ctx.quadraticCurveTo(0, 0, rx, 0);
        ctx.quadraticCurveTo(0, 0, 0, ry);
        ctx.quadraticCurveTo(0, 0, -rx, 0);
        ctx.quadraticCurveTo(0, 0, 0, -ry);
        ctx.closePath();
        ctx.fill();

        ctx.rotate(Math.PI / 4);
        const sub = rx * 0.36;
        ctx.beginPath();
        ctx.moveTo(0, -sub);
        ctx.quadraticCurveTo(0, 0, sub, 0);
        ctx.quadraticCurveTo(0, 0, 0, sub);
        ctx.quadraticCurveTo(0, 0, -sub, 0);
        ctx.quadraticCurveTo(0, 0, 0, -sub);
        ctx.closePath();
        ctx.fillStyle = "#ffffff";
        ctx.fill();

        ctx.restore();
    }

    function drawDust(p, alpha) {
        const glowSize = p.size * 5.0;
        ctx.save();
        ctx.globalAlpha = alpha * 0.75;
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(getGlowSprite(p.color), p.x - glowSize / 2, p.y - glowSize / 2, glowSize, glowSize);

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.restore();
    }

    /**
     * 绘制丝滑流光尾迹（逐段柔化渐变宽度，静止时快速消散）
     */
    function drawRibbonTrail() {
        if (trailPoints.length < 2) {
            return;
        }

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.globalCompositeOperation = "lighter";

        for (let i = 1; i < trailPoints.length; i += 1) {
            const prev = trailPoints[i - 1];
            const curr = trailPoints[i];

            if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > CONFIG.maxJumpDistance) {
                continue;
            }

            const lifeRatio = Math.max(0, 1 - curr.age / CONFIG.trailPointLife);
            const posRatio = i / (trailPoints.length - 1);
            const strength = lifeRatio * posRatio;
            if (strength <= 0.02) {
                continue;
            }

            const midX = (prev.x + curr.x) / 2;
            const midY = (prev.y + curr.y) / 2;
            const prevPrev = i > 1 ? trailPoints[i - 2] : prev;
            const startX = (prevPrev.x + prev.x) / 2;
            const startY = (prevPrev.y + prev.y) / 2;

            ctx.beginPath();
            ctx.moveTo(startX, startY);
            ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
            ctx.strokeStyle = theme.ribbonOuter;
            ctx.globalAlpha = strength * 0.92;
            ctx.lineWidth = 8.2 * strength;
            ctx.stroke();

            ctx.strokeStyle = theme.ribbonMid;
            ctx.globalAlpha = strength * 0.82;
            ctx.lineWidth = 4.0 * strength;
            ctx.stroke();

            ctx.strokeStyle = theme.ribbonCore;
            ctx.globalAlpha = strength * 0.94;
            ctx.lineWidth = 1.6 * strength;
            ctx.stroke();

            if (i === trailPoints.length - 1) {
                ctx.beginPath();
                ctx.moveTo(midX, midY);
                ctx.lineTo(curr.x, curr.y);
                ctx.strokeStyle = theme.ribbonOuter;
                ctx.globalAlpha = strength * 0.78;
                ctx.lineWidth = 6.0 * strength;
                ctx.stroke();

                ctx.strokeStyle = theme.ribbonCore;
                ctx.globalAlpha = strength * 0.9;
                ctx.lineWidth = 1.35 * strength;
                ctx.stroke();
            }
        }

        ctx.restore();
    }

    /**
     * 绘制点击后的玻璃拟态双层光环涟漪
     */
    function drawRipples() {
        for (let i = 0; i < ripples.length; i += 1) {
            const ripple = ripples[i];
            const progress = ripple.age / ripple.maxAge;
            const eased = easeOutCubic(progress);
            const radius = 10 + eased * ripple.maxRadius;
            const alpha = (1 - progress) * 0.85;

            ctx.save();
            ctx.globalCompositeOperation = "lighter";

            ctx.beginPath();
            ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
            ctx.strokeStyle = theme.rippleStart;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = Math.max(0.6, 2.2 * (1 - progress));
            ctx.stroke();

            if (progress > 0.08) {
                const innerRadius = 6 + easeOutCubic(Math.min(1, progress * 0.82)) * (ripple.maxRadius * 0.72);
                ctx.beginPath();
                ctx.arc(ripple.x, ripple.y, innerRadius, 0, Math.PI * 2);
                ctx.strokeStyle = theme.rippleEnd;
                ctx.globalAlpha = alpha * 0.65;
                ctx.lineWidth = Math.max(0.5, 1.4 * (1 - progress));
                ctx.stroke();
            }

            ctx.restore();
        }
    }

    /**
     * 动画主循环：空闲时自动停止，不占用后台资源
     */
    function tick(timestamp) {
        if (!lastFrameTime) {
            lastFrameTime = timestamp;
        }
        const dtMs = Math.min(timestamp - lastFrameTime, 48);
        const dt = dtMs / 1000;
        lastFrameTime = timestamp;
        windClock += dt;

        ctx.clearRect(0, 0, viewportWidth, viewportHeight);

        // 1. 更新并绘制流光尾迹
        for (let i = trailPoints.length - 1; i >= 0; i -= 1) {
            trailPoints[i].age += dtMs;
            if (trailPoints[i].age >= CONFIG.trailPointLife) {
                trailPoints.splice(i, 1);
            }
        }
        drawRibbonTrail();

        // 2. 更新并绘制点击光环涟漪
        for (let i = ripples.length - 1; i >= 0; i -= 1) {
            ripples[i].age += dtMs;
            if (ripples[i].age >= ripples[i].maxAge) {
                ripples.splice(i, 1);
            }
        }
        drawRipples();

        // 3. 更新并绘制所有樱花花朵、花瓣、星芒与光尘
        const globalBreeze = Math.sin(windClock * 0.75) * 26;

        for (let i = particles.length - 1; i >= 0; i -= 1) {
            const p = particles[i];
            p.age += dtMs;

            if (p.age >= p.maxAge) {
                particles.splice(i, 1);
                continue;
            }

            const progress = p.age / p.maxAge;
            const fadeIn = Math.min(1, progress / 0.12);
            const fadeOut = progress > 0.66 ? 1 - (progress - 0.66) / 0.34 : 1;
            const alpha = Math.max(0, fadeIn * fadeOut);

            const dragFactor = Math.pow(p.drag, dt * 60);
            p.vx *= dragFactor;
            p.vy = p.vy * dragFactor + p.gravity * dt;

            if (p.type === "petal") {
                p.swayPhase += p.swaySpeed * dt;
                p.flipPhase += p.flipSpeed * dt;
                p.rotation += p.rotationSpeed * dt;
                const swayVx = Math.sin(p.swayPhase) * p.swayAmplitude + p.driftBiasX + globalBreeze;
                p.x += (p.vx + swayVx) * dt;
                p.y += p.vy * dt;
                drawPetal(p, alpha * 0.95);
            } else if (p.type === "blossom") {
                p.swayPhase += p.swaySpeed * dt;
                p.rotation += p.rotationSpeed * dt;
                const swayVx = Math.sin(p.swayPhase) * p.swayAmplitude + p.driftBiasX + globalBreeze * 0.85;
                p.x += (p.vx + swayVx) * dt;
                p.y += p.vy * dt;
                drawBlossom(p, alpha * 0.96, progress);
            } else if (p.type === "sparkle") {
                p.twinklePhase += p.twinkleSpeed * dt;
                p.rotation += p.rotationSpeed * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                drawSparkle(p, alpha * 0.96);
            } else {
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                drawDust(p, alpha * 0.85);
            }
        }

        if (particles.length > 0 || ripples.length > 0 || trailPoints.length > 0) {
            animationFrameId = window.requestAnimationFrame(tick);
        } else {
            animationFrameId = null;
            lastFrameTime = 0;
        }
    }

    function ensureAnimating() {
        if (animationFrameId === null) {
            lastFrameTime = 0;
            animationFrameId = window.requestAnimationFrame(tick);
        }
    }

    // 监听指针移动：仅桌面鼠标/触控笔产生拖尾，移动端触摸不干扰滑动阅读
    document.addEventListener(
        "pointermove",
        (event) => {
            if (event.pointerType === "touch") {
                return;
            }

            const x = event.clientX;
            const y = event.clientY;
            isHoveringInteractive = Boolean(event.target?.closest?.(CONFIG.interactiveSelector));

            if (lastPointerX === null || lastPointerY === null) {
                lastPointerX = x;
                lastPointerY = y;
                return;
            }

            const dx = x - lastPointerX;
            const dy = y - lastPointerY;
            const stepDistance = Math.hypot(dx, dy);

            if (stepDistance < 1) {
                return;
            }

            if (stepDistance > CONFIG.maxJumpDistance) {
                lastPointerX = x;
                lastPointerY = y;
                distanceAccumulator = 0;
                return;
            }

            trailPoints.push({ x, y, age: 0 });
            if (trailPoints.length > CONFIG.maxTrailPoints) {
                trailPoints.shift();
            }

            // 按累计移动距离生成宽幅飘散的大樱花、花瓣与星芒
            distanceAccumulator += stepDistance;
            let spawnedThisEvent = 0;
            while (distanceAccumulator >= CONFIG.spawnDistance && spawnedThisEvent < 3) {
                distanceAccumulator -= CONFIG.spawnDistance;
                const ratio = spawnedThisEvent === 0 ? 1 : Math.max(0.2, 1 - spawnedThisEvent * 0.35);
                const spawnX = lastPointerX + dx * ratio;
                const spawnY = lastPointerY + dy * ratio;
                spawnMoveParticles(spawnX, spawnY, dx, dy, stepDistance);
                spawnedThisEvent += 1;
            }

            lastPointerX = x;
            lastPointerY = y;
            ensureAnimating();
        },
        { passive: true }
    );

    // 监听点击事件：绽放宽幅樱花与落瓣光环
    document.addEventListener(
        "pointerdown",
        (event) => {
            if (event.pointerType === "mouse" && event.button !== 0) {
                return;
            }
            spawnClickBurst(event.clientX, event.clientY, event.pointerType === "touch");
            ensureAnimating();
        },
        { passive: true }
    );

    document.addEventListener("pointerleave", () => {
        lastPointerX = null;
        lastPointerY = null;
        distanceAccumulator = 0;
    });

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (animationFrameId !== null) {
                window.cancelAnimationFrame(animationFrameId);
                animationFrameId = null;
            }
            lastFrameTime = 0;
        } else if (particles.length > 0 || ripples.length > 0 || trailPoints.length > 0) {
            ensureAnimating();
        }
    });
})();

import brand from "./brand.json";

export function loginPage(invalid: boolean): Response {
  return new Response(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f6f5f1">
  <title>登录工作台 · ${brand.name}</title>
  <link rel="icon" href="${brand.favicon}">
  <link rel="apple-touch-icon" href="${brand.touchIcon}">
  <style>
    :root {
      --ink: #15243b;
      --muted: #566379;
      --line: #d9dfe7;
      --brand: #5047e8;
      --brand-hover: #4037cc;
      --paper: #fff;
      --canvas: #f6f5f1;
      font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif;
      color: var(--ink);
      background: var(--canvas);
      font-synthesis: none;
      -webkit-text-size-adjust: 100%;
    }

    * { box-sizing: border-box; }
    body, h1, h2, p, figure { margin: 0; }
    button, input { font: inherit; }
    :focus-visible { outline: 3px solid var(--brand); outline-offset: 3px; }

    .masthead {
      border-bottom: 1px solid #e5e4df;
    }

    .masthead-inner {
      display: flex;
      align-items: center;
      gap: 11px;
      width: min(100%, 1200px);
      min-height: 71px;
      margin-inline: auto;
      padding: 12px 30px;
    }

    .brand-icon {
      display: block;
      flex: 0 0 38px;
      width: 38px;
      height: 38px;
      border-radius: 10px;
    }

    .brand-wordmark {
      display: block;
      width: clamp(5.8rem, 11vw, 7rem);
      height: auto;
    }

    .brand-description {
      margin-left: 4px;
      padding-left: 13px;
      border-left: 1px solid #d9d9d3;
      color: var(--muted);
      font-size: .83rem;
      line-height: 1.25;
    }

    .login-shell {
      display: grid;
      place-items: center;
      min-height: calc(100vh - 72px);
      min-height: calc(100svh - 72px);
      padding: clamp(30px, 6vh, 66px) 30px;
    }

    .login-card {
      display: grid;
      grid-template-columns: minmax(0, 1.07fr) minmax(0, 1fr);
      width: min(100%, 1080px);
      overflow: hidden;
      border: 1px solid #e3e4e3;
      border-radius: 24px;
      background: var(--paper);
      box-shadow: 0 22px 64px #1b2d4210;
    }

    .login-content {
      grid-column: 2;
      grid-row: 1;
      align-self: center;
      padding: 56px clamp(34px, 5.8vw, 80px);
    }

    h1 {
      margin-bottom: 11px;
      font-size: clamp(2rem, 3.4vw, 2.75rem);
      font-weight: 750;
      letter-spacing: -.042em;
      line-height: 1.15;
    }

    .login-intro {
      margin-bottom: 30px;
      color: var(--muted);
      font-size: .98rem;
      line-height: 1.7;
      text-wrap: balance;
    }

    .login-form {
      display: grid;
      gap: 16px;
    }

    label {
      display: grid;
      gap: 7px;
      font-size: .9rem;
      font-weight: 660;
    }

    input {
      width: 100%;
      min-width: 0;
      min-height: 49px;
      padding: 10px 13px;
      border: 1px solid var(--line);
      border-radius: 8px;
      outline: none;
      color: var(--ink);
      background: var(--paper);
      font-size: 1rem;
      font-weight: 500;
      transition: border-color 150ms ease, box-shadow 150ms ease;
    }

    input:focus {
      border-color: var(--brand);
      outline: 1px solid var(--brand);
      outline-offset: 0;
      box-shadow: 0 0 0 4px #5047e81c;
    }

    .login-submit {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      min-height: 50px;
      margin-top: 4px;
      padding: 10px 17px;
      border: 0;
      border-radius: 8px;
      color: var(--paper);
      background: var(--brand);
      font-weight: 700;
      cursor: pointer;
      transition: background-color 150ms ease, transform 150ms ease;
    }

    .login-submit:hover { background: var(--brand-hover); }
    .login-submit:active { transform: translateY(1px); }

    .login-help {
      margin-top: 18px;
      color: var(--muted);
      font-size: .83rem;
      line-height: 1.55;
    }

    .login-error {
      padding: 10px 12px;
      border: 1px solid #f5cbd3;
      border-radius: 8px;
      color: #8b2135;
      background: #fff3f5;
      font-size: .875rem;
      line-height: 1.5;
    }

    .preview {
      position: relative;
      isolation: isolate;
      grid-column: 1;
      grid-row: 1;
      display: grid;
      align-content: center;
      gap: 34px;
      min-width: 0;
      padding: clamp(37px, 4.7vw, 63px);
      overflow: hidden;
      color: #f9f8f4;
      background: #16263f;
    }

    .preview::before {
      content: "";
      position: absolute;
      z-index: -1;
      inset: 0;
      opacity: .55;
      background:
        radial-gradient(ellipse at 100% 10%, #444082 0, transparent 60%),
        linear-gradient(90deg, #8fa2c21c 1px, transparent 1px),
        linear-gradient(#8fa2c21c 1px, transparent 1px);
      background-size: auto, 34px 34px, 34px 34px;
      background-position: 0, 17px 17px, 17px 17px;
    }

    .preview-title {
      font-family: "Songti SC", "Noto Serif CJK SC", "SimSun", serif;
      font-size: clamp(2rem, 3.65vw, 3rem);
      font-weight: 700;
      letter-spacing: -.035em;
      line-height: 1.17;
      text-wrap: balance;
    }

    .preview-description {
      max-width: 23em;
      margin-top: 12px;
      color: #d4deee;
      font-size: .96rem;
      line-height: 1.65;
      text-wrap: pretty;
    }

    .preview-product {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, .84fr);
      align-items: end;
      gap: 14px;
      padding: 10px;
      border: 1px solid #9caecb45;
      border-radius: 14px;
      background: #101d32a8;
    }

    .preview-product img {
      width: 100%;
      height: auto;
      aspect-ratio: 1.1;
      border-radius: 8px;
      object-fit: cover;
    }

    .preview-caption {
      padding: 0 8px 9px 2px;
      color: #eef1f7;
      font-size: .94rem;
      font-weight: 650;
      line-height: 1.45;
    }

    .preview-caption small {
      display: block;
      margin-bottom: 4px;
      color: #b3bfde;
      font-size: .76rem;
      font-weight: 520;
    }

    @media (max-width: 740px) {
      .masthead-inner { min-height: 60px; padding-inline: 18px; }
      .brand-icon { flex-basis: 35px; width: 35px; height: 35px; }
      .brand-description { margin-left: 0; }

      .login-shell {
        min-height: auto;
        padding: 18px 14px 30px;
      }

      .login-card {
        grid-template-columns: minmax(0, 1fr);
        width: min(100%, 450px);
        border-radius: 17px;
      }

      .login-content, .preview {
        grid-column: 1;
        grid-row: auto;
      }

      .login-content { padding: 27px clamp(17px, 5.5vw, 29px) 25px; }
      h1 { font-size: 1.9rem; }
      .login-intro { margin-bottom: 22px; font-size: .91rem; }
      .login-form { gap: 13px; }
      .login-help { margin-top: 15px; }

      .preview {
        grid-template-columns: minmax(0, 1fr) 94px;
        align-items: center;
        gap: 12px;
        padding: 20px clamp(17px, 5.5vw, 29px);
      }

      .preview-title { font-size: 1.38rem; text-wrap: initial; }
      .preview-description { margin-top: 8px; font-size: .85rem; }
      .preview-description span { display: inline-block; }
      .preview-product { display: block; padding: 5px; border-radius: 9px; }
      .preview-product img { display: block; border-radius: 5px; }
      .preview-caption { padding: 5px 0 1px; font-size: .72rem; }
      .preview-caption small { margin: 0; font-size: .7rem; }
    }

    @media (prefers-reduced-motion: reduce) {
      input, .login-submit { transition: none; }
      .login-submit:active { transform: none; }
    }
  </style>
</head>
<body>
  <header class="masthead">
    <div class="masthead-inner">
      <img class="brand-icon" src="${brand.icon}" alt="" width="40" height="40">
      <img class="brand-wordmark" src="${brand.wordmark}" width="112" height="24" alt="${brand.name}">
      <span class="brand-description">出海试卖工作台</span>
    </div>
  </header>
  <main class="login-shell" aria-labelledby="login-title">
    <div class="login-card">
      <section class="login-content">
        <h1 id="login-title">登录工作台</h1>
        <p class="login-intro">登录后可试用样例，或输入自己的商品。</p>
        <form class="login-form" method="post" action="/api/session/login"${invalid ? ' aria-describedby="login-error"' : ""}>
          ${invalid ? '<p id="login-error" class="login-error" role="alert">用户名或密码有误，请重试。</p>' : ""}
          <label for="login-username">用户名
            <input id="login-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required>
          </label>
          <label for="login-password">密码
            <input id="login-password" name="password" type="password" autocomplete="current-password" required>
          </label>
          <button class="login-submit" type="submit">进入工作台</button>
        </form>
        <p class="login-help">请向工作台管理员索取登录信息。</p>
      </section>
      <aside class="preview" aria-labelledby="preview-title">
        <div>
          <h2 class="preview-title" id="preview-title">先找好市场，<br>再开始试卖</h2>
          <p class="preview-description"><span>核对当地买家需求和含运报价，</span><span>算清一单能赚多少。</span></p>
        </div>
        <figure class="preview-product">
          <img src="/sample-fan.webp" alt="" width="1080" height="1080">
          <figcaption class="preview-caption"><small>试用样例</small>便携桌面风扇</figcaption>
        </figure>
      </aside>
    </div>
  </main>
</body>
</html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

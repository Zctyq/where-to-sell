export function loginPage(invalid: boolean): Response {
  return new Response(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>登录工作台 · 这款卖哪儿？</title>
  <link rel="icon" href="/favicon.ico">
  <style>
    :root {
      --ink: #202033;
      --muted: #625b75;
      --line: #e5dff2;
      --brand: #5937c4;
      --brand-dark: #4324a5;
      --paper: #fff;
      --lime: #e1ff83;
      font-family: "Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
      color: var(--ink);
      background: #f7f5fc;
      font-synthesis: none;
    }

    * { box-sizing: border-box; }
    body, h1, p { margin: 0; }
    button, input { font: inherit; }
    :focus-visible { outline: 3px solid #9979ef; outline-offset: 3px; }

    .masthead {
      border-bottom: 1px solid #eee8f7;
      background: var(--paper);
    }

    .masthead-inner {
      max-width: 1248px;
      min-height: 66px;
      margin: 0 auto;
      padding: 12px 32px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 1.06rem;
      font-weight: 800;
    }

    .brand-icon {
      display: grid;
      place-items: center;
      width: 35px;
      height: 35px;
      flex: 0 0 35px;
      border-radius: 10px;
      color: var(--lime);
      background: #5135b1;
      font-size: 1.22rem;
      line-height: 1;
    }

    .login-shell {
      min-height: calc(100svh - 67px);
      display: grid;
      place-items: center;
      padding: 34px 24px;
    }

    .login-card {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: min(100%, 902px);
      min-height: 446px;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: 25px;
      background: var(--paper);
      box-shadow: 0 20px 60px #2a175e10;
    }

    .login-content {
      grid-column: 2;
      grid-row: 1;
      align-self: center;
      padding: clamp(26px, 5vw, 60px);
    }

    h1 {
      margin-bottom: 28px;
      font-size: clamp(1.75rem, 4.3vw, 2.45rem);
      letter-spacing: -.055em;
      line-height: 1.17;
    }

    .login-form {
      display: grid;
      gap: 17px;
    }

    label {
      display: grid;
      gap: 8px;
      font-size: .95rem;
      font-weight: 690;
    }

    input {
      width: 100%;
      min-width: 0;
      min-height: 47px;
      padding: 10px 12px;
      border: 1px solid #cfc6e5;
      border-radius: 10px;
      background: var(--paper);
      color: var(--ink);
      font-size: 1rem;
      font-weight: 500;
    }

    .login-submit {
      min-height: 46px;
      margin-top: 3px;
      padding: 10px 20px;
      border: 0;
      border-radius: 11px;
      color: var(--paper);
      background: var(--brand);
      font-weight: 710;
      cursor: pointer;
    }

    .login-submit:hover { background: var(--brand-dark); }

    .login-error {
      padding: 10px 12px;
      border: 1px solid #ffd3db;
      border-radius: 9px;
      color: #841c30;
      background: #fff0f2;
      font-size: .94rem;
      line-height: 1.5;
    }

    .preview {
      position: relative;
      isolation: isolate;
      grid-column: 1;
      grid-row: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 27px;
      min-width: 0;
      padding: 36px;
      overflow: hidden;
      color: white;
      background: linear-gradient(145deg, #2a175e, #463090);
    }

    .preview::before {
      content: "";
      position: absolute;
      z-index: -1;
      top: -27%;
      left: -15%;
      width: 136%;
      aspect-ratio: 1.4;
      border: 1px solid #c7aeff48;
      border-radius: 50%;
      box-shadow: 0 0 0 24px #c7aeff12, 0 0 0 50px #c7aeff0a;
      transform: rotate(-26deg);
    }

    .preview-description {
      max-width: 17em;
      color: #f1ebff;
      font-size: 1.03rem;
      font-weight: 620;
      line-height: 1.65;
    }

    .preview-photos {
      position: relative;
      width: min(100%, 332px);
      height: 238px;
      margin-inline: auto;
    }

    .photo {
      position: absolute;
      width: min(55%, 177px);
      height: auto;
      border: 5px solid #fffc;
      border-radius: 19px;
      box-shadow: 0 16px 26px #1a0b4150;
    }

    .photo-fan {
      left: 3%;
      top: 16px;
      transform: rotate(-9deg);
    }

    .photo-backpack {
      right: 3%;
      bottom: 14px;
      transform: rotate(8deg);
    }

    @media (max-width: 730px) {
      .masthead-inner { min-height: 58px; padding-inline: 16px; }

      .login-shell {
        min-height: calc(100svh - 59px);
        padding: 20px 14px 28px;
      }

      .login-card {
        grid-template-columns: minmax(0, 1fr);
        width: min(100%, 430px);
        min-height: 0;
        border-radius: 19px;
      }

      .login-content, .preview {
        grid-column: 1;
        grid-row: auto;
      }

      .login-content { padding: 25px 23px 28px; }
      h1 { margin-bottom: 23px; }

      .preview {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: 110px;
        padding: 17px 23px;
      }

      .preview-description { font-size: .92rem; }
      .preview-photos { width: clamp(88px, 29vw, 118px); height: 74px; flex: 0 0 auto; margin: 0; }
      .photo { border-width: 2px; border-radius: 8px; }
      .photo-fan { top: 4px; }
      .photo-backpack { bottom: 4px; }
    }
  </style>
</head>
<body>
  <header class="masthead">
    <div class="masthead-inner"><span class="brand-icon" aria-hidden="true">✳</span><span>这款卖哪儿？</span></div>
  </header>
  <main class="login-shell" aria-labelledby="login-title">
    <div class="login-card">
      <section class="login-content">
        <h1 id="login-title">登录工作台</h1>
        <form class="login-form" method="post" action="/api/session/login"${invalid ? ' aria-describedby="login-error"' : ""}>
          ${invalid ? '<p id="login-error" class="login-error" role="alert">用户名或密码有误，请重新输入。</p>' : ""}
          <label for="login-username">用户名
            <input id="login-username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required>
          </label>
          <label for="login-password">密码
            <input id="login-password" name="password" type="password" autocomplete="current-password" required>
          </label>
          <button class="login-submit" type="submit">登录</button>
        </form>
      </section>
      <aside class="preview">
        <div class="preview-photos" aria-hidden="true">
          <img class="photo photo-fan" src="/sample-fan.webp" alt="" width="177" height="177">
          <img class="photo photo-backpack" src="/sample-backpack.webp" alt="" width="177" height="177">
        </div>
        <p class="preview-description">比较海外市场，核算每单利润，生成当地语言广告。</p>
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

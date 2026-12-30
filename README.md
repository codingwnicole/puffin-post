<div align="center">

<img src="public/favicon.svg" width="72" alt="">

# RP Thread Buddy

Track threads, not spreadsheets.<br>
A thread tracker and writing desk for Tumblr roleplayers.

**[Open rpthreadbuddy.app](https://rpthreadbuddy.app)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp">
  <img src="docs/images/home-light.webp" width="900" alt="The Home page, titled Your turn. It says four replies are owed and lists them as cards, longest wait first, each with a character, a partner and a Write reply button.">
</picture>

</div>

RP Thread Buddy reads your Tumblr and works out whose turn it is in each thread. The replies you owe come first, longest wait at the top. It's free and in beta, for writers 16 and older.

## What's on the desk

### Threads

If three people reply to one open starter, you get three threads, each with its own turn and notes. When you can't decide what to answer, spin the wheel.

### Writing

Write your reply next to your partner's last post. There are timed writing sessions (alone or in a private room with friends), a focus timer, writing goals, a prompt deck, a name generator and a Notebook for ideas you aren't ready to use.

### Characters

Give each one a colour, a gif shelf and a character card you can download as a PNG or GIF. You can also build them a mini site: pick one of ten ready-made looks or start from a blank page. Nobody else sees it until you publish.

<div align="center">
<img src="docs/images/mini-sites.webp" width="900" alt="Four character mini sites side by side: a pink sweet shop, a starry night sky, an old computer window and a vintage calling card.">

<sub>The same builder in four looks: Sugar shop, Starlight, Old computer and Parlour.</sub>
</div>

## Run it yourself

You need Node 22 or newer.

```sh
npm ci
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply threadums-local --local
npm run dev
```

Before the last step, open `.dev.vars` and replace the placeholders. Signing in needs a [Resend](https://resend.com) key and a `MAIL_FROM` address it has verified, because the sign-in link arrives by email. Connecting a blog needs a [Tumblr app](https://www.tumblr.com/oauth/apps). Git ignores `.dev.vars`; keep it that way.

The app opens at http://localhost:5173.

### Checks

```sh
npm test
npm run build
npx playwright install chromium   # once
npm run test:e2e
```

In Windows PowerShell, use `npm.cmd` and `npx.cmd` if script execution is blocked.

## How it's built

One Cloudflare Worker, written with Hono, serves both the API and a React 19 app. Data lives in D1, pictures in R2, and each writing room runs on its own Durable Object. Every 30 minutes a scheduled job checks Tumblr for new replies.

You'll see `puffinpost` and `threadums` in the code. Those are the project's old names, and they stay so nothing breaks.

| Read this | For |
| --- | --- |
| [Architecture](docs/architecture.md) | The Worker, database and Tumblr sync |
| [Frontend architecture](docs/frontend-architecture.md) | How the React app fits together |
| [Design system](DESIGN.md) | Colours, type, motion and the words we use |
| [Product notes](PRODUCT.md) | Who it's for and what it promises them |
| [Writing sprints](docs/writing-sprints.md) | Timed writing, rooms and what stays in your browser |
| [Beta runbook](docs/beta-runbook.md) | Deploying, secrets and rollback |
| [Recovery](docs/recovery.md) | Backups and undoing a bad deploy |
| [Tumblr test script](docs/tumblr-test-script.md) | Checking Tumblr by hand with test blogs |
| [Agent rules](AGENTS.md) | Rules for AI coding agents working here |

The checked-in Wrangler config only works locally, on purpose. Follow the beta runbook before you deploy anything.

## Credits

Icons by [chikin icons](https://www.svgrepo.com/collection/chikin-variety-glyph-icons/), [Ayub Irawan](https://www.svgrepo.com/collection/jumpicon-glyph-icons/) and [wishforge.games](https://www.svgrepo.com/collection/communication-glyphs-icons/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified). The mini site art comes from many open-licence artists, all named in [CREDITS.txt](public/site-art/CREDITS.txt).
